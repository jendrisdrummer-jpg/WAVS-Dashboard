import { test } from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { createWall, lanAddresses } from '../engine/server.js';
import { normalizeShow, resolveCue, defaultShow } from '../engine/show.js';
import { JsonStream, LyricsFeed, cleanText } from '../engine/propresenter.js';
import { buildOsc, parseOsc } from '../engine/osc.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wall-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(20); }
  throw new Error('timed out waiting');
}

/** A fake ProPresenter 7 that streams slide changes like the real one (or only answers polls). */
function fakePP({ chunked = true } = {}) {
  const st = { text: 'Amazing grace', index: 0, uuid: 'P1', name: 'Amazing Grace', streams: new Set() };
  const groups = [{ name: 'Verse 1', slides: [{}, {}] }, { name: 'Chorus', slides: [{}, {}] }];
  const slideObj = () => ({ current: { text: st.text, notes: '' }, next: null });
  const idxObj = () => ({ presentation_index: { index: st.index, presentation_id: { uuid: st.uuid, name: st.name } } });
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const send = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (u.pathname === '/version') return send({ api_version: 'v1', host_description: 'ProPresenter 7.16' });
    const stream = u.searchParams.get('chunked') === 'true';
    if (stream && !chunked) { res.writeHead(400); return res.end(); }
    if (u.pathname === '/v1/status/slide' || u.pathname === '/v1/presentation/slide_index') {
      const make = u.pathname.includes('slide_index') ? idxObj : slideObj;
      if (!stream) return send(make());
      res.writeHead(200, { 'content-type': 'application/json', 'transfer-encoding': 'chunked' });
      res.write(JSON.stringify(make()) + '\r\n\r\n');
      const s = { res, make };
      st.streams.add(s);
      req.on('close', () => st.streams.delete(s));
      return;
    }
    if (u.pathname.startsWith('/v1/presentation/')) return send({ presentation: { id: { uuid: st.uuid, name: st.name }, groups } });
    res.writeHead(404); res.end();
  });
  return {
    st,
    async listen() { await new Promise((r) => server.listen(0, '127.0.0.1', r)); return server.address().port; },
    go(index, text) {
      st.index = index; st.text = text;
      for (const s of st.streams) {
        // Split one message across two writes, like a real network can.
        const msg = JSON.stringify(s.make()) + '\r\n\r\n';
        s.res.write(msg.slice(0, 7));
        s.res.write(msg.slice(7));
      }
    },
    close() { for (const s of st.streams) s.res.destroy(); server.closeAllConnections?.(); server.close(); },
  };
}

async function startWall(extra = {}) {
  const dataDir = tmp();
  const wall = createWall({ dataDir, port: 0, oscPort: false, log: () => {}, ...extra });
  const port = await wall.start();
  const base = `http://127.0.0.1:${port}`;
  return { wall, base, dataDir, port };
}
const get = (url) => fetch(url).then((r) => r.json());
const put = (url, body) => fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());

test('normalizeShow fills defaults and keeps this month\'s screen layout', () => {
  const s = defaultShow();
  assert.equal(s.canvas.w, 1792);
  assert.equal(s.canvas.h, 512);
  const main = s.screens.find((x) => x.id === 'main');
  assert.deepEqual([main.x, main.y, main.w, main.h], [128, 0, 1536, 512]);
  const left = s.screens.find((x) => x.id === 'left');
  assert.deepEqual([left.x, left.y, left.w, left.h], [0, 64, 128, 384]);
  // Junk in, safe show out.
  const n = normalizeShow({ cues: [{ layer: 'nope', target: 'nowhere', fx: { blur: 9999 } }, null], media: [{ file: '../etc/passwd' }] });
  assert.equal(n.cues[0].layer, 'bg');
  assert.equal(n.cues[0].target, 'all');
  assert.equal(n.cues[0].fx.blur, 100);
  assert.equal(n.media.length, 0, 'paths are not allowed in media file names');
});

test('resolveCue by id, name, row/number and overall number', () => {
  const s = normalizeShow({ cues: [
    { id: 'a', name: 'Walk In', layer: 'video' },
    { id: 'b', name: 'Blue loop', layer: 'bg' },
    { id: 'c', name: 'Red loop', layer: 'bg' },
  ] });
  assert.equal(resolveCue(s, 'a').id, 'a');
  assert.equal(resolveCue(s, 'walk in').id, 'a');
  assert.equal(resolveCue(s, 'bg/2').id, 'c');
  assert.equal(resolveCue(s, 'background:1').id, 'b');
  assert.equal(resolveCue(s, '1').id, 'b', 'numbers count from the Backgrounds row');
  assert.equal(resolveCue(s, 'missing'), null);
});

