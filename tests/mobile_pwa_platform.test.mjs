import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readPngSize(filePath) {
  const buf = fs.readFileSync(filePath);
  // PNG signature + IHDR chunk (width @ 16, height @ 20)
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${filePath} must be a valid PNG`);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test('iOS PWA meta tags, manifest, offline page, and PNG icon assets satisfy installability and a11y rules', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /viewport-fit=cover/);
  assert.ok(!/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?(?=[,"'\s>])/i.test(html), 'Never disable pinch zoom');
  assert.match(html, /<meta name="mobile-web-app-capable" content="yes"/);
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes"/);
  assert.match(html, /<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"/);
  assert.match(html, /<meta name="apple-mobile-web-app-title" content="ANDROMEDA"/);
  assert.match(html, /<link rel="apple-touch-icon" sizes="180x180" href="\/apple-touch-icon\.png"/);
  assert.match(html, /<meta name="theme-color" content="#050507"/);

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.name, 'ANDROMEDA');
  assert.equal(manifest.short_name, 'ANDROMEDA');
  assert.equal(manifest.id, '/');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.background_color, '#050507');
  assert.equal(manifest.theme_color, '#050507');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 4);
  assert.ok(manifest.icons.every((i) => i.purpose !== 'any maskable'), 'Keep any and maskable purposes separate');

  assert.deepEqual(readPngSize(path.join(ROOT, 'public/apple-touch-icon.png')), { width: 180, height: 180 });
  assert.deepEqual(readPngSize(path.join(ROOT, 'public/icon-192.png')), { width: 192, height: 192 });
  assert.deepEqual(readPngSize(path.join(ROOT, 'public/icon-512.png')), { width: 512, height: 512 });
  assert.deepEqual(readPngSize(path.join(ROOT, 'public/icon-maskable-512.png')), { width: 512, height: 512 });

  const offline = fs.readFileSync(path.join(ROOT, 'public/offline.html'), 'utf8');
  assert.ok(!/<script/i.test(offline), 'offline.html must not contain inline scripts (CSP)');
  assert.match(offline, /ANDROMEDA/);
  assert.match(offline, /href="\/"/);
});

test('Service Worker v3 strictly excludes /api/, /v1/, /v2/, /downloads/, auth headers, and private responses, and purges v2 cache', async () => {
  const swCode = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  const listeners = {};
  const cacheStore = new Map();
  // Seed legacy v2 cache containing sensitive leaked path to prove activation purges it
  cacheStore.set('deep-profile-shell-v2', new Map([['https://yayca.duckdns.org/v1/graph', { mock: 'leaked' }]]));

  const openCache = async (name) => {
    if (!cacheStore.has(name)) cacheStore.set(name, new Map());
    const map = cacheStore.get(name);
    return {
      put: async (k, v) => { map.set(typeof k === 'string' ? `https://yayca.duckdns.org${k}` : k.url, v); },
      match: async (k) => map.get(typeof k === 'string' ? `https://yayca.duckdns.org${k}` : k.url),
    };
  };

  const makeResponse = (body, { status = 200, cc = 'public, max-age=3600', type = 'basic', cd = '' } = {}) => ({
    ok: status >= 200 && status < 300,
    status,
    type,
    body,
    headers: {
      get: (k) => {
        const lower = String(k).toLowerCase();
        if (lower === 'cache-control') return cc;
        if (lower === 'content-disposition') return cd;
        return null;
      },
    },
    clone() { return makeResponse(body, { status, cc, type, cd }); },
  });

  let offlineMode = false;
  const shownNotifications = [];
  const sandbox = {
    URL,
    Response: class MockResponse {
      constructor(body, init = {}) {
        this.body = body;
        this.status = init.status ?? 200;
        this.statusText = init.statusText ?? '';
        this.headers = init.headers ?? {};
      }
    },
    location: { origin: 'https://yayca.duckdns.org' },
    caches: {
      open: openCache,
      keys: async () => [...cacheStore.keys()],
      delete: async (k) => cacheStore.delete(k),
      match: async (k) => {
        const key = typeof k === 'string' ? `https://yayca.duckdns.org${k}` : k.url;
        for (const m of cacheStore.values()) {
          if (m.has(key)) return m.get(key);
        }
        return undefined;
      },
    },
    fetch: async (req) => {
      if (offlineMode) throw new Error('Network offline');
      const u = typeof req === 'string' ? req : req.url;
      if (u.endsWith('/private.js')) return makeResponse('secret', { cc: 'no-store' });
      if (u.endsWith('/offline.html')) return makeResponse('<html>OFFLINE</html>', { cc: 'no-cache' });
      if (u.endsWith('/assets/app-abc123.js')) return makeResponse('bundle', { cc: 'public, max-age=31536000, immutable' });
      return makeResponse('ok', { cc: 'public, max-age=60' });
    },
    self: {
      location: { origin: 'https://yayca.duckdns.org' },
      skipWaiting: () => Promise.resolve(),
      clients: { claim: () => Promise.resolve(), matchAll: async () => [], openWindow: async () => undefined },
      registration: { showNotification: async (title, opts) => shownNotifications.push({ title, opts }) },
      addEventListener: (type, fn) => { listeners[type] = fn; },
    },
  };
  vm.runInNewContext(swCode, sandbox);

  // 1. Install + Activate purges legacy v2 cache
  const installWait = [];
  listeners.install({ waitUntil: (p) => installWait.push(p) });
  await Promise.all(installWait);
  const activateWait = [];
  listeners.activate({ waitUntil: (p) => activateWait.push(p) });
  await Promise.all(activateWait);
  assert.equal(cacheStore.has('deep-profile-shell-v2'), false, 'Legacy v2 cache must be purged');
  assert.equal(cacheStore.has('andromeda-shell-v3'), true);

  // 2. Sensitive routes MUST NOT be intercepted at all (respondWith never called)
  const makeReq = (pathname, { method = 'GET', headers = {}, mode = 'cors' } = {}) => ({
    method,
    url: `https://yayca.duckdns.org${pathname}`,
    mode,
    headers: { has: (k) => Object.keys(headers).some((hk) => hk.toLowerCase() === k.toLowerCase()) },
  });

  for (const blocked of ['/api/health', '/v1/graph', '/v2/memory/list', '/downloads/andromeda.apk']) {
    let called = false;
    listeners.fetch({ request: makeReq(blocked), respondWith: () => { called = true; } });
    assert.equal(called, false, `SW must never intercept ${blocked}`);
  }
  for (const hdr of ['authorization', 'x-auth-token', 'x-profile-id']) {
    let called = false;
    listeners.fetch({ request: makeReq('/icon.svg', { headers: { [hdr]: 'secret' } }), respondWith: () => { called = true; } });
    assert.equal(called, false, `SW must never intercept request with ${hdr}`);
  }

  // 3. Cache-Control: no-store asset MUST NOT be stored in cache
  let privatePromise;
  listeners.fetch({ request: makeReq('/private.js'), respondWith: (p) => { privatePromise = p; } });
  await privatePromise;
  assert.equal(cacheStore.get('andromeda-shell-v3').has('https://yayca.duckdns.org/private.js'), false);

  // 4. Immutable /assets/* gets cached
  let assetPromise;
  listeners.fetch({ request: makeReq('/assets/app-abc123.js'), respondWith: (p) => { assetPromise = p; } });
  await assetPromise;
  assert.equal(cacheStore.get('andromeda-shell-v3').has('https://yayca.duckdns.org/assets/app-abc123.js'), true);

  // 5. Offline navigation serves cached offline.html (never undefined)
  offlineMode = true;
  let navPromise;
  listeners.fetch({ request: makeReq('/?tab=tracker', { mode: 'navigate' }), respondWith: (p) => { navPromise = p; } });
  const navRes = await navPromise;
  assert.ok(navRes && String(navRes.body).includes('OFFLINE'), 'Offline navigate must return /offline.html');

  // 6. Push defaults to ANDROMEDA title
  const pushWait = [];
  listeners.push({ data: null, waitUntil: (p) => pushWait.push(p) });
  await Promise.all(pushWait);
  assert.equal(shownNotifications[0].title, 'ANDROMEDA');
});

