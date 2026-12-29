import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AccountRole, AuthStatus, UserProfile } from '../../shared/types';
import { apiRequest } from '../utils/api';

interface InviteSummary {
  id: string;
  label: string;
  intendedRole: AccountRole;
  expiresAt: string;
  consumedAt: string | null;
  createdAt: string;
}

interface BindConsentSummary {
  id: string;
  profileId: string;
  targetUsername: string;
  expiresAt: string;
  consumedAt: string | null;
  createdAt: string;
}

interface OwnerAccessPanelProps {
  authStatus: AuthStatus;
  activeProfile: UserProfile;
  profiles: UserProfile[];
}

function formatDateRu(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Date(ts).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function itemStatus(item: { expiresAt: string; consumedAt: string | null }): 'used' | 'expired' | 'active' {
  if (item.consumedAt) return 'used';
  if (Date.parse(item.expiresAt) <= Date.now()) return 'expired';
  return 'active';
}

function statusLabel(kind: 'used' | 'expired' | 'active'): string {
  if (kind === 'used') return 'Использовано';
  if (kind === 'expired') return 'Истекло';
  return 'Активно';
}

export const OwnerAccessPanel: React.FC<OwnerAccessPanelProps> = ({
  authStatus,
  activeProfile,
  profiles,
}) => {
  const isOwner = authStatus.accountRole === 'owner';

  const [invites, setInvites] = useState<InviteSummary[]>([]);
  const [consents, setConsents] = useState<BindConsentSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [inviteLabel, setInviteLabel] = useState('');
  const [inviteTtl, setInviteTtl] = useState(48);
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteMsg, setInviteMsg] = useState<string | null>(null);
  const [inviteErr, setInviteErr] = useState<string | null>(null);
  const [revokingInviteId, setRevokingInviteId] = useState<string | null>(null);

  const [consentTarget, setConsentTarget] = useState('');
  const [consentTtl, setConsentTtl] = useState(24);
  const [consentBusy, setConsentBusy] = useState(false);
  const [consentMsg, setConsentMsg] = useState<string | null>(null);
  const [consentErr, setConsentErr] = useState<string | null>(null);
  const [revokingConsentId, setRevokingConsentId] = useState<string | null>(null);
  const inviteBusyRef = useRef(false);
  const consentBusyRef = useRef(false);
  const bindBusyRef = useRef(false);
  const revokingInviteRef = useRef<string | null>(null);
  const revokingConsentRef = useRef<string | null>(null);

  const [bindUser, setBindUser] = useState('');
  const [bindPass, setBindPass] = useState('');
  const [bindRole, setBindRole] = useState<AccountRole>('member');
  const [bindProfileId, setBindProfileId] = useState(activeProfile.id);
  const [bindCustomProfileId, setBindCustomProfileId] = useState('');
  const [bindBusy, setBindBusy] = useState(false);
  const [bindMsg, setBindMsg] = useState<string | null>(null);
  const [bindErr, setBindErr] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!authStatus.authenticated) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [consRes, invRes] = await Promise.all([
        apiRequest<{ items: BindConsentSummary[] }>('/api/auth/bind-consents'),
        isOwner ? apiRequest<{ items: InviteSummary[] }>('/api/auth/invites') : Promise.resolve({ items: [] }),
      ]);
      setConsents(Array.isArray(consRes.items) ? consRes.items : []);
      if (isOwner) setInvites(Array.isArray(invRes.items) ? invRes.items : []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Не удалось загрузить данные доступа.');
    } finally {
      setLoading(false);
    }
  }, [authStatus.authenticated, isOwner]);

  useEffect(() => {
    void refresh();
  }, [refresh, activeProfile.id]);

  useEffect(() => {
    setBindProfileId(activeProfile.id);
  }, [activeProfile.id]);

  if (!authStatus.hasAccount || !authStatus.authenticated) return null;

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || inviteBusyRef.current) return;
    inviteBusyRef.current = true;
    setInviteBusy(true);
    setInviteErr(null);
    setInviteMsg(null);
    try {
      const out = await apiRequest<{ invite: InviteSummary; inviteCode: string }>('/api/auth/invites', {
        method: 'POST',
        body: JSON.stringify({
          label: inviteLabel.trim() || undefined,
          ttlHours: inviteTtl,
        }),
      });
      setCreatedCode(out.inviteCode);
      setInviteLabel('');
      setInviteMsg('Приглашение создано. Скопируйте код сейчас — повторно он не показывается.');
      await refresh();
    } catch (err) {
      setInviteErr(err instanceof Error ? err.message : 'Не удалось создать приглашение.');
    } finally {
      inviteBusyRef.current = false;
      setInviteBusy(false);
    }
  };

  const handleRevokeInvite = async (id: string) => {
    if (revokingInviteRef.current) return;
    revokingInviteRef.current = id;
    setRevokingInviteId(id);
    setInviteErr(null);
    try {
      await apiRequest(`/api/auth/invites/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setInviteMsg('Приглашение отозвано.');
      await refresh();
    } catch (err) {
      setInviteErr(err instanceof Error ? err.message : 'Не удалось отозвать приглашение.');
    } finally {
      revokingInviteRef.current = null;
      setRevokingInviteId(null);
    }
  };

  const handleCopyCode = async () => {
    if (!createdCode) return;
    try {
      await navigator.clipboard.writeText(createdCode);
      setInviteMsg('Код скопирован в буфер обмена.');
    } catch {
      setInviteMsg('Скопируйте код вручную из поля выше.');
    }
  };

  const handleGrantConsent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentTarget.trim() || consentBusyRef.current) return;
    consentBusyRef.current = true;
    setConsentBusy(true);
    setConsentErr(null);
    setConsentMsg(null);
    try {
      await apiRequest('/api/auth/bind-consents', {
        method: 'POST',
        body: JSON.stringify({
          profileId: activeProfile.id,
          targetUsername: consentTarget.trim(),
          ttlHours: consentTtl,
        }),
      });
      setConsentTarget('');
      setConsentMsg('Одноразовое согласие на привязку выдано.');
      await refresh();
    } catch (err) {
      setConsentErr(err instanceof Error ? err.message : 'Не удалось выдать согласие.');
    } finally {
      consentBusyRef.current = false;
      setConsentBusy(false);
    }
  };

  const handleRevokeConsent = async (id: string) => {
    if (revokingConsentRef.current) return;
    revokingConsentRef.current = id;
    setRevokingConsentId(id);
    setConsentErr(null);
    try {
      await apiRequest(`/api/auth/bind-consents/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setConsentMsg('Согласие отозвано.');
      await refresh();
    } catch (err) {
      setConsentErr(err instanceof Error ? err.message : 'Не удалось отозвать согласие.');
    } finally {
      revokingConsentRef.current = null;
      setRevokingConsentId(null);
    }
  };

  const handleBindAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || bindBusyRef.current || !bindUser.trim() || bindPass.length < 8) return;
    const targetProfileId = (bindCustomProfileId.trim() || bindProfileId).trim();
    if (!targetProfileId) {
      setBindErr('Выберите профиль или укажите его ID.');
      return;
    }
    bindBusyRef.current = true;
    setBindBusy(true);
    setBindErr(null);
    setBindMsg(null);
    try {
      await apiRequest('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username: bindUser.trim(),
          password: bindPass,
          accountRole: bindRole,
          bindProfileIds: [targetProfileId],
        }),
      });
      setBindUser('');
      setBindPass('');
      setBindCustomProfileId('');
      setBindMsg('Аккаунт создан и привязан к выбранному профилю.');
      await refresh();
    } catch (err) {
      setBindErr(err instanceof Error ? err.message : 'Не удалось создать и привязать аккаунт.');
    } finally {
      bindBusyRef.current = false;
      setBindBusy(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: '0.85rem', borderTop: '1px solid var(--border-hairline)', paddingTop: '0.85rem', marginTop: '0.65rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <span className="card-kicker" style={{ margin: 0 }}>Доступ, приглашения и согласие на привязку</span>
        <button
          type="button"
          className="icon-pill-btn"
          style={{ minHeight: 36 }}
          disabled={loading}
          onClick={() => void refresh()}
        >
          {loading ? 'Обновление…' : 'Обновить'}
        </button>
      </div>

      {loadError && (
        <p className="muted-text" role="alert" style={{ color: 'var(--danger)', margin: 0 }}>
          {loadError}
        </p>
      )}

      {isOwner && (
        <section style={{ display: 'grid', gap: '0.55rem' }} aria-label="Приглашения владельца">
          <strong style={{ fontSize: '0.9rem' }}>Одноразовые приглашения</strong>
          <p className="muted-text" style={{ margin: 0 }}>
            Публичная регистрация закрыта. Создайте код и передайте его человеку — он введёт его на вкладке «По коду».
          </p>
          <form onSubmit={(e) => void handleCreateInvite(e)} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="field-input"
              style={{ flex: '1 1 180px' }}
              value={inviteLabel}
              onChange={(e) => setInviteLabel(e.target.value)}
              placeholder="Подпись (например, Анна)"
              maxLength={100}
            />
            <select
              className="field-select"
              style={{ width: 'auto' }}
              aria-label="Срок действия приглашения"
              value={inviteTtl}
              onChange={(e) => setInviteTtl(Number(e.target.value))}
            >
              <option value={24}>24 часа</option>
              <option value={48}>48 часов</option>
              <option value={168}>7 дней</option>
              <option value={720}>30 дней</option>
            </select>
            <button type="submit" className="btn-secondary" style={{ minHeight: 44 }} disabled={inviteBusy}>
              {inviteBusy ? 'Создание…' : 'Создать код'}
            </button>
          </form>

          {createdCode && (
            <div className="answer-review-item" style={{ display: 'grid', gap: '0.45rem' }}>
              <span className="muted-text" style={{ fontSize: '0.78rem' }}>Одноразовый код (показывается один раз):</span>
              <code style={{ wordBreak: 'break-all', fontSize: '0.88rem', color: 'var(--text-primary)' }}>{createdCode}</code>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="button" className="btn-secondary" style={{ minHeight: 40 }} onClick={() => void handleCopyCode()}>
                  Скопировать
                </button>
                <button type="button" className="icon-pill-btn" style={{ minHeight: 40 }} onClick={() => setCreatedCode(null)}>
                  Скрыть
                </button>
              </div>
            </div>
          )}

          {inviteMsg && <p className="muted-text" style={{ color: 'var(--text-primary)', margin: 0 }}>{inviteMsg}</p>}
          {inviteErr && <p className="muted-text" role="alert" style={{ color: 'var(--danger)', margin: 0 }}>{inviteErr}</p>}

          {invites.length === 0 ? (
            <p className="muted-text" style={{ margin: 0 }}>Приглашений пока нет.</p>
          ) : (
            <div style={{ display: 'grid', gap: '0.45rem' }}>
              {invites.map((inv) => {
                const st = itemStatus(inv);
                return (
                  <div
                    key={inv.id}
                    className="answer-review-item"
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}
                  >
                    <div style={{ display: 'grid', gap: '0.15rem', minWidth: 0 }}>
                      <strong style={{ fontSize: '0.86rem', wordBreak: 'break-word' }}>
                        {inv.label || 'Без подписи'}
                      </strong>
                      <span className="muted-text" style={{ fontSize: '0.78rem' }}>
                        {statusLabel(st)} · до {formatDateRu(inv.expiresAt)}
                      </span>
                    </div>
                    {st === 'active' && (
                      <button
                        type="button"
                        className="btn-danger-ghost"
                        style={{ minHeight: 40 }}
                        disabled={revokingInviteId === inv.id}
                        onClick={() => void handleRevokeInvite(inv.id)}
                      >
                        {revokingInviteId === inv.id ? 'Отзыв…' : 'Отозвать'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <section
        style={{ display: 'grid', gap: '0.55rem', borderTop: '1px solid var(--border-hairline)', paddingTop: '0.75rem' }}
        aria-label="Согласие на привязку профиля"
      >
        <strong style={{ fontSize: '0.9rem' }}>Согласие на привязку профиля «{activeProfile.displayName}»</strong>
        <p className="muted-text" style={{ margin: 0 }}>
          Даже владелец сервера не может привязать чужой профиль к новой учётной записи без вашего одноразового согласия.
        </p>
        <form onSubmit={(e) => void handleGrantConsent(e)} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="field-input"
            style={{ flex: '1 1 180px' }}
            value={consentTarget}
            onChange={(e) => setConsentTarget(e.target.value)}
            placeholder="Логин нового аккаунта"
          />
          <select
            className="field-select"
            style={{ width: 'auto' }}
            aria-label="Срок действия согласия"
            value={consentTtl}
            onChange={(e) => setConsentTtl(Number(e.target.value))}
          >
            <option value={24}>24 часа</option>
            <option value={72}>3 дня</option>
            <option value={168}>7 дней</option>
          </select>
          <button
            type="submit"
            className="btn-secondary"
            style={{ minHeight: 44 }}
            disabled={consentBusy || !consentTarget.trim()}
          >
            {consentBusy ? 'Сохранение…' : 'Выдать согласие'}
          </button>
        </form>

        {consentMsg && <p className="muted-text" style={{ color: 'var(--text-primary)', margin: 0 }}>{consentMsg}</p>}
        {consentErr && <p className="muted-text" role="alert" style={{ color: 'var(--danger)', margin: 0 }}>{consentErr}</p>}

        {consents.length === 0 ? (
          <p className="muted-text" style={{ margin: 0 }}>Активных и прошлых согласий на привязку нет.</p>
        ) : (
          <div style={{ display: 'grid', gap: '0.45rem' }}>
            {consents.map((c) => {
              const st = itemStatus(c);
              return (
                <div
                  key={c.id}
                  className="answer-review-item"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}
                >
                  <div style={{ display: 'grid', gap: '0.15rem', minWidth: 0 }}>
                    <strong style={{ fontSize: '0.86rem', wordBreak: 'break-word' }}>
                      Для: {c.targetUsername}
                    </strong>
                    <span className="muted-text" style={{ fontSize: '0.78rem' }}>
                      Профиль {c.profileId} · {statusLabel(st)} · до {formatDateRu(c.expiresAt)}
                    </span>
                  </div>
                  {st === 'active' && (
                    <button
                      type="button"
                      className="btn-danger-ghost"
                      style={{ minHeight: 40 }}
                      disabled={revokingConsentId === c.id}
                      onClick={() => void handleRevokeConsent(c.id)}
                    >
                      {revokingConsentId === c.id ? 'Отзыв…' : 'Отозвать'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {isOwner && (
        <section
          style={{ display: 'grid', gap: '0.55rem', borderTop: '1px solid var(--border-hairline)', paddingTop: '0.75rem' }}
          aria-label="Привязать профиль к новому аккаунту"
        >
          <strong style={{ fontSize: '0.9rem' }}>Привязать профиль к новому аккаунту</strong>
          <p className="muted-text" style={{ margin: 0 }}>
            Для своего профиля привязка разрешена сразу. Для чужого сервер потребует одноразовое согласие от владельца профиля.
          </p>
          <form onSubmit={(e) => void handleBindAccount(e)} style={{ display: 'grid', gap: '0.5rem' }}>
            <div className="grid-2">
              <input
                type="text"
                className="field-input"
                value={bindUser}
                onChange={(e) => setBindUser(e.target.value)}
                placeholder="Логин нового аккаунта"
              />
              <input
                type="password"
                className="field-input"
                value={bindPass}
                onChange={(e) => setBindPass(e.target.value)}
                placeholder="Пароль (от 8 символов)"
              />
            </div>
            <div className="grid-2">
              <select
                className="field-select"
                aria-label="Профиль для привязки"
                value={bindProfileId}
                onChange={(e) => setBindProfileId(e.target.value)}
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName} ({p.id})
                  </option>
                ))}
              </select>
              <select
                className="field-select"
                aria-label="Роль нового аккаунта"
                value={bindRole}
                onChange={(e) => setBindRole(e.target.value as AccountRole)}
              >
                <option value="member">Участник (member)</option>
                <option value="specialist">Специалист (specialist)</option>
                <option value="care_admin">Админ CARE (care_admin)</option>
              </select>
            </div>
            <input
              type="text"
              className="field-input"
              value={bindCustomProfileId}
              onChange={(e) => setBindCustomProfileId(e.target.value)}
              placeholder="Или ID другого профиля (потребуется согласие владельца)"
            />
            <button
              type="submit"
              className="btn-secondary"
              style={{ minHeight: 44 }}
              disabled={bindBusy || !bindUser.trim() || bindPass.length < 8}
            >
              {bindBusy ? 'Создание…' : 'Создать и привязать'}
            </button>
          </form>
          {bindMsg && <p className="muted-text" style={{ color: 'var(--text-primary)', margin: 0 }}>{bindMsg}</p>}
          {bindErr && <p className="muted-text" role="alert" style={{ color: 'var(--danger)', margin: 0 }}>{bindErr}</p>}
        </section>
      )}
    </div>
  );
};
