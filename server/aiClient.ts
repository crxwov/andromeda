import { GoogleGenAI } from '@google/genai';
import type { HealthResponse } from '../shared/types';
import { hasAuthAccount } from './auth';
import { db, deleteServerSetting, getServerSetting, setServerSetting } from './db';
import { isProductionEnvironment, sanitizeSensitiveText } from './security/core';
import { getTelegramToken } from './telegramBot';

export class AiServiceError extends Error {
  code: string;
  hint: string;
  statusCode: number;

  constructor(code: string, message: string, hint: string, statusCode = 502) {
    super(message);
    this.name = 'AiServiceError';
    this.code = code;
    this.hint = hint;
    this.statusCode = statusCode;
  }
}

export interface ResolvedAiConfig {
  provider: 'gemini' | 'openai_compatible';
  apiKey: string;
  baseUrl?: string;
  model: string;
}

const KEYS = {
  provider: 'ai_provider',
  apiKey: 'ai_api_key',
  baseUrl: 'ai_base_url',
  model: 'ai_model',
};

const DEFAULT_ALLOWED_AI_HOSTS = new Set([
  'generativelanguage.googleapis.com',
  'api.openai.com',
  'api.anthropic.com',
  'openrouter.ai',
  'api.deepseek.com',
  'api.groq.com',
  'api.mistral.ai',
]);

