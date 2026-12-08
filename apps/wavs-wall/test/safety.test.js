// Regression tests for the engine safety fixes (commit 3bdcba7). Level: browser-less engine tests (node).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { createWall } from '../engine/server.js';
import { normalizeShow, resolveCue, resolveScene, defaultLayers } from '../engine/show.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(20); }
  throw new Error('timed out waiting');
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wall-safety-'));
async function startWall(extra = {}) {
  const dataDir = extra.dataDir || tmp();
  const wall = createWall({ dataDir, port: 0, oscPort: false, log: () => {}, ...extra });
  const port = await wall.start();
  return { wall, dataDir, port, base: `http://127.0.0.1:${port}` };
}
/** A raw HTTP request, so tests can send Sec-Fetch-Site / Origin (fetch forbids them). */
function req(port, method, url, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, method, path: url, headers: { ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      let t = ''; res.on('data', (c) => (t += c));
      res.on('end', () => { let j = null; try { j = JSON.parse(t); } catch { /* not json */ } resolve({ status: res.statusCode, body: j }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}
const state = (port) => req(port, 'GET', '/api/state').then((r) => r.body);
const CUES = [{ id: 'a', name: 'Alpha', layer: 'l1' }, { id: 'b', name: 'Beta', layer: 'l2' }];
async function withCues(port) {
  const st = await state(port);
  const r = await req(port, 'PUT', '/api/show', { body: { slug: st.slug, show: { ...st.show, layers: defaultLayers(4), lyrics: { ...st.show.lyrics, source: 'off' }, cues: CUES } } });
  assert.equal(r.status, 200);
}
function openWs(port, query = '', headers = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws${query}`, { headers });
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
    ws.once('unexpected-response', (_q, res) => reject(Object.assign(new Error(`HTTP ${res.statusCode}`), { status: res.statusCode })));
  });
}

test('websocket: junk messages do not crash the engine', async () => {
  const { wall, port } = await startWall();
  try {
    const ws = await openWs(port);
    for (const raw of ['null', '1', '[]', '"x"', '{}', '{"type":"cmd"}', 'not json', '{"type":"cmd","name":"fire","args":[null]}']) ws.send(raw);
    await wait(150);
    assert.equal(ws.readyState, WebSocket.OPEN, 'the socket is still open');
    assert.equal((await req(port, 'GET', '/api/state')).status, 200, 'the engine still answers');
    ws.close();
  } finally { await wall.stop(); }
});

test('startup: a truncated show file is kept aside, never overwritten', async () => {
  const dataDir = tmp();
  fs.mkdirSync(path.join(dataDir, 'shows'), { recursive: true });
  const bytes = '{"name":"Sunday","cues":[{"id":"a","na';
  fs.writeFileSync(path.join(dataDir, 'shows', 'sunday.json'), bytes);
  fs.writeFileSync(path.join(dataDir, 'current.json'), JSON.stringify({ show: 'sunday' }));
  const { wall, port } = await startWall({ dataDir });
  try {
    const files = fs.readdirSync(path.join(dataDir, 'shows'));
    const corrupt = files.filter((f) => f.startsWith('sunday.json.corrupt-'));
    assert.equal(corrupt.length, 1, `files: ${files}`);
    assert.equal(fs.readFileSync(path.join(dataDir, 'shows', corrupt[0]), 'utf8'), bytes, 'original bytes kept');
    assert.equal(typeof wall.live.showProblem, 'string');
    assert.equal(typeof (await state(port)).live.showProblem, 'string');
    // A later save must not touch the corrupt copy.
    wall.flush();
    assert.equal(fs.readFileSync(path.join(dataDir, 'shows', corrupt[0]), 'utf8'), bytes);
  } finally { await wall.stop(); }
});

test('PUT /api/show refuses partial bodies and another show', async () => {
  const { wall, port } = await startWall();
  try {
    await withCues(port);
    const fire = await req(port, 'GET', '/api/fire/a');
    assert.equal(fire.status, 200);
    const before = await state(port);
    const showBefore = JSON.stringify(before.show);
    const layersBefore = JSON.stringify(before.live.layers);
    assert.ok(before.live.layers.l1, 'something is on layer 1');
    for (const body of [{}, { show: null }, { show: [] }, { show: { cues: 'x' } }, { show: { cues: [] } }, { show: 'x' }]) {
      const r = await req(port, 'PUT', '/api/show', { body });
      assert.equal(r.status, 400, JSON.stringify(body));
    }
    const other = await req(port, 'PUT', '/api/show', { body: { slug: 'another-show', show: before.show } });
    assert.equal(other.status, 409);
    const after = await state(port);
    assert.equal(JSON.stringify(after.show), showBefore, 'show unchanged');
    assert.equal(JSON.stringify(after.live.layers), layersBefore, 'live layers unchanged');
    assert.equal(after.show.cues.length, 2);
  } finally { await wall.stop(); }
});

test('cross-site requests are refused; Companion and same-origin are allowed', async () => {
  const { wall, port } = await startWall();
  try {
    const host = `127.0.0.1:${port}`;
    const blackout = async () => (await state(port)).live.blackout;
    assert.equal(await blackout(), false);
    let r = await req(port, 'GET', '/api/blackout/on', { headers: { 'sec-fetch-site': 'cross-site' } });
    assert.equal(r.status, 403);
    assert.equal(await blackout(), false, 'blackout unchanged');
    r = await req(port, 'GET', '/api/blackout/on', { headers: { 'sec-fetch-site': 'same-site' } });
    assert.equal(r.status, 403, 'same-site (another port or host) is not same-origin');
    r = await req(port, 'POST', '/api/panic', { headers: { origin: 'http://evil.example' } });
    assert.equal(r.status, 403);
    r = await req(port, 'POST', '/api/panic', { headers: { origin: 'null' } });
    assert.equal(r.status, 403);
    assert.equal(await blackout(), false);
    // Allowed: same-origin page, address-bar navigation, and Companion (no headers).
    r = await req(port, 'POST', '/api/panic', { headers: { origin: `http://${host}`, 'sec-fetch-site': 'same-origin' } });
    assert.equal(r.status, 200);
    r = await req(port, 'GET', '/api/blackout/off', { headers: { 'sec-fetch-site': 'none' } });
    assert.equal(r.status, 200);
    r = await req(port, 'GET', '/api/blackout/on');
    assert.equal(r.status, 200);
    assert.equal(await blackout(), true, 'a header-less request still works');
  } finally { await wall.stop(); }
});

test('cross-site WebSocket is refused; same-origin connects', async () => {
  const { wall, port } = await startWall();
  try {
    await assert.rejects(openWs(port, '', { Origin: 'http://evil.example' }), (e) => [401, 403].includes(e.status)); // ws answers 401 when verifyClient says no
    await assert.rejects(openWs(port, '', { Origin: 'null' }));
    await assert.rejects(openWs(port, '', { 'Sec-Fetch-Site': 'cross-site' }));
    const ws = await openWs(port, '', { Origin: `http://127.0.0.1:${port}` });
    assert.equal(ws.readyState, WebSocket.OPEN);
    ws.close();
    const ws2 = await openWs(port);
    ws2.close();
  } finally { await wall.stop(); }
});

test('fire over websocket: a cue object not in the show is an error', async () => {
  const { wall, port } = await startWall();
  try {
    await withCues(port);
    const ws = await openWs(port);
    const replies = [];
    ws.on('message', (d) => replies.push(JSON.parse(d)));
    ws.send(JSON.stringify({ type: 'cmd', name: 'fire', reqId: 1, args: [{ id: 'zz', layer: 'l1', name: 'Made up', media: 'x.mp4' }, { layer: 'l1' }] }));
    ws.send(JSON.stringify({ type: 'cmd', name: 'fire', reqId: 2, args: [{ id: 'zz', layer: 'l1' }] }));
    await until(() => replies.length >= 2 || replies.some((m) => m.reqId === 2));
    const err = replies.find((m) => m.reqId === 2);
    assert.equal(err.type, 'error', JSON.stringify(replies));
    assert.equal(wall.live.layers.l1, null, 'layer unchanged');
    // A real cue object still works.
    ws.send(JSON.stringify({ type: 'cmd', name: 'fire', reqId: 3, args: [{ id: 'a' }] }));
    await until(() => wall.live.layers.l1?.cueId === 'a');
    ws.close();
  } finally { await wall.stop(); }
});

test('resolveCue / resolveScene return null fast for a huge string', () => {
  const s = normalizeShow({ cues: CUES });
  const big = 'a1 '.repeat(34_000) + '!'; // ~100 KB
  for (const fn of [resolveCue, resolveScene]) {
    const t0 = performance.now();
    assert.equal(fn(s, big), null);
    assert.ok(performance.now() - t0 < 50, `${fn.name} took ${performance.now() - t0} ms`);
  }
  assert.equal(resolveCue(s, 'alpha').id, 'a', 'normal lookups still work');
});

test('mediaError: only the main output reports it; cleared by a new cue or clear all', async () => {
  const { wall, port } = await startWall();
  try {
    await withCues(port);
    const main = await openWs(port, '?role=output&main=1');
    const side = await openWs(port, '?role=output');
    await until(() => wall.live.outputs === 2);
    const err = (layer, error = 'decode failed') => ({ type: 'mediaError', layer, cueId: 'a', error });
    side.send(JSON.stringify(err('l1')));
    main.send(JSON.stringify(err('nope')));
    main.send(JSON.stringify({ type: 'mediaError', layer: 5 }));
    await wait(150);
    assert.equal(wall.live.mediaError, null, 'non-main, unknown layer and bad layer type are ignored');
    main.send(JSON.stringify(err('l1')));
    await until(() => wall.live.mediaError);
    assert.equal(wall.live.mediaError.layer, 'l1');
    assert.equal(wall.live.mediaError.cueId, 'a');
    assert.equal(wall.live.mediaError.error, 'decode failed');
    assert.equal((await state(port)).live.mediaError.layer, 'l1');
    // Firing on another layer keeps it; firing on that layer clears it.
    await req(port, 'GET', '/api/fire/b');
    assert.ok(wall.live.mediaError);
    await req(port, 'GET', '/api/fire/a');
    assert.equal(wall.live.mediaError, null);
    // Clear all clears it too.
    main.send(JSON.stringify(err('l1')));
    await until(() => wall.live.mediaError);
    await req(port, 'POST', '/api/clear');
    assert.equal(wall.live.mediaError, null, 'clear all');
    main.close(); side.close();
  } finally { await wall.stop(); }
});

test('devices: ignored from a non-main output, accepted from the main one', async () => {
  const { wall, port } = await startWall();
  try {
    const main = await openWs(port, '?role=output&main=1');
    const side = await openWs(port, '?role=output');
    await until(() => wall.live.outputs === 2);
    const msg = (label) => JSON.stringify({ type: 'devices', video: [{ id: 'v', label }], audioout: [] });
    const before = wall.live.devices;
    side.send(msg('from side'));
    await wait(150);
    assert.equal(wall.live.devices, before, 'ignored');
    main.send(msg('from main'));
    await until(() => wall.live.devices?.video?.[0]?.label === 'from main');
    main.close(); side.close();
  } finally { await wall.stop(); }
});

test('show backups: one a minute, newest 10 kept', async () => {
  const { wall, port, dataDir } = await startWall();
  try {
    const dir = path.join(dataDir, 'show-backups');
    const slug = (await state(port)).slug;
    const list = () => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.startsWith(`${slug}-`)).sort() : []);
    await withCues(port); // the first edit's save backs up the file that was there
    await until(() => list().length >= 1, 2000);
    const n1 = list().length;
    assert.equal(n1, 1);
    // More edits inside a minute add no backup.
    for (let i = 0; i < 3; i++) { await req(port, 'PUT', '/api/show', { body: { slug, show: { ...(await state(port)).show, name: `edit ${i}` } } }); await wait(400); }
    assert.equal(list().length, n1, 'at most one backup a minute');
  } finally { await wall.stop(); }
  // Pre-create 12 old backups, restart, edit: the oldest are pruned to 10 in total.
  const dataDir2 = tmp();
  const dir2 = path.join(dataDir2, 'show-backups');
  fs.mkdirSync(path.join(dataDir2, 'shows'), { recursive: true });
  fs.mkdirSync(dir2);
  fs.writeFileSync(path.join(dataDir2, 'shows', 'my-show.json'), JSON.stringify({ name: 'My show' }));
  const old = [];
  for (let i = 0; i < 12; i++) { const f = `my-show-${1_700_000_000_000 + i * 60_000}.json`; old.push(f); fs.writeFileSync(path.join(dir2, f), '{}'); }
  fs.writeFileSync(path.join(dir2, 'other-1700000000000.json'), '{}'); // another show's backup is left alone
  const w2 = await startWall({ dataDir: dataDir2 });
  try {
    const mine = () => fs.readdirSync(dir2).filter((f) => f.startsWith('my-show-')).sort();
    const st = await state(w2.port);
    await req(w2.port, 'PUT', '/api/show', { body: { slug: st.slug, show: { ...st.show, name: 'edit' } } });
    await until(() => mine().length > 0 && !mine().includes(old[0]), 3000);
    const kept = mine();
    assert.equal(kept.length, 10, `kept 10, got ${kept.length}`);
    assert.ok(kept.includes(old[11]) && !kept.includes(old[1]), 'oldest removed, newest kept');
    assert.ok(kept.some((f) => !old.includes(f)), 'a fresh backup was made');
    assert.ok(fs.existsSync(path.join(dir2, 'other-1700000000000.json')), 'other shows untouched');
  } finally { await w2.wall.stop(); }
});

