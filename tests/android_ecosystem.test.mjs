import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const vaultUrl = `file://${path.join(ROOT, 'src', 'utils', 'secureTokenVault.ts').replace(/\\/g, '/')}`;
const demoUrl = `file://${path.join(ROOT, 'src', 'utils', 'androidDemoEnv.ts').replace(/\\/g, '/')}`;

test('Android backend URL validator enforces HTTPS for remote hosts and allows local dev/emulator HTTP', async () => {
  const { validateBackendUrl } = await import(vaultUrl);
  assert.equal(validateBackendUrl('').ok, true);
  assert.equal(validateBackendUrl('https://yayca.duckdns.org/').ok, true);
  assert.equal(validateBackendUrl('https://yayca.duckdns.org/').normalized, 'https://yayca.duckdns.org');
  assert.equal(validateBackendUrl('http://10.0.2.2:3001').ok, true);
  assert.equal(validateBackendUrl('http://127.0.0.1:3001').ok, true);
  assert.equal(validateBackendUrl('http://localhost:3001').ok, true);

  assert.equal(validateBackendUrl('http://yayca.duckdns.org').ok, false);
  assert.equal(validateBackendUrl('http://example.com').ok, false);
  assert.equal(validateBackendUrl('javascript:alert(1)').ok, false);
  assert.equal(validateBackendUrl('not-a-url').ok, false);
});

test('Android capability registry honestly classifies REAL/LOCAL/DEMO/UNAVAILABLE and isolates demo storage', async () => {
  const { buildMobileCapabilities, createInitialDemoSnapshot, DEMO_STORAGE_KEY } = await import(demoUrl);

  assert.equal(DEMO_STORAGE_KEY, 'dp:android-demo:v1');
  assert.ok(!DEMO_STORAGE_KEY.includes('auth'));

  const prodNoAi = buildMobileCapabilities({ aiConfigured: false, minorsCareEnabled: false, isDemoMode: false });
  assert.equal(prodNoAi.find((c) => c.id === 'ai_companion')?.mode, 'UNAVAILABLE');
  assert.equal(prodNoAi.find((c) => c.id === 'care_minors')?.mode, 'UNAVAILABLE');
  assert.equal(prodNoAi.find((c) => c.id === 'voice')?.mode, 'UNAVAILABLE');
  assert.equal(prodNoAi.find((c) => c.id === 'universe')?.mode, 'REAL');

  const demo = buildMobileCapabilities({ aiConfigured: true, minorsCareEnabled: false, isDemoMode: true });
  assert.equal(demo.find((c) => c.id === 'auth')?.mode, 'DEMO');
  assert.equal(demo.find((c) => c.id === 'ai_companion')?.mode, 'UNAVAILABLE');
  assert.equal(demo.find((c) => c.id === 'duo')?.mode, 'UNAVAILABLE');

  const snap = createInitialDemoSnapshot();
  assert.ok(snap.spheres.length >= 2);
  assert.ok(snap.entries.length >= 1);
  assert.ok(!/password|token|secret/i.test(JSON.stringify(snap)));
});

test('Android native hardening invariants: TLS-only release, no backup, Keystore AES-GCM, FLAG_SECURE', () => {
  const capCfg = fs.readFileSync(path.join(ROOT, 'capacitor.config.ts'), 'utf8');
  assert.match(capCfg, /appName:\s*'ANDROMEDA'/);
  assert.match(capCfg, /androidScheme:\s*'https'/);
  assert.match(capCfg, /cleartext:\s*false/);
  assert.match(capCfg, /webContentsDebuggingEnabled:\s*false/);

  const manifest = fs.readFileSync(path.join(ROOT, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.match(manifest, /android:allowBackup="false"/);
  assert.match(manifest, /android:fullBackupContent="false"/);
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  assert.match(manifest, /android:dataExtractionRules="@xml\/data_extraction_rules"/);
  assert.ok(!/READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|RECORD_AUDIO/.test(manifest));

  const prodNet = fs.readFileSync(path.join(ROOT, 'android/app/src/main/res/xml/network_security_config.xml'), 'utf8');
  assert.match(prodNet, /cleartextTrafficPermitted="false"/);

  const debugNet = fs.readFileSync(path.join(ROOT, 'android/app/src/debug/res/xml/network_security_config.xml'), 'utf8');
  assert.match(debugNet, /10\.0\.2\.2/);

  const mainActivity = fs.readFileSync(path.join(ROOT, 'android/app/src/main/java/app/deepprofile/support/MainActivity.java'), 'utf8');
  assert.match(mainActivity, /registerPlugin\(AndromedaSecurePlugin\.class\)/);
  assert.match(mainActivity, /FLAG_SECURE/);

  const plugin = fs.readFileSync(path.join(ROOT, 'android/app/src/main/java/app/deepprofile/support/AndromedaSecurePlugin.java'), 'utf8');
  assert.match(plugin, /AndroidKeyStore/);
  assert.match(plugin, /AES\/GCM\/NoPadding/);
  assert.match(plugin, /setPrivacyScreen/);
  assert.match(plugin, /clearWebViewCache/);
  assert.match(plugin, /prefs\(\)\.edit\(\)\.clear\(\)\.commit\(\)/);

  const proguard = fs.readFileSync(path.join(ROOT, 'android/app/proguard-rules.pro'), 'utf8');
  assert.match(proguard, /AndromedaSecurePlugin/);
  assert.match(proguard, /@com\.getcapacitor\.annotation\.CapacitorPlugin/);
  assert.match(proguard, /@com\.getcapacitor\.PluginMethod/);

  const apiClient = fs.readFileSync(path.join(ROOT, 'src/utils/api.ts'), 'utf8');
  assert.match(apiClient, /loadInitialBackendUrl/);
  assert.match(apiClient, /validateBackendUrl\(raw\)/);

  const manifestWeb = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.webmanifest'), 'utf8'));
  assert.equal(manifestWeb.name, 'ANDROMEDA');
  assert.equal(manifestWeb.background_color, '#050507');
});

test('Server CORS allowlist accepts exact Capacitor origins (incl. https://localhost) and blocks prefix spoofs', () => {
  const srv = fs.readFileSync(path.join(ROOT, 'server/index.ts'), 'utf8');
  assert.match(srv, /'https:\/\/localhost'/);
  assert.match(srv, /'capacitor:\/\/localhost'/);
  assert.match(srv, /\/\^http:\\\/\\\/\(127\\\.0\\\.0\\\.1\|localhost\)\(:\\d\{1,5\}\)\?\$\//);
  assert.ok(!srv.includes("origin.startsWith('http://localhost')"));

  // Runtime verification of the exact allowlist regex against spoofed origins
  const localDevRe = /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/;
  assert.equal(localDevRe.test('http://localhost:5173'), true);
  assert.equal(localDevRe.test('http://127.0.0.1:3001'), true);
  assert.equal(localDevRe.test('http://localhost.evil.com'), false);
  assert.equal(localDevRe.test('http://127.0.0.1.attacker.test'), false);
  assert.equal(localDevRe.test('https://evil.example'), false);
});