test('Android platform enhancements keep applicationId, zero dangerous permissions, brand icon/splash, Back handling, and CI triggers', () => {
  const gradle = fs.readFileSync(path.join(ROOT, 'android/app/build.gradle'), 'utf8');
  assert.match(gradle, /applicationId "app\.deepprofile\.support"/);
  assert.match(gradle, /ANDROID_KEYSTORE_PATH/);
  assert.match(gradle, /versionCode 2/);

  const mainActivity = fs.readFileSync(path.join(ROOT, 'android/app/src/main/java/app/deepprofile/support/MainActivity.java'), 'utf8');
  assert.match(mainActivity, /OnBackPressedCallback/);
  assert.match(mainActivity, /FLAG_SECURE/);
  assert.match(mainActivity, /EdgeToEdge\.enable\(this\)/);

  const manifest = fs.readFileSync(path.join(ROOT, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.ok(!/RECORD_AUDIO|ACCESS_FINE_LOCATION|ACCESS_COARSE_LOCATION|android\.permission\.CAMERA/.test(manifest));

  const styles = fs.readFileSync(path.join(ROOT, 'android/app/src/main/res/values/styles.xml'), 'utf8');
  assert.match(styles, /windowSplashScreenAnimatedIcon/);
  const icBg = fs.readFileSync(path.join(ROOT, 'android/app/src/main/res/values/ic_launcher_background.xml'), 'utf8');
  assert.match(icBg, /#050507/);

  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/android-build.yml'), 'utf8');
  assert.match(workflow, /'public\/\*\*'/);
  assert.match(workflow, /'index\.html'/);
  assert.match(workflow, /bundleRelease/);
  assert.match(workflow, /apksigner/);

  const srv = fs.readFileSync(path.join(ROOT, 'server/index.ts'), 'utf8');
  assert.match(srv, /sw\.js/);
  assert.match(srv, /manifest\.webmanifest/);
  assert.match(srv, /application\/manifest\+json/);
});
