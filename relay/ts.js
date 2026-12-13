// MPEG-TS splicing helpers for the relay (no dependencies).
//
// The relay sends one continuous stream to YouTube, but what goes into it can jump: real chunks,
// then "be right back" slate chunks, then real chunks again (resuming exactly where they stopped).
// Each piece has its own timestamps, so before a chunk goes out we shift every PTS/DTS/PCR by an
// offset that makes it start exactly where the previous piece ended, and renumber the continuity
// counters so the output looks like one unbroken transport stream.

export const TS_PACKET = 188;
export const CLOCK = 90000;          // PTS/DTS ticks per second
const WRAP = 2 ** 33;                // PTS/DTS/PCR base are 33-bit

const mod33 = (x) => ((x % WRAP) + WRAP) % WRAP;

function readTs(b, i) {
  return ((b[i] >> 1) & 0x07) * 2 ** 30 + b[i + 1] * 2 ** 22 + (b[i + 2] >> 1) * 2 ** 15 + b[i + 3] * 2 ** 7 + (b[i + 4] >> 1);
}

function writeTs(b, i, v) {
  const prefix = b[i] & 0xf0;                     // keeps the '0010'/'0011'/'0001' marker nibble
  b[i] = prefix | (Math.floor(v / 2 ** 30) & 0x07) << 1 | 1;
  b[i + 1] = Math.floor(v / 2 ** 22) & 0xff;
  b[i + 2] = (Math.floor(v / 2 ** 15) & 0x7f) << 1 | 1;
  b[i + 3] = Math.floor(v / 2 ** 7) & 0xff;
  b[i + 4] = (v & 0x7f) << 1 | 1;
}

function readPcrBase(b, i) {
  return b[i] * 2 ** 25 + b[i + 1] * 2 ** 17 + b[i + 2] * 2 ** 9 + b[i + 3] * 2 + (b[i + 4] >> 7);
}

function writePcrBase(b, i, v) {
  b[i] = Math.floor(v / 2 ** 25) & 0xff;
  b[i + 1] = Math.floor(v / 2 ** 17) & 0xff;
  b[i + 2] = Math.floor(v / 2 ** 9) & 0xff;
  b[i + 3] = Math.floor(v / 2) & 0xff;
  b[i + 4] = (b[i + 4] & 0x7f) | ((v & 1) << 7);
}

// Walk the packets of a chunk. cb(pkt, info) where info = { pid, payloadStart, hasPayload, pesAt, pcrAt }.
function eachPacket(buf, cb) {
  for (let off = 0; off + TS_PACKET <= buf.length; off += TS_PACKET) {
    if (buf[off] !== 0x47) continue;
    const pid = ((buf[off + 1] & 0x1f) << 8) | buf[off + 2];
    const pusi = (buf[off + 1] & 0x40) !== 0;
    const afc = (buf[off + 3] >> 4) & 0x03;
    let p = off + 4;
    let pcrAt = -1;
    if (afc & 0x02) {
      const len = buf[off + 4];
      if (len > 0 && (buf[off + 5] & 0x10)) pcrAt = off + 6;
      p = off + 5 + len;
    }
    const hasPayload = (afc & 0x01) !== 0;
    let pesAt = -1;
    if (pusi && hasPayload && p + 9 <= off + TS_PACKET && buf[p] === 0 && buf[p + 1] === 0 && buf[p + 2] === 1) pesAt = p;
    cb(off, { pid, hasPayload, pesAt, pcrAt });
  }
}

// Earliest video PTS in a chunk (the chunk starts on a keyframe), in 90 kHz ticks; null if none.
// Video PES stream ids are 0xE0–0xEF.
export function firstVideoPts(buf) {
  let min = null;
  eachPacket(buf, (off, { pesAt }) => {
    if (pesAt < 0) return;
    const sid = buf[pesAt + 3];
    if (sid < 0xe0 || sid > 0xef || !(buf[pesAt + 7] & 0x80)) return;
    const pts = readTs(buf, pesAt + 9);
    if (min === null || pts < min) min = pts;   // (a chunk is far shorter than the 26 h wrap)
  });
  return min;
}

// A splicer keeps the continuity counters running across everything it emits, and drops any
// PES (in practice: one ~21 ms audio frame) that would overlap what already went out at a splice.
export class Splicer {
  constructor() {
    this.cc = new Map();      // pid -> last continuity counter emitted
    this.lastDts = new Map(); // pid -> last DTS (or PTS) emitted
    this.step = new Map();    // pid -> usual DTS step (one frame), learned as it goes
    this.dropping = new Set(); // pids whose current PES is being dropped
  }

  // Returns a new buffer: timestamps shifted by `offset` ticks, continuity counters renumbered,
  // overlapping PES removed. `offset` may be negative.
  rewrite(buf, offset) {
    const out = Buffer.from(buf);
    const keep = [];
    eachPacket(out, (off, { pid, hasPayload, pesAt, pcrAt }) => {
      if (pesAt >= 0) {
        const flags = out[pesAt + 7] >> 6;
        let dts = null;
        if (flags & 0x02) {
          const pts = mod33(readTs(out, pesAt + 9) + offset);
          writeTs(out, pesAt + 9, pts);
          dts = pts;
        }
        if (flags === 0x03) {
          dts = mod33(readTs(out, pesAt + 14) + offset);
          writeTs(out, pesAt + 14, dts);
        }
        // Drop a PES that starts before, or less than half a frame after, the one before it on this
        // PID: at a splice that is a frame overlapping the end of the previous piece.
        const last = this.lastDts.get(pid);
        const diff = dts === null || last === undefined ? null : ((dts - last + WRAP + WRAP / 2) % WRAP) - WRAP / 2;
        if (diff !== null && diff < (this.step.get(pid) || 1) / 2) {
          this.dropping.add(pid);
        } else {
          this.dropping.delete(pid);
          if (diff !== null && diff > 0 && diff < (this.step.get(pid) || CLOCK)) this.step.set(pid, diff);
          if (dts !== null) this.lastDts.set(pid, dts);
        }
      }
      if (this.dropping.has(pid)) return;
      if (pcrAt >= 0) writePcrBase(out, pcrAt, mod33(readPcrBase(out, pcrAt) + offset));
      if (hasPayload && pid !== 0x1fff) {
        const next = ((this.cc.get(pid) ?? -1) + 1) & 0x0f;
        this.cc.set(pid, next);
        out[off + 3] = (out[off + 3] & 0xf0) | next;
      }
      keep.push(off);
    });
    if (keep.length * TS_PACKET === out.length) return out;
    const res = Buffer.allocUnsafe(keep.length * TS_PACKET);
    keep.forEach((off, i) => out.copy(res, i * TS_PACKET, off, off + TS_PACKET));
    return res;
  }
}

// Exposed for tests.
export const _internal = { readTs, writeTs, readPcrBase, writePcrBase, mod33 };
