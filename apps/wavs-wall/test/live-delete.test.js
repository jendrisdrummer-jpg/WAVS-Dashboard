/**
 * Deleting media that is on the wall is refused (Dec 10 review P1-1, issues #36/#37, contract 0.2.5).
 * Level: browser-less engine tests (HTTP against a real engine in a temp folder).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWall } from '../engine/server.js';

const get = (url) => fetch(url).then((r) => r.json());
const send = async (method, url, body) => {
  const r = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};

async function withWall(fn) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wall-livedel-'));
  const wall = createWall({ dataDir, port: 0, oscPort: false, log: () => {} });
  const base = `http://127.0.0.1:${await wall.start()}`;
  try {
    const mediaDir = path.join(dataDir, 'media');
    fs.mkdirSync(mediaDir, { recursive: true });
    const ids = {};
    for (const f of ['single.webm', 'stack.webm', 'idle.webm']) {
      fs.writeFileSync(path.join(mediaDir, f), 'x'.repeat(64));
      ids[f] = (await send('POST', `${base}/api/library/add`, { file: f })).body.media.id;
    }
    const st = await get(`${base}/api/state`);
    const layers = [{ id: 'ls', name: 'Titles', mode: 'stack' }, { id: 'l2', name: 'Clips', mode: 'single' }];
    const cues = [
      { id: 'cs', name: 'Single', layer: 'l2', kind: 'media', mediaId: ids['single.webm'] },
      { id: 'ct', name: 'Stacked', layer: 'ls', kind: 'media', mediaId: ids['stack.webm'] },
    ];
    const r = await send('PUT', `${base}/api/show`, { show: { ...st.show, lyrics: { ...st.show.lyrics, source: 'off' }, layers, cues } });
    assert.equal(r.body.ok, true);
    await fn({ wall, base, mediaDir, ids });
  } finally { await wall.stop?.(); }
}

test('DELETE /api/media/:id: 409 live:true while a single-layer cue shows it, 200 after clear', async () => {
  await withWall(async ({ base, ids }) => {
    await get(`${base}/api/fire/Single`);
    const r = await send('DELETE', `${base}/api/media/${ids['single.webm']}`);
    assert.equal(r.status, 409);
    assert.equal(r.body.ok, false);
    assert.equal(r.body.live, true);
    assert.match(r.body.error, /on the wall/);
    assert.ok((await get(`${base}/api/state`)).show.media.some((m) => m.id === ids['single.webm']), 'still in the show');
    await get(`${base}/api/clear`);
    const ok = await send('DELETE', `${base}/api/media/${ids['single.webm']}`);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.ok, true);
    assert.equal((await get(`${base}/api/state`)).show.media.some((m) => m.id === ids['single.webm']), false);
  });
});

test('DELETE /api/media/:id: 409 while a stack-layer cue shows it, 200 after that cue is toggled off', async () => {
  await withWall(async ({ base, ids }) => {
    await get(`${base}/api/fire/Stacked`);
    const r = await send('DELETE', `${base}/api/media/${ids['stack.webm']}`);
    assert.equal(r.status, 409);
    assert.equal(r.body.live, true);
    await get(`${base}/api/fire/Stacked`); // toggles off
    assert.equal((await send('DELETE', `${base}/api/media/${ids['stack.webm']}`)).status, 200);
  });
});

test('DELETE /api/media/:id: media that is not live (another cue is) is still deletable', async () => {
  await withWall(async ({ base, ids }) => {
    await get(`${base}/api/fire/Single`);
    assert.equal((await send('DELETE', `${base}/api/media/${ids['idle.webm']}`)).status, 200);
    assert.equal((await send('DELETE', `${base}/api/media/${ids['stack.webm']}`)).status, 200, 'unused by the live cue');
  });
});

test('DELETE /api/library/:file: 409 live:true while on the wall (single and stack), file kept; deletes after clear', async () => {
  await withWall(async ({ base, mediaDir, ids }) => {
    // Remove from the show first would be refused while live too; here the show still lists them.
    await get(`${base}/api/fire/Single`);
    await get(`${base}/api/fire/Stacked`);
    for (const f of ['single.webm', 'stack.webm']) {
      const r = await send('DELETE', `${base}/api/library/${f}`);
      assert.equal(r.status, 409, f);
      assert.equal(r.body.live, true, f);
      assert.ok(fs.existsSync(path.join(mediaDir, f)), `${f} kept on disk`);
    }
    await get(`${base}/api/clear`);
    // Not live any more, but the open show still uses the files: refused for that other reason (no live flag).
    const still = await send('DELETE', `${base}/api/library/single.webm`);
    assert.equal(still.status, 409);
    assert.notEqual(still.body.live, true);
    // Remove from the show, then the file can go.
    assert.equal((await send('DELETE', `${base}/api/media/${ids['single.webm']}`)).status, 200);
    assert.equal((await send('DELETE', `${base}/api/library/single.webm`)).status, 200);
    assert.equal(fs.existsSync(path.join(mediaDir, 'single.webm')), false);
  });
});
