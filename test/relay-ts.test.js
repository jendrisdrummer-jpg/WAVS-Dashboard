// Tests for the relay's MPEG-TS timestamp rewriter (relay/ts.js). Needs ffmpeg/ffprobe; skipped without.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Splicer, firstVideoPts, CLOCK, _internal } from '../relay/ts.js';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wavs-ts-'));

// silent = like the real slate: silent audio, whose tiny AAC frames FFmpeg bundles several to a PES.
// audioLead = the audio starts this much before the first video frame, as it often does in real chunks.
function makeTs(name, seconds, startAt = 0, silent = false, audioLead = 0) {
  const file = path.join(tmp, name);
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', `testsrc2=size=320x180:rate=30000/1001`,
    ...(audioLead ? ['-itsoffset', String(-audioLead)] : []),
    '-f', 'lavfi', '-i', silent ? 'anullsrc=r=48000:cl=stereo' : 'sine=sample_rate=48000',
    ...(silent ? ['-frames:v', String(Math.round(seconds * 30000 / 1001))] : ['-t', String(seconds)]),
    '-c:v', 'libx264', '-g', '60', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
    '-output_ts_offset', String(startAt), '-pes_payload_size', '0', '-f', 'mpegts', file]);
  assert.equal(r.status, 0, r.stderr?.toString());
  return fs.readFileSync(file);
}

function probePackets(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'packet=stream_index,pts_time,dts_time', '-of', 'json', file]);
  return JSON.parse(r.stdout.toString()).packets.map((p) => ({ s: p.stream_index, pts: +p.pts_time, dts: +p.dts_time }));
}

test('PTS encode/decode round-trips, including values near the 33-bit wrap', () => {
  const { readTs, writeTs, readPcrBase, writePcrBase } = _internal;
  for (const v of [0, 1, 90000, 2 ** 32 + 12345, 2 ** 33 - 1]) {
    const b = Buffer.from([0x21, 0, 0, 0, 0]);
    writeTs(b, 0, v);
    assert.equal(readTs(b, 0), v);
    assert.equal(b[0] & 0xf0, 0x20, 'marker nibble kept');
    const p = Buffer.alloc(6);
    writePcrBase(p, 0, v);
    assert.equal(readPcrBase(p, 0), v);
  }
});

test('splicing two separately made pieces gives continuous, decodable timestamps', { skip: !hasFfmpeg }, () => {
  const a = makeTs('a.ts', 4, 100);   // "real" stream at t=100 s
  const slate = makeTs('slate.ts', 2, 0); // slate starting at 0
  const b = makeTs('b.ts', 4, 104);   // real stream resumes where it stopped

  const sp = new Splicer();
  const startA = firstVideoPts(a);
  assert.ok(Math.abs(startA / CLOCK - 100) < 2, `first PTS near 100 s, got ${startA / CLOCK}`);

  // Output clock starts at A's own time; each piece is shifted to start where the last ended.
  let clock = startA;
  const parts = [];
  for (const [buf, dur] of [[a, 4], [slate, 2], [b, 4]]) {
    parts.push(sp.rewrite(buf, clock - firstVideoPts(buf)));
    clock += Math.round(dur * CLOCK);
  }
  const out = path.join(tmp, 'spliced.ts');
  fs.writeFileSync(out, Buffer.concat(parts));

  const pk = probePackets(out).filter((p) => p.s === 0);
  for (let i = 1; i < pk.length; i++) assert.ok(pk[i].dts > pk[i - 1].dts, `video DTS increases at packet ${i}`);
  const span = pk.at(-1).pts - pk[0].pts;
  assert.ok(Math.abs(span - 10) < 0.2, `video spans ~10 s, got ${span}`);

  // Decodes cleanly, no continuity-counter or timestamp complaints.
  const dec = spawnSync('ffmpeg', ['-hide_banner', '-v', 'warning', '-i', out, '-f', 'null', '-']);
  const warnings = dec.stderr.toString().split('\n').filter((l) => /continuity|non monoton|discontinuity|Invalid/i.test(l));
  assert.deepEqual(warnings, []);

  // And it remuxes to FLV (what YouTube receives) with -c copy.
  const flv = spawnSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', '-i', out, '-c', 'copy', '-f', 'flv', path.join(tmp, 'o.flv')]);
  assert.equal(flv.status, 0, flv.stderr.toString());
  assert.equal(flv.stderr.toString().trim(), '');
});

test('audio never overlaps at a splice, even with a silent slate whose frames are bundled', { skip: !hasFfmpeg }, () => {
  const a = makeTs('a2.ts', 4, 100);
  const slate = makeTs('slate2.ts', 2, 0, true);
  const b = makeTs('b2.ts', 4, 104, false, 0.1);   // its audio reaches 100 ms back into the slate
  const sp = new Splicer();
  let clock = firstVideoPts(a);
  const parts = [];
  for (const [buf, dur] of [[a, 4], [slate, 2002 / 1000], [slate, 2002 / 1000], [b, 4]]) {
    parts.push(sp.rewrite(buf, clock - firstVideoPts(buf)));
    clock += Math.round(dur * CLOCK);
  }
  const out = path.join(tmp, 'spliced2.ts');
  fs.writeFileSync(out, Buffer.concat(parts));
  const au = probePackets(out).filter((p) => p.s === 1);
  const half = 1024 / 48000 / 2;
  for (let i = 1; i < au.length; i++) {
    assert.ok(au[i].pts - au[i - 1].pts > half, `audio frame ${i} starts ${au[i].pts}, previous ${au[i - 1].pts}`);
  }
  const dec = spawnSync('ffmpeg', ['-hide_banner', '-v', 'warning', '-i', out, '-f', 'null', '-']);
  assert.deepEqual(dec.stderr.toString().split('\n').filter((l) => /non monoton|Invalid/i.test(l)), []);
});
