#!/usr/bin/env node
/**
 * Safe environment diagnostics tool for ANDROMEDA.
 * Prints ONLY status tags: configured | missing | invalid | unsafe | not_applicable.
 * NEVER prints secret values, lengths, hashes, or prefixes.
 */

const isHex64 = (v) => /^[0-9a-fA-F]{64}$/.test(v);
const isUrl = (v) => {
  try {
    const u = new URL(v);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password;
  } catch {
    return false;
  }
};
const isPort = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 65535;
};
const isBool = (v) => ['true', 'false', '1', '0'].includes(v.toLowerCase());
const isEmail = (v) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v.replace(/^.*<([^<>]+)>.*$/, '$1').trim());

const SPECS = [
  { name: 'PORT', group: 'core', validate: isPort },
  { name: 'HOST', group: 'core' },
  { name: 'NODE_ENV', group: 'core' },
  { name: 'DEEP_PROFILE_PUBLIC_URL', group: 'core', validate: isUrl },
  { name: 'DEEP_PROFILE_DB_PATH', group: 'storage' },
  { name: 'DEEP_PROFILE_ENCRYPTION_KEY', group: 'storage', validate: isHex64 },
  { name: 'DEEP_PROFILE_PREVIOUS_KEYS', group: 'storage', validate: (v) => v.split(',').every((k) => isHex64(k.trim())) },
  { name: 'DEEP_PROFILE_SETUP_TOKEN', group: 'auth', validate: (v) => v.length >= 16 },
  { name: 'GEMINI_API_KEY', group: 'ai', validate: (v) => v.length >= 12 },
  { name: 'OPENAI_API_KEY', group: 'ai', validate: (v) => v.length >= 12 },
  { name: 'AI_BASE_URL', group: 'ai', validate: isUrl },
  { name: 'AI_MODEL', group: 'ai' },
  { name: 'EMAIL_OTP_ENABLED', group: 'smtp', validate: isBool },
  { name: 'SMTP_HOST', group: 'smtp' },
  { name: 'SMTP_PORT', group: 'smtp', validate: isPort },
  { name: 'SMTP_SECURE', group: 'smtp', validate: isBool },
  { name: 'SMTP_STARTTLS', group: 'smtp', validate: isBool },
  { name: 'SMTP_REQUIRE_TLS', group: 'smtp', validate: isBool },
  { name: 'SMTP_USER', group: 'smtp' },
  { name: 'SMTP_PASS', group: 'smtp' },
  { name: 'SMTP_FROM', group: 'smtp', validate: isEmail },
  { name: 'SMTP_TIMEOUT_MS', group: 'smtp', validate: (v) => Number(v) >= 500 && Number(v) <= 60000 },
  { name: 'SMTP_ALLOW_INSECURE_LOCALHOST', group: 'smtp', validate: isBool, unsafeWhen: (v, isProd) => isProd && ['true', '1'].includes(v.toLowerCase()) },
  { name: 'TELEGRAM_BOT_TOKEN', group: 'telegram', validate: (v) => /^\d+:[A-Za-z0-9_-]{20,}$/.test(v) },
  { name: 'VAPID_PUBLIC_KEY', group: 'web_push', validate: (v) => v.length >= 40 },
  { name: 'VAPID_PRIVATE_KEY', group: 'web_push', validate: (v) => v.length >= 20 },
  { name: 'FCM_PROJECT_ID', group: 'fcm', validate: (v) => /^[a-z0-9-]+$/i.test(v) },
  { name: 'FCM_CLIENT_EMAIL', group: 'fcm', validate: isEmail },
  { name: 'FCM_PRIVATE_KEY', group: 'fcm', validate: (v) => v.includes('PRIVATE KEY') },
  { name: 'ANDROID_KEYSTORE_PATH', group: 'android_release' },
  { name: 'ANDROID_KEYSTORE_PASSWORD', group: 'android_release' },
  { name: 'ANDROID_KEY_ALIAS', group: 'android_release' },
  { name: 'ANDROID_KEY_PASSWORD', group: 'android_release' },
  { name: 'CARE_MINORS_ENABLED', group: 'safety', validate: isBool, unsafeWhen: (v) => ['true', '1'].includes(v.toLowerCase()) },
  { name: 'DEEP_PROFILE_DEV_MODE', group: 'safety', validate: isBool, unsafeWhen: (v, isProd) => isProd && ['true', '1'].includes(v.toLowerCase()) },
  { name: 'DEEP_PROFILE_ALLOW_NEW_DB', group: 'safety', validate: isBool, unsafeWhen: (v, isProd) => isProd && ['true', '1'].includes(v.toLowerCase()) },
  { name: 'DEEP_PROFILE_DISABLE_RATE_LIMIT', group: 'safety', validate: isBool, unsafeWhen: (v, isProd) => isProd && ['true', '1'].includes(v.toLowerCase()) },
];

export function inspectEnvConfig(env = process.env) {
  const isProd = env.DEEP_PROFILE_PRODUCTION === '1' || env.NODE_ENV === 'production';
  const smtpDisabled = env.EMAIL_OTP_ENABLED === 'false' || env.EMAIL_OTP_ENABLED === '0';
  const results = [];

  for (const spec of SPECS) {
    const raw = env[spec.name];
    const val = typeof raw === 'string' ? raw.trim() : '';
    let status = 'missing';
    if (val.length > 0) {
      if (spec.validate && !spec.validate(val)) {
        status = 'invalid';
      } else if (spec.unsafeWhen && spec.unsafeWhen(val, isProd)) {
        status = 'unsafe';
      } else if (spec.name === 'SMTP_REQUIRE_TLS' && isProd && ['false', '0'].includes(val.toLowerCase())) {
        status = 'unsafe';
      } else {
        status = 'configured';
      }
    } else if (spec.group === 'smtp' && spec.name !== 'EMAIL_OTP_ENABLED' && smtpDisabled) {
      status = 'not_applicable';
    }
    results.push({ name: spec.name, group: spec.group, status });
  }

  const invalidCount = results.filter((r) => r.status === 'invalid').length;
  const unsafeCount = results.filter((r) => r.status === 'unsafe').length;
  const prodFlagsUnsafe =
    isProd &&
    (env.DEEP_PROFILE_DEV_MODE === '1' || env.DEEP_PROFILE_ALLOW_NEW_DB === '1' || env.DEEP_PROFILE_DISABLE_RATE_LIMIT === '1');
  return {
    items: results,
    invalidCount,
    unsafeCount,
    prodFlagsUnsafe,
  };
}

const isCli = process.argv[1] && process.argv[1].endsWith('check_env_config.mjs');
if (isCli) {
  const report = inspectEnvConfig(process.env);
  for (const item of report.items) {
    console.log(`${item.group.padEnd(16)} ${item.name.padEnd(32)} ${item.status}`);
  }
  console.log(`prod_unsafe_flags ${report.prodFlagsUnsafe || report.unsafeCount > 0 ? 'unsafe' : 'configured'}`);
  if (process.argv.includes('--strict') && (report.invalidCount > 0 || report.unsafeCount > 0 || report.prodFlagsUnsafe)) {
    process.exit(1);
  }
}
