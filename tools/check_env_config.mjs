#!/usr/bin/env node
/**
 * Safe environment diagnostics tool for ANDROMEDA.
 * Prints ONLY status tags: configured | missing | invalid.
 * NEVER prints secret values, lengths, hashes, or prefixes.
 */

const isHex64 = (v) => /^[0-9a-fA-F]{64}$/.test(v);
const isUrl = (v) => {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:';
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
  { name: 'PORT', group: 'core', required: false, validate: isPort },
  { name: 'HOST', group: 'core', required: false },
  { name: 'NODE_ENV', group: 'core', required: false },
  { name: 'DEEP_PROFILE_PUBLIC_URL', group: 'core', required: false, validate: isUrl },
  { name: 'DEEP_PROFILE_DB_PATH', group: 'storage', required: false },
  { name: 'DEEP_PROFILE_ENCRYPTION_KEY', group: 'storage', required: false, validate: isHex64 },
  { name: 'DEEP_PROFILE_PREVIOUS_KEYS', group: 'storage', required: false, validate: (v) => v.split(',').every((k) => isHex64(k.trim())) },
  { name: 'DEEP_PROFILE_SETUP_TOKEN', group: 'auth', required: false, validate: (v) => v.length >= 16 },
  { name: 'GEMINI_API_KEY', group: 'ai', required: false, validate: (v) => v.length >= 12 },
  { name: 'OPENAI_API_KEY', group: 'ai', required: false, validate: (v) => v.length >= 12 },
  { name: 'AI_BASE_URL', group: 'ai', required: false, validate: isUrl },
  { name: 'AI_MODEL', group: 'ai', required: false },
  { name: 'EMAIL_OTP_ENABLED', group: 'smtp', required: false, validate: isBool },
  { name: 'SMTP_HOST', group: 'smtp', required: false },
  { name: 'SMTP_PORT', group: 'smtp', required: false, validate: isPort },
  { name: 'SMTP_SECURE', group: 'smtp', required: false, validate: isBool },
  { name: 'SMTP_STARTTLS', group: 'smtp', required: false, validate: isBool },
  { name: 'SMTP_REQUIRE_TLS', group: 'smtp', required: false, validate: isBool },
  { name: 'SMTP_USER', group: 'smtp', required: false },
  { name: 'SMTP_PASS', group: 'smtp', required: false },
  { name: 'SMTP_FROM', group: 'smtp', required: false, validate: isEmail },
  { name: 'SMTP_TIMEOUT_MS', group: 'smtp', required: false, validate: (v) => Number(v) >= 500 && Number(v) <= 60000 },
  { name: 'TELEGRAM_BOT_TOKEN', group: 'telegram', required: false, validate: (v) => /^\d+:[A-Za-z0-9_-]{20,}$/.test(v) },
  { name: 'VAPID_PUBLIC_KEY', group: 'web_push', required: false, validate: (v) => v.length >= 40 },
  { name: 'VAPID_PRIVATE_KEY', group: 'web_push', required: false, validate: (v) => v.length >= 20 },
  { name: 'FCM_PROJECT_ID', group: 'fcm', required: false, validate: (v) => /^[a-z0-9-]+$/i.test(v) },
  { name: 'FCM_CLIENT_EMAIL', group: 'fcm', required: false, validate: isEmail },
  { name: 'FCM_PRIVATE_KEY', group: 'fcm', required: false, validate: (v) => v.includes('PRIVATE KEY') },
  { name: 'ANDROID_KEYSTORE_PATH', group: 'android_release', required: false },
  { name: 'ANDROID_KEYSTORE_PASSWORD', group: 'android_release', required: false },
  { name: 'ANDROID_KEY_ALIAS', group: 'android_release', required: false },
  { name: 'ANDROID_KEY_PASSWORD', group: 'android_release', required: false },
  { name: 'CARE_MINORS_ENABLED', group: 'safety', required: false, validate: isBool },
];

export function inspectEnvConfig(env = process.env) {
  const results = [];
  for (const spec of SPECS) {
    const raw = env[spec.name];
    const val = typeof raw === 'string' ? raw.trim() : '';
    let status = 'missing';
    if (val.length > 0) {
      status = spec.validate ? (spec.validate(val) ? 'configured' : 'invalid') : 'configured';
    }
    results.push({ name: spec.name, group: spec.group, status });
  }
  const prodFlagsUnsafe =
    (env.DEEP_PROFILE_PRODUCTION === '1' || env.NODE_ENV === 'production') &&
    (env.DEEP_PROFILE_DEV_MODE === '1' || env.DEEP_PROFILE_ALLOW_NEW_DB === '1' || env.DEEP_PROFILE_DISABLE_RATE_LIMIT === '1');
  return {
    items: results,
    invalidCount: results.filter((r) => r.status === 'invalid').length,
    prodFlagsUnsafe,
  };
}

const isCli = process.argv[1] && process.argv[1].endsWith('check_env_config.mjs');
if (isCli) {
  const report = inspectEnvConfig(process.env);
  for (const item of report.items) {
    console.log(`${item.group.padEnd(16)} ${item.name.padEnd(30)} ${item.status}`);
  }
  console.log(`prod_unsafe_flags ${report.prodFlagsUnsafe ? 'invalid' : 'configured'}`);
  if (process.argv.includes('--strict') && (report.invalidCount > 0 || report.prodFlagsUnsafe)) {
    process.exit(1);
  }
}