test('JsonStream pulls objects out of split chunks, including braces inside strings', () => {
  const got = [];
  const p = new JsonStream((o) => got.push(o));
  p.push('{"a":"x{y');
  p.push('}z"}\r\n\r\n{"b":');
  p.push('[1,2]}');
  assert.deepEqual(got, [{ a: 'x{y}z' }, { b: [1, 2] }]);
  assert.equal(cleanText('Line 1\rLine 2  \r\n'), 'Line 1\nLine 2');
});

test('OSC build/parse round trip and bundles', () => {
  const m = parseOsc(buildOsc('/wall/fire', ['Walk In', 3, 0.5, true]));
  assert.equal(m[0].address, '/wall/fire');
  assert.equal(m[0].args[0], 'Walk In');
  assert.equal(m[0].args[1], 3);
  assert.ok(Math.abs(m[0].args[2] - 0.5) < 1e-6);
  assert.equal(m[0].args[3], true);
  const inner = buildOsc('/wall/blackout', [1]);
  const size = Buffer.alloc(4); size.writeInt32BE(inner.length);
  const bundle = Buffer.concat([Buffer.from('#bundle\0'), Buffer.alloc(8), size, inner]);
  assert.equal(parseOsc(bundle)[0].address, '/wall/blackout');
});

for (const chunked of [true, false]) {
  test(`lyrics feed follows ProPresenter (${chunked ? 'streaming' : 'polling'})`, async () => {
    const pp = fakePP({ chunked });
    const port = await pp.listen();
    const feed = new LyricsFeed({ pollMs: 50 });
    const slides = [];
    feed.on('slide', (s) => slides.push(s));
    feed.connect('127.0.0.1', port);
    try {
      await until(() => feed.state === 'online' && slides.at(-1)?.text === 'Amazing grace');
      assert.equal(slides.at(-1).group, 'Verse 1');
      assert.equal(slides.at(-1).presentation, 'Amazing Grace');
      pp.go(2, 'How sweet\rthe sound');
      await until(() => slides.at(-1)?.text === 'How sweet\nthe sound');
      await until(() => slides.at(-1)?.group === 'Chorus');
    } finally {
      feed.stop();
      pp.close();
    }
  });
}

test('lyrics feed reports when ProPresenter is unreachable and recovers', async () => {
  const feed = new LyricsFeed({ timeoutMs: 300 });
  const states = [];
  feed.on('status', (s) => states.push(s));
  feed.connect('127.0.0.1', 1); // nothing listens on port 1
  await until(() => feed.state === 'error');
  assert.match(feed.error, /reach ProPresenter|not answering/);
  feed.stop();
  assert.equal(feed.state, 'off');
});

test('HTTP commands for Companion: fire, toggle graphics, clear, next, blackout, master', async () => {
  const { wall, base } = await startWall();
  try {
    const st = await get(`${base}/api/state`);
    const show = { ...st.show, lyrics: { ...st.show.lyrics, source: 'off' }, cues: [
      { id: 'bg1', name: 'Blue', layer: 'bg', kind: 'color' },
      { id: 'bg2', name: 'Red', layer: 'bg', kind: 'color' },
      { id: 'logo', name: 'Logo', layer: 'graphics', kind: 'color' },
      { id: 'clip', name: 'Walk In', layer: 'video', kind: 'color', loop: false },
    ] };
    assert.equal((await put(`${base}/api/show`, { show })).ok, true);
    assert.equal((await get(`${base}/api/fire/Blue`)).ok, true);
    assert.equal(wall.live.layers.bg.cueId, 'bg1');
    const seq = wall.live.layers.bg.seq;
    await get(`${base}/api/fire/blue`);
    assert.equal(wall.live.layers.bg.seq, seq, 're-firing a loop does not restart it');
    await get(`${base}/api/next/bg`);
    assert.equal(wall.live.layers.bg.cueId, 'bg2');
    await get(`${base}/api/fire/Walk%20In`);
    const s1 = wall.live.layers.video.seq;
    await get(`${base}/api/fire/Walk%20In`);
    assert.notEqual(wall.live.layers.video.seq, s1, 're-firing a clip restarts it');
    await get(`${base}/api/fire/Logo`);
    assert.equal(wall.live.layers.graphics.length, 1);
    await get(`${base}/api/fire/Logo`);
    assert.equal(wall.live.layers.graphics.length, 0, 'graphics are on/off switches');
    await get(`${base}/api/graphic/Logo/on`);
    await get(`${base}/api/graphic/Logo/on`);
    assert.equal(wall.live.layers.graphics.length, 1);
    await get(`${base}/api/graphic/Logo/off`);
    assert.equal(wall.live.layers.graphics.length, 0, 'HTTP "off" turns a graphic off (soak test found this)');
    await get(`${base}/api/graphic/Logo/false`);
    assert.equal(wall.live.layers.graphics.length, 0, '"off" on an already-off graphic keeps it off');
    await get(`${base}/api/graphic/Logo/on`);
    await get(`${base}/api/clear/video`);
    assert.equal(wall.live.layers.video, null);
    await get(`${base}/api/blackout/on`);
    assert.equal(wall.live.blackout, true);
    await get(`${base}/api/blackout`);
    assert.equal(wall.live.blackout, false);
    await get(`${base}/api/master/50`);
    assert.equal(wall.live.master, 0.5);
    const bad = await fetch(`${base}/api/fire/nothing`);
    assert.equal(bad.status, 404);
    await get(`${base}/api/clear`);
    assert.equal(wall.live.layers.bg, null);
    assert.equal(wall.live.layers.graphics.length, 0);
  } finally { await wall.stop(); }
});

