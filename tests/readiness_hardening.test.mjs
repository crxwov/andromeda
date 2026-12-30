import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => res(p));
    });
    s.on('error', rej);
  });
}

async function waitHealth(url) {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return r.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server failed to start: ' + url);
}

test('Deterministic /api/health schemaVersion resolves guide_state_v1 even with same-millisecond migrations', async () => {
  const aiClientSrc = fs.readFileSync(path.join(ROOT, 'server/aiClient.ts'), 'utf8');
  assert.match(aiClientSrc, /ORDER BY applied_at DESC, rowid DESC LIMIT 1/);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-schema-det-'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const srv = spawn(process.execPath, [path.join(ROOT, 'node_modules/tsx/dist/cli.mjs'), path.join(ROOT, 'server/index.ts')], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      DEEP_PROFILE_DB_PATH: path.join(tmpDir, 'det.sqlite'),
      DEEP_PROFILE_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
      DEEP_PROFILE_ALLOW_NEW_DB: '1',
      DEEP_PROFILE_PRODUCTION: '1',
      DEEP_PROFILE_DEV_MODE: '0',
      DEEP_PROFILE_SETUP_TOKEN: 'st_' + crypto.randomBytes(8).toString('hex'),
      CARE_MINORS_ENABLED: 'false',
      DISABLE_BG_WORKERS: '1',
    },
    stdio: 'pipe',
  });

  try {
    const health = await waitHealth(`${base}/api/health`);
    assert.equal(health.schemaVersion, 'guide_state_v1');
    assert.equal(health.singleUserDemoMode, false);
    assert.equal(health.minorsCareEnabled, false);
    assert.equal(health.encryptionEnabled, true);
  } finally {
    srv.kill();
    await new Promise((r) => setTimeout(r, 300));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Graceful shutdown cleans up reminder scheduler, Telegram polling, background workers, and SQLite handle', () => {
  const pushSrc = fs.readFileSync(path.join(ROOT, 'server/pushService.ts'), 'utf8');
  assert.match(pushSrc, /export function stopReminderScheduler/);
  assert.match(pushSrc, /clearInterval\(schedulerTimer\)/);

  const indexSrc = fs.readFileSync(path.join(ROOT, 'server/index.ts'), 'utf8');
  assert.match(indexSrc, /stopReminderScheduler\(\)/);
  assert.match(indexSrc, /stopTelegramBotPolling\(\)/);
  assert.match(indexSrc, /stopBackgroundWorkers\(\)/);
  assert.match(indexSrc, /db\.close\(\)/);
});

test('Client API helper enforces AbortController timeouts and preserves custom signal handling', () => {
  const apiSrc = fs.readFileSync(path.join(ROOT, 'src/utils/api.ts'), 'utf8');
  assert.match(apiSrc, /DEFAULT_API_TIMEOUT_MS\s*=\s*30_000/);
  assert.match(apiSrc, /DOWNLOAD_API_TIMEOUT_MS\s*=\s*60_000/);
  assert.match(apiSrc, /new AbortController\(\)/);
  assert.match(apiSrc, /'TIMEOUT'/);
  assert.match(apiSrc, /clearTimeout\(timeoutId\)/);
});

test('EcosystemHubView uses ANDROMEDA 2.0 branding and compact mobile heading line-height', () => {
  const ecoSrc = fs.readFileSync(path.join(ROOT, 'src/components/ecosystem/EcosystemHubView.tsx'), 'utf8');
  assert.match(ecoSrc, /ANDROMEDA 2\.0/);
  assert.ok(!ecoSrc.includes('DEEP PROFILE 2.0 · PERSONAL INTELLIGENCE ECOSYSTEM'));

  const cssSrc = fs.readFileSync(path.join(ROOT, 'src/styles/global.css'), 'utf8');
  assert.match(cssSrc, /\.page-container h1,\s*\.page-container h2\s*\{\s*line-height:\s*1\.22;/);
});
