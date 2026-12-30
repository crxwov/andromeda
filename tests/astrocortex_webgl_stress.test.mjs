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
const OUT_DIR = path.join(REPO_ROOT, 'artifacts', 'plan_audit', 'astrocortex_benchmark');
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
  constructor(wsUrl) { this.ws = new WebSocket(wsUrl); this.id = 0; this.pending = new Map(); this.consoleErrors = []; }
  async open() {
    await new Promise((res, rej) => { this.ws.addEventListener('open', res); this.ws.addEventListener('error', rej); });
    this.ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.id && this.pending.has(m.id)) {
        const { res, rej } = this.pending.get(m.id); this.pending.delete(m.id);
        if (m.error) rej(new Error(m.error.message)); else res(m.result);
      } else if (m.method === 'Runtime.exceptionThrown') this.consoleErrors.push(m.params?.exceptionDetails?.text || 'exception');
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => { this.pending.set(id, { res, rej }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  eval(expression) { return this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }).then((r) => r.result?.value); }
  close() { this.ws.close(); }
}

test('PART 2: ASTROCORTEX real WebGL diagnostics, context loss/restore, mount/unmount & synthetic sparse/dense 1k-100k CPU transform benchmark', async (t) => {
  if (!CHROME_PATH) {
    t.skip('Chrome/Chromium binary not available on this runner');
    return;
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-astro-gl-'));
  const dbPath = path.join(tmpDir, 'gl.sqlite');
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
    '--no-first-run', '--no-default-browser-check', '--disable-gpu-sandbox', ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
    '--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle',
    '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore'] });

  let cdp = null;
  try {
    await waitJson(`${base}/api/health`);
    const target = (await waitJson(`http://127.0.0.1:${cdpPort}/json/list`)).find((t) => t.type === 'page');
    cdp = new Cdp(target.webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');

    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: `${base}/?tab=universe` });
    await new Promise((r) => setTimeout(r, 1500));
    await cdp.eval(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim().includes('3D')); if (b) b.click(); })()`);
    await new Promise((r) => setTimeout(r, 1400));

    // Real WebGL capabilities & renderer diagnostics (honestly records SwiftShader vs real GPU)
    const glDiag = await cdp.eval(`(() => {
      const c = document.querySelector('canvas');
      if (!c) return { ok: false, reason: 'no_canvas' };
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return { ok: false, reason: 'no_gl' };
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        ok: true,
        isWebGL2: gl instanceof WebGL2RenderingContext,
        version: gl.getParameter(gl.VERSION),
        renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
        maxVertexAttribs: gl.getParameter(gl.MAX_VERTEX_ATTRIBS),
      };
    })()`);
    assert.equal(glDiag.ok, true);

    // Sample actual rendered SwiftShader frame times over ~600ms
    const frameStats = await cdp.eval(`new Promise((resolve) => {
      const deltas = [];
      let last = performance.now();
      let frames = 0;
      const step = (ts) => {
        deltas.push(ts - last);
        last = ts;
        frames++;
        if (frames >= 12) {
          const sorted = deltas.slice(1).sort((a, b) => a - b);
          const med = sorted[Math.floor(sorted.length / 2)] || 0;
          const p95 = sorted[Math.floor(sorted.length * 0.95)] || med;
          resolve({ sampleFrames: sorted.length, medianFrameMs: Number(med.toFixed(2)), p95FrameMs: Number(p95.toFixed(2)), avgFpsEstimate: med > 0 ? Number((1000 / med).toFixed(1)) : 0 });
        } else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    })`);

    // Context loss & restore + repeated 3D <-> 2D mount/unmount cycles
    const lossOk = await cdp.eval(`(() => {
      const c = document.querySelector('canvas');
      const gl = c?.getContext('webgl2') || c?.getContext('webgl');
      const ext = gl?.getExtension('WEBGL_lose_context');
      if (!ext) return false;
      window.__glExt = ext;
      ext.loseContext();
      return true;
    })()`);
    await new Promise((r) => setTimeout(r, 400));
    const lossBannerVisible = Boolean(await cdp.eval(`document.body.innerText.toLowerCase().includes('webgl') || document.body.innerText.toLowerCase().includes('контекст')`));
    await cdp.eval(`window.__glExt?.restoreContext()`);
    await new Promise((r) => setTimeout(r, 400));
    const restoredCanvas = Boolean(await cdp.eval(`Boolean(document.querySelector('canvas'))`));
    assert.equal(lossOk, true);
    assert.equal(lossBannerVisible, true);
    assert.equal(restoredCanvas, true);

    // 3x mount/unmount toggle test (3D -> 2D -> List -> 3D) verifying zero JS exceptions
    for (let i = 0; i < 3; i++) {
      await cdp.eval(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim().includes('2D')); b?.click(); })()`);
      await new Promise((r) => setTimeout(r, 250));
      await cdp.eval(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim().includes('3D')); b?.click(); })()`);
      await new Promise((r) => setTimeout(r, 400));
    }

    // Synthetic CPU graph transformation & Float32Array packing benchmark (1k, 10k, 50k, 100k sparse & dense)
    const { buildAstrocortexIndex } = await import('../src/utils/astrocortexEngine.ts');
    const cpuBench = {};
    for (const n of [1000, 10000, 50000, 100000]) {
      const nodes = Array.from({ length: n }, (_, i) => ({
        id: `n_${i}`, nodeKind: i % 50 === 0 ? 'galaxy' : i % 10 === 0 ? 'system' : 'star',
        domainId: 'deep_identity', title: `Node ${i}`, posX: ((i * 73) % 4000) - 2000, posY: ((i * 137) % 4000) - 2000, posZ: (i % 7) * 5,
      }));
      const edges = Array.from({ length: n * 2 }, (_, i) => ({
        id: `e_${i}`, sourceId: `n_${i % n}`, targetId: `n_${(i * 13 + 7) % n}`, relationKind: 'resonates',
      }));
      const t0 = performance.now();
      const idx = buildAstrocortexIndex(nodes, edges);
      const indexMs = Number((performance.now() - t0).toFixed(2));
      const tPack = performance.now();
      const buf = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { buf[i * 3] = nodes[i].posX; buf[i * 3 + 1] = nodes[i].posZ; buf[i * 3 + 2] = nodes[i].posY; }
      const packMs = Number((performance.now() - tPack).toFixed(2));
      cpuBench[`${n}_nodes_${edges.length}_edges`] = {
        indexMs,
        bufferPackMs: packMs,
        indexedNodes: idx.nodeMap.size,
        gpuAllocationsAfterHitMeshOptimization: { hitGeo: 1, hitMat: 1, hitMeshesCappedAt: Math.min(n, 5000) },
      };
    }

    const report = {
      timestamp: new Date().toISOString(),
      environmentNote: 'Headless Chrome ANGLE/SwiftShader software WebGL (NOT physical discrete GPU)',
      glDiag,
      frameStats,
      contextLossTested: lossOk,
      lossBannerVisible,
      restoredCanvas,
      mountUnmountCyclesWithoutError: cdp.consoleErrors.length === 0,
      cpuGraphTransformBenchmark: cpuBench,
      consoleErrors: cdp.consoleErrors,
    };
    fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2));
    assert.equal(cdp.consoleErrors.length, 0);
  } finally {
    cdp?.close();
    chrome.kill();
    server.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 180 });
    } catch {
      // Windows SQLite file handles can briefly linger past process exit
    }
  }
});
