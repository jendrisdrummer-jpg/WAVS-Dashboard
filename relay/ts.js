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
    cb(off, { pid, hasPayload, pesAt, pcrAt, payloadAt: p });
  }
}

// How long each audio PES lasts, in 90 kHz ticks, keyed by the offset of the packet it starts in.
// FFmpeg bundles small (e.g. silent) AAC frames into one PES, so the duration has to come from
// counting the ADTS frames inside it. Only AAC/ADTS audio (stream ids 0xC0–0xDF) is measured.
const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

function audioDurations(buf) {
  const open = new Map();   // pid -> { at, parts: [] } for the audio PES being collected
  const out = new Map();
  const close = (pid) => {
    const pes = open.get(pid);
    if (!pes) return;
    open.delete(pid);
    const d = adtsTicks(Buffer.concat(pes.parts));
    if (d) out.set(pes.at, d);
  };
  eachPacket(buf, (off, { pid, hasPayload, pesAt, payloadAt }) => {
    if (pesAt >= 0) {
      close(pid);
      const sid = buf[pesAt + 3];
      if (sid >= 0xc0 && sid <= 0xdf) open.set(pid, { at: off, parts: [buf.subarray(pesAt + 9 + buf[pesAt + 8], off + TS_PACKET)] });
    } else if (hasPayload && open.has(pid)) {
      open.get(pid).parts.push(buf.subarray(payloadAt, off + TS_PACKET));
    }
  });
  for (const pid of [...open.keys()]) close(pid);
  return out;
}

// Total duration of the ADTS frames in a PES payload: { ticks, frame } (frame = one frame's ticks).
function adtsTicks(b) {
  let i = 0;
  let ticks = 0;
  let frame = 0;
  while (i + 7 <= b.length && b[i] === 0xff && (b[i + 1] & 0xf0) === 0xf0) {
    const rate = AAC_RATES[(b[i + 2] >> 2) & 0x0f];
    const len = ((b[i + 3] & 0x03) << 11) | (b[i + 4] << 3) | (b[i + 5] >> 5);
    if (!rate || len < 7) break;
    frame = (1024 * CLOCK) / rate;
    ticks += ((b[i + 6] & 0x03) + 1) * frame;
    i += len;
  }
  return ticks ? { ticks, frame } : null;
}

// A piece's video timing, measured from its own frames: { first, duration } in 90 kHz ticks, where
// duration runs from the first frame to the end of the last (one frame step after its PTS). Used to
// line pieces up end to end; null if the piece has no video.
export function videoTiming(buf) {
  const pts = [];
  eachPacket(buf, (off, { pesAt }) => {
    if (pesAt < 0) return;
    const sid = buf[pesAt + 3];
    if (sid >= 0xe0 && sid <= 0xef && (buf[pesAt + 7] & 0x80)) pts.push(readTs(buf, pesAt + 9));
  });
  if (!pts.length) return null;
  pts.sort((x, y) => x - y);
  let step = Infinity;
  for (let i = 1; i < pts.length; i++) if (pts[i] > pts[i - 1]) step = Math.min(step, pts[i] - pts[i - 1]);
  if (!Number.isFinite(step)) step = 3003;
  return { first: pts[0], duration: pts.at(-1) - pts[0] + step };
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
    this.end = new Map();     // pid -> { at, half }: where the last emitted PES ends, and half a frame
    this.step = new Map();    // pid -> usual DTS step (one video frame), learned as it goes
    this.dropping = new Set(); // pids whose current PES is being dropped
  }

  // Returns a new buffer: timestamps shifted by `offset` ticks, continuity counters renumbered,
  // overlapping PES removed. `offset` may be negative.
  rewrite(buf, offset) {
    const out = Buffer.from(buf);
    const keep = [];
    const audio = audioDurations(buf);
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
        // Drop a PES that would overlap the end of the previous one on this PID by more than half a
        // frame: at a splice, that is the start of a piece overlapping the end of the one before.
        const signed = (x) => ((x + WRAP + WRAP / 2) % WRAP) - WRAP / 2;
        const last = this.lastDts.get(pid);
        const end = this.end.get(pid);
        if (dts !== null && end && signed(dts - end.at) < -end.half) {
          this.dropping.add(pid);
        } else {
          this.dropping.delete(pid);
          if (dts !== null) {
            const diff = last === undefined ? null : signed(dts - last);
            if (diff !== null && diff > 0 && diff < (this.step.get(pid) || CLOCK)) this.step.set(pid, diff);
            const a = audio.get(off);
            const step = this.step.get(pid) || 0;
            this.end.set(pid, a ? { at: mod33(dts + a.ticks), half: a.frame / 2 } : { at: mod33(dts + step), half: step / 2 });
            this.lastDts.set(pid, dts);
          }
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
