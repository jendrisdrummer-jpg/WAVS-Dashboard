// GET /api/check (pre-service check), contract 0.2.4. Level: browser-less engine tests (node, HTTP + WebSocket against a real engine).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { createWall } from '../engine/server.js';
import { defaultLayers } from '../engine/show.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(20); }
  throw new Error('timed out waiting');
}
async function start() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wall-check-'));
  const wall = createWall({ dataDir, port: 0, oscPort: false, log: () => {} });
  const port = await wall.start();
  const base = `http://127.0.0.1:${port}`;
  const j = async (method, url, body) => {
    const r = await fetch(base + url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };
  const check = () => j('GET', '/api/check').then((r) => r.body);
  /** Replace parts of the open show. Lyrics default to off so the lyrics checks don't interfere unless asked. */
  const put = async (patch, lyricsSource = 'off') => {
    const st = (await j('GET', '/api/state')).body;
    const r = await j('PUT', '/api/show', { slug: st.slug, show: { ...st.show, layers: defaultLayers(4), lyrics: { ...st.show.lyrics, source: lyricsSource }, ...patch } });
    assert.equal(r.status, 200);
  };
  /** Media can only join a show through the library (PUT /api/show ignores media changes): put the file on disk, add it, return its id. */
  const addMedia = async (file) => {
    fs.mkdirSync(path.join(dataDir, 'media'), { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'media', file), 'x');
    const r = await j('POST', '/api/library/add', { file });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.media.id;
  };
  const withMain = async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?role=output&main=1`);
    await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
    await until(() => wall.live.outputs >= 1);
    return ws;
  };
  return { wall, dataDir, check, put, addMedia, j, withMain };
}
const kinds = (c, kind) => c.problems.filter((p) => p.kind === kind);

test('check: a clean show with scenes and an output has no problems (apart from disk)', async () => {
  const t = await start();
  try {
    const m1 = await t.addMedia('a.webm');
    await t.put({ cues: [{ id: 'c1', name: 'Alpha', kind: 'media', mediaId: m1, layer: 'l1' }],
      scenes: [{ id: 's1', kind: 'scene', name: 'Open', set: { l1: 'c1' } }] });
    const ws = await t.withMain();
    const c = await t.check();
    assert.deepEqual(c.problems.filter((p) => p.kind !== 'disk'), []);
    assert.equal(typeof c.at, 'number');
    if (!c.problems.length) assert.equal(c.ok, true);
    ws.close();
  } finally { await t.wall.stop(); }
});

test('check: a media cue whose file is missing on disk is an error on the cue and on the scene using it', async () => {
  const t = await start();
  try {
    const m1 = await t.addMedia('gone.webm');
    fs.unlinkSync(path.join(t.dataDir, 'media', 'gone.webm'));
    await t.put({ cues: [{ id: 'c1', name: 'Gone clip', kind: 'media', mediaId: m1, layer: 'l2' }],
      scenes: [{ id: 's1', kind: 'scene', name: 'Sermon', set: { l2: 'c1' } }] });
    const c = await t.check();
    const cue = kinds(c, 'cue');
    assert.equal(cue.length, 1);
    assert.equal(cue[0].level, 'error'); assert.equal(cue[0].cueId, 'c1');
    assert.match(cue[0].text, /Gone clip/); assert.match(cue[0].text, /gone\.webm/); assert.match(cue[0].text, /layer 2/);
    const sc = kinds(c, 'scene');
    assert.equal(sc.length, 1);
    assert.equal(sc[0].level, 'error'); assert.equal(sc[0].sceneId, 's1'); assert.equal(sc[0].cueId, 'c1'); assert.equal(sc[0].layer, 'l2');
    assert.match(sc[0].text, /Sermon/);
    assert.equal(c.ok, false);
    // The file appears: both problems go away.
    fs.writeFileSync(path.join(t.dataDir, 'media', 'gone.webm'), 'x');
    const c2 = await t.check();
    assert.equal(kinds(c2, 'cue').length + kinds(c2, 'scene').length, 0);
  } finally { await t.wall.stop(); }
});

test('check: a cue whose media record was removed is an error; a scene on a stack layer using it too', async () => {
  const t = await start();
  try {
    const m1 = await t.addMedia('orphan.webm');
    await t.put({ cues: [{ id: 'c1', name: 'Orphan', kind: 'media', mediaId: m1, layer: 'l1' }],
      scenes: [{ id: 's1', kind: 'scene', name: 'Welcome', set: { l1: { on: ['c1'], only: false } } }] });
    assert.equal((await t.j('DELETE', `/api/media/${m1}`)).status, 200); // record removed, file stays in the library
    assert.equal(fs.existsSync(path.join(t.dataDir, 'media', 'orphan.webm')), true);
    const c = await t.check();
    const cue = kinds(c, 'cue');
    assert.equal(cue.length, 1);
    assert.equal(cue[0].level, 'error'); assert.match(cue[0].text, /media was removed/);
    const sc = kinds(c, 'scene');
    assert.equal(sc.length, 1);
    assert.equal(sc[0].level, 'error'); assert.equal(sc[0].cueId, 'c1');
    assert.equal(c.ok, false);
  } finally { await t.wall.stop(); }
});

test('check: a scene that changes nothing (lyrics keep) is a warning; a scene turning lyrics on is not "empty"', async () => {
  const t = await start();
  try {
    await t.put({ scenes: [{ id: 's1', kind: 'scene', name: 'Blank', set: {}, lyrics: 'keep' }, { id: 's2', kind: 'scene', name: 'Words', set: {}, lyrics: 'off' }] });
    const c = await t.check();
    const sc = kinds(c, 'scene');
    assert.equal(sc.length, 1, JSON.stringify(c.problems));
    assert.equal(sc[0].level, 'warn'); assert.equal(sc[0].sceneId, 's1'); assert.match(sc[0].text, /Blank/);
    assert.equal(c.problems.some((p) => p.kind === 'show'), false, 'there are scenes');
  } finally { await t.wall.stop(); }
});

test('check: no scenes is a warning; a header alone does not count as a scene', async () => {
  const t = await start();
  try {
    await t.put({ scenes: [] });
    let c = await t.check();
    let p = kinds(c, 'show');
    assert.equal(p.length, 1); assert.equal(p[0].level, 'warn');
    await t.put({ scenes: [{ id: 'h1', kind: 'header', name: 'Worship' }] });
    c = await t.check();
    assert.equal(kinds(c, 'show').length, 1, 'headers only = still no scenes');
    await t.put({ scenes: [{ id: 'h1', kind: 'header', name: 'Worship' }, { id: 's1', kind: 'scene', name: 'Go', set: { l1: null } }] });
    c = await t.check();
    assert.equal(kinds(c, 'show').length, 0);
  } finally { await t.wall.stop(); }
});

test('check: scenes turn lyrics on while the source is Off is a warning', async () => {
  const t = await start();
  try {
    await t.put({ scenes: [{ id: 's1', kind: 'scene', name: 'Song', set: { l1: null }, lyrics: 'on' }] });
    let c = await t.check();
    let p = kinds(c, 'lyrics');
    assert.equal(p.length, 1); assert.equal(p[0].level, 'warn'); assert.match(p[0].text, /Off/);
    // No scene wants lyrics: no warning.
    await t.put({ scenes: [{ id: 's1', kind: 'scene', name: 'Song', set: { l1: null }, lyrics: 'off' }] });
    c = await t.check();
    assert.equal(kinds(c, 'lyrics').length, 0);
  } finally { await t.wall.stop(); }
});

test('check: lyrics source set but ProPresenter not online is an error, and clears once it is online', async () => {
  const t = await start();
  try {
    // 'capture' needs no ProPresenter host, so the engine does not try to connect; pp state stays 'off'.
    await t.put({ scenes: [{ id: 's1', kind: 'scene', name: 'Song', set: { l1: null }, lyrics: 'on' }] }, 'capture');
    assert.equal(t.wall.live.pp.state, 'off');
    let c = await t.check();
    let p = kinds(c, 'lyrics');
    assert.equal(p.length, 1, JSON.stringify(c.problems));
    assert.equal(p[0].level, 'error'); assert.match(p[0].text, /ProPresenter/);
    assert.equal(c.ok, false);
    assert.equal(c.problems.some((q) => q.level === 'warn' && q.kind === 'lyrics'), false, 'source is set, so no "source is Off" warning');
    // The error text carries ProPresenter's own error when there is one.
    t.wall.live.pp = { state: 'error', error: 'connection refused' };
    c = await t.check();
    assert.match(kinds(c, 'lyrics')[0].text, /connection refused/);
    t.wall.live.pp = { state: 'online', error: null };
    c = await t.check();
    assert.equal(kinds(c, 'lyrics').length, 0);
  } finally { await t.wall.stop(); }
});

test('check: no output window is an error; connecting a main output WebSocket clears it, closing brings it back', async () => {
  const t = await start();
  try {
    await t.put({ scenes: [{ id: 's1', kind: 'scene', name: 'Go', set: { l1: null } }] });
    let c = await t.check();
    let p = kinds(c, 'output');
    assert.equal(p.length, 1); assert.equal(p[0].level, 'error');
    assert.equal(c.ok, false);
    const ws = await t.withMain();
    c = await t.check();
    assert.equal(kinds(c, 'output').length, 0);
    assert.equal(c.problems.some((q) => q.level === 'error' && q.kind !== 'disk'), false);
    ws.close();
    await until(() => t.wall.live.outputs === 0);
    assert.equal(kinds(await t.check(), 'output').length, 1);
  } finally { await t.wall.stop(); }
});

test('check: saveError is reported as an error with the engine\'s own text', async () => {
  const t = await start();
  try {
    t.wall.live.saveError = 'Saving failed: disk full. Changes are kept in memory.';
    const c = await t.check();
    const p = kinds(c, 'save');
    assert.equal(p.length, 1);
    assert.equal(p[0].level, 'error'); assert.match(p[0].text, /disk full/);
    assert.equal(c.ok, false);
    t.wall.live.saveError = null;
    assert.equal(kinds(await t.check(), 'save').length, 0);
  } finally { await t.wall.stop(); }
});

test('check: ok is false only with errors (warnings alone leave ok true)', async () => {
  const t = await start();
  try {
    // Warnings only: no scenes, a scene wanting lyrics with the source off; plus a connected output.
    await t.put({ scenes: [{ id: 's1', kind: 'scene', name: 'Song', set: { l1: null }, lyrics: 'on' }, { id: 's2', kind: 'scene', name: 'Nothing', set: {}, lyrics: 'keep' }] });
    const ws = await t.withMain();
    const c = await t.check();
    const non = c.problems.filter((p) => p.kind !== 'disk');
    assert.ok(non.length >= 2 && non.every((p) => p.level === 'warn'), JSON.stringify(non));
    if (!c.problems.some((p) => p.level === 'error')) assert.equal(c.ok, true);
    // Add one error: ok flips.
    t.wall.live.saveError = 'Saving failed: x';
    assert.equal((await t.check()).ok, false);
    ws.close();
  } finally { await t.wall.stop(); }
});

test('check: is read-only (the show revision and live state do not change)', async () => {
  const t = await start();
  try {
    const st = async () => { const b = (await t.j('GET', '/api/state')).body; return JSON.stringify({ rev: b.rev, show: b.show, layers: b.live.layers }); };
    const before = await st();
    await t.check(); await t.check();
    assert.equal(await st(), before);
  } finally { await t.wall.stop(); }
});
