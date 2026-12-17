/**
 * Pause / play (contract 0.2.4). Level: browser-less engine tests (HTTP and OSC against a real engine in a temp
 * folder). Nothing here proves the renderer really freezes the frame; that is the Chromium / Electron / hardware levels.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWall } from '../engine/server.js';
import { buildOsc } from '../engine/osc.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wall-p-'));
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

const LAYERS = [
  { id: 'l1', name: 'Titles', mode: 'stack' },
  { id: 'l2', name: 'Clips', mode: 'single' },
  { id: 'l3', name: 'Loops', mode: 'single' },
  { id: 'l4', name: 'Stills', mode: 'single' },
];
// Media records are server-managed: drop files in the library and add them to the show (ids are generated).
const FILES = { mv: 'a.webm', mv2: 'b.webm', ma: 's.mp3', mi: 'p.png' };
const CUES = [
  { id: 'vA', name: 'ClipA', layer: 'l2', kind: 'media', mediaId: 'mv' },
  { id: 'vB', name: 'ClipB', layer: 'l3', kind: 'media', mediaId: 'mv2' },
  { id: 'aud', name: 'Audio', layer: 'l3', kind: 'media', mediaId: 'ma' },
  { id: 'img', name: 'Photo', layer: 'l4', kind: 'media', mediaId: 'mi' },
  { id: 'col', name: 'Blue', layer: 'l4', kind: 'color' },
  { id: 'tA', name: 'Title A', layer: 'l1', kind: 'media', mediaId: 'mv' },
  { id: 'tB', name: 'Title B', layer: 'l1', kind: 'media', mediaId: 'mv2' },
  { id: 'tC', name: 'Title C', layer: 'l1', kind: 'color' },
  { id: 'once', name: 'Once', layer: 'l2', kind: 'media', mediaId: 'mv', loop: false },
  { id: 'fast', name: 'Fast', layer: 'l2', kind: 'media', mediaId: 'mv', fx: { speed: 2 } },
];
async function putShow(base, dataDir) {
  const ids = {};
  fs.mkdirSync(path.join(dataDir, 'media'), { recursive: true });
  for (const [key, file] of Object.entries(FILES)) {
    fs.writeFileSync(path.join(dataDir, 'media', file), 'x'.repeat(64));
    const a = await fetch(`${base}/api/library/add`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ file }) }).then((x) => x.json());
    assert.equal(a.ok, true);
    ids[key] = a.media.id;
  }
  const cues = CUES.map((c) => (c.mediaId ? { ...c, mediaId: ids[c.mediaId] } : c));
  const st = await get(`${base}/api/state`);
  const r = await put(`${base}/api/show`, { show: { ...st.show, lyrics: { ...st.show.lyrics, source: 'off' }, layers: LAYERS, cues } });
  assert.equal(r.ok, true);
}
async function withWall(fn, extra) {
  const { wall, base, dataDir } = await startWall(extra);
  try { await putShow(base, dataDir); await fn(wall, base); } finally { await wall.stop?.(); }
}
const fire = (base, ref) => get(`${base}/api/fire/${ref}`);
const single = (wall, id) => wall.live.layers[id];
// Pretend the clip started `s` seconds ago.
const age = (e, s) => { e.at = Date.now() - s * 1000; };

test('sanity: the fixture show has video/audio/image media and the cues fire', async () => {
  await withWall(async (wall, base) => {
    assert.equal((await fire(base, 'ClipA')).ok, true);
    assert.equal(single(wall, 'l2').cueId, 'vA');
    assert.deepEqual(wall.show.media.map((m) => m.kind).sort(), ['audio', 'image', 'video', 'video']);
  });
});

test('pause with no layer and no timed clip pauses every layer with a video or audio clip, never an image or colour', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA'); await fire(base, 'Audio'); await fire(base, 'Photo'); await fire(base, 'Title A'); await fire(base, 'Title C');
    const r = await get(`${base}/api/pause`);
    assert.equal(r.ok, true);
    assert.equal(r.result.paused, true);
    assert.deepEqual([...r.result.layers].sort(), ['l1', 'l2', 'l3']);
    assert.equal(typeof single(wall, 'l2').paused, 'number');
    assert.equal(typeof single(wall, 'l3').paused, 'number');
    assert.equal(single(wall, 'l4').paused, undefined, 'image is never paused');
    const stack = wall.live.layers.l1;
    assert.equal(stack.find((e) => e.cueId === 'tA').paused !== undefined, true);
    assert.equal(stack.find((e) => e.cueId === 'tC').paused, undefined, 'colour cue is never paused');
  });
});

test('colour cue alone: nothing to pause, error', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'Blue'); await fire(base, 'Title C');
    const r = await get(`${base}/api/pause`);
    assert.equal(r.ok, false);
    assert.match(r.error, /No clip is playing/);
    await fire(base, 'Photo');
    assert.equal((await get(`${base}/api/pause`)).ok, false, 'image alone is not pausable');
  });
});

test('nothing playing: pause, play and playpause all error "No clip is playing"', async () => {
  await withWall(async (wall, base) => {
    for (const p of ['pause', 'play', 'playpause', 'pause/l2']) {
      const r = await get(`${base}/api/${p}`);
      assert.equal(r.ok, false, p);
      assert.match(r.error, /No clip is playing/);
    }
  });
});

test('no layer, a timed clip: only the timed clip layer is paused', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA'); await fire(base, 'ClipB');
    wall.live.time = { layer: 'l2', cueId: 'vA', seq: single(wall, 'l2').seq, t: 5, d: 60, at: Date.now() };
    const r = await get(`${base}/api/pause`);
    assert.deepEqual(r.result.layers, ['l2']);
    assert.equal(typeof single(wall, 'l2').paused, 'number');
    assert.equal(single(wall, 'l3').paused, undefined);
  });
});

test('a timed layer holding only an image falls back to all video/audio layers', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA'); await fire(base, 'Photo');
    wall.live.time = { layer: 'l4', cueId: 'img', seq: single(wall, 'l4').seq, t: 1, d: 0, at: Date.now() };
    const r = await get(`${base}/api/pause`);
    assert.deepEqual(r.result.layers, ['l2']);
  });
});

test('layer by id, by name and by number', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA'); await fire(base, 'ClipB');
    let r = await get(`${base}/api/pause/l2`);
    assert.deepEqual(r.result.layers, ['l2']);
    assert.equal(single(wall, 'l3').paused, undefined);
    await get(`${base}/api/play/l2`);
    r = await get(`${base}/api/pause/Loops`);
    assert.deepEqual(r.result.layers, ['l3']);
    assert.equal(single(wall, 'l2').paused, undefined);
    await get(`${base}/api/play/Loops`);
    r = await get(`${base}/api/pause/2`); // Layer number: 2 is the second layer (l2)
    assert.deepEqual(r.result.layers, ['l2']);
    assert.equal(typeof single(wall, 'l2').paused, 'number');
  });
});

test('unknown layer is a 404 over HTTP; lyrics / all are not layers for pause', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA');
    for (const p of ['pause/nope', 'play/nope', 'playpause/nope', 'pause/lyrics', 'pause/all']) {
      const res = await fetch(`${base}/api/${p}`);
      assert.equal(res.status, 404, p);
      assert.equal((await res.json()).ok, false);
    }
    assert.equal(single(wall, 'l2').paused, undefined);
    const res = await fetch(`${base}/api/pause`);
    assert.equal(res.status, 200);
  });
});

test('a named layer with no playing video/audio: error, nothing paused', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA'); await fire(base, 'Photo');
    const r = await get(`${base}/api/pause/l4`);
    assert.equal(r.ok, false);
    assert.match(r.error, /No clip is playing/);
    assert.equal(single(wall, 'l2').paused, undefined);
  });
});

test('paused holds the position (rounded to ms); at is not touched while paused', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA');
    const e = single(wall, 'l2');
    age(e, 10);
    const at0 = e.at;
    await get(`${base}/api/pause/l2`);
    assert.ok(Math.abs(e.paused - 10) < 0.25, `paused ${e.paused}`);
    assert.equal(Math.round(e.paused * 1000), e.paused * 1000, 'rounded to milliseconds');
    const p = e.paused;
    await wait(300);
    assert.equal(e.paused, p);
    assert.equal(e.at, at0);
  });
});

test('paused position honours the cue speed', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'Fast');
    const e = single(wall, 'l2');
    age(e, 5);
    await get(`${base}/api/pause/l2`);
    assert.ok(Math.abs(e.paused - 10) < 0.25, `paused ${e.paused}`);
    await wait(200);
    await get(`${base}/api/play/l2`);
    assert.ok(Math.abs((Date.now() - e.at) / 1000 * 2 - 10) < 0.3, 'position continues from 10 s at 2x');
  });
});

test('paused position prefers the reported live.time when it belongs to the clip', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA');
    const e = single(wall, 'l2');
    wall.live.time = { layer: 'l2', cueId: 'vA', seq: e.seq, t: 20, d: 60, at: Date.now() - 1000 };
    await get(`${base}/api/pause`);
    assert.ok(Math.abs(e.paused - 21) < 0.25, `paused ${e.paused}`);
  });
});

test('play removes paused and shifts at by the paused duration, so the position is continuous', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA');
    const e = single(wall, 'l2');
    age(e, 10);
    await get(`${base}/api/pause/l2`);
    const held = e.paused;
    const atPaused = e.at;
    await wait(500);
    const r = await get(`${base}/api/play/l2`);
    assert.equal(r.result.paused, false);
    assert.equal('paused' in e, false);
    const pos = (Date.now() - e.at) / 1000;
    assert.ok(Math.abs(pos - held) < 0.15, `position ${pos} vs held ${held}`);
    assert.ok(e.at - atPaused >= 450 && e.at - atPaused < 900, `at moved by ${e.at - atPaused} ms`);
  });
});

test('toggle: playpause flips, and pause when already paused stays paused (no flip)', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA');
    const e = single(wall, 'l2');
    assert.equal((await get(`${base}/api/playpause/l2`)).result.paused, true);
    assert.equal(typeof e.paused, 'number');
    assert.equal((await get(`${base}/api/playpause/l2`)).result.paused, false);
    assert.equal('paused' in e, false);
    await get(`${base}/api/pause/l2`);
    const p = e.paused;
    await get(`${base}/api/pause/l2`);
    assert.equal(e.paused, p, 'a second pause keeps the held position');
    await get(`${base}/api/play/l2`);
    await get(`${base}/api/play/l2`);
    assert.equal('paused' in e, false, 'play when already playing is harmless');
  });
});

test('playpause with no layer toggles all pausable layers together', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA'); await fire(base, 'ClipB');
    assert.equal((await get(`${base}/api/playpause`)).result.paused, true);
    assert.equal(typeof single(wall, 'l2').paused, 'number');
    assert.equal(typeof single(wall, 'l3').paused, 'number');
    assert.equal((await get(`${base}/api/playpause`)).result.paused, false);
    assert.equal(single(wall, 'l2').paused, undefined);
    assert.equal(single(wall, 'l3').paused, undefined);
  });
});

test('mixed state: toggle with one paused entry plays them all', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA'); await fire(base, 'ClipB');
    await get(`${base}/api/pause/l2`);
    const r = await get(`${base}/api/playpause`);
    assert.equal(r.result.paused, false);
    assert.equal(single(wall, 'l2').paused, undefined);
    assert.equal(single(wall, 'l3').paused, undefined);
  });
});

test('stack layer with two clips: both pause and both resume with their own positions', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'Title A'); await fire(base, 'Title B');
    const [a, b] = wall.live.layers.l1;
    assert.equal(wall.live.layers.l1.length, 2);
    age(a, 8); age(b, 3);
    const r = await get(`${base}/api/pause/Titles`);
    assert.deepEqual(r.result.layers, ['l1']);
    assert.ok(Math.abs(a.paused - 8) < 0.25 && Math.abs(b.paused - 3) < 0.25, `${a.paused} ${b.paused}`);
    await wait(250);
    await get(`${base}/api/play/l1`);
    assert.equal('paused' in a || 'paused' in b, false);
    assert.ok(Math.abs((Date.now() - a.at) / 1000 - 8) < 0.2);
    assert.ok(Math.abs((Date.now() - b.at) / 1000 - 3) < 0.2);
  });
});

test('live.time is frozen while paused and resumes from the same position on play', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA');
    const e = single(wall, 'l2');
    wall.live.time = { layer: 'l2', cueId: 'vA', seq: e.seq, t: 30, d: 60, at: Date.now() - 2000 };
    await get(`${base}/api/pause`);
    const t = wall.live.time;
    assert.ok(Math.abs(t.t - 32) < 0.25, `t ${t.t}`);
    assert.equal(t.t, e.paused);
    const snap = { t: t.t, at: t.at };
    await wait(400);
    assert.equal(wall.live.time.t, snap.t);
    assert.equal(wall.live.time.at, snap.at, 'at frozen too');
    await get(`${base}/api/play`);
    assert.equal(wall.live.time.t, snap.t, 't unchanged on play');
    assert.ok(wall.live.time.at >= snap.at + 350, 'at moves to now so t + elapsed continues');
  });
});

test('state broadcast to clients carries paused on the entry', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA');
    age(single(wall, 'l2'), 4);
    await get(`${base}/api/pause`);
    const st = await get(`${base}/api/state`);
    const p = st.live.layers.l2.paused;
    assert.ok(Math.abs(p - 4) < 0.25, `paused ${p}`);
    await get(`${base}/api/play`);
    assert.equal((await get(`${base}/api/state`)).live.layers.l2.paused, undefined);
  });
});

test('HTTP: GET and POST both work on every pause/play route', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA');
    const post = (p) => fetch(`${base}/api/${p}`, { method: 'POST' }).then((r) => r.json());
    assert.equal((await post('pause')).result.paused, true);
    assert.equal((await post('play')).result.paused, false);
    assert.equal((await post('playpause')).result.paused, true);
    assert.equal((await post('play/l2')).result.paused, false);
    assert.equal((await post('pause/l2')).result.paused, true);
    assert.equal((await post('playpause/Clips')).result.paused, false);
    assert.equal((await get(`${base}/api/pause/l2`)).result.paused, true);
    assert.equal((await get(`${base}/api/play`)).result.paused, false);
  });
});

test('a play-once clip fired again restarts playing (not paused); a looping cue fired again RESUMES; clear drops the paused entry', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'Once');
    await get(`${base}/api/pause/l2`);
    await fire(base, 'Once');
    assert.equal(single(wall, 'l2').paused, undefined, 'a fresh fire of a play-once clip plays');
    await fire(base, 'ClipA');
    await get(`${base}/api/pause/l2`);
    await fire(base, 'ClipB'); // different cue on another layer; l2 stays paused
    assert.equal(typeof single(wall, 'l2').paused, 'number');
    await fire(base, 'ClipA'); // same looping cue again: resumes (Dec 10 review P1-2)
    assert.equal(single(wall, 'l2').cueId, 'vA');
    assert.equal(single(wall, 'l2').paused, undefined, 'looping cue re-fired while paused resumes');
    await get(`${base}/api/pause/l2`);
    await get(`${base}/api/clear/l2`);
    assert.equal(single(wall, 'l2'), null);
    await get(`${base}/api/clear`);
    assert.equal((await get(`${base}/api/pause`)).ok, false);
  });
});

test('re-firing a paused looping cue shifts at so the position continues; seq is unchanged', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA');
    const e = single(wall, 'l2');
    const seq = e.seq;
    age(e, 10);
    await get(`${base}/api/pause/l2`);
    const held = e.paused;
    await wait(400);
    await fire(base, 'ClipA');
    assert.equal(single(wall, 'l2'), e, 'same entry, not replaced');
    assert.equal(e.seq, seq);
    assert.equal('paused' in e, false);
    assert.ok(Math.abs((Date.now() - e.at) / 1000 - held) < 0.15, `position ${(Date.now() - e.at) / 1000} vs ${held}`);
  });
});

test('re-firing a paused looping cue honours speed, and moves live.time.at when it is that clip', async () => {
  await withWall(async (wall, base) => {
    const cues = wall.show.cues; cues.find((c) => c.id === 'fast').loop = true;
    await fire(base, 'Fast');
    const e = single(wall, 'l2');
    age(e, 5);
    wall.live.time = { layer: 'l2', cueId: 'fast', seq: e.seq, t: 10, d: 60, at: Date.now() };
    await get(`${base}/api/pause/l2`);
    await wait(300);
    await fire(base, 'Fast');
    assert.equal('paused' in e, false);
    assert.ok(Math.abs((Date.now() - e.at) / 1000 * 2 - 10) < 0.3, 'position continues from 10 s at 2x');
    assert.ok(Date.now() - wall.live.time.at < 100, 'live.time.at moved to now');
  });
});

test('stack layer: a trigger re-fire (ProPresenter) of a paused clip resumes; a button re-fire toggles it off', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'Title A');
    const e = wall.live.layers.l1[0];
    age(e, 6);
    await get(`${base}/api/pause/l1`);
    assert.equal(typeof e.paused, 'number');
    wall.run('fire', 'Title A', { from: 'trigger' });
    assert.equal(wall.live.layers.l1.length, 1);
    assert.equal(wall.live.layers.l1[0], e);
    assert.equal('paused' in e, false, 'resumed');
    assert.ok(Math.abs((Date.now() - e.at) / 1000 - 6) < 0.2);
    await get(`${base}/api/pause/l1`);
    await fire(base, 'Title A'); // normal fire on a stack layer toggles off, paused or not
    assert.equal(wall.live.layers.l1.length, 0);
  });
});

async function putScenes(base, scenes) {
  const st = await get(`${base}/api/state`);
  const r = await put(`${base}/api/show`, { show: { ...st.show, scenes } });
  assert.equal(r.ok, true);
}

test('a scene that keeps a paused single-layer loop resumes it, and does not restart it', async () => {
  await withWall(async (wall, base) => {
    await putScenes(base, [{ id: 's1', kind: 'scene', name: 'Keep', set: { l2: 'vA' } }]);
    await fire(base, 'ClipA');
    const e = single(wall, 'l2');
    const seq = e.seq;
    age(e, 7);
    await get(`${base}/api/pause/l2`);
    const held = e.paused;
    await wait(300);
    assert.equal((await get(`${base}/api/scene/Keep`)).ok, true);
    assert.equal(single(wall, 'l2'), e);
    assert.equal(e.seq, seq, 'not restarted');
    assert.equal('paused' in e, false);
    assert.ok(Math.abs((Date.now() - e.at) / 1000 - held) < 0.15);
  });
});

test('a scene that keeps a paused stack-layer clip resumes it; a different clip in the scene starts fresh', async () => {
  await withWall(async (wall, base) => {
    await putScenes(base, [{ id: 's2', kind: 'scene', name: 'Stack', set: { l1: { on: ['tA', 'tB'] } } }]);
    await fire(base, 'Title A');
    const a = wall.live.layers.l1[0];
    age(a, 5);
    await get(`${base}/api/pause/l1`);
    await wait(250);
    assert.equal((await get(`${base}/api/scene/Stack`)).ok, true);
    assert.equal(wall.live.layers.l1.length, 2);
    assert.equal(wall.live.layers.l1[0], a);
    assert.equal('paused' in a, false);
    assert.ok(Math.abs((Date.now() - a.at) / 1000 - 5) < 0.2);
    assert.equal(wall.live.layers.l1[1].cueId, 'tB');
    assert.equal(wall.live.layers.l1[1].paused, undefined);
  });
});

test('a scene that switches to a different clip on a paused layer replaces it with a playing entry', async () => {
  await withWall(async (wall, base) => {
    await putScenes(base, [{ id: 's3', kind: 'scene', name: 'Other', set: { l2: 'fast' } }]);
    await fire(base, 'ClipA');
    await get(`${base}/api/pause/l2`);
    await get(`${base}/api/scene/Other`);
    assert.equal(single(wall, 'l2').cueId, 'fast');
    assert.equal(single(wall, 'l2').paused, undefined);
  });
});

test('OSC /wall/pause, /wall/play, /wall/playpause with and without a layer argument', async () => {
  const oscPort = 23000 + Math.floor(Math.random() * 2000);
  await withWall(async (wall, base) => {
    const sock = dgram.createSocket('udp4');
    const send = (addr, args) => sock.send(buildOsc(addr, args), oscPort, '127.0.0.1');
    try {
      await fire(base, 'ClipA'); await fire(base, 'ClipB');
      const a = () => single(wall, 'l2'), b = () => single(wall, 'l3');
      send('/wall/pause');
      await until(() => a().paused !== undefined && b().paused !== undefined);
      send('/wall/play');
      await until(() => a().paused === undefined && b().paused === undefined);
      send('/wall/pause', ['Clips']);
      await until(() => a().paused !== undefined);
      assert.equal(b().paused, undefined, 'layer name arg pauses just that layer');
      send('/wall/play', ['l2']);
      await until(() => a().paused === undefined);
      send('/wall/playpause', ['Loops']);
      await until(() => b().paused !== undefined);
      assert.equal(a().paused, undefined);
      send('/wall/playpause/Loops'); // path form
      await until(() => b().paused === undefined);
      send('/wall/playpause');
      await until(() => a().paused !== undefined && b().paused !== undefined);
      send('/wall/playpause');
      await until(() => a().paused === undefined && b().paused === undefined);
      send('/wall/pause', ['nope']); // unknown layer: logged, no crash, nothing changes
      await wait(150);
      assert.equal(a().paused, undefined);
      send('/wall/pause', ['l2']);
      await until(() => a().paused !== undefined);
    } finally { sock.close(); }
  }, { oscPort });
});

test('OSC integer layer argument: int 9 (no such layer) changes nothing, int 2 pauses only layer 2; also play and playpause', async () => {
  const oscPort = 25000 + Math.floor(Math.random() * 2000);
  await withWall(async (wall, base) => {
    const sock = dgram.createSocket('udp4');
    const send = (addr, args) => sock.send(buildOsc(addr, args), oscPort, '127.0.0.1');
    try {
      await fire(base, 'ClipA'); await fire(base, 'ClipB');
      const a = () => single(wall, 'l2'), b = () => single(wall, 'l3');
      send('/wall/pause', [9]);
      await wait(250);
      assert.equal(a().paused, undefined, 'int 9 must not pause layer 2');
      assert.equal(b().paused, undefined, 'int 9 must not pause layer 3 (it must not fall back to all clips)');
      send('/wall/pause', [2]);
      await until(() => a().paused !== undefined);
      await wait(150);
      assert.equal(b().paused, undefined, 'int 2 pauses only layer 2');
      send('/wall/play', [9]);
      await wait(250);
      assert.notEqual(a().paused, undefined, 'play int 9 changes nothing');
      send('/wall/play', [2]);
      await until(() => a().paused === undefined);
      send('/wall/playpause', [3]);
      await until(() => b().paused !== undefined);
      assert.equal(a().paused, undefined);
      send('/wall/playpause', [9]);
      await wait(250);
      assert.notEqual(b().paused, undefined);
      assert.equal(a().paused, undefined);
    } finally { sock.close(); }
  }, { oscPort });
});

// Regression for 5da7533: a timed clip that reached its end (end: hold) must not capture "pause with no layer".
test('no layer, timed clip finished (t >= d, holding): pause targets only the loop on the other layer', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA'); await fire(base, 'ClipB');
    wall.live.time = { layer: 'l2', cueId: 'vA', seq: single(wall, 'l2').seq, t: 60, d: 60, at: Date.now() };
    const r = await get(`${base}/api/pause`);
    assert.equal(r.ok, true);
    assert.deepEqual(r.result.layers, ['l3']);
    assert.equal(single(wall, 'l2').paused, undefined, 'the held clip is left alone');
    assert.equal(typeof single(wall, 'l3').paused, 'number', 'the loop is paused');
  });
});

test('no layer, timed clip still playing (t < d): only the timed clip is paused, the loop keeps playing', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA'); await fire(base, 'ClipB');
    wall.live.time = { layer: 'l2', cueId: 'vA', seq: single(wall, 'l2').seq, t: 50, d: 60, at: Date.now() };
    const r = await get(`${base}/api/pause`);
    assert.deepEqual(r.result.layers, ['l2']);
    assert.equal(typeof single(wall, 'l2').paused, 'number');
    assert.equal(single(wall, 'l3').paused, undefined);
  });
});

test('a paused timed clip with t >= d still counts as the timed clip: playpause resumes it, not the loop', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA'); await fire(base, 'ClipB');
    const e = single(wall, 'l2');
    e.paused = 60; // paused at its end
    wall.live.time = { layer: 'l2', cueId: 'vA', seq: e.seq, t: 60, d: 60, at: Date.now() };
    const r = await get(`${base}/api/playpause`);
    assert.equal(r.ok, true);
    assert.deepEqual(r.result.layers, ['l2']);
    assert.equal(r.result.paused, false, 'resumed');
    assert.equal('paused' in e, false);
    assert.equal(single(wall, 'l3').paused, undefined, 'the loop was not touched');
  });
});

test('no layer, only a finished held clip exists: pause errors "No clip is playing"', async () => {
  await withWall(async (wall, base) => {
    await fire(base, 'ClipA');
    wall.live.time = { layer: 'l2', cueId: 'vA', seq: single(wall, 'l2').seq, t: 60, d: 60, at: Date.now() };
    const r = await get(`${base}/api/pause`);
    assert.equal(r.ok, false);
    assert.match(r.error, /No clip is playing/);
    assert.equal(single(wall, 'l2').paused, undefined);
  });
});
