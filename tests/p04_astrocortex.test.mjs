import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

async function freePort() { return new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const a = s.address(); s.close(() => res(a.port)); }); s.on('error', rej); }); }

test('PROMPT 04: ASTROCORTEX 15 star types, move/merge/branch/archive/restore/delete, semantic edges & BFS neighborhood', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-p04-astro-'));
  const dbPath = path.join(dir, 'dp.sqlite');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: { ...process.env, PORT: String(port), DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_DEV_MODE: '1', DISABLE_BG_WORKERS: '1', DEEP_PROFILE_DISABLE_RATE_LIMIT: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(`${base}/api/health`)).status === 200) break; } catch { /* wait */ }
      await new Promise((r) => setTimeout(r, 150));
    }
    const api = async (p, headers = {}, method = 'GET', body) => {
      const r = await fetch(`${base}${p}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      return { status: r.status, json: await r.json().catch(() => null) };
    };

    const { UNIVERSE_STAR_TYPES_15 } = await import('../shared/types.ts');
    const reg = await api('/api/auth/register', {}, 'POST', { username: 'p04_astro', password: 'password123' });
    assert.equal(reg.status, 200);
    const hdr = { 'x-auth-token': reg.json.token, 'x-profile-id': 'personal-default' };

    await api('/api/universe/bootstrap', hdr);

    // 1. All 15 star types persist cleanly
    assert.equal(UNIVERSE_STAR_TYPES_15.length, 15);
    const createdIds = [];
    for (const st of UNIVERSE_STAR_TYPES_15) {
      const r = await api('/api/universe/nodes', hdr, 'POST', {
        nodeKind: 'star',
        starType: st.id,
        domainId: 'deep_identity',
        title: `Star ${st.id}`,
        posX: 100,
        posY: 50,
        posZ: 0,
      });
      assert.equal(r.status, 201, `Failed creating star type ${st.id}`);
      assert.equal(r.json.starType, st.id);
      createdIds.push(r.json.id);
    }

    // 2. Private folder & child branch
    const folder = await api('/api/universe/nodes', hdr, 'POST', {
      nodeKind: 'folder',
      domainId: 'deep_self',
      title: 'Приватная папка',
      privacyScope: 'private_only',
      isPrivateFolder: true,
    });
    assert.equal(folder.status, 201);
    const child = await api('/api/universe/nodes', hdr, 'POST', {
      nodeKind: 'star',
      starType: 'personal_note',
      parentId: folder.json.id,
      title: 'Подветка',
    });
    assert.equal(child.status, 201);

    // 3. Move node
    const moved = await api(`/api/universe/nodes/${createdIds[0]}`, hdr, 'PATCH', {
      posX: 240,
      posY: -120,
      posZ: 45,
      parentId: folder.json.id,
    });
    assert.equal(moved.status, 200);
    assert.equal(moved.json.posX, 240);
    assert.equal(moved.json.parentId, folder.json.id);

    // 4. Edges + self-loop rejection + semantic annotation + duplicate edge cleanup on merge
    const selfEdge = await api('/api/universe/edges', hdr, 'POST', { sourceId: createdIds[0], targetId: createdIds[0], relationKind: 'resonates' });
    assert.equal(selfEdge.status, 400);

    const e1 = await api('/api/universe/edges', hdr, 'POST', { sourceId: createdIds[0], targetId: createdIds[1], relationKind: 'resonates' });
    assert.equal(e1.status, 201);
    // Edge connecting src[2] -> tgt[1] and src[2] -> node[0] (duplicate after merge)
    assert.equal((await api('/api/universe/edges', hdr, 'POST', { sourceId: createdIds[2], targetId: createdIds[1], relationKind: 'resonates' })).status, 201);
    assert.equal((await api('/api/universe/edges', hdr, 'POST', { sourceId: createdIds[0], targetId: createdIds[2], relationKind: 'resonates' })).status, 201);

    const sem = await api(`/v1/graph/edges/${e1.json.id}/semantic`, hdr, 'PUT', {
      semanticKind: 'co_occurs_with',
      semanticStatus: 'OBSERVED',
      evidenceNote: 'Замечено рядом во времени',
    });
    assert.equal(sem.status, 200);
    assert.equal(sem.json.causalClaimAutoApproved, false);

    // Favorite, visit, meta, BFS neighborhood
    assert.equal((await api(`/v1/graph/nodes/${createdIds[0]}/favorite`, hdr, 'POST', { favorite: true })).status, 200);
    assert.equal((await api(`/v1/graph/nodes/${createdIds[0]}/visit`, hdr, 'POST', {})).status, 200);
    const meta = await api('/v1/graph/meta', hdr);
    assert.equal(meta.status, 200);
    assert.ok(meta.json.favorites.includes(createdIds[0]));

    const nb = await api(`/v1/graph/neighborhood/${createdIds[0]}?depth=2`, hdr);
    assert.equal(nb.status, 200);

    // 5. Merge node[2] into node[1] & verify zero duplicate edges (0 -> 1)
    const mRes = await api(`/api/universe/nodes/${createdIds[2]}/merge`, hdr, 'POST', { targetNodeId: createdIds[1] });
    assert.equal(mRes.status, 200);
    assert.equal(mRes.json.archivedSourceId, createdIds[2]);
    const graphAfterMerge = await api('/api/universe/graph', hdr);
    const edges0to1 = graphAfterMerge.json.edges.filter((e) => e.sourceId === createdIds[0] && e.targetId === createdIds[1] && e.relationKind === 'resonates');
    assert.equal(edges0to1.length, 1, `Expected 1 deduplicated edge after merge, got ${edges0to1.length}`);

    // 6. Archive, restore, hard-delete
    const arch = await api(`/api/universe/nodes/${createdIds[3]}`, hdr, 'DELETE');
    assert.equal(arch.status, 200);
    assert.equal(arch.json.archived, true);
    const rest = await api(`/api/universe/nodes/${createdIds[3]}/restore`, hdr, 'POST', {});
    assert.equal(rest.status, 200);
    assert.equal(rest.json.archived, false);
    const hard = await api(`/api/universe/nodes/${createdIds[3]}?hard=true`, hdr, 'DELETE');
    assert.equal(hard.status, 200);
    assert.equal(hard.json.hardDeleted, true);
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
