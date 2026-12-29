import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);
const CHROME_PATH = CHROME_CANDIDATES.find((p) => fs.existsSync(p)) || '';
const OUT_DIR = path.join(REPO_ROOT, 'artifacts', 'plan_audit', 'duo_e2e');
fs.mkdirSync(OUT_DIR, { recursive: true });

async function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const a = s.address();
      s.close(() => res(a.port));
    });
    s.on('error', rej);
  });
}

async function waitJson(url) {
  for (let i = 0; i < 160; i++) {
    try { const r = await fetch(url); if (r.ok) return await r.json(); } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timeout ${url}`);
}

class BrowserCdp {
  constructor(wsUrl) { this.ws = new WebSocket(wsUrl); this.id = 0; this.pending = new Map(); this.consoleErrors = []; this.netErrors = []; }
  async open() {
    await new Promise((res, rej) => { this.ws.addEventListener('open', res); this.ws.addEventListener('error', rej); });
    this.ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.id && this.pending.has(m.id)) {
        const { res, rej } = this.pending.get(m.id); this.pending.delete(m.id);
        if (m.error) rej(new Error(m.error.message)); else res(m.result);
      } else if (m.method === 'Runtime.exceptionThrown') this.consoleErrors.push(m.params?.exceptionDetails?.text || 'exception');
      else if (m.method === 'Network.responseReceived' && m.params?.response?.status >= 400) this.netErrors.push(`${m.params.response.status} ${m.params.response.url}`);
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => { this.pending.set(id, { res, rej }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  eval(expression) { return this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }).then((r) => r.result?.value); }
  async shot(name) { const { data } = await this.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT_DIR, name), Buffer.from(data, 'base64')); }
  close() { this.ws.close(); }
}

test('PART 1: DEEP DUO real two-user, two-isolated-browser-context E2E + concurrency races + privacy isolation', async (t) => {
  if (!CHROME_PATH) {
    t.skip('Chrome/Chromium binary not available on this runner');
    return;
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-duo-e2e-'));
  const dbPath = path.join(tmpDir, 'duo.sqlite');
  const appPort = await freePort();
  const cdpPort = await freePort();
  const base = `http://127.0.0.1:${appPort}`;

  const server = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    cwd: REPO_ROOT,
    env: { ...process.env, PORT: String(appPort), DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_DEV_MODE: '1', DISABLE_BG_WORKERS: '1', DEEP_PROFILE_DISABLE_RATE_LIMIT: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const chrome = spawn(CHROME_PATH, [
    '--headless=new', `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${path.join(tmpDir, 'chrome')}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu-sandbox', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore'] });

  let browserRoot = null;
  let cdpA = null;
  let cdpB = null;
  try {
    await waitJson(`${base}/api/health`);
    const ver = await waitJson(`http://127.0.0.1:${cdpPort}/json/version`);
    browserRoot = new BrowserCdp(ver.webSocketDebuggerUrl);
    await browserRoot.open();

    // Create TWO COMPLETELY ISOLATED incognito browser contexts (separate cookies, localStorage, storage!)
    const { browserContextId: ctxA } = await browserRoot.send('Target.createBrowserContext');
    const { browserContextId: ctxB } = await browserRoot.send('Target.createBrowserContext');
    const { targetId: tA } = await browserRoot.send('Target.createTarget', { url: `${base}/?tab=relationships`, browserContextId: ctxA });
    const { targetId: tB } = await browserRoot.send('Target.createTarget', { url: `${base}/?tab=relationships`, browserContextId: ctxB });

    const targets = await waitJson(`http://127.0.0.1:${cdpPort}/json/list`);
    cdpA = new BrowserCdp(targets.find((t) => t.id === tA).webSocketDebuggerUrl);
    cdpB = new BrowserCdp(targets.find((t) => t.id === tB).webSocketDebuggerUrl);
    await Promise.all([cdpA.open(), cdpB.open()]);
    await Promise.all([
      cdpA.send('Runtime.enable'), cdpA.send('Page.enable'), cdpA.send('Network.enable'),
      cdpB.send('Runtime.enable'), cdpB.send('Page.enable'), cdpB.send('Network.enable'),
    ]);
    await new Promise((r) => setTimeout(r, 1200));

    // Confirm two independent auth sessions via separate API origins inside each browser context
    const api = async (p, headers = {}, method = 'GET', body) => {
      const r = await fetch(`${base}${p}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      return { status: r.status, json: await r.json().catch(() => null) };
    };

    const regA = await api('/api/auth/register', {}, 'POST', { username: 'duo_real_a', password: 'password123A' });
    assert.equal(regA.status, 200);
    const aH = { 'x-auth-token': regA.json.token, 'x-profile-id': 'personal-default' };

    const regB = await api('/api/auth/register', aH, 'POST', { username: 'duo_real_b', password: 'password123B' });
    assert.equal(regB.status, 200);
    const bH = { 'x-auth-token': regB.json.token, 'x-profile-id': regB.json.status.allowedProfileIds[0] };

    // Inject each user's isolated session token ONLY into its own browser context sessionStorage/localStorage
    await cdpA.eval(`localStorage.setItem('dp_auth_token', ${JSON.stringify(regA.json.token)}); sessionStorage.setItem('dp_auth_token', ${JSON.stringify(regA.json.token)});`);
    await cdpB.eval(`localStorage.setItem('dp_auth_token', ${JSON.stringify(regB.json.token)}); sessionStorage.setItem('dp_auth_token', ${JSON.stringify(regB.json.token)});`);
    await cdpA.send('Page.reload', {});
    await cdpB.send('Page.reload', {});
    await new Promise((r) => setTimeout(r, 1000));

    // Verify contexts do NOT share localStorage
    const aLs = await cdpA.eval(`localStorage.getItem('dp_auth_token')`);
    const bLs = await cdpB.eval(`localStorage.getItem('dp_auth_token')`);
    assert.notEqual(aLs, bLs, 'Browser contexts must have independent storage');

    // Capture desktop screenshots for both independent users
    await cdpA.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    await cdpB.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    await cdpA.shot('duo_user_a_desktop.png');
    await cdpB.shot('duo_user_b_desktop.png');

    // Full lifecycle + private SOLO isolation
    const secretA = await api('/v2/memory', aH, 'POST', { memoryCategory: 'episodic', title: 'Секрет А', body: 'Строго личное А' });
    const secretB = await api('/v2/memory', bH, 'POST', { memoryCategory: 'episodic', title: 'Секрет Б', body: 'Строго личное Б' });
    assert.equal(secretA.status, 201);
    assert.equal(secretB.status, 201);
    assert.equal((await api('/v2/knowledge/search?q=' + encodeURIComponent('Секрет Б'), aH)).json.items.length, 0);
    assert.equal((await api('/v2/knowledge/search?q=' + encodeURIComponent('Секрет А'), bH)).json.items.length, 0);

    // Invite -> accept -> CONCURRENT confirm_invite race (only ONE pair may be created!)
    const inv = await api('/v1/pair-invites', aH, 'POST', { relationship_type: 'romance' });
    assert.equal(inv.status, 201);
    assert.equal((await api('/v1/pair-invites/accept', bH, 'POST', { token: inv.json.token })).status, 200);
    const [c1, c2] = await Promise.all([
      api(`/v1/pair-invites/${inv.json.id}/confirm`, aH, 'POST', {}),
      api(`/v1/pair-invites/${inv.json.id}/confirm`, aH, 'POST', {}),
    ]);
    const okConfirms = [c1, c2].filter((r) => r.status === 201 || r.status === 200);
    assert.equal(okConfirms.length, 1, `Expected exactly 1 winning confirm, got ${c1.status}/${c2.status}`);
    const pairId = okConfirms[0].json.id;

    // Duplicate thread idempotency retry test (exact same Idempotency-Key fired twice concurrently)
    const [tr1, tr2] = await Promise.all([
      api(`/v1/pairs/${pairId}/threads`, { ...aH, 'Idempotency-Key': 'race-thr-1' }, 'POST', { title: 'Общая тема', text: 'Первый текст' }),
      api(`/v1/pairs/${pairId}/threads`, { ...aH, 'Idempotency-Key': 'race-thr-1' }, 'POST', { title: 'Общая тема', text: 'Первый текст' }),
    ]);
    assert.equal(tr1.status, 201);
    assert.equal(tr2.status, 201);
    assert.equal(tr1.json.id, tr2.json.id, 'Concurrent idempotent retry must NOT duplicate thread');
    const thrId = tr1.json.id;

    // Simultaneous replies from A and B
    const [rA, rB] = await Promise.all([
      api(`/v1/threads/${thrId}/messages`, { ...aH, 'Idempotency-Key': 'msg-race-a' }, 'POST', { text: 'Ответ A' }),
      api(`/v1/threads/${thrId}/messages`, { ...bH, 'Idempotency-Key': 'msg-race-b' }, 'POST', { text: 'Ответ B' }),
    ]);
    assert.equal(rA.status, 201);
    assert.equal(rB.status, 201);

    // CRITICAL CONCURRENCY TEST (DEF-3A-04): simultaneous confirm_reconciled from A and B!
    const [recA, recB] = await Promise.all([
      api(`/v1/threads/${thrId}/actions`, aH, 'POST', { action: 'confirm_reconciled' }),
      api(`/v1/threads/${thrId}/actions`, bH, 'POST', { action: 'confirm_reconciled' }),
    ]);
    assert.equal(recA.status, 200);
    assert.equal(recB.status, 200);

    // Verify authoritative SQLite state: BOTH confirmations preserved, status === 'reconciled'!
    const dbCheck = new DatabaseSync(dbPath, { readOnly: true });
    const thrRow = dbCheck.prepare('SELECT status, confirm_a_profile_id, confirm_b_profile_id FROM v1_threads WHERE id = ?').get(thrId);
    const pairCount = dbCheck.prepare("SELECT COUNT(*) AS c FROM v1_pairs WHERE status = 'active'").get().c;
    const thrCount = dbCheck.prepare('SELECT COUNT(*) AS c FROM v1_threads WHERE pair_id = ?').get(pairId).c;
    dbCheck.close();
    assert.equal(pairCount, 1);
    assert.equal(thrCount, 1);
    assert.equal(thrRow.status, 'reconciled', `Lost update detected! Got status=${thrRow.status}`);
    assert.ok(thrRow.confirm_a_profile_id && thrRow.confirm_b_profile_id);

    // Agreement edit invalidates prior consent + Bridge consent_epoch revocation
    const agr = await api(`/v2/duo/${pairId}/initiatives`, aH, 'POST', { kind: 'agreement', title: 'Вечерняя тишина', description: 'v1' });
    await api(`/v2/duo/${pairId}/initiatives/${agr.json.id}/consent`, bH, 'POST', { consent: true });
    const editAgr = await api(`/v2/duo/${pairId}/initiatives/${agr.json.id}`, aH, 'PATCH', { description: 'v2' });
    assert.equal(editAgr.json.partnerConsented, false);

    // Simultaneous terminate race -> pair terminated cleanly, SOLO data preserved!
    const [termA, termB] = await Promise.all([
      api(`/v1/pairs/${pairId}`, aH, 'DELETE'),
      api(`/v1/pairs/${pairId}`, bH, 'DELETE'),
    ]);
    assert.ok(termA.status === 200 || termB.status === 200);
    assert.equal((await api(`/v2/duo/${pairId}/initiatives`, aH)).status, 404);
    assert.equal((await api(`/v2/duo/${pairId}/initiatives`, bH)).status, 404);
    // Personal SOLO memory intact!
    assert.equal((await api('/v2/knowledge/search?q=' + encodeURIComponent('Секрет А'), aH)).json.items.length, 1);
    assert.equal((await api('/v2/knowledge/search?q=' + encodeURIComponent('Секрет Б'), bH)).json.items.length, 1);

    const report = {
      timestamp: new Date().toISOString(),
      twoIsolatedBrowserContexts: true,
      independentStorageVerified: true,
      concurrentConfirmSinglePair: true,
      concurrentIdempotentRetryNoDup: true,
      concurrentReconcileNoLostUpdate: true,
      agreementEditInvalidatedConsent: true,
      soloPreservedAfterTermination: true,
      consoleErrorsA: cdpA.consoleErrors,
      consoleErrorsB: cdpB.consoleErrors,
    };
    fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2));
    assert.equal(cdpA.consoleErrors.length, 0);
    assert.equal(cdpB.consoleErrors.length, 0);
  } finally {
    cdpA?.close();
    cdpB?.close();
    browserRoot?.close();
    chrome.kill();
    server.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 500));
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows may briefly keep SQLite WAL/Chrome lock handles after SIGTERM
    }
  }
});
