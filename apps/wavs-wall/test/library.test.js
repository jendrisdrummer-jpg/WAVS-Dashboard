/**
 * Shared media library (contract 0.2.4: GET /api/library, POST /api/library/add, DELETE /api/library/:file,
 * DELETE /api/media/:id keeps the file). Level: browser-less engine tests (HTTP against a real engine in a temp folder).
 * Nothing here proves the control page's library UI; that is the Chromium / Electron level.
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
async function startWall() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wall-library-'));
  const wall = createWall({ dataDir, port: 0, oscPort: false, log: () => {} });
  const port = await wall.start();
  const mediaDir = path.join(dataDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  return { wall, base: `http://127.0.0.1:${port}`, dataDir, mediaDir };
}
const lib = async (base) => (await get(`${base}/api/library`)).media;
const entry = async (base, file) => (await lib(base)).find((m) => m.file === file);
const showMedia = async (base) => (await get(`${base}/api/state`)).show.media;
const upload = async (base, name, bytes = 'x'.repeat(64)) => {
  const r = await fetch(`${base}/api/media?name=${encodeURIComponent(name)}`, { method: 'POST', body: bytes });
  return { status: r.status, body: await r.json() };
};
const put = (dir, name, bytes = 'data') => fs.writeFileSync(path.join(dir, name), bytes);
const listDir = (dir) => fs.readdirSync(dir).sort();

test('library: empty folder lists nothing', async () => {
  const { wall, base } = await startWall();
  try { assert.deepEqual(await lib(base), []); } finally { await wall.stop(); }
});

test('library: lists files used by no show, skips dot-files, unsupported extensions and folders', async () => {
  const { wall, base, mediaDir } = await startWall();
  try {
    put(mediaDir, 'loop.webm', 'abcd');
    put(mediaDir, 'pic.PNG');
    put(mediaDir, 'song.mp3');
    put(mediaDir, '.hidden.mp4');
    put(mediaDir, 'notes.txt');
    put(mediaDir, 'noext');
    put(mediaDir, 'script.sh');
    fs.mkdirSync(path.join(mediaDir, 'dir.mp4'));
    const m = await lib(base);
    assert.deepEqual(m.map((x) => x.file).sort(), ['loop.webm', 'pic.PNG', 'song.mp3']);
    const loop = m.find((x) => x.file === 'loop.webm');
    assert.equal(loop.kind, 'video');
    assert.equal(loop.name, 'loop');
    assert.equal(loop.size, 4);
    assert.ok(loop.modified > 0);
    assert.deepEqual(loop.shows, []);
    assert.equal(loop.inShow, null);
    assert.equal(m.find((x) => x.file === 'pic.PNG').kind, 'image');
    assert.equal(m.find((x) => x.file === 'song.mp3').kind, 'audio');
  } finally { await wall.stop(); }
});

test('library: newest first', async () => {
  const { wall, base, mediaDir } = await startWall();
  try {
    put(mediaDir, 'old.webm'); put(mediaDir, 'new.webm');
    fs.utimesSync(path.join(mediaDir, 'old.webm'), new Date(2020, 0, 1), new Date(2020, 0, 1));
    fs.utimesSync(path.join(mediaDir, 'new.webm'), new Date(2025, 0, 1), new Date(2025, 0, 1));
    assert.deepEqual((await lib(base)).map((x) => x.file), ['new.webm', 'old.webm']);
  } finally { await wall.stop(); }
});

test('library: shows and inShow across the open show, closed shows and unused files', async () => {
  const { wall, base, mediaDir } = await startWall();
  try {
    const first = (await get(`${base}/api/state`)).slug;
    put(mediaDir, 'shared.webm'); put(mediaDir, 'onlyA.webm'); put(mediaDir, 'onlyB.webm'); put(mediaDir, 'unused.webm');
    const a1 = (await send('POST', `${base}/api/library/add`, { file: 'shared.webm' })).body.media;
    const a2 = (await send('POST', `${base}/api/library/add`, { file: 'onlyA.webm' })).body.media;
    // Second show (fresh, empty media); the first is saved and closed.
    const s2 = (await send('POST', `${base}/api/shows`, { name: 'Second' })).body.slug;
    assert.deepEqual(await showMedia(base), []);
    const b1 = (await send('POST', `${base}/api/library/add`, { file: 'shared.webm' })).body.media;
    const b2 = (await send('POST', `${base}/api/library/add`, { file: 'onlyB.webm' })).body.media;
    assert.notEqual(b1.id, a1.id, 'each show has its own media record');

    const m = await lib(base);
    const by = Object.fromEntries(m.map((x) => [x.file, x]));
    assert.deepEqual(by['shared.webm'].shows.sort(), [first, s2].sort());
    assert.equal(by['shared.webm'].inShow, b1.id, 'inShow is the OPEN show\'s media id');
    assert.deepEqual(by['onlyA.webm'].shows, [first]);
    assert.equal(by['onlyA.webm'].inShow, null, 'used only by a closed show');
    assert.deepEqual(by['onlyB.webm'].shows, [s2]);
    assert.equal(by['onlyB.webm'].inShow, b2.id);
    assert.deepEqual(by['unused.webm'].shows, []);
    assert.equal(by['unused.webm'].inShow, null);

    // Reopen the first show: inShow flips.
    assert.equal((await send('POST', `${base}/api/shows/open`, { slug: first })).body.ok, true);
    const by2 = Object.fromEntries((await lib(base)).map((x) => [x.file, x]));
    assert.equal(by2['shared.webm'].inShow, a1.id);
    assert.equal(by2['onlyA.webm'].inShow, a2.id);
    assert.equal(by2['onlyB.webm'].inShow, null);
  } finally { await wall.stop(); }
});

test('library: the open show\'s media and edited name come from memory, before it is saved', async () => {
  const { wall, base, mediaDir } = await startWall();
  try {
    const slug = (await get(`${base}/api/state`)).slug;
    put(mediaDir, 'bg.webm');
    const m = (await send('POST', `${base}/api/library/add`, { file: 'bg.webm' })).body.media;
    // Rename through the whole-show PUT, then ask at once (the show file on disk may not have the new name yet).
    const st = await get(`${base}/api/state`);
    const r = await send('PUT', `${base}/api/show`, { slug, show: { ...st.show, media: st.show.media.map((x) => ({ ...x, name: 'Blue Loop' })) } });
    assert.equal(r.body.ok, true);
    const e = await entry(base, 'bg.webm');
    assert.equal(e.name, 'Blue Loop');
    assert.deepEqual(e.shows, [slug]);
    assert.equal(e.inShow, m.id);
  } finally { await wall.stop(); }
});

test('library: a closed show\'s media name is used for a file the open show does not have', async () => {
  const { wall, base, mediaDir } = await startWall();
  try {
    const first = (await get(`${base}/api/state`)).slug;
    put(mediaDir, 'bg.webm');
    await send('POST', `${base}/api/library/add`, { file: 'bg.webm', name: 'Sunrise' });
    await send('POST', `${base}/api/shows`, { name: 'Other' });
    const e = await entry(base, 'bg.webm');
    assert.equal(e.name, 'Sunrise');
    assert.deepEqual(e.shows, [first]);
    assert.equal(e.inShow, null);
  } finally { await wall.stop(); }
});

test('library/add: adds an existing file to the open show with the right record', async () => {
  const { wall, base, mediaDir } = await startWall();
  try {
    put(mediaDir, 'clip.webm', '12345');
    const r = await send('POST', `${base}/api/library/add`, { file: 'clip.webm' });
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, true);
    assert.equal(r.body.added, true);
    assert.match(r.body.media.id, /^m_/);
    assert.equal(r.body.media.file, 'clip.webm');
    assert.equal(r.body.media.name, 'clip');
    assert.equal(r.body.media.kind, 'video');
    assert.equal(r.body.media.size, 5);
    assert.deepEqual((await showMedia(base)).map((x) => x.id), [r.body.media.id]);
    assert.deepEqual(listDir(mediaDir), ['clip.webm'], 'no copy is made');
    const named = await send('POST', `${base}/api/library/add`, { file: 'clip.webm', name: 'ignored' });
    assert.equal(named.body.added, false);
    assert.equal(named.body.media.name, 'clip', 'an existing record is returned unchanged');
  } finally { await wall.stop(); }
});

test('library/add: optional name is used', async () => {
  const { wall, base, mediaDir } = await startWall();
  try {
    put(mediaDir, 'clip.webm');
    const r = await send('POST', `${base}/api/library/add`, { file: 'clip.webm', name: 'Intro' });
    assert.equal(r.body.media.name, 'Intro');
    assert.equal((await showMedia(base))[0].name, 'Intro');
  } finally { await wall.stop(); }
});

test('library/add: idempotent, same id, added:false, show has one record', async () => {
  const { wall, base, mediaDir } = await startWall();
  try {
    put(mediaDir, 'clip.webm');
    const one = await send('POST', `${base}/api/library/add`, { file: 'clip.webm' });
    const two = await send('POST', `${base}/api/library/add`, { file: 'clip.webm' });
    assert.equal(one.body.added, true);
    assert.equal(two.status, 200);
    assert.equal(two.body.added, false);
    assert.equal(two.body.media.id, one.body.media.id);
    assert.equal((await showMedia(base)).length, 1);
  } finally { await wall.stop(); }
});

test('library/add: rejects traversal, subfolders, dot-files, unknown files and unsupported types with 404 and changes nothing', async () => {
  const { wall, base, mediaDir, dataDir } = await startWall();
  try {
    put(mediaDir, '.hidden.mp4');
    put(mediaDir, 'notes.txt');
    fs.mkdirSync(path.join(mediaDir, 'a'));
    put(path.join(mediaDir, 'a'), 'b.mp4');
    put(dataDir, 'x.mp4'); // exists one level up: '../x.mp4' must not reach it
    const before = JSON.stringify(await showMedia(base));
    const dirBefore = listDir(mediaDir);
    for (const file of ['../x.mp4', '../x', 'a/b', 'a/b.mp4', '..\\x.mp4', '.hidden.mp4', 'missing.mp4', 'notes.txt', '', undefined, 42, null]) {
      const r = await send('POST', `${base}/api/library/add`, { file });
      assert.equal(r.status, 404, `file=${JSON.stringify(file)}`);
      assert.equal(r.body.ok, false);
    }
    assert.equal((await send('POST', `${base}/api/library/add`, {})).status, 404);
    assert.equal(JSON.stringify(await showMedia(base)), before);
    assert.deepEqual(listDir(mediaDir), dirBefore);
    assert.ok(fs.existsSync(path.join(dataDir, 'x.mp4')));
  } finally { await wall.stop(); }
});

test('library delete: 409 with show names while the open show uses it, then deletes once unused', async () => {
  const { wall, base, mediaDir } = await startWall();
  try {
    put(mediaDir, 'clip.webm');
    const name = (await get(`${base}/api/state`)).show.name;
    const m = (await send('POST', `${base}/api/library/add`, { file: 'clip.webm' })).body.media;
    const r = await send('DELETE', `${base}/api/library/clip.webm`);
    assert.equal(r.status, 409);
    assert.equal(r.body.ok, false);
    assert.deepEqual(r.body.shows, [name]);
    assert.ok(r.body.error.includes(name));
    assert.ok(fs.existsSync(path.join(mediaDir, 'clip.webm')));
    // Remove from the show: the file stays, then the library delete works.
    assert.equal((await send('DELETE', `${base}/api/media/${m.id}`)).body.ok, true);
    assert.ok(fs.existsSync(path.join(mediaDir, 'clip.webm')));
    const ok = await send('DELETE', `${base}/api/library/clip.webm`);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.ok, true);
    assert.ok(!fs.existsSync(path.join(mediaDir, 'clip.webm')));
    assert.equal(await entry(base, 'clip.webm'), undefined);
  } finally { await wall.stop(); }
});

test('library delete: 409 while a CLOSED show uses it, naming that show; deletes after it is removed there', async () => {
  const { wall, base, mediaDir } = await startWall();
  try {
    const first = (await get(`${base}/api/state`)).slug;
    const firstName = (await get(`${base}/api/state`)).show.name;
    put(mediaDir, 'clip.webm'); put(mediaDir, 'both.webm');
    await send('POST', `${base}/api/library/add`, { file: 'clip.webm' });
    await send('POST', `${base}/api/library/add`, { file: 'both.webm' });
    await send('POST', `${base}/api/shows`, { name: 'Second' });
    await send('POST', `${base}/api/library/add`, { file: 'both.webm' });
    const r = await send('DELETE', `${base}/api/library/clip.webm`);
    assert.equal(r.status, 409);
    assert.deepEqual(r.body.shows, [firstName]);
    const both = await send('DELETE', `${base}/api/library/both.webm`);
    assert.equal(both.status, 409);
    assert.deepEqual(both.body.shows.sort(), [firstName, 'Second'].sort(), 'open and closed shows are both named');
    assert.ok(fs.existsSync(path.join(mediaDir, 'clip.webm')) && fs.existsSync(path.join(mediaDir, 'both.webm')));
    // Reopen the first show and remove its use.
    await send('POST', `${base}/api/shows/open`, { slug: first });
    const m = (await showMedia(base)).find((x) => x.file === 'clip.webm');
    await send('DELETE', `${base}/api/media/${m.id}`);
    assert.equal((await send('DELETE', `${base}/api/library/clip.webm`)).body.ok, true);
    assert.ok(!fs.existsSync(path.join(mediaDir, 'clip.webm')));
  } finally { await wall.stop(); }
});

test('library delete: unused file deletes; paths, dot-files, unsupported types and unknown names are refused with 404 and nothing is removed', async () => {
  const { wall, base, mediaDir, dataDir } = await startWall();
  try {
    put(mediaDir, 'free.webm'); put(mediaDir, '.hidden.mp4'); put(mediaDir, 'notes.txt'); put(dataDir, 'x.mp4');
    const before = listDir(mediaDir);
    for (const f of ['..%2Fx.mp4', 'a%2Fb.mp4', '.hidden.mp4', 'notes.txt', 'nope.mp4']) {
      const r = await send('DELETE', `${base}/api/library/${f}`);
      if (f === 'nope.mp4') { assert.equal(r.status, 200, 'a missing supported file is a harmless no-op'); continue; }
      assert.equal(r.status, 404, f);
    }
    assert.deepEqual(listDir(mediaDir), before);
    assert.ok(fs.existsSync(path.join(dataDir, 'x.mp4')));
    assert.equal((await send('DELETE', `${base}/api/library/free.webm`)).body.ok, true);
    assert.ok(!fs.existsSync(path.join(mediaDir, 'free.webm')));
  } finally { await wall.stop(); }
});

test('DELETE /api/media/:id removes from the show only: file stays in media/ and in the library, unknown id is 404', async () => {
  const { wall, base, mediaDir } = await startWall();
  try {
    put(mediaDir, 'clip.webm');
    const m = (await send('POST', `${base}/api/library/add`, { file: 'clip.webm' })).body.media;
    assert.equal((await send('DELETE', `${base}/api/media/${m.id}`)).body.ok, true);
    assert.deepEqual(await showMedia(base), []);
    assert.ok(fs.existsSync(path.join(mediaDir, 'clip.webm')));
    const e = await entry(base, 'clip.webm');
    assert.ok(e);
    assert.deepEqual(e.shows, []);
    assert.equal(e.inShow, null);
    assert.equal((await send('DELETE', `${base}/api/media/${m.id}`)).status, 404);
    // And it can be added back, with a new record.
    const again = await send('POST', `${base}/api/library/add`, { file: 'clip.webm' });
    assert.equal(again.body.added, true);
  } finally { await wall.stop(); }
});

test('DELETE /api/media/:id keeps a file another show uses (and the file stays too)', async () => {
  const { wall, base, mediaDir } = await startWall();
  try {
    put(mediaDir, 'clip.webm');
    await send('POST', `${base}/api/library/add`, { file: 'clip.webm' });
    await send('POST', `${base}/api/shows`, { name: 'Second' });
    const m = (await send('POST', `${base}/api/library/add`, { file: 'clip.webm' })).body.media;
    await send('DELETE', `${base}/api/media/${m.id}`);
    assert.ok(fs.existsSync(path.join(mediaDir, 'clip.webm')));
    assert.equal((await send('DELETE', `${base}/api/library/clip.webm`)).status, 409, 'the first show still uses it');
  } finally { await wall.stop(); }
});

test('upload still works: file lands in media/, is in the show and appears in the library', async () => {
  const { wall, base, mediaDir } = await startWall();
  try {
    const slug = (await get(`${base}/api/state`)).slug;
    const up = await upload(base, 'My Loop.webm', 'x'.repeat(100));
    assert.equal(up.status, 200);
    assert.equal(up.body.ok, true);
    const m = up.body.media;
    assert.equal(m.file, 'My Loop.webm');
    assert.equal(m.kind, 'video');
    assert.equal(m.size, 100);
    assert.equal(fs.statSync(path.join(mediaDir, m.file)).size, 100);
    assert.deepEqual((await showMedia(base)).map((x) => x.id), [m.id]);
    const e = await entry(base, m.file);
    assert.equal(e.size, 100);
    assert.deepEqual(e.shows, [slug]);
    assert.equal(e.inShow, m.id);
    // A second upload of the same name gets a new file name, and an unsupported type is refused.
    const up2 = await upload(base, 'My Loop.webm');
    assert.notEqual(up2.body.media.file, m.file);
    assert.equal((await upload(base, 'virus.exe')).status, 400);
    assert.equal((await lib(base)).length, 2);
  } finally { await wall.stop(); }
});
