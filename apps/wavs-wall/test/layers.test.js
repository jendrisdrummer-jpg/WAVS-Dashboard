/**
 * Contract 0.2: numbered layers + the service list. Level: browser-less engine tests (HTTP, OSC and WebSocket
 * against a real engine in a temp folder). Nothing here proves the output page; that is the Chromium / Electron / hardware levels.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { createWall } from '../engine/server.js';
import { normalizeShow, normalizeLayers, resolveLayer, resolveCue, resolveScene, defaultShow, defaultLayers, starterLayers, MAX_LAYERS } from '../engine/show.js';
import { buildOsc } from '../engine/osc.js';

const GENERIC = { target: 'all', fit: 'cover', loop: true, audio: false, end: 'loop' };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wall-l-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(20); }
  throw new Error('timed out waiting');
}
const get = (url) => fetch(url).then((r) => r.json());
const put = (url, body) => fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
async function startWall(extra = {}) {
  const dataDir = tmp();
  const wall = createWall({ dataDir, port: 0, oscPort: false, log: () => {}, ...extra });
  const port = await wall.start();
  return { wall, base: `http://127.0.0.1:${port}`, dataDir };
}
const ids = (list) => list.map((e) => e.cueId);

// Layers: Layer 1 (top) is a stack for titles; 2 clips; 3 camera; 4 backgrounds.
const LAYERS = [
  { id: 'l1', name: 'Titles', mode: 'stack' },
  { id: 'l2', name: 'Clips', mode: 'single' },
  { id: 'l3', name: 'Camera', mode: 'single' },
  { id: 'l4', name: 'Loops', mode: 'single' },
];
const CUES = [
  { id: 't1', name: 'Logo', layer: 'l1', kind: 'color' },
  { id: 't2', name: 'Socials', layer: 'l1', kind: 'color' },
  { id: 'clip', name: 'Walk In', layer: 'l2', kind: 'color', loop: false },
  { id: 'cam', name: 'Cam', layer: 'l3', kind: 'camera', loop: false },
  { id: 'bgA', name: 'Blue', layer: 'l4', kind: 'color' },
  { id: 'bgB', name: 'Red', layer: 'l4', kind: 'color' },
];
async function putShow(base, extra = {}) {
  const st = await get(`${base}/api/state`);
  const r = await put(`${base}/api/show`, { show: { ...st.show, lyrics: { ...st.show.lyrics, source: 'off' }, layers: LAYERS, cues: CUES, ...extra } });
  assert.equal(r.ok, true);
}

// ---------- normalizeLayers ----------
test('defaultLayers(n) and normalizeLayers(undefined) stay generic: Layer 1..n, all single, loop/cover/all screens', () => {
  const L = defaultLayers(4);
  assert.deepEqual(L.map((l) => l.id), ['l1', 'l2', 'l3', 'l4']);
  assert.deepEqual(L.map((l) => l.name), ['Layer 1', 'Layer 2', 'Layer 3', 'Layer 4']);
  assert.ok(L.every((l) => l.mode === 'single' && l.fade === 1 && l.opacity === 1));
  assert.deepEqual(L[0].defaults, { target: 'all', fit: 'cover', loop: true, audio: false, end: 'loop' });
  assert.equal(defaultLayers(2).length, 2);
  assert.deepEqual(normalizeShow({}).layers.map((l) => l.id), ['l1', 'l2', 'l3', 'l4'], 'an empty file is still generic');
  assert.deepEqual(normalizeShow({}).layers.map((l) => l.name), ['Layer 1', 'Layer 2', 'Layer 3', 'Layer 4']);
  assert.deepEqual(normalizeLayers(undefined).map((l) => l.id), ['l1', 'l2', 'l3', 'l4']);
});

test('defaultShow() starts with the starter layers: Graphics (stack), Video, Camera, Background, lyrics off', () => {
  const s = defaultShow();
  assert.deepEqual(s.layers.map((l) => l.id), ['l1', 'l2', 'l3', 'l4']);
  assert.deepEqual(s.layers.map((l) => l.name), ['Graphics', 'Video', 'Camera', 'Background']);
  assert.deepEqual(s.layers.map((l) => l.mode), ['stack', 'single', 'single', 'single']);
  assert.equal(s.layers[0].defaults.fit, 'contain');
  assert.deepEqual(s.layers[1].defaults, { target: 'all', fit: 'cover', loop: false, audio: true, end: 'clear' });
  assert.deepEqual(s.layers[2].defaults, GENERIC, 'Camera keeps the generic defaults');
  assert.deepEqual(s.layers[3].defaults, GENERIC, 'Background keeps the generic defaults');
  assert.equal(s.lyrics.source, 'off');
  assert.deepEqual(starterLayers().map((l) => l.name), ['Graphics', 'Video', 'Camera', 'Background']);
});

test('normalizeLayers: an 0.1 show converts to graphics (stack), video, camera, bg, top first, keeping its fades', () => {
  const s = normalizeShow({
    layers: { bg: { fade: 2.5, opacity: 0.4 }, video: { fade: 0 } },
    cues: [{ id: 'a', layer: 'bg' }, { id: 'b', layer: 'graphics' }, { id: 'c', layer: 'video' }, { id: 'd', layer: 'camera' }],
  });
  assert.deepEqual(s.layers.map((l) => l.id), ['graphics', 'video', 'camera', 'bg']);
  assert.deepEqual(s.layers.map((l) => l.mode), ['stack', 'single', 'single', 'single']);
  const by = Object.fromEntries(s.layers.map((l) => [l.id, l]));
  assert.equal(by.bg.fade, 2.5); assert.equal(by.bg.opacity, 0.4);
  assert.equal(by.video.fade, 0);
  assert.equal(by.camera.fade, 1);
  assert.equal(by.graphics.name, 'Graphics');
  assert.deepEqual(s.cues.map((c) => c.layer), ['bg', 'graphics', 'video', 'camera'], 'cues keep their layer ids');
  // Old play-once defaults for the Videos row still apply to a cue without its own values.
  const v = normalizeShow({ cues: [{ id: 'c', layer: 'video' }] }).cues[0];
  assert.equal(v.loop, false); assert.equal(v.audio, true); assert.equal(v.end, 'clear');
  // Old layer object with no cues still converts.
  assert.deepEqual(normalizeShow({ layers: { bg: {} } }).layers.map((l) => l.id), ['graphics', 'video', 'camera', 'bg']);
});

test('normalizeLayers: bad and duplicate ids, blank names, and the limit of 12', () => {
  const l = normalizeLayers([{ id: 'a', name: 'One' }, { id: 'a', name: 'Two' }, { id: 'all' }, { id: 'lyrics' }, { id: 'x y!' }, {}, null, { id: 'm', mode: 'wobble', fade: 999, opacity: -3, name: '   ' }]);
  const uniq = new Set(l.map((x) => x.id));
  assert.equal(uniq.size, l.length, 'ids are unique');
  assert.ok(!uniq.has('all') && !uniq.has('lyrics'), '"all" and "lyrics" are reserved');
  assert.ok(l.every((x) => /^[\w-]+$/.test(x.id)), 'ids are plain');
  assert.equal(l[0].id, 'a'); assert.equal(l[0].name, 'One');
  assert.equal(l[1].name, 'Two', 'a duplicate keeps its own name');
  const m = l.find((x) => x.id === 'm');
  assert.equal(m.mode, 'single'); assert.equal(m.fade, 30); assert.equal(m.opacity, 0);
  assert.equal(m.name, 'Layer 8', 'a blank name becomes "Layer <position>"');
  assert.equal(normalizeLayers(Array.from({ length: 30 }, (_, i) => ({ id: `q${i}` }))).length, MAX_LAYERS);
  assert.equal(MAX_LAYERS, 12);
  assert.deepEqual(normalizeLayers([]).map((x) => x.id), ['l1', 'l2', 'l3', 'l4'], 'an empty list is a new show');
});

test('normalizeLayers: a cue on a removed layer moves to the bottom layer', () => {
  const s = normalizeShow({ layers: [{ id: 'top' }, { id: 'mid' }, { id: 'floor' }], cues: [{ id: 'a', layer: 'gone' }, { id: 'b', layer: 'top' }, { id: 'c' }] });
  assert.deepEqual(s.cues.map((c) => c.layer), ['floor', 'top', 'floor']);
  // Triggers pointing at a removed layer fall back to the bottom layer too.
  const t = normalizeShow({ layers: [{ id: 'top' }, { id: 'floor' }], triggers: [{ action: 'clear', layer: 'gone' }, { action: 'clear', layer: 'all' }, { action: 'clear', layer: 'top' }] });
  assert.deepEqual(t.triggers.map((x) => x.layer), ['floor', 'all', 'top']);
});

// ---------- resolveLayer ----------
test('resolveLayer: id, name any case, number, "layer 2", "l2", unknown is null', () => {
  const show = normalizeShow({ layers: LAYERS });
  assert.equal(resolveLayer(show, 'l2'), 'l2');
  assert.equal(resolveLayer(show, 'L2'), 'l2');
  assert.equal(resolveLayer(show, 'clips'), 'l2');
  assert.equal(resolveLayer(show, 'CLIPS'), 'l2');
  assert.equal(resolveLayer(show, 'Titles'), 'l1');
  assert.equal(resolveLayer(show, '1'), 'l1');
  assert.equal(resolveLayer(show, 1), 'l1');
  assert.equal(resolveLayer(show, '4'), 'l4');
  assert.equal(resolveLayer(show, 'layer 2'), 'l2');
  assert.equal(resolveLayer(show, 'Layer 3'), 'l3');
  assert.equal(resolveLayer(show, 'layer2'), 'l2');
  assert.equal(resolveLayer(show, ' l3 '), 'l3');
  assert.equal(resolveLayer(show, 'lyrics'), 'lyrics');
  assert.equal(resolveLayer(show, 'all'), 'all');
  for (const bad of ['5', '0', 'layer 9', 'nothing', '', undefined, null, 'bg', 'graphics']) assert.equal(resolveLayer(show, bad), null, `"${bad}" is not a layer here`);
  // An id wins over a number-looking name.
  const odd = normalizeShow({ layers: [{ id: 'a', name: '2' }, { id: 'b', name: 'B' }] });
  assert.equal(resolveLayer(odd, '2'), 'a', 'a name beats a position');
  // On a converted 0.1 show the old names work, and number 1 is the top row.
  const old = normalizeShow({ cues: [{ layer: 'bg' }] });
  assert.equal(resolveLayer(old, 'bg'), 'bg');
  assert.equal(resolveLayer(old, 'Backgrounds'), 'bg');
  assert.equal(resolveLayer(old, 'background'), 'bg');
  assert.equal(resolveLayer(old, 'gfx'), 'graphics');
  assert.equal(resolveLayer(old, 'clips'), 'video');
  assert.equal(resolveLayer(old, 'cam'), 'camera');
  assert.equal(resolveLayer(old, '1'), 'graphics');
  assert.equal(resolveLayer(old, '4'), 'bg');
  assert.equal(resolveLayer(old, 'l2'), 'video', 'no id "l2" on a converted show, so "l2" is read as position 2 from the top');
});

test('resolveCue with numbered layers: layerRef/n, bare numbers count from the top layer', () => {
  const show = normalizeShow({ layers: LAYERS, cues: CUES });
  assert.equal(resolveCue(show, '1').id, 't1');
  assert.equal(resolveCue(show, '3').id, 'clip');
  assert.equal(resolveCue(show, '6').id, 'bgB');
  assert.equal(resolveCue(show, '7'), null);
  assert.equal(resolveCue(show, 'l4/2').id, 'bgB');
  assert.equal(resolveCue(show, '4/1').id, 'bgA', '"4/1" = Layer 4, cue 1');
  assert.equal(resolveCue(show, 'bg/1'), null, '"bg" is not a layer on this show');
  assert.equal(resolveCue(show, 'titles/2').id, 't2');
});

// ---------- Generic layers end to end ----------
test('layers over HTTP: cues of any kind on l1..l4; fire and clear by number, name and id', async () => {
  const { wall, base } = await startWall();
  try {
    await putShow(base);
    assert.deepEqual(Object.keys(wall.live.layers), ['l1', 'l2', 'l3', 'l4']);
    assert.deepEqual(wall.live.layers.l1, [], 'a stack layer starts as an empty list');
    assert.equal(wall.live.layers.l4, null);
    for (const n of ['Logo', 'Walk In', 'Cam', 'Blue']) assert.equal((await get(`${base}/api/fire/${encodeURIComponent(n)}`)).ok, true);
    assert.deepEqual(ids(wall.live.layers.l1), ['t1']);
    assert.equal(wall.live.layers.l2.cueId, 'clip');
    assert.equal(wall.live.layers.l3.cueId, 'cam');
    assert.equal(wall.live.layers.l4.cueId, 'bgA');
    await get(`${base}/api/clear/2`);
    assert.equal(wall.live.layers.l2, null, 'clear by number');
    await get(`${base}/api/clear/camera`);
    assert.equal(wall.live.layers.l3, null, 'clear by name');
    await get(`${base}/api/clear/LOOPS`);
    assert.equal(wall.live.layers.l4, null, 'clear by name, any case');
    await get(`${base}/api/clear/layer%201`);
    assert.deepEqual(wall.live.layers.l1, [], 'clearing a stack layer empties the list');
    assert.equal((await fetch(`${base}/api/clear/layer%209`)).status, 404);
    assert.equal((await fetch(`${base}/api/clear/bg`)).status, 404, '0.1 name on a new-style show is unknown');
    // Bare cue numbers count from the top layer.
    await get(`${base}/api/fire/5`);
    assert.equal(wall.live.layers.l4.cueId, 'bgA');
    await get(`${base}/api/fire/l4%2F2`);
    assert.equal(wall.live.layers.l4.cueId, 'bgB');
    await get(`${base}/api/clear`);
    assert.deepEqual(Object.values(wall.live.layers).map((v) => (Array.isArray(v) ? v.length : v)), [0, null, null, null]);
    // Layers reach the control page in /api/state.
    const st = await get(`${base}/api/state`);
    assert.deepEqual(st.show.layers.map((l) => l.name), ['Titles', 'Clips', 'Camera', 'Loops']);
  } finally { await wall.stop(); }
});

test('layers over HTTP: /api/fire/:ref/:layer puts a cue on another layer; the home layer is untouched', async () => {
  const { wall, base } = await startWall();
  try {
    await putShow(base);
    assert.equal((await get(`${base}/api/fire/Blue/2`)).ok, true);
    assert.equal(wall.live.layers.l2.cueId, 'bgA', 'by number');
    assert.equal(wall.live.layers.l4, null);
    await get(`${base}/api/fire/Blue/Camera`);
    assert.equal(wall.live.layers.l3.cueId, 'bgA', 'by name');
    await get(`${base}/api/fire/Blue/l1`);
    assert.deepEqual(ids(wall.live.layers.l1), ['bgA'], 'onto a stack layer it is added');
    await get(`${base}/api/fire/Blue/l1`);
    assert.deepEqual(wall.live.layers.l1, [], 'and toggled off again');
    assert.equal((await fetch(`${base}/api/fire/Blue/nowhere`)).status, 404);
    assert.equal((await fetch(`${base}/api/fire/Blue/lyrics`)).status, 404, 'lyrics is not a cue layer');
    assert.equal((await fetch(`${base}/api/fire/Blue/all`)).status, 404);
    assert.equal(wall.live.layers.l2.cueId, 'bgA', 'failed commands change nothing');
    // graphic on/off with an explicit layer.
    await get(`${base}/api/graphic/Red/on`);
    assert.equal(wall.live.layers.l4.cueId, 'bgB');
    await get(`${base}/api/graphic/Red/off`);
    assert.equal(wall.live.layers.l4, null);
  } finally { await wall.stop(); }
});

test('layers: a stack layer toggles, a single layer replaces', async () => {
  const { wall, base } = await startWall();
  try {
    await putShow(base);
    await get(`${base}/api/fire/Logo`); await get(`${base}/api/fire/Socials`);
    assert.deepEqual(ids(wall.live.layers.l1), ['t1', 't2'], 'a stack holds several');
    await get(`${base}/api/fire/Logo`);
    assert.deepEqual(ids(wall.live.layers.l1), ['t2'], 'firing again switches it off');
    await get(`${base}/api/fire/Blue`); await get(`${base}/api/fire/Red`);
    assert.equal(wall.live.layers.l4.cueId, 'bgB', 'a single layer holds one thing');
    // Several entries have distinct seq numbers (the output tells them apart by seq).
    await get(`${base}/api/fire/Logo`);
    assert.equal(new Set(wall.live.layers.l1.map((e) => e.seq)).size, 2);
  } finally { await wall.stop(); }
});

test('layers: re-fire rules (loop, picture and camera stay; a play-once clip restarts)', async () => {
  const { wall, base } = await startWall();
  try {
    const up = await fetch(`${base}/api/media?name=pic.png`, { method: 'POST', body: Buffer.alloc(100, 1) }).then((r) => r.json());
    assert.equal(up.ok, true);
    await putShow(base, { cues: [
      ...CUES,
      { id: 'pic', name: 'Pic', layer: 'l2', kind: 'media', mediaId: up.media.id, loop: false },
      { id: 'vid', name: 'Vid', layer: 'l2', kind: 'media', mediaId: up.media.id, loop: false, end: 'hold' },
    ] });
    // The media list is only changed through /api/media, so pic is an image; use a color cue as the play-once clip.
    const seqOf = (l) => wall.live.layers[l].seq;
    for (const [name, layer] of [['Blue', 'l4'], ['Cam', 'l3'], ['Pic', 'l2']]) {
      await get(`${base}/api/fire/${name}`);
      const s = seqOf(layer);
      await get(`${base}/api/fire/${name}`);
      assert.equal(seqOf(layer), s, `${name}: re-firing does not restart it`);
    }
    await get(`${base}/api/fire/Walk%20In`);
    const s = seqOf('l2');
    await get(`${base}/api/fire/Walk%20In`);
    assert.notEqual(seqOf('l2'), s, 'a play-once clip restarts');
    assert.equal(wall.live.layers.l2.cueId, 'clip');
    // Firing a different cue replaces and gets a new seq; firing the same cue on another layer works on its own.
    await get(`${base}/api/fire/Blue/3`);
    assert.equal(wall.live.layers.l3.cueId, 'bgA');
    assert.equal(wall.live.layers.l4.cueId, 'bgA', 'the same cue can be on two layers');
  } finally { await wall.stop(); }
});

test('layers: a trigger fire on a stack layer does not toggle it off (from: trigger)', async () => {
  const { wall, base } = await startWall();
  try {
    await putShow(base);
    wall.commands.fire('t1', { from: 'trigger' });
    wall.commands.fire('t1', { from: 'trigger' });
    assert.deepEqual(ids(wall.live.layers.l1), ['t1']);
  } finally { await wall.stop(); }
});

// ---------- Service list ----------
const SVC = [
  { id: 'h1', kind: 'header', name: 'Before service' },
  { id: 's1', kind: 'scene', name: 'Walk in', set: { l4: 'bgA', l1: { on: ['t1'], only: true } }, lyrics: 'off' },
  { id: 's2', kind: 'scene', name: 'Worship', set: { l4: 'bgB', l1: { on: ['t2'], only: false } }, lyrics: 'on' },
  { id: 'h2', kind: 'header', name: 'Message' },
  { id: 's3', kind: 'scene', name: 'Message', set: { l4: null, l1: { on: [], only: true } }, lyrics: 'keep' },
];

test('service list: headers are not scenes (number refs skip them), scenes keep their order', () => {
  const show = normalizeShow({ layers: LAYERS, cues: CUES, scenes: SVC });
  assert.deepEqual(show.scenes.map((k) => k.id), ['h1', 's1', 's2', 'h2', 's3'], 'headers stay in the list');
  assert.deepEqual(show.scenes.map((k) => k.kind), ['header', 'scene', 'scene', 'header', 'scene']);
  assert.equal(resolveScene(show, '1').id, 's1');
  assert.equal(resolveScene(show, '2').id, 's2');
  assert.equal(resolveScene(show, '3').id, 's3');
  assert.equal(resolveScene(show, '4'), null);
  assert.equal(resolveScene(show, 'h1'), null, 'a header cannot be fired by id');
  assert.equal(resolveScene(show, 'Before service'), null, 'or by name');
  assert.equal(resolveScene(show, 'worship').id, 's2');
  assert.equal(show.scenes[0].set, undefined, 'a header carries no set');
  // New-style scene normalizing: unknown layers and cues dropped, null kept, stack shapes fixed.
  const k = normalizeShow({ layers: LAYERS, cues: CUES, scenes: [{ id: 'x', set: { l1: ['t1', 'nope', 't1'], l2: 'nope', l3: null, zz: 'bgA', l4: { on: ['bgA'] } }, lyrics: 'on' }] }).scenes[0];
  assert.deepEqual(k.set, { l1: { on: ['t1'], only: true }, l3: null, l4: 'bgA' });
  assert.equal(k.kind, 'scene'); assert.equal(k.lyrics, 'on');
  const w = normalizeShow({ layers: LAYERS, cues: CUES, scenes: [{ id: 'x', kind: 'weird', set: { l1: { on: ['t1'], only: false } } }] }).scenes[0];
  assert.equal(w.kind, 'scene'); assert.equal(w.set.l1.only, false);
});

test('service list: go() steps through the scenes, skips headers, stops at the ends, never wraps', async () => {
  const { wall, base } = await startWall();
  try {
    await putShow(base, { scenes: SVC });
    assert.equal(wall.live.scene, null);
    assert.equal(wall.run('go', 1).id, 's1', 'go(1) from nothing fires the first scene (not a header)');
    assert.equal(wall.live.scene.id, 's1');
    assert.equal(wall.live.layers.l4.cueId, 'bgA');
    assert.equal(wall.run('go', 1).id, 's2');
    assert.equal(wall.run('go', 1).id, 's3', 'the header in between is skipped');
    assert.equal(wall.run('go', 1).id, 's3', 'stays on the last scene');
    assert.equal(wall.live.scene.id, 's3');
    assert.equal(wall.run('go', -1).id, 's2');
    assert.equal(wall.run('go', -1).id, 's1');
    assert.equal(wall.run('go', -1).id, 's1', 'stays on the first scene');
    assert.equal(wall.run('go', 'prev').id, 's1');
    assert.equal(wall.run('go', 'next').id, 's2');
    // From nothing, "previous" goes to the last scene.
    await put(`${base}/api/show`, { show: { ...wall.show } });
    wall.live.scene = null;
    assert.equal(wall.run('go', -1).id, 's3');
    // next() with no layer is go().
    wall.live.scene = null;
    assert.equal(wall.run('next').id, 's1');
    assert.equal(wall.run('next', undefined, -1).id, 's1');
    // Empty service list is an error, not a crash.
    await put(`${base}/api/show`, { show: { ...wall.show, scenes: [{ id: 'only', kind: 'header', name: 'Nothing' }] } });
    assert.throws(() => wall.run('go', 1), /no scenes/);
  } finally { await wall.stop(); }
});

test('service list over HTTP: /api/next and /api/prev; /api/next/:layer still steps one layer', async () => {
  const { wall, base } = await startWall();
  try {
    await putShow(base, { scenes: SVC });
    assert.equal((await get(`${base}/api/next`)).result.id, 's1');
    assert.equal((await get(`${base}/api/next`)).result.id, 's2');
    assert.equal((await fetch(`${base}/api/next`, { method: 'POST' }).then((r) => r.json())).result.id, 's3');
    assert.equal((await get(`${base}/api/prev`)).result.id, 's2');
    assert.equal(wall.live.scene.id, 's2');
    // A layer step is separate from the service.
    await get(`${base}/api/next/4`);
    assert.equal(wall.live.layers.l4.cueId, 'bgA', 'the layer steps to the next cue on Layer 4 (wraps within the layer)');
    assert.equal(wall.live.scene.id, 's2', 'the service position did not move');
    await get(`${base}/api/prev/Loops`);
    assert.equal(wall.live.layers.l4.cueId, 'bgB');
    assert.equal((await fetch(`${base}/api/next/nowhere`)).status, 404);
    // No scenes: 404 with a message, wall untouched.
    await put(`${base}/api/show`, { show: { ...wall.show, scenes: [] } });
    const r = await fetch(`${base}/api/next`);
    assert.equal(r.status, 404);
    assert.match((await r.json()).error, /no scenes/);
  } finally { await wall.stop(); }
});

test('service list over OSC: /wall/go next|prev, /wall/next, /wall/prev with no argument, /wall/go NAME still fires a cue', async () => {
  const oscPort = 21000 + Math.floor(Math.random() * 2000);
  const { wall, base } = await startWall({ oscPort });
  const sock = dgram.createSocket('udp4');
  const send = (addr, args) => sock.send(buildOsc(addr, args), oscPort, '127.0.0.1');
  try {
    await putShow(base, { scenes: SVC });
    send('/wall/go', ['next']);
    await until(() => wall.live.scene?.id === 's1');
    send('/wall/next');
    await until(() => wall.live.scene?.id === 's2');
    send('/wall/go', ['prev']);
    await until(() => wall.live.scene?.id === 's1');
    send('/wall/go/next');
    await until(() => wall.live.scene?.id === 's2');
    send('/wall/prev');
    await until(() => wall.live.scene?.id === 's1');
    send('/wall/go');
    await until(() => wall.live.scene?.id === 's2', 3000);
    send('/wall/go', ['Red']);
    await until(() => wall.live.layers.l4?.cueId === 'bgB');
    assert.equal(wall.live.scene.id, 's2', 'a cue name is a cue, not a service step');
    send('/wall/next', ['Camera']); // one layer: nothing there, no crash
    send('/wall/scene', ['Message']);
    await until(() => wall.live.scene?.id === 's3');
  } finally { sock.close(); await wall.stop(); }
});

test('service list: set null clears a layer, missing leaves it, stack only true/false', async () => {
  const { wall, base } = await startWall();
  try {
    await putShow(base, { scenes: [
      { id: 'a', name: 'A', set: { l4: 'bgA', l2: 'clip', l1: { on: ['t1', 't2'], only: true } } },
      { id: 'clr', name: 'Clear bg', set: { l4: null } },
      { id: 'add', name: 'Add', set: { l1: { on: ['t1'], only: false } } },
      { id: 'only', name: 'Only', set: { l1: { on: ['t2'], only: true } } },
      { id: 'none', name: 'None', set: { l1: { on: [], only: true } } },
      { id: 'noset', name: 'No set', set: {} },
    ] });
    wall.run('scene', 'A');
    assert.deepEqual(ids(wall.live.layers.l1).sort(), ['t1', 't2']);
    assert.equal(wall.live.layers.l2.cueId, 'clip');
    wall.run('scene', 'Clear bg');
    assert.equal(wall.live.layers.l4, null, 'null clears');
    assert.equal(wall.live.layers.l2.cueId, 'clip', 'a missing key leaves the layer alone');
    assert.equal(wall.live.layers.l1.length, 2);
    wall.run('fire', 'Logo'); // operator turns Logo off by hand
    assert.deepEqual(ids(wall.live.layers.l1), ['t2']);
    const seq = wall.live.layers.l1[0].seq;
    wall.run('scene', 'Add'); // only: false -> adds Logo, keeps Socials
    assert.deepEqual(ids(wall.live.layers.l1).sort(), ['t1', 't2']);
    assert.equal(wall.live.layers.l1.find((e) => e.cueId === 't2').seq, seq, 'the one already on is not restarted');
    wall.run('scene', 'Add');
    assert.equal(wall.live.layers.l1.length, 2, 're-firing a scene never toggles a stack cue off');
    wall.run('scene', 'Only'); // only: true -> Logo goes
    assert.deepEqual(ids(wall.live.layers.l1), ['t2']);
    wall.run('scene', 'None');
    assert.deepEqual(wall.live.layers.l1, [], 'only with nothing on = clear the stack');
    wall.run('scene', 'No set');
    assert.equal(wall.live.layers.l2.cueId, 'clip');
    assert.equal(wall.live.scene.id, 'noset', 'an empty scene still counts as the position in the service');
    // Clearing a layer that holds the timed clip drops live.time.
    wall.live.time = { layer: 'l2', t: 3 };
    await put(`${base}/api/show`, { show: { ...wall.show, scenes: [{ id: 'c2', name: 'C2', set: { l2: null } }] } });
    wall.run('scene', 'C2');
    assert.equal(wall.live.layers.l2, null);
    assert.equal(wall.live.time, null);
  } finally { await wall.stop(); }
});

test('service list: saveScene then firing it reproduces the wall, including a stack layer', async () => {
  const { wall, base } = await startWall();
  try {
    await putShow(base, { scenes: [] });
    wall.run('fire', 'Red'); wall.run('fire', 'Logo'); wall.run('fire', 'Socials'); wall.run('fire', 'Walk In');
    wall.run('lyrics', false);
    const s = wall.run('saveScene', 'Now');
    assert.equal(s.kind, 'scene');
    assert.deepEqual(s.set, { l1: { on: ['t1', 't2'], only: true }, l2: 'clip', l3: null, l4: 'bgB' });
    assert.equal(s.lyrics, 'off');
    assert.equal(wall.show.scenes.at(-1).id, s.id, 'added to the end of the service');
    wall.run('clear', 'all'); wall.run('lyrics', true);
    wall.run('fire', 'Blue'); wall.run('fire', 'Logo'); wall.run('fire', 'Cam');
    wall.run('scene', 'Now');
    const L = wall.live.layers;
    assert.deepEqual(ids(L.l1).sort(), ['t1', 't2']);
    assert.equal(L.l2.cueId, 'clip'); assert.equal(L.l3, null); assert.equal(L.l4.cueId, 'bgB');
    assert.equal(wall.live.lyrics.on, false);
    // Names and counting: headers are not counted for the default name.
    await put(`${base}/api/show`, { show: { ...wall.show, scenes: [...wall.show.scenes, { id: 'hh', kind: 'header', name: 'Part 2' }] } });
    const second = wall.run('saveScene');
    assert.equal(second.name, 'Scene 2');
    assert.equal(wall.show.scenes.at(-1).id, second.id);
    // The saved scene is on disk and reaches the control page.
    assert.equal((await get(`${base}/api/state`)).show.scenes.length, 3);
    await wait(400);
    const saved = JSON.parse(fs.readFileSync(path.join(wall.dataDir, 'shows', 'my-show.json'), 'utf8'));
    assert.deepEqual(saved.scenes.find((k) => k.id === s.id).set, s.set);
  } finally { await wall.stop(); }
});

// ---------- Editing layers while the wall is live ----------
test('live edit: removing a layer with something on it drops the live entry, the wall keeps running', async () => {
  const { wall, base } = await startWall();
  try {
    await putShow(base);
    wall.run('fire', 'Logo'); wall.run('fire', 'Walk In'); wall.run('fire', 'Cam'); wall.run('fire', 'Blue');
    const seq4 = wall.live.layers.l4.seq;
    const keep = LAYERS.filter((l) => l.id !== 'l2');
    assert.equal((await put(`${base}/api/show`, { show: { ...wall.show, layers: keep } })).ok, true);
    assert.deepEqual(Object.keys(wall.live.layers), ['l1', 'l3', 'l4'], 'l2 is gone from live');
    assert.equal(wall.live.layers.l3.cueId, 'cam');
    assert.equal(wall.live.layers.l4.seq, seq4, 'other layers are untouched (not restarted)');
    assert.deepEqual(ids(wall.live.layers.l1), ['t1']);
    assert.equal(wall.show.cues.find((c) => c.id === 'clip').layer, 'l4', 'its cue moved to the bottom layer');
    // The cue is now a Loops cue: firing it replaces what Bg shows, and nothing crashes.
    wall.run('fire', 'Walk In');
    assert.equal(wall.live.layers.l4.cueId, 'clip');
    // Timing on a removed layer is dropped too.
    wall.live.time = { layer: 'l3', t: 2 };
    await put(`${base}/api/show`, { show: { ...wall.show, layers: keep.filter((l) => l.id !== 'l3') } });
    assert.equal(wall.live.time, null);
    // Removing every but one layer, and a clear command to a gone layer, are errors not crashes.
    await put(`${base}/api/show`, { show: { ...wall.show, layers: [LAYERS[3]] } });
    assert.deepEqual(Object.keys(wall.live.layers), ['l4']);
    assert.throws(() => wall.run('clear', 'l2'), /No layer/);
    // Layers sent as garbage give a fresh Layer 1..4 show without crashing the engine.
    assert.equal((await put(`${base}/api/show`, { show: { ...wall.show, layers: 'junk' } })).ok, true);
    assert.deepEqual(wall.show.layers.map((l) => l.id), ['l1', 'l2', 'l3', 'l4']);
  } finally { await wall.stop(); }
});

test('live edit: switching a layer single to stack and back keeps what is on', async () => {
  const { wall, base } = await startWall();
  try {
    await putShow(base);
    wall.run('fire', 'Blue');
    const e = wall.live.layers.l4;
    const toStack = wall.show.layers.map((l) => (l.id === 'l4' ? { ...l, mode: 'stack' } : l));
    await put(`${base}/api/show`, { show: { ...wall.show, layers: toStack } });
    assert.ok(Array.isArray(wall.live.layers.l4), 'now a list');
    assert.deepEqual(wall.live.layers.l4, [e], 'the same entry (same seq)');
    wall.run('fire', 'Red');
    assert.deepEqual(ids(wall.live.layers.l4), ['bgA', 'bgB'], 'a stack takes both');
    // Stack -> single keeps the newest one.
    await put(`${base}/api/show`, { show: { ...wall.show, layers: wall.show.layers.map((l) => (l.id === 'l4' ? { ...l, mode: 'single' } : l)) } });
    assert.equal(wall.live.layers.l4.cueId, 'bgB');
    // And l1 (a stack with Logo and Socials) to single.
    wall.run('fire', 'Logo'); wall.run('fire', 'Socials');
    await put(`${base}/api/show`, { show: { ...wall.show, layers: wall.show.layers.map((l) => (l.id === 'l1' ? { ...l, mode: 'single' } : l)) } });
    assert.equal(wall.live.layers.l1.cueId, 't2');
    // A scene made for the old mode still fires after the switch (a stack value on a single layer takes its last cue).
    await put(`${base}/api/show`, { show: { ...wall.show, scenes: [{ id: 's', name: 'S', set: { l1: { on: ['t1'], only: true } } }] } });
    wall.run('scene', 'S');
    assert.equal(wall.live.layers.l1.cueId, 't1');
  } finally { await wall.stop(); }
});

test('live edit: reordering layers keeps the live entries; number refs follow the new order', async () => {
  const { wall, base } = await startWall();
  try {
    await putShow(base);
    wall.run('fire', 'Logo'); wall.run('fire', 'Walk In'); wall.run('fire', 'Blue');
    const before = JSON.stringify(wall.live.layers);
    const reversed = [...wall.show.layers].reverse();
    await put(`${base}/api/show`, { show: { ...wall.show, layers: reversed } });
    assert.deepEqual(wall.show.layers.map((l) => l.id), ['l4', 'l3', 'l2', 'l1']);
    assert.equal(JSON.stringify(Object.fromEntries(Object.entries(wall.live.layers).sort())), JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(before)).sort())), 'live entries unchanged');
    assert.equal(wall.live.layers.l4.cueId, 'bgA');
    await get(`${base}/api/clear/1`);
    assert.equal(wall.live.layers.l4, null, 'Layer 1 is now the old bottom layer');
    assert.equal(wall.live.layers.l2.cueId, 'clip');
    wall.run('fire', 'Blue');
    assert.equal(wall.live.layers.l4.cueId, 'bgA');
    // Renaming does not move anything.
    await put(`${base}/api/show`, { show: { ...wall.show, layers: wall.show.layers.map((l) => (l.id === 'l4' ? { ...l, name: 'Worship loops' } : l)) } });
    assert.equal(wall.live.layers.l4.cueId, 'bgA');
    await get(`${base}/api/clear/worship%20loops`);
    assert.equal(wall.live.layers.l4, null);
    // Adding a layer starts it empty (single), existing entries stay.
    await put(`${base}/api/show`, { show: { ...wall.show, layers: [{ id: 'l5', name: 'New' }, ...wall.show.layers] } });
    assert.equal(wall.live.layers.l5, null);
    assert.equal(wall.live.layers.l2.cueId, 'clip');
    assert.equal(wall.show.layers[0].mode, 'single');
  } finally { await wall.stop(); }
});

test('live edit: deleting a cue that is live removes it from every layer', async () => {
  const { wall, base } = await startWall();
  try {
    await putShow(base);
    wall.run('fire', 'Blue/1'.replace('/1', '')); wall.run('fire', 'Blue', { layer: 'l2' }); wall.run('fire', 'Logo');
    await put(`${base}/api/show`, { show: { ...wall.show, cues: wall.show.cues.filter((c) => c.id !== 'bgA' && c.id !== 't1') } });
    assert.equal(wall.live.layers.l4, null); assert.equal(wall.live.layers.l2, null); assert.deepEqual(wall.live.layers.l1, []);
  } finally { await wall.stop(); }
});

// ---------- Recovery ----------
test('recovery with numbered layers: play-once clip not restored, loop and stack restored, live.scene kept', async () => {
  const dataDir = tmp();
  const opts = { dataDir, port: 0, oscPort: false, log: () => {} };
  let wall = createWall(opts);
  let base = `http://127.0.0.1:${await wall.start()}`;
  await putShow(base, { scenes: SVC });
  wall.run('go', 1); wall.run('go', 1); // Worship: bgB on l4, Logo? s1 had t1, s2 adds t2 (only false)
  wall.run('fire', 'Walk In'); wall.run('fire', 'Cam');
  assert.equal(wall.live.scene.id, 's2');
  await wait(400);
  await wall.stop();
  wall = createWall(opts);
  base = `http://127.0.0.1:${await wall.start()}`;
  try {
    assert.equal(wall.live.layers.l2, null, 'the play-once clip does not come back');
    assert.equal(wall.live.layers.l3.cueId, 'cam', 'a camera does');
    assert.equal(wall.live.layers.l4.cueId, 'bgB');
    assert.deepEqual(ids(wall.live.layers.l1).sort(), ['t1', 't2'], 'the whole stack comes back');
    assert.equal(wall.live.scene.id, 's2', 'the service position is kept');
    assert.equal(wall.live.lyrics.on, true);
    assert.ok(wall.live.restored);
    assert.equal(wall.run('go', 1).id, 's3', 'go() carries on from where it was');
    assert.deepEqual(wall.live.layers.l1, []);
    assert.equal(wall.live.layers.l4, null);
  } finally { await wall.stop(); }
});

test('recovery: a snapshot from a different layer setup is ignored per layer, not fatally', async () => {
  const dataDir = tmp();
  const opts = { dataDir, port: 0, oscPort: false, log: () => {} };
  let wall = createWall(opts);
  let base = `http://127.0.0.1:${await wall.start()}`;
  await putShow(base);
  wall.run('fire', 'Blue'); wall.run('fire', 'Logo');
  await wait(400);
  await wall.stop();
  // The show is edited while the app is closed: Bg becomes a stack and Titles a single.
  const f = path.join(dataDir, 'shows', 'my-show.json');
  const show = JSON.parse(fs.readFileSync(f, 'utf8'));
  show.layers = show.layers.map((l) => (l.id === 'l4' ? { ...l, mode: 'stack' } : l.id === 'l1' ? { ...l, mode: 'single' } : l));
  fs.writeFileSync(f, JSON.stringify(show));
  wall = createWall(opts);
  await wall.start();
  try {
    assert.deepEqual(ids(wall.live.layers.l4), ['bgA']);
    assert.equal(wall.live.layers.l1.cueId, 't1');
  } finally { await wall.stop(); }
});

// ---------- Output reports ----------
test("output 'ended' on a non-'video' layer: end 'clear' clears it, end 'next' steps it, a stack entry goes by seq", async () => {
  const { wall, base } = await startWall();
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?role=output&main=1`);
  await new Promise((r) => ws.on('open', r));
  const ended = (layer, seq) => ws.send(JSON.stringify({ type: 'ended', layer, seq }));
  try {
    await putShow(base, { cues: [
      ...CUES.filter((c) => c.id !== 'clip'),
      { id: 'c1', name: 'C1', layer: 'l2', kind: 'color', loop: false, end: 'clear' },
      { id: 'c2', name: 'C2', layer: 'l2', kind: 'color', loop: false, end: 'next' },
      { id: 'c3', name: 'C3', layer: 'l2', kind: 'color', loop: false, end: 'hold' },
      { id: 'lt', name: 'Lower third', layer: 'l1', kind: 'color', loop: false, end: 'clear' },
    ] });
    wall.run('fire', 'C1');
    ended('l2', wall.live.layers.l2.seq);
    await until(() => wall.live.layers.l2 === null);
    wall.run('fire', 'C2');
    ended('l2', wall.live.layers.l2.seq);
    await until(() => wall.live.layers.l2?.cueId === 'c3', 1000);
    ended('l2', wall.live.layers.l2.seq);
    await wait(50);
    assert.equal(wall.live.layers.l2?.cueId, 'c3', 'hold keeps the last frame');
    // Stack layer: only the entry with that seq goes.
    wall.run('fire', 'Logo'); wall.run('fire', 'Lower third');
    const lt = wall.live.layers.l1.find((e) => e.cueId === 'lt');
    ended('l1', lt.seq);
    await until(() => wall.live.layers.l1.length === 1);
    assert.deepEqual(ids(wall.live.layers.l1), ['t1']);
    // Stale seq, unknown layer, wrong type: ignored, no crash.
    ended('l2', 1); ended('nope', 5); ended(undefined, 5); ended('l1', 99999);
    ws.send('not json'); ws.send(JSON.stringify({ type: 'ended' })); ws.send(JSON.stringify({ type: 'time', layer: 'l2', cueId: 'c3', seq: 1, t: 1, d: 2 }));
    await wait(100);
    assert.equal(wall.live.layers.l2?.cueId, 'c3');
    assert.deepEqual(wall.live.time && wall.live.time.layer, 'l2');
    // A camera layer cue (end loop) never clears itself.
    wall.run('fire', 'Cam');
    ended('l3', wall.live.layers.l3.seq);
    await wait(50);
    assert.equal(wall.live.layers.l3.cueId, 'cam');
  } finally { ws.close(); await wall.stop(); }
});

test('a second output window (not main) cannot clear layers', async () => {
  const { wall, base } = await startWall();
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?role=output`);
  await new Promise((r) => ws.on('open', r));
  try {
    await putShow(base, { cues: [{ id: 'c1', name: 'C1', layer: 'l2', kind: 'color', loop: false, end: 'clear' }] });
    wall.run('fire', 'C1');
    ws.send(JSON.stringify({ type: 'ended', layer: 'l2', seq: wall.live.layers.l2.seq }));
    await wait(100);
    assert.equal(wall.live.layers.l2?.cueId, 'c1');
  } finally { ws.close(); await wall.stop(); }
});

test('control page WebSocket commands work with layer refs and the service', async () => {
  const { wall, base } = await startWall();
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?role=control`);
  const replies = [];
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'ok' || m.type === 'error') replies.push(m); });
  await new Promise((r) => ws.on('open', r));
  const cmd = (name, ...args) => { const reqId = Math.random(); ws.send(JSON.stringify({ type: 'cmd', name, args, reqId })); return until(() => replies.find((m) => m.reqId === reqId)); };
  try {
    await putShow(base, { scenes: SVC });
    await cmd('fire', 'Blue', { layer: '2' });
    assert.equal(wall.live.layers.l2.cueId, 'bgA');
    await cmd('go', 1);
    assert.equal(wall.live.scene.id, 's1');
    await cmd('next');
    assert.equal(wall.live.scene.id, 's2');
    await cmd('clear', 'Clips');
    assert.equal(wall.live.layers.l2, null);
    const before = JSON.stringify(wall.live.layers);
    await cmd('clear', 'layer 99');
    assert.equal(JSON.stringify(wall.live.layers), before, 'a bad layer changes nothing');
    const lastReply = replies.at(-1);
    assert.equal(lastReply.type, 'error');
  } finally { ws.close(); await wall.stop(); }
});
