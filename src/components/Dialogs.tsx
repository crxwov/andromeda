import React, { useEffect, useId, useRef, useState } from 'react';
import type { AnswerEntry } from '../../shared/types';
import { apiRequest } from '../utils/api';
import { CloseIcon } from './Icons';

function useDialogController(
  dialogRef: React.RefObject<HTMLDialogElement | null>,
  open: boolean,
  onClose: () => void
) {
  const programmaticCloseRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      programmaticCloseRef.current = false;
      dialog.returnValue = '';
      dialog.showModal();
    } else if (!open && dialog.open) {
      programmaticCloseRef.current = true;
      dialog.close();
    }
  }, [open, dialogRef]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      if (programmaticCloseRef.current) {
        programmaticCloseRef.current = false;
        return;
      }
      onClose();
    };
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      if (!('closedBy' in HTMLDialogElement.prototype)) pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (!('closedBy' in HTMLDialogElement.prototype) && pressedOutside && isOutside(e)) {
        dialog.close();
      }
    };
    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, [dialogRef, onClose]);
}

interface ConsentDialogProps {
  open: boolean;
  onAccept: () => void;
  onDecline: () => void;
  onDismiss: () => void;
}

export const ConsentDialog: React.FC<ConsentDialogProps> = ({ open, onAccept, onDecline, onDismiss }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useDialogController(ref, open, onDismiss);

  return (
    <dialog
      ref={ref}
      className="dp-dialog dp-dialog--narrow"
      aria-labelledby={titleId}
      {...({ closedby: 'closerequest' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <h2 id={titleId} className="dialog-title">
          Согласие на ИИ-анализ данных
        </h2>
        <button type="button" className="dialog-close-btn" onClick={() => ref.current?.close()} aria-label="Закрыть">
          <CloseIcon />
        </button>
      </div>

      <div className="dialog-body">
        <p className="field-help" style={{ color: 'var(--text-primary)', fontSize: '0.9375rem' }}>
          Перед отправкой чувствительных ответов во внешнюю модель Gemini / ИИ-API требуется ваше явное разрешение.
        </p>

        <div className="surface-card surface-card--elevated">
          <span className="card-kicker">Состав передаваемых данных</span>
          <ul style={{ margin: 0, paddingLeft: '1.15rem', fontSize: '0.875rem', lineHeight: 1.55, color: 'var(--text-secondary)' }}>
            <li>Тексты и выбранные варианты ваших ответов в исследовании и чекинах.</li>
            <li>Активные цели и сводка прогресса — без вашего имени и внешних идентификаторов.</li>
            <li>Взаимодействие с Gemini API использует параметр <code>store: false</code> (без сохранения истории моделью).</li>
            <li>Согласие можно отозвать в любой момент в разделе «Память и данные».</li>
          </ul>
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn-secondary" onClick={onDecline}>
            Отказаться
          </button>
          <button type="button" className="btn-accent" onClick={onAccept} autoFocus>
            Разрешить ИИ-обработку
          </button>
        </div>
      </div>
    </dialog>
  );
};

interface ServerAiSettingsDialogProps {
  open: boolean;
  configured: boolean;
  provider: string;
  model: string | null;
  onUpdated: () => void;
  onClose: () => void;
}

export const ServerAiSettingsDialog: React.FC<ServerAiSettingsDialogProps> = ({
  open,
  configured,
  provider,
  model,
  onUpdated,
  onClose,
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useDialogController(ref, open, onClose);

  const [selectedProvider, setSelectedProvider] = useState<'gemini' | 'openai_compatible'>(
    provider === 'openai_compatible' ? 'openai_compatible' : 'gemini'
  );
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('https://api.openai.com/v1');
  const [modelName, setModelName] = useState(model || 'gemini-helium');
  const [status, setStatus] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'err'; msg?: string }>({
    kind: 'idle',
  });

  useEffect(() => {
    if (open) {
      setSelectedProvider(provider === 'openai_compatible' ? 'openai_compatible' : 'gemini');
      setModelName(model || (provider === 'openai_compatible' ? 'gpt-4o-mini' : 'gemini-helium'));
      setApiKey('');
      setStatus({ kind: 'idle' });
    }
  }, [open, provider, model]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus({ kind: 'busy', msg: 'Сохранение на сервере...' });
    try {
      await apiRequest('/api/settings/server-ai', {
        method: 'POST',
        body: JSON.stringify({
          provider: selectedProvider,
          apiKey: apiKey.trim() || undefined,
          baseUrl: selectedProvider === 'openai_compatible' ? baseUrl.trim() : undefined,
          model: modelName.trim() || undefined,
        }),
      });
      onUpdated();
      setStatus({ kind: 'ok', msg: 'Сохранено только на сервере (в браузере ключ не хранится).' });
    } catch (err) {
      setStatus({
        kind: 'err',
        msg: err instanceof Error ? err.message : 'Не удалось сохранить настройки.',
      });
    }
  };

  const handleTest = async () => {
    setStatus({ kind: 'busy', msg: 'Проверка соединения с серверным ИИ...' });
    try {
      const res = await apiRequest<{ ok: boolean; provider: string; model: string }>('/api/ai/test', {
        method: 'POST',
      });
      setStatus({ kind: 'ok', msg: `Подключение подтверждено (${res.provider} · ${res.model}).` });
    } catch (err) {
      setStatus({
        kind: 'err',
        msg: err instanceof Error ? err.message : 'Ошибка проверки связи.',
      });
    }
  };

  return (
    <dialog
      ref={ref}
      className="dp-dialog dp-dialog--narrow"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <h2 id={titleId} className="dialog-title">
          Подключить свою нейросеть
        </h2>
        <button type="button" className="dialog-close-btn" onClick={() => ref.current?.close()} aria-label="Закрыть">
          <CloseIcon />
        </button>
      </div>

      <form className="dialog-body" onSubmit={handleSave}>
        <p className="field-help">
          Необязательная настройка для продвинутых пользователей.
          {configured ? ` Сейчас подключена сторонняя модель: ${provider}${model ? ` · ${model}` : ''}.` : ''}
        </p>
        <div
          style={{
            padding: '0.65rem 0.85rem',
            borderRadius: '10px',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            background: 'rgba(255, 255, 255, 0.03)',
            fontSize: '0.78rem',
            lineHeight: 1.5,
            color: 'rgba(255, 255, 255, 0.72)',
          }}
        >
          Важно: поведение, стиль ответов и обработка запросов у вашей собственной нейросети могут заметно отличаться от встроенного ядра Andromeda. Ключ хранится только на сервере и не попадает в браузер.
        </div>

        <div className="field-group">
          <label htmlFor="srv-provider" className="field-label">Провайдер</label>
          <select
            id="srv-provider"
            className="field-select"
            value={selectedProvider}
            onChange={(e) => {
              const p = e.target.value as 'gemini' | 'openai_compatible';
              setSelectedProvider(p);
              setModelName(p === 'gemini' ? 'gemini-helium' : 'gpt-4o-mini');
            }}
          >
            <option value="gemini">Google Gemini API (@google/genai)</option>
            <option value="openai_compatible">OpenAI-совместимый API / Локальный LLM</option>
          </select>
        </div>

        <div className="field-group">
          <label htmlFor="srv-key" className="field-label">API-ключ (хранится на сервере)</label>
          <input
            id="srv-key"
            type="password"
            className="field-input"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={configured ? 'Оставьте пустым, чтобы не менять текущий ключ' : 'AIza... или sk-...'}
            autoComplete="off"
          />
        </div>

        {selectedProvider === 'openai_compatible' && (
          <div className="field-group">
            <label htmlFor="srv-url" className="field-label">Base URL</label>
            <input
              id="srv-url"
              type="url"
              className="field-input"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
            />
          </div>
        )}

        <div className="field-group">
          <label htmlFor="srv-model" className="field-label">Модель</label>
          <input
            id="srv-model"
            type="text"
            className="field-input"
            value={modelName}
            onChange={(e) => setModelName(e.target.value)}
          />
        </div>

        {status.msg && (
          <p
            className="field-help"
            style={{
              color:
                status.kind === 'err'
                  ? 'var(--danger)'
                  : status.kind === 'ok'
                  ? 'var(--accent)'
                  : 'var(--text-secondary)',
            }}
          >
            {status.msg}
          </p>
        )}

        <div className="dialog-footer">
          <button type="button" className="btn-secondary" onClick={handleTest} disabled={status.kind === 'busy'}>
            Проверить связь
          </button>
          <button type="submit" className="btn-accent" disabled={status.kind === 'busy'}>
            Сохранить на сервере
          </button>
        </div>
      </form>
    </dialog>
  );
};

interface DeleteConfirmDialogProps {
  open: boolean;
  requiresPassword?: boolean;
  onClose: () => void;
  onConfirmDelete: (opts: { currentPassword?: string; deleteAccount?: boolean }) => void;
}

export const DeleteConfirmDialog: React.FC<DeleteConfirmDialogProps> = ({
  open,
  requiresPassword = false,
  onClose,
  onConfirmDelete,
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [currentPassword, setCurrentPassword] = useState('');
  const [deleteAccount, setDeleteAccount] = useState(false);
  useDialogController(ref, open, onClose);

  return (
    <dialog
      ref={ref}
      className="dp-dialog dp-dialog--narrow"
      aria-labelledby={titleId}
      {...({ closedby: 'closerequest' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <h2 id={titleId} className="dialog-title">
          Полностью удалить данные профиля?
        </h2>
        <button type="button" className="dialog-close-btn" onClick={() => ref.current?.close()} aria-label="Закрыть">
          <CloseIcon />
        </button>
      </div>

      <div className="dialog-body">
        <p className="field-help" style={{ fontSize: '0.9375rem', color: 'var(--text-primary)' }}>
          Ваши личные записи, ответы, отчёты, переписка с ИИ, цели, чекины и написанные вами элементы будут удалены из рабочей базы данных и файлов без возможности восстановления. То, что написал партнёр в общих разделах, сохранится у него.
        </p>
        <p className="field-help">
          Ранее снятые резервные копии хранятся до истечения срока ротации. При восстановлении из старой копии применяется журнал удалений, чтобы удалённые данные не вернулись.
        </p>

        {requiresPassword && (
          <div className="field-group">
            <label htmlFor="wipe-password" className="field-label">Подтвердите паролем</label>
            <input
              id="wipe-password"
              type="password"
              className="field-input"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: '0.875rem' }}>
              <input
                type="checkbox"
                checked={deleteAccount}
                onChange={(e) => setDeleteAccount(e.target.checked)}
              />
              <span>Также удалить мою учётную запись и завершить все сессии</span>
            </label>
          </div>
        )}

        <form
          method="dialog"
          className="dialog-footer"
          onSubmit={(e) => {
            const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
            if (submitter?.value === 'delete') {
              onConfirmDelete({
                currentPassword: currentPassword || undefined,
                deleteAccount,
              });
              setCurrentPassword('');
              setDeleteAccount(false);
            }
          }}
        >
          <button type="submit" value="cancel" className="btn-secondary" autoFocus>
            Отмена
          </button>
          <button
            type="submit"
            value="delete"
            className="btn-danger-solid"
            disabled={requiresPassword && !currentPassword}
          >
            Удалить навсегда
          </button>
        </form>
      </div>
    </dialog>
  );
};

interface AllAnswersDialogProps {
  open: boolean;
  answers: AnswerEntry[];
  onClose: () => void;
}

export const AllAnswersDialog: React.FC<AllAnswersDialogProps> = ({ open, answers, onClose }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useDialogController(ref, open, onClose);

  return (
    <dialog
      ref={ref}
      className="dp-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <h2 id={titleId} className="dialog-title">
          Ответы исследования ({answers.length})
        </h2>
        <button type="button" className="dialog-close-btn" onClick={() => ref.current?.close()} aria-label="Закрыть" autoFocus>
          <CloseIcon />
        </button>
      </div>

      <div className="dialog-body">
        {answers.length === 0 ? (
          <p className="field-help">Сохранённых ответов пока нет.</p>
        ) : (
          <div className="answers-review-list">
            {answers.map((ans) => (
              <article key={ans.id} className="answer-review-item">
                <div className="answer-review-meta">
                  {ans.domainId} · {ans.topicTag || ans.temporalContext}
                </div>
                <div className="answer-review-q">{ans.questionPrompt}</div>
                <div className="answer-review-a">{ans.choiceLabel || ans.textValue || '—'}</div>
              </article>
            ))}
          </div>
        )}
      </div>
    </dialog>
  );
};
