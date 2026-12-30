import crypto from 'node:crypto';
import type { AccountRole, AuthStatus, CareStaffRole, ProfileMode } from '../shared/types';
import { createProfile, db, deleteServerSetting, getServerSetting, setServerSetting } from './db';
import { isProductionEnvironment } from './security/core';

const AUTH_USER_KEY = 'auth_username';
const AUTH_HASH_KEY = 'auth_password_hash';
const AUTH_LOCK_MINUTES_KEY = 'auth_auto_lock_minutes';

export const SINGLE_USER_DEMO_WARNING =
  'Однопользовательский локальный демо-режим: переключение профилей открыто без пароля. Для многопользовательских DEEP DUO и DEEP CARE включите авторизацию.';

// Dummy hash used to equalize scrypt latency when login username does not exist
const DUMMY_PASSWORD_HASH =
  '0123456789abcdef0123456789abcdef:' + '0'.repeat(128);

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function getSessionPublicId(tokenHash: string): string {
  return crypto.createHash('sha256').update(`dp_sess_pub:${tokenHash}`, 'utf8').digest('hex').slice(0, 16);
}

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

export function isExplicitDevMode(): boolean {
  if (isProductionEnvironment()) return false;
  return process.env.DEEP_PROFILE_DEV_MODE === '1';
}

export function isPublicRegistrationOpen(): boolean {
  // SEC-02: closed by default regardless of NODE_ENV; explicit opt-in required
  return (
    process.env.DEEP_PROFILE_ALLOW_PUBLIC_SIGNUP === 'true' ||
    process.env.REGISTRATION_OPEN === 'true'
  );
}

function hasBindConsentsTable(): boolean {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='profile_bind_consents'").get());
}

export function grantProfileBindConsent(
  actorToken: string | undefined,
  profileId: string,
  targetUsername: string,
  ttlHours = 24
): { id: string; profileId: string; targetUsername: string; expiresAt: string } {
  const st = validateAndTouchSession(actorToken);
  if (!st.authenticated || !st.accountId) {
    throw new AuthError(401, 'AUTH_REQUIRED', 'Требуется авторизация.');
  }
  const cleanPid = String(profileId || '').trim();
  const cleanTarget = String(targetUsername || '').trim().toLowerCase();
  if (!cleanPid || !cleanTarget) {
    throw new AuthError(400, 'INVALID_CONSENT', 'Укажите profileId и targetUsername.');
  }
  if (!(st.allowedProfileIds || []).includes(cleanPid)) {
    throw new AuthError(
      403,
      'PROFILE_OWNER_REQUIRED',
      'Выдать согласие на привязку может только владелец этого профиля.'
    );
  }
  if (!hasBindConsentsTable()) {
    throw new AuthError(500, 'CONSENT_TABLE_MISSING', 'Таблица согласий на привязку не инициализирована.');
  }
  const id = `pbc_${crypto.randomBytes(8).toString('hex')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + Math.max(1, Math.min(168, Math.round(ttlHours || 24))) * 3600_000).toISOString();
  db.prepare(`
    INSERT INTO profile_bind_consents (id, profile_id, granted_by_account_id, target_username, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, cleanPid, st.accountId, cleanTarget, expiresAt, now.toISOString());
  return { id, profileId: cleanPid, targetUsername: cleanTarget, expiresAt };
}

export interface ProfileBindConsentSummary {
  id: string;
  profileId: string;
  targetUsername: string;
  expiresAt: string;
  consumedAt: string | null;
  createdAt: string;
}

export function listProfileBindConsents(actorToken: string | undefined): ProfileBindConsentSummary[] {
  const st = validateAndTouchSession(actorToken);
  if (!st.authenticated || !st.accountId) {
    throw new AuthError(401, 'AUTH_REQUIRED', 'Требуется авторизация.');
  }
  if (!hasBindConsentsTable()) return [];
  const ownedIds = st.allowedProfileIds || [];
  if (ownedIds.length === 0) return [];
  const placeholders = ownedIds.map(() => '?').join(', ');
  const rows = db
    .prepare(
      `SELECT id, profile_id, target_username, expires_at, consumed_at, created_at
       FROM profile_bind_consents
       WHERE profile_id IN (${placeholders})
       ORDER BY created_at DESC`
    )
    .all(...ownedIds) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    profileId: String(r.profile_id),
    targetUsername: String(r.target_username),
    expiresAt: String(r.expires_at),
    consumedAt: r.consumed_at ? String(r.consumed_at) : null,
    createdAt: String(r.created_at),
  }));
}

