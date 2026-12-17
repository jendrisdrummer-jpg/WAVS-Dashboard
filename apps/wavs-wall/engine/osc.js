/**
 * A small OSC (Open Sound Control) receiver over UDP, for Bitfocus Companion, QLab, TouchOSC and friends.
 * Only what's needed: messages and bundles with int, float, string, true/false arguments.
 */
import dgram from 'node:dgram';

export function parseOsc(buf) {
  const out = [];
  parseInto(buf, out, 0);
  return out;
}

function parseInto(buf, out, depth) {
  if (depth > 8) return;
  let off = 0;
  const readStr = () => {
    const end = buf.indexOf(0, off);
    if (end < 0) throw new Error('bad string');
    const s = buf.toString('utf8', off, end);
    off = (end + 4) & ~3;
    return s;
  };
  const head = readStr();
  if (head === '#bundle') {
    off += 8; // timetag
    while (off + 4 <= buf.length) {
      const size = buf.readInt32BE(off);
      off += 4;
      if (size <= 0 || off + size > buf.length) break;
      parseInto(buf.subarray(off, off + size), out, depth + 1);
      off += size;
    }
    return;
  }
  if (!head.startsWith('/')) throw new Error('not OSC');
  const args = [];
  if (off < buf.length && buf[off] === 0x2c) {
    const tags = readStr().slice(1);
    for (const t of tags) {
      if (t === 'i') { args.push(buf.readInt32BE(off)); off += 4; }
      else if (t === 'f') { args.push(buf.readFloatBE(off)); off += 4; }
      else if (t === 'd') { args.push(buf.readDoubleBE(off)); off += 8; }
      else if (t === 'h') { args.push(Number(buf.readBigInt64BE(off))); off += 8; }
      else if (t === 's' || t === 'S') args.push(readStr());
      else if (t === 'T') args.push(true);
      else if (t === 'F') args.push(false);
      else if (t === 'N' || t === 'I') args.push(null);
      else if (t === 'b') { const n = buf.readInt32BE(off); off = (off + 4 + n + 3) & ~3; args.push(null); }
      else break;
    }
  }
  out.push({ address: head, args });
}

/** Build an OSC message (used by tests and the "send test" button). */
export function buildOsc(address, args = []) {
  const pad = (b) => Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]);
  const parts = [pad(Buffer.from(address))];
  let tags = ',';
  const data = [];
  for (const a of args) {
    if (typeof a === 'number' && Number.isInteger(a)) { tags += 'i'; const b = Buffer.alloc(4); b.writeInt32BE(a); data.push(b); }
    else if (typeof a === 'number') { tags += 'f'; const b = Buffer.alloc(4); b.writeFloatBE(a); data.push(b); }
    else if (a === true) tags += 'T';
    else if (a === false) tags += 'F';
    else { tags += 's'; data.push(pad(Buffer.from(String(a)))); }
  }
  parts.push(pad(Buffer.from(tags)), ...data);
  return Buffer.concat(parts);
}

export function startOscServer(port, onMessage, log = () => {}) {
  const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  sock.on('message', (buf, rinfo) => {
    let msgs;
    try { msgs = parseOsc(buf); } catch { return; }
    for (const m of msgs) {
      try { onMessage(m, rinfo); } catch (err) { log(`OSC ${m.address}: ${err.message}`); }
    }
  });
  sock.on('error', (err) => log(`OSC port ${port}: ${err.message}`));
  sock.bind(port);
  return sock;
}
