import React, { useState } from 'react';
import type { AuthStatus } from '../../shared/types';
import { apiRequest, setApiAuthToken } from '../utils/api';
import { AndromedaShader } from './AndromedaShader';
import { BrandMark } from './Icons';

interface AuthGateProps {
  authStatus: AuthStatus;
  onAuthenticated: (nextStatus: AuthStatus) => void;
  onOpenHelp?: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({ authStatus, onAuthenticated, onOpenHelp }) => {
  const isInitialSetup = !authStatus.hasAccount;
  const setupNeedsToken = authStatus.setupTokenRequired !== false;
  const [mode, setMode] = useState<'login' | 'invite'>('login');
  const [username, setUsername] = useState(authStatus.username || '');
  const [inviteUsername, setInviteUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeUsername = isInitialSetup ? inviteUsername : mode === 'login' ? username : inviteUsername;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUsername.trim() || !password) return;
    if (isInitialSetup) {
      if (password.length < 8) {
        setError('пароль должен быть не короче 8 символов');
        return;
      }
      if (setupNeedsToken && !setupToken.trim()) {
        setError('укажите одноразовый setup-токен с сервера');
        return;
      }
    } else if (mode === 'invite' && (!inviteCode.trim() || password.length < 8)) {
      setError('укажите код приглашения и пароль от 8 символов');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = isInitialSetup
        ? await apiRequest<{ token: string; status: AuthStatus }>('/api/auth/register', {
            method: 'POST',
            body: JSON.stringify({
              username: activeUsername.trim(),
              password,
              setupToken: setupToken.trim() || undefined,
            }),
          })
        : mode === 'login'
        ? await apiRequest<{ token: string; status: AuthStatus }>('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ username: activeUsername.trim(), password }),
          })
        : await apiRequest<{ token: string; status: AuthStatus }>('/api/auth/register', {
            method: 'POST',
            body: JSON.stringify({
              username: activeUsername.trim(),
              password,
              displayName: displayName.trim() || undefined,
              inviteCode: inviteCode.trim(),
            }),
          });
      setApiAuthToken(res.token);
      setPassword('');
      setInviteCode('');
      setSetupToken('');
      onAuthenticated(res.status);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isInitialSetup
          ? 'не удалось создать владельца'
          : mode === 'login'
          ? 'неверный логин или пароль'
          : 'не удалось зарегистрироваться по приглашению'
      );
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

        <h1
          id="auth-gate-title"
          className="section-display-title auth-gate-title"
          style={isInitialSetup || mode === 'invite' ? { fontSize: 'clamp(1.2rem, 5.6vw, 1.75rem)', wordBreak: 'normal', overflowWrap: 'normal' } : undefined}
        >
          {isInitialSetup ? 'первый запуск' : mode === 'login' ? 'доступ закрыт' : 'вход по коду'}
        </h1>
        <p className="muted-text">
          {isInitialSetup
            ? setupNeedsToken
              ? 'создайте первого владельца с одноразовым setup-токеном из настроек сервера'
              : 'создайте учётную запись владельца (явный dev-режим)'
            : mode === 'login'
            ? `сессия заблокирована. автоблокировка через ${authStatus.autoLockMinutes} мин неактивности`
            : 'введите одноразовый код приглашения от владельца, чтобы создать личный аккаунт'}
        </p>

        {isInitialSetup && setupNeedsToken && authStatus.setupTokenConfigured === false && (
          <p className="auth-error" role="alert">
            На сервере не задан DEEP_PROFILE_SETUP_TOKEN. Задайте его в окружении и перезапустите сервер.
          </p>
        )}

        {!isInitialSetup && (
          <div
            role="tablist"
            aria-label="Режим входа"
            style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={mode === 'login' ? 'btn-orbital-primary' : 'btn-secondary'}
              style={{ minHeight: 44 }}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
            >
              Вход
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'invite'}
              className={mode === 'invite' ? 'btn-orbital-primary' : 'btn-secondary'}
              style={{ minHeight: 44, whiteSpace: 'nowrap', paddingInline: 10 }}
              onClick={() => {
                setMode('invite');
                setError(null);
              }}
            >
              По коду
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="auth-form">
          {isInitialSetup && setupNeedsToken && (
            <div className="field-group">
              <label className="field-label" htmlFor="auth-setup-token">setup-токен сервера</label>
              <input
                id="auth-setup-token"
                type="password"
                className="field-input"
                value={setupToken}
                onChange={(e) => setSetupToken(e.target.value)}
                autoComplete="off"
                placeholder="Одноразовый код запуска"
                required
              />
            </div>
          )}

          {!isInitialSetup && mode === 'invite' && (
            <div className="field-group">
              <label className="field-label" htmlFor="auth-invite-code">код приглашения</label>
              <input
                id="auth-invite-code"
                type="text"
                className="field-input"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                autoComplete="one-time-code"
                placeholder="Вставьте одноразовый код"
                required
              />
            </div>
          )}

          <div className="field-group">
            <label className="field-label" htmlFor="auth-username">имя пользователя</label>
            <input
              id="auth-username"
              type="text"
              className="field-input"
              value={activeUsername}
              onChange={(e) =>
                !isInitialSetup && mode === 'login' ? setUsername(e.target.value) : setInviteUsername(e.target.value)
              }
              autoComplete="username"
              placeholder={isInitialSetup ? 'Придумайте логин владельца' : mode === 'invite' ? 'Придумайте логин' : undefined}
              required
            />
          </div>

          {!isInitialSetup && mode === 'invite' && (
            <div className="field-group">
              <label className="field-label" htmlFor="auth-display-name">имя профиля (необязательно)</label>
              <input
                id="auth-display-name"
                type="text"
                className="field-input"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Как тебя называть"
              />
            </div>
          )}

          <div className="field-group">
            <label className="field-label" htmlFor="auth-password">
              {!isInitialSetup && mode === 'login' ? 'пароль' : 'пароль (от 8 символов)'}
            </label>
            <input
              id="auth-password"
              type="password"
              className="field-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={!isInitialSetup && mode === 'login' ? 'current-password' : 'new-password'}
              minLength={isInitialSetup || mode === 'invite' ? 8 : undefined}
              required
              autoFocus={!isInitialSetup && mode === 'login'}
            />
          </div>

          {error && <p className="auth-error" role="alert">{error}</p>}

          <button
            type="submit"
            className="btn-orbital-primary auth-submit"
            style={{ minHeight: 44 }}
            disabled={
              busy ||
              !activeUsername.trim() ||
              !password ||
              (isInitialSetup && setupNeedsToken && !setupToken.trim()) ||
              (!isInitialSetup && mode === 'invite' && !inviteCode.trim())
            }
          >
            {busy ? 'проверка...' : isInitialSetup ? 'создать владельца' : mode === 'login' ? 'войти' : 'создать аккаунт'}
          </button>

          {onOpenHelp && (
            <button
              type="button"
              className="btn-secondary"
              style={{ marginTop: 10, width: '100%', minHeight: 44 }}
              onClick={onOpenHelp}
              aria-label="Экстренная помощь и горячие линии"
            >
              Экстренная помощь
            </button>
          )}
        </form>
      </section>
    </main>
  );
};