export function revokeProfileBindConsent(actorToken: string | undefined, consentId: string): boolean {
  const st = validateAndTouchSession(actorToken);
  if (!st.authenticated || !st.accountId) {
    throw new AuthError(401, 'AUTH_REQUIRED', 'Требуется авторизация.');
  }
  if (!hasBindConsentsTable()) return false;
  const row = db
    .prepare('SELECT id, profile_id, consumed_at FROM profile_bind_consents WHERE id = ?')
    .get(consentId) as { id: string; profile_id: string; consumed_at: string | null } | undefined;
  if (!row) return false;
  if (!(st.allowedProfileIds || []).includes(String(row.profile_id))) {
    throw new AuthError(
      403,
      'PROFILE_OWNER_REQUIRED',
      'Отозвать согласие на привязку может только владелец этого профиля.'
    );
  }
  if (row.consumed_at) return false;
  const res = db.prepare('DELETE FROM profile_bind_consents WHERE id = ? AND consumed_at IS NULL').run(consentId);
  return Number(res.changes || 0) > 0;
}

function hashInviteCode(rawCode: string): string {
  return crypto.createHash('sha256').update(`dp_inv:${rawCode.trim()}`, 'utf8').digest('hex');
}

function hasInvitesTable(): boolean {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='auth_invites'").get());
}

function safeTokenEquals(provided: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export interface AuthInviteSummary {
  id: string;
  label: string;
  intendedRole: AccountRole;
  expiresAt: string;
  consumedAt: string | null;
  createdAt: string;
}

export function createAuthInvite(
  actorToken: string | undefined,
  opts?: { label?: string; ttlHours?: number }
): { invite: AuthInviteSummary; inviteCode: string } {
  const st = validateAndTouchSession(actorToken);
  if (!st.authenticated || st.accountRole !== 'owner') {
    throw new AuthError(403, 'OWNER_ONLY', 'Создавать приглашения может только владелец.');
  }
  if (!hasInvitesTable()) {
    throw new AuthError(500, 'INVITES_TABLE_MISSING', 'Таблица приглашений не инициализирована.');
  }
  const ttlHours = Math.max(1, Math.min(24 * 30, Math.round(opts?.ttlHours || 48)));
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlHours * 3600_000).toISOString();
  const id = `inv_${crypto.randomBytes(8).toString('hex')}`;
  const inviteCode = crypto.randomBytes(18).toString('base64url');
  const label = (opts?.label || '').trim().slice(0, 100);

  db.prepare(`
    INSERT INTO auth_invites (id, code_hash, created_by_account_id, label, intended_role, expires_at, created_at)
    VALUES (?, ?, ?, ?, 'member', ?, ?)
  `).run(id, hashInviteCode(inviteCode), st.accountId ?? null, label, expiresAt, now.toISOString());

  return {
    inviteCode,
    invite: {
      id,
      label,
      intendedRole: 'member',
      expiresAt,
      consumedAt: null,
      createdAt: now.toISOString(),
    },
  };
}

export function listAuthInvites(actorToken: string | undefined): AuthInviteSummary[] {
  const st = validateAndTouchSession(actorToken);
  if (!st.authenticated || st.accountRole !== 'owner') {
    throw new AuthError(403, 'OWNER_ONLY', 'Список приглашений доступен только владельцу.');
  }
  if (!hasInvitesTable()) return [];
  const rows = db.prepare('SELECT id, label, intended_role, expires_at, consumed_at, created_at FROM auth_invites ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    label: String(r.label || ''),
    intendedRole: 'member',
    expiresAt: String(r.expires_at),
    consumedAt: r.consumed_at ? String(r.consumed_at) : null,
    createdAt: String(r.created_at),
  }));
}

