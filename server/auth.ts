import crypto from 'node:crypto';
import type { AccountRole, AuthStatus, CareStaffRole, ProfileMode } from '../shared/types';
import { createProfile, db, deleteServerSetting, getServerSetting, setServerSetting } from './db';
import { isProductionEnvironment } from './security/core';

const AUTH_USER_KEY = 'auth_username';
const AUTH_HASH_KEY = 'auth_password_hash';
const AUTH_LOCK_MINUTES_KEY = 'auth_auto_lock_minutes';

export const SINGLE_USER_DEMO_WARNING =
  'Однопользовательский локальный демо-режим: переключение профилей открыто без пароля. Для многопользовательских DEEP DUO и DEEP CARE включите авторизацию.';

export class AuthError extends Error {
  statusCode: number;
  code: string;
  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface AuthAccountRow {
  id: string;
  username: string;
  passwordHash: string;
  accountRole: AccountRole;
  allowedProfileIds: string[];
  autoLockMinutes: number;
  createdAt: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function hasAccountsTable(): boolean {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='auth_accounts'").get());
}

export function getAccountCount(): number {
  if (hasAccountsTable()) {
    const n = (db.prepare('SELECT COUNT(*) AS c FROM auth_accounts').get() as { c: number }).c;
    if (n > 0) return n;
  }
  return getServerSetting(AUTH_USER_KEY) && getServerSetting(AUTH_HASH_KEY) ? 1 : 0;
}

export function hasAuthAccount(): boolean {
  return getAccountCount() > 0;
}

export function getAutoLockMinutes(): number {
  const val = Number(getServerSetting(AUTH_LOCK_MINUTES_KEY) || 30);
  return Number.isFinite(val) && val >= 5 ? val : 30;
}

export function setAutoLockMinutes(minutes: number, accountId?: string | null): void {
  const clamped = Math.max(5, Math.min(240, Math.round(minutes)));
  setServerSetting(AUTH_LOCK_MINUTES_KEY, String(clamped));
  if (accountId && hasAccountsTable()) {
    db.prepare('UPDATE auth_accounts SET auto_lock_minutes = ? WHERE id = ?').run(clamped, accountId);
  }
}

function mapAccountRow(r: Record<string, unknown>): AuthAccountRow {
  let allowed: string[] = [];
  try {
    const parsed = JSON.parse(String(r.allowed_profile_ids_json || '[]'));
    if (Array.isArray(parsed)) allowed = parsed.map(String);
  } catch {
    allowed = [];
  }
  return {
    id: String(r.id),
    username: String(r.username),
    passwordHash: String(r.password_hash),
    accountRole: String(r.account_role || 'owner') as AccountRole,
    allowedProfileIds: allowed,
    autoLockMinutes: Number(r.auto_lock_minutes || getAutoLockMinutes()),
    createdAt: String(r.created_at),
  };
}

export function findAccountByUsername(username: string): AuthAccountRow | null {
  if (!hasAccountsTable()) return null;
  const row = db
    .prepare('SELECT * FROM auth_accounts WHERE LOWER(username) = LOWER(?)')
    .get(username.trim()) as Record<string, unknown> | undefined;
  return row ? mapAccountRow(row) : null;
}

export function findAccountById(id: string): AuthAccountRow | null {
  if (!hasAccountsTable()) return null;
  const row = db.prepare('SELECT * FROM auth_accounts WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? mapAccountRow(row) : null;
}

export function listAuthAccounts(): Array<Omit<AuthAccountRow, 'passwordHash'>> {
  if (!hasAccountsTable()) return [];
  const rows = db.prepare('SELECT * FROM auth_accounts ORDER BY created_at ASC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => {
    const { passwordHash: _ph, ...rest } = mapAccountRow(r);
    return rest;
  });
}

export function bindProfileToAccount(accountId: string, profileId: string): void {
  const acct = findAccountById(accountId);
  if (!acct) return;
  if (!acct.allowedProfileIds.includes(profileId)) {
    const next = [...acct.allowedProfileIds, profileId];
    db.prepare('UPDATE auth_accounts SET allowed_profile_ids_json = ? WHERE id = ?').run(JSON.stringify(next), accountId);
  }
}

export function registerAccount(
  username: string,
  password: string,
  autoLockMinutes = 30,
  opts?: {
    accountRole?: AccountRole;
    displayName?: string;
    profileMode?: ProfileMode;
    careRole?: CareStaffRole;
    bindProfileIds?: string[];
    actorToken?: string;
  }
): { token: string; status: AuthStatus } {
  const cleanUser = username.trim();
  if (findAccountByUsername(cleanUser)) {
    throw new AuthError(409, 'USERNAME_TAKEN', 'Пользователь с таким логином уже зарегистрирован.');
  }

  const count = getAccountCount();
  const clampedLock = Math.max(5, Math.min(240, Math.round(autoLockMinutes || 30)));
  const now = new Date().toISOString();
  const passHash = hashPassword(password);

  let accountRole: AccountRole = 'owner';
  let allowedProfileIds: string[] = [];

  if (count === 0) {
    accountRole = 'owner';
    const existingNonMinors = (
      db
        .prepare("SELECT id FROM profiles WHERE NOT (mode = 'care' AND age_group != 'adult') ORDER BY created_at ASC")
        .all() as Array<{ id: string }>
    ).map((r) => r.id);
    allowedProfileIds = opts?.bindProfileIds?.length ? opts.bindProfileIds : existingNonMinors;
    setServerSetting(AUTH_USER_KEY, cleanUser);
    setServerSetting(AUTH_HASH_KEY, passHash);
    setServerSetting(AUTH_LOCK_MINUTES_KEY, String(clampedLock));
  } else {
    const actor = opts?.actorToken ? validateAndTouchSession(opts.actorToken) : null;
    const desiredRole = opts?.accountRole || 'member';
    const isAdminActor = Boolean(actor?.authenticated && (actor.accountRole === 'owner' || actor.accountRole === 'care_admin'));
    if (desiredRole !== 'member' && !isAdminActor) {
      throw new AuthError(
        403,
        'ROLE_PROVISION_FORBIDDEN',
        'Назначать роли owner, specialist или care_admin может только администратор/владелец.'
      );
    }
    accountRole = desiredRole;
    if (isAdminActor && opts?.bindProfileIds?.length) {
      allowedProfileIds = opts.bindProfileIds;
    } else {
      const mode: ProfileMode = desiredRole === 'specialist' || desiredRole === 'care_admin' || opts?.profileMode === 'care' ? 'care' : 'personal';
      const careRole: CareStaffRole =
        desiredRole === 'specialist'
          ? 'specialist'
          : desiredRole === 'care_admin'
          ? 'coordinator'
          : opts?.careRole || 'ward';
      const created = createProfile({
        displayName: opts?.displayName?.trim() || cleanUser,
        mode,
        ageGroup: 'adult',
        careRole,
      });
      allowedProfileIds = [created.id];
    }
  }

  const acctId = `acct_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  db.prepare(`
    INSERT INTO auth_accounts (id, username, password_hash, account_role, allowed_profile_ids_json, auto_lock_minutes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(acctId, cleanUser, passHash, accountRole, JSON.stringify(allowedProfileIds), clampedLock, now);

  return createAuthSessionForAccount({
    id: acctId,
    username: cleanUser,
    passwordHash: passHash,
    accountRole,
    allowedProfileIds,
    autoLockMinutes: clampedLock,
    createdAt: now,
  });
}

export function loginAccount(username: string, password: string): { token: string; status: AuthStatus } | null {
  const acct = findAccountByUsername(username);
  if (acct) {
    if (!verifyPassword(password, acct.passwordHash)) return null;
    return createAuthSessionForAccount(acct);
  }

  // Fallback for un-migrated legacy single-owner config
  const storedUser = getServerSetting(AUTH_USER_KEY);
  const storedHash = getServerSetting(AUTH_HASH_KEY);
  if (!storedUser || !storedHash) return null;
  if (username.trim().toLowerCase() !== storedUser.toLowerCase()) return null;
  if (!verifyPassword(password, storedHash)) return null;
  return createAuthSessionForAccount({
    id: 'acct_legacy_owner',
    username: storedUser,
    passwordHash: storedHash,
    accountRole: 'owner',
    allowedProfileIds: (
      db.prepare("SELECT id FROM profiles WHERE NOT (mode = 'care' AND age_group != 'adult')").all() as Array<{ id: string }>
    ).map((p) => p.id),
    autoLockMinutes: getAutoLockMinutes(),
    createdAt: new Date().toISOString(),
  });
}

function createAuthSessionForAccount(acct: AuthAccountRow): { token: string; status: AuthStatus } {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const expiresAt = new Date(now + acct.autoLockMinutes * 60 * 1000).toISOString();

  db.prepare(
    'INSERT INTO auth_sessions (token, username, account_id, bound_role, last_activity_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(token, acct.username, acct.id, acct.accountRole, new Date(now).toISOString(), expiresAt);

  return {
    token,
    status: {
      hasAccount: true,
      accountCount: getAccountCount(),
      authenticated: true,
      accountId: acct.id,
      username: acct.username,
      accountRole: acct.accountRole,
      allowedProfileIds: acct.allowedProfileIds,
      singleUserDemoMode: false,
      securityWarning: null,
      autoLockMinutes: acct.autoLockMinutes,
      expiresAt,
    },
  };
}

export function validateAndTouchSession(token: string | undefined): AuthStatus {
  const count = getAccountCount();
  const lockMinutes = getAutoLockMinutes();

  if (count === 0) {
    const prodMode = isProductionEnvironment();
    return {
      hasAccount: false,
      accountCount: 0,
      authenticated: !prodMode,
      accountId: null,
      username: null,
      accountRole: null,
      allowedProfileIds: [],
      singleUserDemoMode: !prodMode,
      securityWarning: prodMode
        ? 'Демо-режим отключён в production-среде. Зарегистрируйте учётную запись владельца.'
        : SINGLE_USER_DEMO_WARNING,
      autoLockMinutes: lockMinutes,
      expiresAt: null,
    };
  }

  if (!token) {
    const firstAcct = listAuthAccounts()[0];
    return {
      hasAccount: true,
      accountCount: count,
      authenticated: false,
      accountId: null,
      username: count === 1 ? firstAcct?.username || getServerSetting(AUTH_USER_KEY) : null,
      accountRole: null,
      allowedProfileIds: [],
      singleUserDemoMode: false,
      securityWarning: null,
      autoLockMinutes: lockMinutes,
      expiresAt: null,
    };
  }

  const row = db
    .prepare('SELECT token, username, account_id, bound_role, expires_at FROM auth_sessions WHERE token = ?')
    .get(token) as
    | { token: string; username: string; account_id: string | null; bound_role: string | null; expires_at: string }
    | undefined;

  if (!row || Date.parse(row.expires_at) < Date.now()) {
    if (row) db.prepare('DELETE FROM auth_sessions WHERE token = ?').run(token);
    const firstAcct = listAuthAccounts()[0];
    return {
      hasAccount: true,
      accountCount: count,
      authenticated: false,
      accountId: null,
      username: count === 1 ? firstAcct?.username || getServerSetting(AUTH_USER_KEY) : null,
      accountRole: null,
      allowedProfileIds: [],
      singleUserDemoMode: false,
      securityWarning: null,
      autoLockMinutes: lockMinutes,
      expiresAt: null,
    };
  }

  const acct = row.account_id ? findAccountById(row.account_id) : findAccountByUsername(row.username);
  const effLock = acct?.autoLockMinutes || lockMinutes;
  const nextExpiry = new Date(Date.now() + effLock * 60 * 1000).toISOString();
  db.prepare('UPDATE auth_sessions SET last_activity_at = ?, expires_at = ? WHERE token = ?').run(
    new Date().toISOString(),
    nextExpiry,
    token
  );

  return {
    hasAccount: true,
    accountCount: count,
    authenticated: true,
    accountId: acct?.id || row.account_id || null,
    username: acct?.username || row.username,
    accountRole: (acct?.accountRole || row.bound_role || 'owner') as AccountRole,
    allowedProfileIds: acct?.allowedProfileIds || [],
    singleUserDemoMode: false,
    securityWarning: null,
    autoLockMinutes: effLock,
    expiresAt: nextExpiry,
  };
}

export function logoutSession(token: string | undefined): void {
  if (token) {
    db.prepare('DELETE FROM auth_sessions WHERE token = ?').run(token);
  }
}

export function disableAuthAccount(token: string | undefined): void {
  const count = getAccountCount();
  if (count > 1) {
    throw new AuthError(
      409,
      'MULTI_USER_AUTH_REQUIRED',
      'Невозможно отключить пароль, пока в системе больше одного участника.'
    );
  }
  if (count > 0) {
    const st = validateAndTouchSession(token);
    if (!st.authenticated) {
      throw new AuthError(401, 'AUTH_REQUIRED', 'Требуется подтверждение текущей сессии.');
    }
    if (st.accountRole !== 'owner') {
      throw new AuthError(403, 'OWNER_ONLY', 'Отключить пароль может только владелец.');
    }
  }
  deleteServerSetting(AUTH_USER_KEY);
  deleteServerSetting(AUTH_HASH_KEY);
  if (hasAccountsTable()) {
    db.prepare('DELETE FROM auth_accounts').run();
  }
  db.prepare('DELETE FROM auth_sessions').run();
}
