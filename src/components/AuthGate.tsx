import React, { useState } from 'react';
import type { AuthStatus } from '../../shared/types';
import { apiRequest, setApiAuthToken } from '../utils/api';
import { AndromedaShader } from './AndromedaShader';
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
      setError(err instanceof Error ? err.message : 'неверный логин или пароль');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-gate-shell cosmos-auth-shell">
      <AndromedaShader className="auth-shader-bg" />
      <section className="surface-card auth-gate-card cosmos-auth-card animate-enter" aria-labelledby="auth-gate-title">
        <div className="auth-brand-row">
          <BrandMark size={16} />
          <span className="brand-wordmark">андромеда</span>
        </div>

        <h1 id="auth-gate-title" className="section-display-title auth-gate-title">
          доступ закрыт
        </h1>
        <p className="muted-text">
          сессия заблокирована. автоблокировка через {authStatus.autoLockMinutes} мин неактивности
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="auth-form">
          <div className="field-group">
            <label className="field-label" htmlFor="auth-username">имя пользователя</label>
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
            <label className="field-label" htmlFor="auth-password">пароль</label>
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

          {error && <p className="auth-error">{error}</p>}

          <button type="submit" className="btn-orbital-primary auth-submit" disabled={busy || !username.trim() || !password}>
            {busy ? 'проверка...' : 'войти'}
          </button>
        </form>
      </section>
    </main>
  );
};