export function validateAiBaseUrl(rawUrl: string): { ok: true; normalized: string; host: string } | { ok: false; message: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { ok: true, normalized: '', host: '' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, message: 'Некорректный формат AI baseUrl.' };
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';
  const allowLoopback = process.env.DEEP_PROFILE_DEV_MODE === '1';

  const envExtra = (process.env.AI_ALLOWED_BASE_URLS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .map((s) => {
      try {
        return new URL(s).hostname.toLowerCase();
      } catch {
        return s;
      }
    });
  const allowedHosts = new Set([...DEFAULT_ALLOWED_AI_HOSTS, ...envExtra]);

  if (parsed.protocol === 'http:') {
    if (!isLoopback || !allowLoopback) {
      return { ok: false, message: 'Разрешён только HTTPS для внешнего AI-провайдера (http доступен только в dev-режиме на localhost).' };
    }
  } else if (parsed.protocol !== 'https:') {
    return { ok: false, message: 'Неподдерживаемый протокол AI baseUrl. Разрешён только HTTPS.' };
  }

  if (!allowedHosts.has(host) && !(isLoopback && allowLoopback)) {
    return {
      ok: false,
      message: `Хост "${host}" не входит в список разрешённых AI-провайдеров (добавьте его в AI_ALLOWED_BASE_URLS при необходимости).`,
    };
  }
  return { ok: true, normalized: trimmed, host };
}

export function saveServerAiSettings(input: {
  provider: 'gemini' | 'openai_compatible';
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}): { keyReset: boolean; baseUrlChanged: boolean; previousHost: string | null; nextHost: string | null } {
  const prevBaseUrl = (getServerSetting(KEYS.baseUrl) || '').trim();
  const nextBaseUrl = input.baseUrl !== undefined ? input.baseUrl.trim() : prevBaseUrl;
  const baseUrlChanged = input.baseUrl !== undefined && nextBaseUrl !== prevBaseUrl;
  const getHost = (u: string) => {
    try {
      return u ? new URL(u).hostname.toLowerCase() : null;
    } catch {
      return null;
    }
  };

  setServerSetting(KEYS.provider, input.provider);
  let keyReset = false;

  const providedNewKey = input.apiKey !== undefined ? input.apiKey.trim() : '';
  if (baseUrlChanged && !providedNewKey) {
    // SEC-03: never send a previously stored API key to a different baseUrl
    deleteServerSetting(KEYS.apiKey);
    keyReset = true;
  } else if (input.apiKey !== undefined) {
    if (providedNewKey) {
      setServerSetting(KEYS.apiKey, providedNewKey);
    } else if (input.provider === 'gemini') {
      deleteServerSetting(KEYS.apiKey);
      keyReset = true;
    }
  }
  if (input.baseUrl !== undefined) {
    if (nextBaseUrl) setServerSetting(KEYS.baseUrl, nextBaseUrl);
    else deleteServerSetting(KEYS.baseUrl);
  }
  if (input.model !== undefined) {
    const trimmedModel = input.model.trim();
    if (trimmedModel) setServerSetting(KEYS.model, trimmedModel);
    else deleteServerSetting(KEYS.model);
  }
  return {
    keyReset,
    baseUrlChanged,
    previousHost: getHost(prevBaseUrl),
    nextHost: getHost(nextBaseUrl),
  };
}

export function clearServerAiSettings(): void {
  deleteServerSetting(KEYS.provider);
  deleteServerSetting(KEYS.apiKey);
  deleteServerSetting(KEYS.baseUrl);
  deleteServerSetting(KEYS.model);
}

export function resolveAiConfig(): ResolvedAiConfig | null {
  // 1. Server environment variables (preferred production configuration)
  const envGemini = process.env.GEMINI_API_KEY?.trim();
  const envOpenAi = process.env.OPENAI_API_KEY?.trim();
  const envBaseUrl = process.env.AI_BASE_URL?.trim();
  const envModel = process.env.AI_MODEL?.trim();

  // 2. Server-only SQLite settings (never exposed to browser)
  const dbProvider = getServerSetting(KEYS.provider) as 'gemini' | 'openai_compatible' | null;
  const dbKey = getServerSetting(KEYS.apiKey)?.trim() || '';
  const dbBaseUrl = getServerSetting(KEYS.baseUrl)?.trim() || '';
  const dbModel = getServerSetting(KEYS.model)?.trim() || '';

  if (dbProvider === 'openai_compatible' && (dbKey || dbBaseUrl)) {
    return {
      provider: 'openai_compatible',
      apiKey: dbKey,
      baseUrl: dbBaseUrl || envBaseUrl || 'https://api.openai.com/v1',
      model: dbModel || envModel || 'gpt-4o-mini',
    };
  }

  if (dbProvider === 'gemini' && (dbKey || envGemini)) {
    return {
      provider: 'gemini',
      apiKey: dbKey || envGemini || '',
      model: dbModel || envModel || 'gemini-helium',
    };
  }

  if (envGemini) {
    return {
      provider: 'gemini',
      apiKey: envGemini,
      model: dbModel || envModel || 'gemini-helium',
    };
  }

  if (envOpenAi || envBaseUrl) {
    return {
      provider: 'openai_compatible',
      apiKey: envOpenAi || '',
      baseUrl: envBaseUrl || 'https://api.openai.com/v1',
      model: dbModel || envModel || 'gpt-4o-mini',
    };
  }

  return null;
}

export function getHealthStatus(): HealthResponse {
  const resolved = resolveAiConfig();
  let schemaVersion = 'phaseA_v5';
  try {
    const row = db
      .prepare('SELECT id FROM migration_history ORDER BY applied_at DESC, rowid DESC LIMIT 1')
      .get() as { id: string } | undefined;
    if (row?.id) schemaVersion = row.id;
  } catch {
    // Fallback if migration_history not created yet
  }
  return {
    configured: Boolean(resolved),
    provider: resolved ? resolved.provider : 'none',
    model: resolved ? resolved.model : null,
    storageReady: true,
    encryptionEnabled: true,
    pushSupported: true,
    telegramConfigured: Boolean(getTelegramToken()),
    minorsCareEnabled: process.env.CARE_MINORS_ENABLED === 'true',
    singleUserDemoMode: !hasAuthAccount() && !isProductionEnvironment(),
    schemaVersion,
    operationalState: resolved ? ('CONFIGURED' as const) : ('NOT_CONFIGURED' as const),
  };
}

export const AI_OPERATIONAL_STATES = [
  'NOT_CONFIGURED',
  'CONFIGURED',
  'CONNECTION_VERIFIED',
  'FUNCTIONAL',
  'DEGRADED',
  'RATE_LIMITED',
  'DISABLED',
] as const;

export function getAiProviderRegistry() {
  const resolved = resolveAiConfig();
  return [
    {
      id: 'gemini',
      label: 'Google Gemini (@google/genai)',
      configured: resolved?.provider === 'gemini',
      operationalState: resolved?.provider === 'gemini' ? 'CONFIGURED' : 'NOT_CONFIGURED',
      capabilities: { dialogue: true, structuredJson: true, reasoning: true, embeddings: false, multimodal: false },
    },
    {
      id: 'openai_compatible',
      label: 'OpenAI-compatible Endpoint',
      configured: resolved?.provider === 'openai_compatible',
      operationalState: resolved?.provider === 'openai_compatible' ? 'CONFIGURED' : 'NOT_CONFIGURED',
      capabilities: { dialogue: true, structuredJson: true, reasoning: true, embeddings: false, multimodal: false },
    },
    {
      id: 'none',
      label: 'Local Manual Mode (no external LLM)',
      configured: !resolved,
      operationalState: !resolved ? 'FUNCTIONAL' : 'DISABLED',
      capabilities: { dialogue: false, structuredJson: false, reasoning: false, embeddings: false, multimodal: false },
    },
  ];
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

const MAX_PROMPT_CHARS = 120_000;
const MAX_SCHEMA_DEPTH = 12;
const MAX_ARRAY_VALIDATE_ITEMS = 500;
const TRANSIENT_HTTP_STATUS = new Set([429, 502, 503, 504]);

export function validateJsonAgainstSchema(
  value: unknown,
  schema: Record<string, unknown>,
  pathLabel = '$',
  depth = 0
): string | null {
  if (depth > MAX_SCHEMA_DEPTH) {
    return `${pathLabel}: schema nesting depth exceeded`;
  }
  if (!schema || typeof schema !== 'object') return null;
  const expectedType = schema.type;
  const allowedTypes = Array.isArray(expectedType)
    ? expectedType
    : typeof expectedType === 'string'
      ? [expectedType]
      : null;

  if (value === null && schema.nullable === true) return null;
  if (allowedTypes) {
    const actualType =
      value === null
        ? 'null'
        : Array.isArray(value)
          ? 'array'
          : typeof value === 'number' && Number.isInteger(value) && allowedTypes.includes('integer')
            ? 'integer'
            : typeof value;
    if (!allowedTypes.includes(actualType)) {
      return `${pathLabel}: expected ${allowedTypes.join('|')}, got ${actualType}`;
    }
  }
  if (value === null || value === undefined) return null;
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    return `${pathLabel}: value not in enum`;
  }
  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
      return `${pathLabel}: string shorter than minLength ${schema.minLength}`;
    }
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
      return `${pathLabel}: string longer than maxLength ${schema.maxLength}`;
    }
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return `${pathLabel}: non-finite number`;
    if (typeof schema.minimum === 'number' && value < schema.minimum) {
      return `${pathLabel}: number below minimum ${schema.minimum}`;
    }
    if (typeof schema.maximum === 'number' && value > schema.maximum) {
      return `${pathLabel}: number above maximum ${schema.maximum}`;
    }
  }
  if (typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (typeof reqKey === 'string' && !Object.hasOwn(obj, reqKey)) {
          return `${pathLabel}.${reqKey}: required field missing`;
        }
      }
    }
    const props = schema.properties as Record<string, Record<string, unknown>> | undefined;
    if (props && typeof props === 'object') {
      if (schema.additionalProperties === false) {
        for (const k of Object.keys(obj)) {
          if (!Object.hasOwn(props, k)) {
            return `${pathLabel}.${k}: unexpected additional property`;
          }
        }
      }
      for (const [k, propSchema] of Object.entries(props)) {
        if (Object.hasOwn(obj, k) && propSchema) {
          const err = validateJsonAgainstSchema(obj[k], propSchema, `${pathLabel}.${k}`, depth + 1);
          if (err) return err;
        }
      }
    }
  } else if (Array.isArray(value) && schema.items && typeof schema.items === 'object') {
    if (value.length > MAX_ARRAY_VALIDATE_ITEMS) {
      return `${pathLabel}: array length exceeds validation cap ${MAX_ARRAY_VALIDATE_ITEMS}`;
    }
    const itemSchema = schema.items as Record<string, unknown>;
    for (let i = 0; i < value.length; i++) {
      const err = validateJsonAgainstSchema(value[i], itemSchema, `${pathLabel}[${i}]`, depth + 1);
      if (err) return err;
    }
  }
  return null;
}