test('OSC over UDP fires cues', async () => {
  const oscPort = 17000 + Math.floor(Math.random() * 2000);
  const { wall, base } = await startWall({ oscPort });
  const sock = dgram.createSocket('udp4');
  try {
    const st = await get(`${base}/api/state`);
    await put(`${base}/api/show`, { show: { ...st.show, lyrics: { ...st.show.lyrics, source: 'off' }, cues: [{ id: 'x', name: 'Loop', layer: 'bg', kind: 'color' }] } });
    sock.send(buildOsc('/wall/fire', ['Loop']), oscPort, '127.0.0.1');
    await until(() => wall.live.layers.bg?.cueId === 'x');
    sock.send(buildOsc('/wall/blackout', [1]), oscPort, '127.0.0.1');
    await until(() => wall.live.blackout === true);
    sock.send(buildOsc('/wall/clear/bg'), oscPort, '127.0.0.1');
    await until(() => wall.live.layers.bg === null);
  } finally { sock.close(); await wall.stop(); }
});

test('ProPresenter triggers fire once when a group starts, and lyrics reach the output', async () => {
  const pp = fakePP();
  const ppPort = await pp.listen();
  const { wall, base } = await startWall();
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?role=output&main=1`);
  const msgs = [];
  ws.on('message', (d) => msgs.push(JSON.parse(d)));
  try {
    const st = await get(`${base}/api/state`);
    await put(`${base}/api/show`, { show: {
      ...st.show,
      lyrics: { ...st.show.lyrics, source: 'network', pp: { host: '127.0.0.1', port: ppPort } },
      cues: [{ id: 'chorusbg', name: 'Chorus loop', layer: 'bg', kind: 'color' }, { id: 'hit', name: 'Hit', layer: 'video', kind: 'color', loop: false }],
      triggers: [
        { field: 'group', match: 'contains', value: 'chorus', action: 'fire', cueId: 'chorusbg' },
        { field: 'group', match: 'is', value: 'Chorus', action: 'fire', cueId: 'hit' },
      ],
    } });
    await until(() => wall.live.pp.state === 'online' && wall.live.lyrics.text === 'Amazing grace');
    assert.equal(wall.live.layers.bg, null);
    pp.go(2, 'Chorus line one');
    await until(() => wall.live.layers.bg?.cueId === 'chorusbg' && wall.live.layers.video?.cueId === 'hit');
    const seq = wall.live.layers.video.seq;
    pp.go(3, 'Chorus line two');
    await until(() => wall.live.lyrics.text === 'Chorus line two');
    await wait(50);
    assert.equal(wall.live.layers.video.seq, seq, 'a second slide in the same group does not re-fire');
    await until(() => msgs.some((m) => m.type === 'live' && m.live.lyrics.text === 'Chorus line two'));
  } finally { ws.close(); pp.close(); await wall.stop(); }
});

test('clip end: the main output reports it and the clip fades out', async () => {
  const { wall, base } = await startWall();
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?role=output&main=1`);
  await new Promise((r) => ws.on('open', r));
  try {
    const st = await get(`${base}/api/state`);
    await put(`${base}/api/show`, { show: { ...st.show, lyrics: { ...st.show.lyrics, source: 'off' }, cues: [
      { id: 'a', name: 'A', layer: 'video', kind: 'color', loop: false, end: 'clear' },
      { id: 'b', name: 'B', layer: 'video', kind: 'color', loop: false, end: 'next' },
      { id: 'c', name: 'C', layer: 'video', kind: 'color', loop: false, end: 'hold' },
    ] } });
    wall.run('fire', 'A');
    ws.send(JSON.stringify({ type: 'ended', layer: 'video', seq: wall.live.layers.video.seq }));
    await until(() => wall.live.layers.video === null);
    wall.run('fire', 'B');
    ws.send(JSON.stringify({ type: 'ended', layer: 'video', seq: wall.live.layers.video.seq }));
    await until(() => wall.live.layers.video?.cueId === 'c', 1000);
    ws.send(JSON.stringify({ type: 'ended', layer: 'video', seq: wall.live.layers.video.seq }));
    await wait(50);
    assert.equal(wall.live.layers.video?.cueId, 'c', 'hold keeps the last frame');
    // A stale "ended" (from a clip that was replaced) is ignored.
    ws.send(JSON.stringify({ type: 'ended', layer: 'video', seq: 1 }));
    await wait(50);
    assert.equal(wall.live.layers.video?.cueId, 'c');
  } finally { ws.close(); await wall.stop(); }
});