test('wall.flush() writes a pending show edit and the live state at once', async () => {
  const { wall, port, dataDir } = await startWall();
  try {
    await withCues(port);
    await wait(500); // let the first save settle
    const st = await state(port);
    const edited = { ...st.show, name: 'Edited just now' };
    await req(port, 'PUT', '/api/show', { body: { slug: st.slug, show: edited } });
    await req(port, 'GET', '/api/fire/a');
    const showFile = path.join(dataDir, 'shows', `${st.slug}.json`);
    assert.notEqual(JSON.parse(fs.readFileSync(showFile, 'utf8')).name, 'Edited just now', 'not saved yet (300 ms debounce)');
    wall.flush();
    assert.equal(JSON.parse(fs.readFileSync(showFile, 'utf8')).name, 'Edited just now');
    const liveFile = fs.readdirSync(dataDir).find((f) => /live/.test(f));
    assert.ok(liveFile, `live file in ${fs.readdirSync(dataDir)}`);
    const live = JSON.parse(fs.readFileSync(path.join(dataDir, liveFile), 'utf8'));
    assert.equal(live.layers.l1.cueId, 'a');
  } finally { await wall.stop(); }
});

test('saveError: set when the shows folder is unwritable, cleared after a good save', { skip: process.getuid?.() === 0 || process.platform === 'win32' ? 'needs a non-root user' : false }, async () => {
  const { wall, port, dataDir } = await startWall();
  const showsDir = path.join(dataDir, 'shows');
  try {
    const st = await state(port);
    fs.chmodSync(showsDir, 0o555);
    await req(port, 'PUT', '/api/show', { body: { slug: st.slug, show: { ...st.show, name: 'cannot save' } } });
    await until(() => wall.live.saveError, 3000);
    assert.match(wall.live.saveError, /Saving failed/);
    assert.match((await state(port)).live.saveError, /Saving failed/);
    fs.chmodSync(showsDir, 0o755);
    await req(port, 'PUT', '/api/show', { body: { slug: st.slug, show: { ...st.show, name: 'can save' } } });
    await until(() => wall.live.saveError === null, 3000);
  } finally { fs.chmodSync(showsDir, 0o755); await wall.stop(); }
});
