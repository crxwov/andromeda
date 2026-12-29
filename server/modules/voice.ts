import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { VoiceEntry, VoiceReflection } from '../../shared/types';
import { generateStructuredJson, resolveAiConfig } from '../aiClient';
import { decryptSensitive, encryptSensitive } from '../crypto';
import { db, logAudit, upsertCalendarEvent } from '../db';
import { resolveProfile, sendError } from '../middleware';
import { detectTextCrisis } from '../safety';
import { resolveConsentGranted, runGuardedAiJson, sanitizeUntrustedData, validateMediaBinarySignature } from '../security/core';

const voiceRootDir = process.env.DEEP_PROFILE_VOICE_DIR
  ? path.resolve(process.env.DEEP_PROFILE_VOICE_DIR)
  : path.resolve(process.cwd(), 'server', 'data', 'voice');
if (!fs.existsSync(voiceRootDir)) {
  fs.mkdirSync(voiceRootDir, { recursive: true });
}

function safeAudioFilePath(profileId: string, audioFilename: string): string | null {
  const safeProf = profileId.replace(/[^a-zA-Z0-9_-]/g, '');
  const baseName = path.basename(audioFilename).replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeProf || !baseName) return null;
  const dir = path.join(voiceRootDir, safeProf);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return path.join(dir, baseName);
}

export function getProfileVoiceDirPath(profileId: string): string | null {
  const safeProf = profileId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeProf) return null;
  return path.join(voiceRootDir, safeProf);
}

export function deleteProfileVoiceFiles(profileId: string): void {
  const dir = getProfileVoiceDirPath(profileId);
  if (dir && fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export const voiceRouter = express.Router();

voiceRouter.get('/', (req, res) => {
  const rows = db
    .prepare('SELECT payload_enc FROM voice_entries WHERE profile_id = ? ORDER BY created_at DESC')
    .all(resolveProfile(req).id) as Array<{ payload_enc: string }>;
  res.json(
    rows
      .map((r) => decryptSensitive(r.payload_enc))
      .filter((d): d is string => Boolean(d))
      .map((d) => JSON.parse(d) as VoiceEntry)
  );
});

voiceRouter.post('/', (req, res) => {
  const profile = resolveProfile(req);
  const { title, durationSec, mimeType, transcript, audioBase64 } = (req.body || {}) as {
    title?: string;
    durationSec?: number;
    mimeType?: string;
    transcript?: string;
    audioBase64?: string;
  };

  if (!transcript?.trim() && !audioBase64) {
    res.status(400).json({ code: 'EMPTY_VOICE_ENTRY', message: 'Добавьте аудиозапись или текстовую расшифровку.' });
    return;
  }

  const now = new Date().toISOString();
  const id = `voc_${Date.now()}`;
  let audioFilename: string | null = null;
  let hasAudio = false;

  if (audioBase64 && typeof audioBase64 === 'string') {
    if (!resolveConsentGranted(profile.id, 'media_vault')) {
      res.status(403).json({
        code: 'MEDIA_CONSENT_REQUIRED',
        message: 'Требуется явное согласие media_vault для загрузки медиафайлов.',
      });
      return;
    }
    if (audioBase64.length > 10_000_000) {
      res.status(413).json({ code: 'AUDIO_TOO_LARGE', message: 'Файл превышает ограничение 8 МБ.' });
      return;
    }
    const sigCheck = validateMediaBinarySignature(audioBase64, mimeType || 'audio/webm');
    if (!sigCheck.ok) {
      res.status(400).json({ code: sigCheck.code, message: sigCheck.message });
      return;
    }
    const cleanB64 = audioBase64.replace(/^data:[^;]+;base64,/, '');
    const candidateName = `${id}.enc`;
    const targetPath = safeAudioFilePath(profile.id, candidateName);
    if (targetPath) {
      fs.writeFileSync(targetPath, encryptSensitive(cleanB64) || '', 'utf8');
      audioFilename = candidateName;
      hasAudio = true;
    }
  }

  const entry: VoiceEntry = {
    id,
    profileId: profile.id,
    title: title?.trim() || `Голосовая заметка (${new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' }).format(new Date())})`,
    durationSec: Math.max(0, Math.round(Number(durationSec) || 0)),
    mimeType: (mimeType || 'audio/webm').slice(0, 60),
    hasAudio,
    transcript: (transcript || '').trim(),
    themes: [],
    reflection: null,
    disclaimer: 'Транскрипция редактируется пользователем. Эмоциональные состояния не определяются по тембру или скорости речи.',
    createdAt: now,
    updatedAt: now,
  };

  db.prepare('INSERT INTO voice_entries (id, profile_id, payload_enc, audio_filename, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, profile.id, encryptSensitive(JSON.stringify(entry)) || '{}', audioFilename, now);

  logAudit(profile.id, 'web', 'VOICE_ENTRY_SAVED', hasAudio ? 'Сохранена зашифрованная аудиозапись' : 'Сохранена голосовая заметка');
  const crisisTriggered = detectTextCrisis(entry.transcript);
  res.status(201).json({ entry, crisisTriggered });
});

voiceRouter.get('/:id/audio', (req, res) => {
  const profile = resolveProfile(req);
  const row = db
    .prepare('SELECT audio_filename, payload_enc FROM voice_entries WHERE profile_id = ? AND id = ?')
    .get(profile.id, req.params.id) as { audio_filename: string | null; payload_enc: string } | undefined;
  if (!row || !row.audio_filename) {
    res.status(404).json({ code: 'AUDIO_NOT_FOUND', message: 'Аудиодорожка отсутствует.' });
    return;
  }
  const filePath = safeAudioFilePath(profile.id, row.audio_filename);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ code: 'AUDIO_FILE_MISSING', message: 'Файл аудиозаписи не найден.' });
    return;
  }
  const entry = JSON.parse(decryptSensitive(row.payload_enc) || '{}') as VoiceEntry;
  const encContent = fs.readFileSync(filePath, 'utf8');
  const decB64 = decryptSensitive(encContent);
  if (!decB64) {
    res.status(500).json({ code: 'DECRYPT_FAILED', message: 'Не удалось расшифровать аудиофайл.' });
    return;
  }
  const buf = Buffer.from(decB64, 'base64');
  res.setHeader('Content-Type', entry.mimeType || 'audio/webm');
  res.send(buf);
});