test('media upload, shows saved to disk, new show keeps screens', async () => {
  const { wall, base, dataDir } = await startWall();
  try {
    const r = await fetch(`${base}/api/media?name=${encodeURIComponent('Walk In.mp4')}`, { method: 'POST', body: Buffer.alloc(1000, 1) }).then((x) => x.json());
    assert.equal(r.ok, true);
    assert.equal(r.media.kind, 'video');
    assert.ok(fs.existsSync(path.join(dataDir, 'media', 'Walk In.mp4')));
    const served = await fetch(`${base}/media/${encodeURIComponent('Walk In.mp4')}`, { headers: { Range: 'bytes=0-9' } });
    assert.equal(served.status, 206, 'videos can be seeked');
    const bad = await fetch(`${base}/api/media?name=evil.exe`, { method: 'POST', body: 'x' });
    assert.equal(bad.status, 400);
    // A page with an old media list can't drop the upload.
    const st = await get(`${base}/api/state`);
    await put(`${base}/api/show`, { show: { ...st.show, media: [], name: 'Christmas' } });
    assert.equal(wall.show.media.length, 1);
    await wait(400);
    const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'shows', 'my-show.json'), 'utf8'));
    assert.equal(saved.name, 'Christmas');
    const n = await fetch(`${base}/api/shows`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Dec 27' }) }).then((x) => x.json());
    assert.equal(n.slug, 'dec-27');
    assert.equal(wall.show.name, 'Dec 27');
    assert.equal(wall.show.screens.length, 3);
    const list = await get(`${base}/api/shows`);
    assert.equal(list.shows.length, 2);
    await fetch(`${base}/api/shows/open`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug: 'my-show' }) });
    assert.equal(wall.show.name, 'Christmas');
  } finally { await wall.stop(); }
});

test('Companion address: LAN first, Thunderbolt Bridge / link-local last', () => {
  const ips = lanAddresses({
    bridge0: [{ family: 'IPv4', address: '169.254.10.2', internal: false }],
    lo0: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
    en1: [{ family: 'IPv4', address: '192.168.1.40', internal: false }],
    utun3: [{ family: 'IPv4', address: '100.80.1.2', internal: false }],
    en0: [{ family: 'IPv4', address: '10.0.0.25', internal: false }, { family: 'IPv6', address: 'fe80::1', internal: false }],
  });
  assert.deepEqual(ips, ['10.0.0.25', '192.168.1.40', '100.80.1.2', '169.254.10.2']);
});

test('recovery: after a restart the wall comes back (but a play-once clip does not restart)', async () => {
  const dataDir = tmp();
  const opts = { dataDir, port: 0, oscPort: false, log: () => {} };
  let wall = createWall(opts);
  let base = `http://127.0.0.1:${await wall.start()}`;
  const st = await get(`${base}/api/state`);
  await put(`${base}/api/show`, { show: { ...st.show, lyrics: { ...st.show.lyrics, source: 'off' }, cues: [
    { id: 'bg', name: 'Loop', layer: 'bg', kind: 'color' },
    { id: 'logo', name: 'Logo', layer: 'graphics', kind: 'color' },
    { id: 'clip', name: 'Walk In', layer: 'video', kind: 'color', loop: false },
  ] } });
  wall.run('fire', 'Loop');
  wall.run('fire', 'Logo');
  wall.run('fire', 'Walk In');
  wall.run('lyrics', false);
  wall.run('master', 0.6);
  await wait(400);
  await wall.stop();
  wall = createWall(opts);
  base = `http://127.0.0.1:${await wall.start()}`;
  try {
    assert.equal(wall.live.layers.bg?.cueId, 'bg');
    assert.deepEqual(wall.live.layers.graphics.map((g) => g.cueId), ['logo']);
    assert.equal(wall.live.layers.video, null, 'a walk-in video must not restart with sound after a crash');
    assert.equal(wall.live.lyrics.on, false);
    assert.equal(wall.live.master, 0.6);
    assert.ok(wall.live.restored);
  } finally { await wall.stop(); }
});
