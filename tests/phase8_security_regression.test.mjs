import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();

test('Phase 8 security & P2 regression: crypto GCM, no dual first-visit banner, auth-gated hydration', () => {
  const cryptoSrc = fs.readFileSync(path.join(ROOT, 'server/crypto.ts'), 'utf8');
  assert.ok(cryptoSrc.includes('aes-256-gcm'));
  assert.ok(cryptoSrc.includes('randomBytes(12)'), 'GCM must use fresh 96-bit nonce per encryption');
  assert.ok(cryptoSrc.includes('getAuthTag'));
  assert.ok(cryptoSrc.includes('setAuthTag'));

  // Phase 7 P2 #A regression: tabs with ModuleGuideBar must suppress duplicate legacy ContextualHint
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  const suppressedCount = (appSrc.match(/guideHintDismissed=\{true\}/g) || []).length;
  assert.equal(suppressedCount, 5, 'All 5 ModuleGuideBar tabs (DUO/AI/Calendar/Tracker/CARE) must suppress duplicate ContextualHint');

  // Phase 7 P2 #B regression: wait for authStatus !== null before calling private endpoints
  assert.ok(appSrc.includes('if (authStatus === null) return;'));
  assert.ok(appSrc.includes('refreshHealth();\n    refreshAuthStatus();'));

  // Zero dangerous DOM sinks or compatibility percentages across src/
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
  for (const file of walk(path.join(ROOT, 'src'))) {
    const txt = fs.readFileSync(file, 'utf8');
    assert.ok(!/dangerouslySetInnerHTML|\.innerHTML\s*=/.test(txt), `Unsafe HTML sink in ${file}`);
    assert.ok(!/compatibilityScore|совместимост\w*\s*\d+%/i.test(txt), `Compatibility score leak in ${file}`);
  }

  // Nonce uniqueness sanity check using Node crypto
  const k = crypto.randomBytes(32);
  const nonces = new Set();
  for (let i = 0; i < 50; i++) {
    const iv = crypto.randomBytes(12);
    assert.ok(!nonces.has(iv.toString('hex')));
    nonces.add(iv.toString('hex'));
    const c = crypto.createCipheriv('aes-256-gcm', k, iv);
    const enc = Buffer.concat([c.update('secret', 'utf8'), c.final()]);
    const tag = c.getAuthTag();
    const d = crypto.createDecipheriv('aes-256-gcm', k, iv);
    d.setAuthTag(tag);
    assert.equal(Buffer.concat([d.update(enc), d.final()]).toString('utf8'), 'secret');
  }
});