export async function generateStructuredJson<T>(params: {
  config: ResolvedAiConfig;
  systemInstruction: string;
  userPrompt: string;
  jsonSchema: Record<string, unknown>;
  timeoutMs?: number;
  maxRetries?: number;
  fetchImpl?: typeof fetch;
}): Promise<T> {
  const {
    config,
    systemInstruction,
    userPrompt,
    jsonSchema,
    timeoutMs = 60000,
    maxRetries = 2,
    fetchImpl = fetch,
  } = params;

  if (systemInstruction.length + userPrompt.length > MAX_PROMPT_CHARS) {
    throw new AiServiceError(
      'AI_CONTEXT_TOO_LARGE',
      'Контекст запроса превышает допустимый лимит.',
      'Сократите объём текста или выберите конкретные записи.',
      413
    );
  }

  if (config.provider === 'gemini') {
    if (!config.apiKey) {
      throw new AiServiceError(
        'AI_NOT_CONFIGURED',
        'Серверный ключ Gemini API не настроен.',
        'Задайте GEMINI_API_KEY в файле .env на сервере или сохраните ключ в серверных настройках ИИ.',
        401
      );
    }

    try {
      const client = new GoogleGenAI({ apiKey: config.apiKey });
      const interaction = await client.interactions.create(
        {
          model: config.model || 'gemini-helium',
          system_instruction: systemInstruction,
          input: userPrompt,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: jsonSchema,
          },
        },
        { timeout: timeoutMs }
      );

      const text = interaction.output_text;
      if (!text || !text.trim()) {
        throw new AiServiceError(
          'AI_EMPTY_RESPONSE',
          'Модель вернула пустой ответ без содержимого.',
          'Повторите запрос или выберите другую модель в серверных настройках.',
          502
        );
      }

      let parsed: T;
      try {
        parsed = JSON.parse(stripJsonFences(text)) as T;
      } catch {
        throw new AiServiceError(
          'AI_INVALID_JSON',
          'Ответ ИИ не соответствует ожидаемой структуре JSON.',
          'Повторите операцию или переключитесь на модель с поддержкой structured output.',
          502
        );
      }
      const schemaErr = validateJsonAgainstSchema(parsed, jsonSchema);
      if (schemaErr) {
        throw new AiServiceError(
          'AI_INVALID_JSON',
          'Ответ ИИ не прошёл проверку ожидаемой схемы JSON.',
          'Повторите запрос или выберите модель с поддержкой structured output.',
          502
        );
      }
      return parsed;
    } catch (err) {
      if (err instanceof AiServiceError) throw err;
      const rawMessage = err instanceof Error ? err.message : String(err);
      const status = (err as { status?: number })?.status;

      if (status === 401 || status === 403 || /API_KEY_INVALID|unauthorized|forbidden/i.test(rawMessage)) {
        throw new AiServiceError(
          'AI_AUTH_ERROR',
          'Ключ доступа к Gemini API отклонён или недействителен.',
          'Проверьте GEMINI_API_KEY в конфигурации сервера.',
          401
        );
      }
      if (status === 429 || /rate limit|quota/i.test(rawMessage)) {
        throw new AiServiceError(
          'AI_RATE_LIMIT',
          'Превышен лимит запросов к Gemini API.',
          'Подождите несколько секунд и повторите попытку.',
          429
        );
      }
      if (/timeout|aborted|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|fetch failed/i.test(rawMessage)) {
        throw new AiServiceError(
          'AI_UNREACHABLE',
          'Сервер Gemini API недоступен.',
          'Проверьте сетевое соединение сервера и повторите запрос.',
          504
        );
      }
      throw new AiServiceError(
        'AI_PROVIDER_ERROR',
        `Ошибка внешнего ИИ-сервиса: ${sanitizeSensitiveText(rawMessage).slice(0, 180)}`,
        'Проверьте параметры модели и повторите запрос.',
        502
      );
    }
  }

  const baseUrl = (config.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const endpoint = `${baseUrl}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }

  let response: Response | null = null;
  let lastFetchErr: unknown = null;
  const totalAttempts = Math.max(1, Math.min(3, 1 + Math.floor(maxRetries)));
  for (let attempt = 0; attempt < totalAttempts; attempt++) {
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers,
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          model: config.model,
          temperature: 0.25,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: `${systemInstruction}\n\nВерни строго валидный JSON без markdown-блоков, соответствующий схеме:\n${JSON.stringify(jsonSchema)}`,
            },
            {
              role: 'user',
              content: userPrompt,
            },
          ],
        }),
      });
      if (!TRANSIENT_HTTP_STATUS.has(response.status) || attempt === totalAttempts - 1) {
        break;
      }
    } catch (err) {
      lastFetchErr = err;
      response = null;
      const isTimeoutOrAbort = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      if (isTimeoutOrAbort || attempt === totalAttempts - 1) {
        break;
      }
    }
    await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
  }

  if (!response) {
    const msg = sanitizeSensitiveText(lastFetchErr instanceof Error ? lastFetchErr.message : String(lastFetchErr || 'network_error'));
    throw new AiServiceError(
      'AI_UNREACHABLE',
      'Не удалось подключиться к серверу ИИ-модели.',
      `Убедитесь, что локальный или удалённый сервер модели доступен (${msg.slice(0, 120)}).`,
      504
    );
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    if (response.status === 401 || response.status === 403) {
      throw new AiServiceError(
        'AI_AUTH_ERROR',
        'Ошибка авторизации в API модели.',
        'Проверьте ключ в серверной конфигурации.',
        401
      );
    }
    if (response.status === 429) {
      throw new AiServiceError(
        'AI_RATE_LIMIT',
        'Превышен лимит запросов у провайдера ИИ.',
        'Повторите запрос немного позже.',
        429
      );
    }
    throw new AiServiceError(
      'AI_PROVIDER_ERROR',
      response.status >= 500
        ? `API вернул внутреннюю ошибку (HTTP ${response.status}).`
        : `API вернул HTTP ${response.status}${errText ? `: ${sanitizeSensitiveText(errText).slice(0, 120)}` : '.'}`,
      'Проверьте имя модели и адрес конечной точки.',
      502
    );
  }

  let payload: {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  try {
    payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
  } catch {
    throw new AiServiceError(
      'AI_INVALID_JSON',
      'Сервер ИИ-модели вернул некорректный JSON-ответ.',
      'Повторите запрос или проверьте совместимость конечной точки с форматом OpenAI.',
      502
    );
  }
  const content = payload.choices?.[0]?.message?.content;
  if (!content || !content.trim()) {
    throw new AiServiceError(
      'AI_EMPTY_RESPONSE',
      'Модель вернула пустой ответ.',
      'Повторите запрос.',
      502
    );
  }

  let parsed: T;
  try {
    parsed = JSON.parse(stripJsonFences(content)) as T;
  } catch {
    throw new AiServiceError(
      'AI_INVALID_JSON',
      'Не удалось разобрать JSON-структуру ответа модели.',
      'Повторите запрос или выберите модель с поддержкой JSON.',
      502
    );
  }
  const schemaErr = validateJsonAgainstSchema(parsed, jsonSchema);
  if (schemaErr) {
    throw new AiServiceError(
      'AI_INVALID_JSON',
      'Ответ ИИ не прошёл проверку ожидаемой схемы JSON.',
      'Повторите запрос или выберите модель с поддержкой structured output.',
      502
    );
  }
  return parsed;
}