export function revokeAuthInvite(actorToken: string | undefined, inviteId: string): boolean {
  const st = validateAndTouchSession(actorToken);
  if (!st.authenticated || st.accountRole !== 'owner') {
    throw new AuthError(403, 'OWNER_ONLY', 'Отзывать приглашения может только владелец.');
  }
  if (!hasInvitesTable()) return false;
  const res = db.prepare('DELETE FROM auth_invites WHERE id = ? AND consumed_at IS NULL').run(inviteId);
  return Number(res.changes || 0) > 0;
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
    setupToken?: string;
    inviteCode?: string;
  }
): { token: string; status: AuthStatus } {
  const cleanUser = username.trim();
  if (!cleanUser || !password || password.length < 8) {
    throw new AuthError(400, 'INVALID_CREDENTIALS', 'Укажите логин и пароль длиной не менее 8 символов.');
  }

  const count = getAccountCount();
  const clampedLock = Math.max(5, Math.min(240, Math.round(autoLockMinutes || 30)));
  const now = new Date().toISOString();
  const acctId = `acct_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

  let accountRole: AccountRole = 'owner';
  let allowedProfileIds: string[] = [];
  let inviteHashToConsume: string | null = null;

  if (count === 0) {
    // SEC-02: require DEEP_PROFILE_SETUP_TOKEN on empty DB unless explicit dev mode is enabled
    const requiredSetupToken = process.env.DEEP_PROFILE_SETUP_TOKEN?.trim();
    if (requiredSetupToken) {
      const provided = String(opts?.setupToken || '').trim();
      if (!provided || !safeTokenEquals(provided, requiredSetupToken)) {
        throw new AuthError(
          403,
          'SETUP_TOKEN_REQUIRED',
          'Для первичной регистрации владельца требуется корректный одноразовый setup-токен.'
        );
      }
    } else if (!isExplicitDevMode()) {
      throw new AuthError(
        403,
        'SETUP_TOKEN_NOT_CONFIGURED',
        'Первичная регистрация владельца заблокирована: задайте DEEP_PROFILE_SETUP_TOKEN в окружении сервера (либо явный dev-режим DEEP_PROFILE_DEV_MODE=1).'
      );
    }
    if (findAccountByUsername(cleanUser)) {
      throw new AuthError(409, 'USERNAME_TAKEN', 'Пользователь с таким логином уже зарегистрирован.');
    }
    accountRole = 'owner';
    const existingNonMinors = (
      db
        .prepare("SELECT id FROM profiles WHERE NOT (mode = 'care' AND age_group != 'adult') ORDER BY created_at ASC")
        .all() as Array<{ id: string }>
    ).map((r) => r.id);
    if (opts?.bindProfileIds?.length) {
      const uniqueIds = Array.from(new Set(opts.bindProfileIds.map(String)));
      for (const pid of uniqueIds) {
        const exists = db.prepare('SELECT 1 FROM profiles WHERE id = ?').get(pid);
        if (!exists) {
          throw new AuthError(400, 'PROFILE_NOT_FOUND', `Профиль не найден: ${pid}`);
        }
      }
      allowedProfileIds = uniqueIds;
    } else {
      allowedProfileIds = existingNonMinors;
    }
    const passHash = hashPassword(password);
    db.exec('BEGIN IMMEDIATE');
    try {
      setServerSetting(AUTH_USER_KEY, cleanUser);
      setServerSetting(AUTH_HASH_KEY, passHash);
      setServerSetting(AUTH_LOCK_MINUTES_KEY, String(clampedLock));
      db.prepare(`
        INSERT INTO auth_accounts (id, username, password_hash, account_role, allowed_profile_ids_json, auto_lock_minutes, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(acctId, cleanUser, passHash, accountRole, JSON.stringify(allowedProfileIds), clampedLock, now);
      db.exec('COMMIT');
    } catch (txErr) {
      try {
        db.exec('ROLLBACK');
      } catch {}
      throw txErr;
    }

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

  const actor = opts?.actorToken ? validateAndTouchSession(opts.actorToken) : null;
  const desiredRole = opts?.accountRole || 'member';
  const isOwnerActor = Boolean(actor?.authenticated && actor.accountRole === 'owner');
  const isCareAdminActor = Boolean(actor?.authenticated && actor.accountRole === 'care_admin');
  const isAdminActor = isOwnerActor || isCareAdminActor;

  // SEC-02: check registration gate before revealing username collisions to unauthenticated callers
  if (!isAdminActor) {
    const rawInvite = String(opts?.inviteCode || '').trim();
    if (rawInvite) {
      if (!hasInvitesTable()) {
        throw new AuthError(403, 'INVALID_OR_EXPIRED_INVITE', 'Приглашение недействительно или истекло.');
      }
      const codeHash = hashInviteCode(rawInvite);
      const inv = db
        .prepare('SELECT id, expires_at, consumed_at FROM auth_invites WHERE code_hash = ?')
        .get(codeHash) as { id: string; expires_at: string; consumed_at: string | null } | undefined;
      if (!inv || inv.consumed_at || Date.parse(inv.expires_at) <= Date.now()) {
        throw new AuthError(403, 'INVALID_OR_EXPIRED_INVITE', 'Приглашение недействительно, уже использовано или истекло.');
      }
      inviteHashToConsume = codeHash;
    } else if (!isPublicRegistrationOpen()) {
      throw new AuthError(
        403,
        'REGISTRATION_CLOSED',
        'Публичная регистрация отключена. Используйте одноразовое приглашение от владельца.'
      );
    }
  }

  // SEC-01: role escalation protection
  if (desiredRole === 'owner' || desiredRole === 'care_admin') {
    if (!isOwnerActor) {
      throw new AuthError(
        403,
        'ROLE_PROVISION_FORBIDDEN',
        'Назначать роли owner и care_admin может только владелец (owner).'
      );
    }
  } else if (desiredRole !== 'member' && !isAdminActor) {
    throw new AuthError(
      403,
      'ROLE_PROVISION_FORBIDDEN',
      'Назначать роль specialist может только владелец или администратор CARE.'
    );
  }

  // SEC-01: only owner may bind existing profiles directly; care_admin / others CANNOT attach foreign profiles
  if (opts?.bindProfileIds && opts.bindProfileIds.length > 0 && !isOwnerActor) {
    throw new AuthError(
      403,
      'PROFILE_BIND_FORBIDDEN',
      'Привязка существующих профилей доступна только владельцу (owner) с согласия владельца профиля.'
    );
  }

  if (findAccountByUsername(cleanUser)) {
    throw new AuthError(409, 'USERNAME_TAKEN', 'Пользователь с таким логином уже зарегистрирован.');
  }

  const passHash = hashPassword(password);
  accountRole = desiredRole;

  const bindConsentIdsToConsume: string[] = [];

  if (isOwnerActor && opts?.bindProfileIds?.length) {
    const uniqueIds = Array.from(new Set(opts.bindProfileIds.map(String)));
    const targetKey = cleanUser.toLowerCase();
    for (const pid of uniqueIds) {
      const exists = db.prepare('SELECT 1 FROM profiles WHERE id = ?').get(pid);
      if (!exists) {
        throw new AuthError(400, 'PROFILE_NOT_FOUND', `Профиль не найден: ${pid}`);
      }
      // SEC-01: even owner cannot bind someone else's profile without explicit owner consent
      if (!(actor?.allowedProfileIds || []).includes(pid)) {
        if (!hasBindConsentsTable()) {
          throw new AuthError(
            403,
            'PROFILE_BIND_CONSENT_REQUIRED',
            'Нельзя привязать чужой профиль без явного согласия владельца этого профиля.'
          );
        }
        const consent = db
          .prepare(
            `SELECT id, expires_at, consumed_at FROM profile_bind_consents
             WHERE profile_id = ? AND target_username = ? AND consumed_at IS NULL AND expires_at > ?
             ORDER BY created_at DESC LIMIT 1`
          )
          .get(pid, targetKey, now) as { id: string } | undefined;
        if (!consent) {
          throw new AuthError(
            403,
            'PROFILE_BIND_CONSENT_REQUIRED',
            'Нельзя привязать чужой профиль без явного согласия владельца этого профиля.'
          );
        }
        bindConsentIdsToConsume.push(consent.id);
      }
    }
    allowedProfileIds = uniqueIds;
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

  // Atomic invite consumption (prevents race/replay)
  if (inviteHashToConsume) {
    const res = db
      .prepare('UPDATE auth_invites SET consumed_at = ?, consumed_by_account_id = ? WHERE code_hash = ? AND consumed_at IS NULL AND expires_at > ?')
      .run(now, acctId, inviteHashToConsume, now);
    if (Number(res.changes || 0) !== 1) {
      throw new AuthError(403, 'INVALID_OR_EXPIRED_INVITE', 'Приглашение недействительно, уже использовано или истекло.');
    }
  }

  // Atomic bind consent consumption
  for (const cid of bindConsentIdsToConsume) {
    const res = db
      .prepare('UPDATE profile_bind_consents SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL AND expires_at > ?')
      .run(now, cid, now);
    if (Number(res.changes || 0) !== 1) {
      throw new AuthError(
        403,
        'PROFILE_BIND_CONSENT_REQUIRED',
        'Согласие владельца профиля уже использовано или истекло.'
      );
    }
  }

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
  if (!storedUser || !storedHash || username.trim().toLowerCase() !== storedUser.toLowerCase()) {
    verifyPassword(password, DUMMY_PASSWORD_HASH);
    return null;
  }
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

export function createAuthSessionForAccount(acct: AuthAccountRow): { token: string; status: AuthStatus } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const now = Date.now();
  const expiresAt = new Date(now + acct.autoLockMinutes * 60 * 1000).toISOString();

  db.prepare(
    'INSERT INTO auth_sessions (token_hash, username, account_id, bound_role, last_activity_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(tokenHash, acct.username, acct.id, acct.accountRole, new Date(now).toISOString(), expiresAt);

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
    const setupConfigured = Boolean(process.env.DEEP_PROFILE_SETUP_TOKEN?.trim());
    return {
      hasAccount: false,
      accountCount: 0,
      authenticated: !prodMode,
      accountId: null,
      username: null,
      accountRole: null,
      allowedProfileIds: [],
      singleUserDemoMode: !prodMode,
      setupTokenRequired: setupConfigured || !isExplicitDevMode(),
      setupTokenConfigured: setupConfigured,
      securityWarning: prodMode
        ? 'Демо-режим отключён в production-среде. Зарегистрируйте учётную запись владельца.'
        : SINGLE_USER_DEMO_WARNING,
      autoLockMinutes: lockMinutes,
      expiresAt: null,
    };
  }

  if (!token) {
    return {
      hasAccount: true,
      accountCount: count,
      authenticated: false,
      accountId: null,
      // SEC-06: never leak account username to unauthenticated callers
      username: null,
      accountRole: null,
      allowedProfileIds: [],
      singleUserDemoMode: false,
      securityWarning: null,
      autoLockMinutes: lockMinutes,
      expiresAt: null,
    };
  }

  const tokenHash = hashSessionToken(token);
  const row = db
    .prepare('SELECT token_hash, username, account_id, bound_role, expires_at FROM auth_sessions WHERE token_hash = ?')
    .get(tokenHash) as
    | { token_hash: string; username: string; account_id: string | null; bound_role: string | null; expires_at: string }
    | undefined;

  if (!row || Date.parse(row.expires_at) <= Date.now()) {
    if (row) db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(tokenHash);
    return {
      hasAccount: true,
      accountCount: count,
      authenticated: false,
      accountId: null,
      // SEC-06: never leak account username on expired/invalid sessions
      username: null,
      accountRole: null,
      allowedProfileIds: [],
      singleUserDemoMode: false,
      securityWarning: null,
      autoLockMinutes: lockMinutes,
      expiresAt: null,
    };
  }

  const acct = row.account_id ? findAccountById(row.account_id) : findAccountByUsername(row.username);
  // Reject dangling sessions if backing account was removed
  if (row.account_id && row.account_id !== 'acct_legacy_owner' && !acct) {
    db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(tokenHash);
    return {
      hasAccount: true,
      accountCount: count,
      authenticated: false,
      accountId: null,
      username: null,
      accountRole: null,
      allowedProfileIds: [],
      singleUserDemoMode: false,
      securityWarning: null,
      autoLockMinutes: lockMinutes,
      expiresAt: null,
    };
  }

  const effLock = acct?.autoLockMinutes || lockMinutes;
  const nextExpiry = new Date(Date.now() + effLock * 60 * 1000).toISOString();
  db.prepare('UPDATE auth_sessions SET last_activity_at = ?, expires_at = ? WHERE token_hash = ?').run(
    new Date().toISOString(),
    nextExpiry,
    tokenHash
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
    db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(hashSessionToken(token));
  }
}

export interface SafeSessionSummary {
  sessionId: string;
  username: string;
  accountId: string | null;
  boundRole: string | null;
  lastActivityAt: string;
  expiresAt: string;
  current: boolean;
}

export function listActiveSessions(actorToken: string | undefined): SafeSessionSummary[] {
  const st = validateAndTouchSession(actorToken);
  if (!st.authenticated || !actorToken) {
    throw new AuthError(401, 'AUTH_REQUIRED', 'Требуется авторизация.');
  }
  const actorHash = hashSessionToken(actorToken);
  const nowIso = Date.now();
  const rows =
    st.accountRole === 'owner'
      ? (db.prepare('SELECT token_hash, username, account_id, bound_role, last_activity_at, expires_at FROM auth_sessions ORDER BY last_activity_at DESC').all() as Array<Record<string, unknown>>)
      : (db.prepare('SELECT token_hash, username, account_id, bound_role, last_activity_at, expires_at FROM auth_sessions WHERE account_id = ? ORDER BY last_activity_at DESC').all(st.accountId ?? null) as Array<Record<string, unknown>>);
  return rows
    .filter((r) => Date.parse(String(r.expires_at)) > nowIso)
    .map((r) => {
      const th = String(r.token_hash);
      return {
        sessionId: getSessionPublicId(th),
        username: String(r.username),
        accountId: r.account_id ? String(r.account_id) : null,
        boundRole: r.bound_role ? String(r.bound_role) : null,
        lastActivityAt: String(r.last_activity_at),
        expiresAt: String(r.expires_at),
        current: th === actorHash,
      };
    });
}

export function revokeSessionByPublicId(actorToken: string | undefined, sessionId: string): boolean {
  const st = validateAndTouchSession(actorToken);
  if (!st.authenticated) {
    throw new AuthError(401, 'AUTH_REQUIRED', 'Требуется авторизация.');
  }
  const rows =
    st.accountRole === 'owner'
      ? (db.prepare('SELECT token_hash FROM auth_sessions').all() as Array<{ token_hash: string }>)
      : (db.prepare('SELECT token_hash FROM auth_sessions WHERE account_id = ?').all(st.accountId ?? null) as Array<{ token_hash: string }>);
  const match = rows.find((r) => getSessionPublicId(r.token_hash) === sessionId);
  if (!match) return false;
  db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(match.token_hash);
  return true;
}

export function revokeAllSessionsForAccount(actorToken: string | undefined, keepCurrent = true): number {
  const st = validateAndTouchSession(actorToken);
  if (!st.authenticated || !actorToken || !st.accountId) {
    throw new AuthError(401, 'AUTH_REQUIRED', 'Требуется авторизация.');
  }
  if (keepCurrent) {
    const res = db
      .prepare('DELETE FROM auth_sessions WHERE account_id = ? AND token_hash != ?')
      .run(st.accountId, hashSessionToken(actorToken));
    return Number(res.changes || 0);
  }
  const res = db.prepare('DELETE FROM auth_sessions WHERE account_id = ?').run(st.accountId);
  return Number(res.changes || 0);
}

export function changeAccountPassword(
  actorToken: string | undefined,
  currentPassword: string,
  newPassword: string
): { token: string; status: AuthStatus; revokedOtherSessions: number } {
  const st = validateAndTouchSession(actorToken);
  if (!st.authenticated || !actorToken || !st.accountId) {
    throw new AuthError(401, 'AUTH_REQUIRED', 'Требуется авторизация.');
  }
  if (!newPassword || newPassword.length < 8) {
    throw new AuthError(400, 'WEAK_PASSWORD', 'Новый пароль должен быть не короче 8 символов.');
  }
  const acct = findAccountById(st.accountId);
  if (!acct || !verifyPassword(currentPassword, acct.passwordHash)) {
    throw new AuthError(401, 'BAD_CREDENTIALS', 'Текущий пароль неверен.');
  }
  const nextHash = hashPassword(newPassword);
  db.prepare('UPDATE auth_accounts SET password_hash = ? WHERE id = ?').run(nextHash, acct.id);
  if (getServerSetting(AUTH_USER_KEY)?.toLowerCase() === acct.username.toLowerCase()) {
    setServerSetting(AUTH_HASH_KEY, nextHash);
  }
  // Rotate caller token and revoke ALL prior sessions for this account
  const res = db.prepare('DELETE FROM auth_sessions WHERE account_id = ?').run(acct.id);
  const rotated = createAuthSessionForAccount({ ...acct, passwordHash: nextHash });
  return { ...rotated, revokedOtherSessions: Number(res.changes || 0) };
}

export function verifyAccountPasswordByToken(token: string | undefined, password: string): AuthStatus {
  const st = validateAndTouchSession(token);
  if (!st.authenticated || !st.accountId) {
    throw new AuthError(401, 'AUTH_REQUIRED', 'Требуется авторизация.');
  }
  const acct = findAccountById(st.accountId);
  if (!acct || !password || !verifyPassword(password, acct.passwordHash)) {
    throw new AuthError(401, 'BAD_CREDENTIALS', 'Неверный текущий пароль.');
  }
  return st;
}

export function assertCanDeleteAccount(accountId: string): void {
  const acct = findAccountById(accountId);
  if (!acct) return;
  if (acct.accountRole === 'owner') {
    const total = getAccountCount();
    const otherOwners = (
      db.prepare("SELECT COUNT(*) AS c FROM auth_accounts WHERE account_role = 'owner' AND id != ?").get(accountId) as { c: number }
    ).c;
    if (total > 1 && otherOwners === 0) {
      throw new AuthError(
        409,
        'CANNOT_DELETE_LAST_OWNER',
        'Нельзя удалить последнего владельца (owner), пока в системе есть другие участники. Сначала назначьте другого владельца.'
      );
    }
  }
}

export function deleteAccountInTx(accountId: string): void {
  assertCanDeleteAccount(accountId);
  const acct = findAccountById(accountId);
  if (!acct) return;
  db.prepare('DELETE FROM auth_sessions WHERE account_id = ?').run(accountId);
  if (hasInvitesTable()) {
    db.prepare('DELETE FROM auth_invites WHERE created_by_account_id = ?').run(accountId);
  }
  if (hasBindConsentsTable()) {
    db.prepare('DELETE FROM profile_bind_consents WHERE granted_by_account_id = ?').run(accountId);
  }
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='guide_state_sync'").get()) {
    db.prepare('DELETE FROM guide_state_sync WHERE owner_key = ?').run(`account:${accountId}`);
  }
  db.prepare('DELETE FROM auth_accounts WHERE id = ?').run(accountId);
  const legacyUser = getServerSetting(AUTH_USER_KEY);
  if (legacyUser && legacyUser.toLowerCase() === acct.username.toLowerCase()) {
    deleteServerSetting(AUTH_USER_KEY);
    deleteServerSetting(AUTH_HASH_KEY);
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
