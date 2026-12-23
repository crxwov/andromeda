import React, { useState } from 'react';
import type { AuthStatus } from '../../shared/types';
import { apiRequest, setApiAuthToken } from '../utils/api';
import { BrandMark } from './Icons';

interface AuthGateProps {
  authStatus: AuthStatus;
  onAuthenticated: (nextStatus: AuthStatus) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({ authStatus, onAuthenticated }) => {
  const [username, setUsername] = useState(authStatus.username || '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ token: string; status: AuthStatus }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      setApiAuthToken(res.token);
      setPassword('');
      onAuthenticated(res.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Неверный логин или пароль.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page-shell" style={{ maxWidth: 480, marginInline: 'auto', paddingTop: '4rem' }}>
      <section className="surface-card animate-enter" aria-labelledby="auth-gate-title">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1rem' }}>
          <BrandMark size={24} />
          <span className="brand-wordmark">DEEP PROFILE</span>
        </div>

        <h1 id="auth-gate-title" className="question-title" style={{ fontSize: '1.5rem' }}>
          Доступ защищён паролем
        </h1>
        <p className="muted-text" style={{ marginTop: '0.5rem' }}>
          Сессия заблокирована для защиты личных записей (автоблокировка через {authStatus.autoLockMinutes} мин неактивности).
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} style={{ marginTop: '1.25rem', display: 'grid', gap: '0.9rem' }}>
          <div className="field-group">
            <label className="field-label" htmlFor="auth-username">Имя пользователя</label>
            <input
              id="auth-username"
              type="text"
              className="field-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="auth-password">Пароль доступа</label>
            <input
              id="auth-password"
              type="password"
              className="field-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              autoFocus
            />
          </div>

          {error && (
            <p className="error-message" style={{ color: 'var(--danger)' }}>
              {error}
            </p>
          )}

          <button type="submit" className="btn-primary" disabled={busy || !username.trim() || !password}>
            {busy ? 'Проверка...' : 'Разблокировать пространство'}
          </button>
        </form>
      </section>
    </main>
  );
};
