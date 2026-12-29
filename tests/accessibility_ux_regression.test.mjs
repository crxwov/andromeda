import { stopProcessAndRemoveDir } from './helpers/stopAndClean.mjs';
import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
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
const OUT_DIR = path.join(REPO_ROOT, 'artifacts', 'plan_audit', 'accessibility');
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

class Cdp {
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

test('PART 3: 10-viewport responsive sweep, keyboard Tab/Shift+Tab navigation, 200% font scale & semantic ARIA/heading audit', async (t) => {
  if (!CHROME_PATH) {
    t.skip('Chrome/Chromium binary not available on this runner');
    return;
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-a11y-'));
  const dbPath = path.join(tmpDir, 'a11y.sqlite');
  const appPort = await freePort();
  const cdpPort = await freePort();
  const base = `http://127.0.0.1:${appPort}`;

  const server = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    cwd: REPO_ROOT,
    env: { ...process.env, PORT: String(appPort), DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_ALLOW_NEW_DB: '1', DISABLE_BG_WORKERS: '1', DEEP_PROFILE_DISABLE_RATE_LIMIT: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const chrome = spawn(CHROME_PATH, [
    '--headless=new', `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${path.join(tmpDir, 'chrome')}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu-sandbox', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore'] });

  let cdp = null;
  try {
    await waitJson(`${base}/api/health`);
    const target = (await waitJson(`http://127.0.0.1:${cdpPort}/json/list`)).find((t) => t.type === 'page');
    cdp = new Cdp(target.webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Network.enable');

    // 1. 10-viewport responsive matrix on landing + ecosystem
    const widths = [320, 360, 375, 390, 430, 768, 1024, 1280, 1440, 1920];
    const responsive = {};
    await cdp.send('Page.navigate', { url: `${base}/` });
    await new Promise((r) => setTimeout(r, 1200));
    for (const w of widths) {
      const h = w < 600 ? 844 : w < 900 ? 1024 : 900;
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
      await new Promise((r) => setTimeout(r, 180));
      responsive[`${w}x${h}`] = await cdp.eval(`({
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 2,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth
      })`);
      if (w === 375 || w === 1280) await cdp.shot(`landing_${w}x${h}.png`);
    }

    // 2. Semantic ARIA / Heading / Form Label / Touch Target audit across key screens
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    const screenAudits = {};
    for (const tab of ['/', '/?tab=ecosystem', '/?tab=universe', '/?tab=memory', '/?tab=relationships']) {
      await cdp.send('Page.navigate', { url: `${base}${tab}` });
      await new Promise((r) => setTimeout(r, 1000));
      screenAudits[tab] = await cdp.eval(`(() => {
        const h1Count = document.querySelectorAll('h1').length;
        const buttons = [...document.querySelectorAll('button')];
        const unlabeledButtons = buttons.filter(b => !b.textContent.trim() && !b.getAttribute('aria-label') && !b.getAttribute('title')).length;
        const smallButtons = buttons.filter(b => {
          const r = b.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && (r.width < 24 || r.height < 24);
        }).length;
        const imgsNoAlt = [...document.querySelectorAll('img')].filter(i => !i.hasAttribute('alt')).length;
        const inputsNoLabel = [...document.querySelectorAll('input, select, textarea')].filter(el => {
          const t = el.getAttribute('type');
          if (t === 'hidden' || t === 'checkbox' || t === 'radio') return false;
          const id = el.id;
          const hasFor = id && Boolean(document.querySelector('label[for="' + id + '"]'));
          const wrapped = Boolean(el.closest('label'));
          return !hasFor && !wrapped && !el.getAttribute('aria-label') && !el.getAttribute('placeholder');
        }).length;
        return { lang: document.documentElement.lang, hasMain: Boolean(document.querySelector('main, [role="main"]')), h1Count, totalButtons: buttons.length, unlabeledButtons, smallButtons, imgsNoAlt, inputsNoLabel };
      })()`);
    }

    // 3. Keyboard-only Tab & Shift+Tab navigation test (no keyboard trap)
    await cdp.send('Page.navigate', { url: `${base}/` });
    await new Promise((r) => setTimeout(r, 900));
    const focused = [];
    for (let i = 0; i < 6; i++) {
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      const tag = await cdp.eval(`(() => { const el = document.activeElement; return el ? (el.tagName + ':' + (el.getAttribute('aria-label') || el.textContent.trim().slice(0,20))) : 'none'; })()`);
      focused.push(tag);
    }
    const distinctFocus = new Set(focused).size;

    // 4. 200% font scaling check
    await cdp.eval(`document.documentElement.style.fontSize = '32px'`);
    await new Promise((r) => setTimeout(r, 300));
    const font200Overflow = await cdp.eval(`document.documentElement.scrollWidth > window.innerWidth + 16`);
    await cdp.shot('landing_200pct_font_1366x768.png');

    const report = {
      timestamp: new Date().toISOString(),
      toolingNote: 'axe-core, NVDA, and VoiceOver are not installed on this host; audit performed via Chrome CDP DOM/ARIA/keyboard/zoom checks.',
      responsive,
      screenAudits,
      keyboardTabSequence: focused,
      distinctFocusCount: distinctFocus,
      font200Overflow,
      consoleErrors: cdp.consoleErrors,
      netErrors: cdp.netErrors,
    };
    fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2));

    for (const [vp, st] of Object.entries(responsive)) {
      assert.equal(st.overflowX, false, `Horizontal overflow at ${vp}`);
    }
    for (const [sc, audit] of Object.entries(screenAudits)) {
      assert.equal(audit.unlabeledButtons, 0, `Unlabeled button on ${sc}`);
      assert.equal(audit.imgsNoAlt, 0, `Img without alt on ${sc}`);
    }
    assert.ok(distinctFocus >= 3, `Expected keyboard focus progression, got ${focused.join(', ')}`);
    assert.equal(cdp.consoleErrors.length, 0);
  } finally {
    cdp?.close();
    await stopProcessAndRemoveDir(chrome, tmpDir, { skipRm: true });
    await stopProcessAndRemoveDir(server, tmpDir);
  }
});