voiceRouter.patch('/:id', (req, res) => {
  const profile = resolveProfile(req);
  const row = db
    .prepare('SELECT payload_enc FROM voice_entries WHERE profile_id = ? AND id = ?')
    .get(profile.id, req.params.id) as { payload_enc: string } | undefined;
  if (!row) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Запись не найдена.' });
    return;
  }
  const current = JSON.parse(decryptSensitive(row.payload_enc) || '{}') as VoiceEntry;
  const { title, transcript, themes } = (req.body || {}) as Partial<VoiceEntry>;
  const updated: VoiceEntry = {
    ...current,
    title: title !== undefined ? title.trim() || current.title : current.title,
    transcript: transcript !== undefined ? transcript.trim() : current.transcript,
    themes: Array.isArray(themes) ? themes.map(String) : current.themes,
    updatedAt: new Date().toISOString(),
  };
  db.prepare('UPDATE voice_entries SET payload_enc = ? WHERE profile_id = ? AND id = ?')
    .run(encryptSensitive(JSON.stringify(updated)) || '{}', profile.id, req.params.id);
  const crisisTriggered = detectTextCrisis(updated.transcript);
  res.json({ entry: updated, crisisTriggered });
});

voiceRouter.post('/:id/reflect', async (req, res) => {
  const profile = resolveProfile(req);
  const row = db
    .prepare('SELECT payload_enc FROM voice_entries WHERE profile_id = ? AND id = ?')
    .get(profile.id, req.params.id) as { payload_enc: string } | undefined;
  if (!row) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Запись не найдена.' });
    return;
  }
  const current = JSON.parse(decryptSensitive(row.payload_enc) || '{}') as VoiceEntry;
  if (!current.transcript.trim()) {
    res.status(400).json({ code: 'NO_TRANSCRIPT', message: 'Сначала добавьте или отредактируйте текстовую расшифровку для разбора.' });
    return;
  }
  if (detectTextCrisis(current.transcript)) {
    res.json({ crisisTriggered: true, entry: current });
    return;
  }
  if (!resolveConsentGranted(profile.id, 'ai_dialogue')) {
    res.status(403).json({ code: 'CONSENT_REQUIRED', message: 'Необходимо согласие на ИИ-анализ.' });
    return;
  }
  const config = resolveAiConfig();
  if (!config) {
    res.status(401).json({
      code: 'AI_NOT_CONFIGURED',
      message: 'Серверный ключ ИИ не настроен.',
      hint: 'Задайте GEMINI_API_KEY или серверную модель в настройках ИИ.',
    });
    return;
  }

  try {
    const resAi = await runGuardedAiJson<{
      themes: string[];
      reflection: VoiceReflection;
      extractedActionTitle?: string;
    }>({
      callerProfileId: profile.id,
      systemInstruction:
        'Ты — Voice Reflection в DEEP PROFILE. Помоги пользователю бережно структурировать текстовую расшифровку дня. Запрещено ставить медицинские диагнозы и запрещено оценивать эмоции по тембру, паузам или скорости речи (работай только со смыслом слов пользователя).',
      invoke: (hardenedSystemInstruction) =>
        generateStructuredJson({
          config,
          systemInstruction: hardenedSystemInstruction,
          userPrompt: JSON.stringify({ transcript: sanitizeUntrustedData('voice_transcript', current.transcript) }),
          jsonSchema: {
            type: 'object',
            required: ['themes', 'reflection'],
            properties: {
              themes: { type: 'array', items: { type: 'string' } },
              extractedActionTitle: { type: 'string' },
              reflection: {
                type: 'object',
                required: ['whatHappened', 'whatFelt', 'whatMatters', 'unresolved', 'nextStep'],
                properties: {
                  whatHappened: { type: 'string' },
                  whatFelt: { type: 'string' },
                  whatMatters: { type: 'string' },
                  unresolved: { type: 'string' },
                  nextStep: { type: 'string' },
                },
              },
            },
          },
          timeoutMs: 35000,
        }),
    });

    const updated: VoiceEntry = {
      ...current,
      themes: resAi.themes || [],
      reflection: resAi.reflection,
      extractedActionTitle: resAi.extractedActionTitle || resAi.reflection.nextStep,
      updatedAt: new Date().toISOString(),
    };
    db.prepare('UPDATE voice_entries SET payload_enc = ? WHERE profile_id = ? AND id = ?')
      .run(encryptSensitive(JSON.stringify(updated)) || '{}', profile.id, req.params.id);
    logAudit(profile.id, 'web', 'VOICE_REFLECTION', 'Структурирована расшифровка Voice Reflection');
    res.json({ crisisTriggered: false, entry: updated });
  } catch (err) {
    sendError(res, err, 'Ошибка структурирования голосовой записи.');
  }
});

voiceRouter.post('/:id/to-task', (req, res) => {
  const profile = resolveProfile(req);
  const row = db.prepare('SELECT payload_enc FROM voice_entries WHERE profile_id = ? AND id = ?').get(profile.id, req.params.id) as { payload_enc: string } | undefined;
  if (!row) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Запись не найдена.' });
    return;
  }
  const entry = JSON.parse(decryptSensitive(row.payload_enc) || '{}') as VoiceEntry;
  const { title, date } = (req.body || {}) as { title?: string; date?: string };
  const taskTitle = (title || entry.extractedActionTitle || entry.reflection?.nextStep || entry.title).trim();
  const created = upsertCalendarEvent({
    id: `cal_voc_${Date.now()}`,
    profileId: profile.id,
    title: taskTitle,
    notes: `Из голосовой заметки: ${entry.title}`,
    kind: 'task',
    date: date || new Date().toISOString().slice(0, 10),
    recurrence: 'none',
    completed: false,
    createdAt: new Date().toISOString(),
  });
  res.status(201).json(created);
});

voiceRouter.delete('/:id', (req, res) => {
  const profile = resolveProfile(req);
  const row = db.prepare('SELECT audio_filename FROM voice_entries WHERE profile_id = ? AND id = ?').get(profile.id, req.params.id) as { audio_filename: string | null } | undefined;
  if (row?.audio_filename) {
    const fp = safeAudioFilePath(profile.id, row.audio_filename);
    if (fp && fs.existsSync(fp)) fs.rmSync(fp, { force: true });
  }
  db.prepare('DELETE FROM voice_entries WHERE profile_id = ? AND id = ?').run(profile.id, req.params.id);
  res.json({ ok: true });
});
