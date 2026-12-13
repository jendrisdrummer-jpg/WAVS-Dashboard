// Sends the encoder's 2-second chunks to the cloud relay, oldest first, and only deletes a chunk
// once the relay has confirmed it. If the internet drops, chunks wait on disk; when it comes back
// they upload several at a time (faster than real time) until we've caught up.
//
// FFmpeg's segment muxer writes NNNNNN.ts files plus chunks.csv ("file,start,end" per finished
// chunk). A chunk is only uploaded once it appears in chunks.csv, i.e. once it is complete.

import fs from 'node:fs';
import path from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Uploader {
  constructor({ dir, relayUrl, token, session, rendition = 'youtube', maxQueueSeconds = 1800, delaySeconds = null, log = console.log }) {
    Object.assign(this, { dir, token, session, rendition, maxQueueSeconds, delaySeconds, log });
    this.base = `${relayUrl.replace(/\/$/, '')}/ingest/${encodeURIComponent(session)}/${encodeURIComponent(rendition)}`;
    this.queue = [];          // chunks not yet confirmed, oldest first
    this.listed = 0;          // lines of chunks.csv already read
    this.inFlight = 0;
    this.sent = 0;
    this.lastSeq = -1;
    this.failures = 0;
    this.lastError = '';
    this.state = 'starting';  // starting | ok | catching-up | down
    this.lastReport = 0;
    this.retryAt = 0;         // connection-level backoff: chunks always go strictly oldest-first
  }

  start() {
    // Testing only: WAVS_SIMULATE_OUTAGE="20-50" makes uploads fail from 20 s to 50 s after start.
    const sim = String(process.env.WAVS_SIMULATE_OUTAGE || '').match(/^(\d+)-(\d+)$/);
    if (sim) {
      this.outage = [Date.now() + sim[1] * 1000, Date.now() + sim[2] * 1000];
      this.log(`[relay] TEST: simulating an internet outage from ${sim[1]} s to ${sim[2]} s.`);
    }
    this.scanTimer = setInterval(() => this.scan(), 250);
    this.pumpTimer = setInterval(() => this.pump(), 100);
    this.reportTimer = setInterval(() => this.report(), 1000);
  }

  // Pick up newly finished chunks from chunks.csv.
  scan() {
    let text;
    try { text = fs.readFileSync(path.join(this.dir, 'chunks.csv'), 'utf8'); } catch { return; }
    const lines = text.split('\n').filter((l) => l.trim());
    for (const line of lines.slice(this.listed)) {
      const [name, start, end] = line.split(',');
      const seq = parseInt(name, 10);
      if (Number.isNaN(seq)) continue;
      this.queue.push({ seq, file: path.join(this.dir, name.trim()), start: +start, end: +end, busy: false });
      this.lastSeq = Math.max(this.lastSeq, seq);
    }
    this.listed = lines.length;
    this.enforceCap();
  }

  queuedSeconds() { return this.queue.reduce((t, c) => t + (c.end - c.start), 0); }

  // Never let an endless outage fill the disk: drop the oldest chunks beyond the cap.
  enforceCap() {
    while (this.queue.length > 1 && this.queuedSeconds() > this.maxQueueSeconds) {
      const i = this.queue.findIndex((c) => !c.busy);
      if (i < 0) break;
      const [old] = this.queue.splice(i, 1);
      fs.rm(old.file, { force: true }, () => {});
      this.log(`! Upload queue over ${Math.round(this.maxQueueSeconds / 60)} min: dropped chunk #${old.seq}.`);
    }
  }

  // One upload at a time normally; up to 3 at once while catching up.
  pump() {
    const want = this.queue.length > 2 && this.failures === 0 ? 3 : 1;
    if (Date.now() < this.retryAt) return;
    while (this.inFlight < want && Date.now() >= this.retryAt) {
      const next = this.queue.find((c) => !c.busy);
      if (!next) break;
      this.send(next);
    }
  }

  async send(chunk) {
    chunk.busy = true;
    this.inFlight++;
    try {
      // (the simulated failure waits a moment, like a real failed connection, instead of failing instantly)
      if (this.outage && Date.now() >= this.outage[0] && Date.now() < this.outage[1]) { await sleep(200); throw new Error('simulated outage'); }
      const body = await fs.promises.readFile(chunk.file);
      const res = await fetch(`${this.base}/${chunk.seq}`, {
        method: 'PUT',
        body,
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'video/mp2t',
          'X-Chunk-Start': String(chunk.start),
          'X-Chunk-End': String(chunk.end),
          // This stream's delay (the relay's own default when not set).
          ...(this.delaySeconds ? { 'X-Wavs-Delay': String(this.delaySeconds) } : {}),
        },
        // 10 s is plenty for a 2 s chunk on any link fast enough to stream; when the internet drops
        // mid-upload, a longer wait just delays the retry (and the catch-up) after it comes back.
        signal: AbortSignal.timeout(10000),
      });
      if (res.status === 401) throw new Error('relay refused the token (RELAY_TOKEN differs between encoder and relay)');
      if (!res.ok) throw new Error(`relay answered ${res.status}`);
      // Confirmed: safe to forget it (the local recording keeps its own copy of everything).
      this.queue.splice(this.queue.indexOf(chunk), 1);
      fs.rm(chunk.file, { force: true }, () => {});
      this.sent++;
      this.failures = 0;
    } catch (e) {
      this.failures++;
      const code = e.cause?.code || (e.name === 'TimeoutError' ? 'TIMEOUT' : '');
      this.lastError = {
        ENOTFOUND: 'no internet connection', EAI_AGAIN: 'no internet connection', ENETUNREACH: 'no internet connection',
        ENETDOWN: 'no internet connection', EHOSTUNREACH: 'no internet connection', TIMEOUT: 'no answer in 10 s',
        UND_ERR_CONNECT_TIMEOUT: 'no answer', ECONNREFUSED: 'relay not running', ECONNRESET: 'connection dropped',
      }[code] || code || e.message;
      this.retryAt = Date.now() + Math.min(3000, 250 * 2 ** Math.min(this.failures, 4));
    } finally {
      chunk.busy = false;
      this.inFlight--;
    }
  }

  // For the control page.
  status() {
    return {
      state: this.state, waitingChunks: this.queue.length, waitingSeconds: Math.round(this.queuedSeconds()),
      sent: this.sent, lastError: this.failures ? this.lastError : '', slateSent: !!this.slateSent,
    };
  }

  // Status lines only when something changes (plus a reminder every 10 s while behind).
  report(force = false) {
    const waiting = this.queue.length;
    const secs = Math.round(this.queuedSeconds());
    const state = this.failures >= 3 ? 'down' : waiting > 2 ? 'catching-up' : this.sent ? 'ok' : 'starting';
    const changed = state !== this.state;
    const remind = state !== 'ok' && state !== 'starting' && Date.now() - this.lastReport > 10000;
    if (!changed && !remind && !force) return;
    this.state = state;
    this.lastReport = Date.now();
    const msg = {
      ok: `Relay: up to date (${this.sent} chunks confirmed).`,
      'catching-up': `Relay: catching up, ${waiting} chunks (${secs} s) still to send.`,
      down: `Relay: CAN'T REACH IT (${this.lastError}). ${waiting} chunks (${secs} s) safe on disk, retrying.`,
      starting: 'Relay: waiting for the first chunk.',
    }[state];
    this.log(`\n[relay] ${msg}`);
  }

  // The slate clip: keep trying in the background until the relay has it (it doesn't block chunks).
  async sendSlate(file, duration) {
    for (let attempt = 0; attempt < 200 && !this.finished; attempt++) {
      try {
        if (this.outage && Date.now() >= this.outage[0] && Date.now() < this.outage[1]) throw new Error('simulated outage');
        const res = await fetch(`${this.base}/slate`, {
          method: 'PUT',
          body: await fs.promises.readFile(file),
          headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'video/mp2t', 'X-Chunk-Start': '0', 'X-Chunk-End': String(duration) },
          signal: AbortSignal.timeout(30000),
        });
        if (res.ok) { this.slateSent = true; this.log('\n[relay] Slate ("be right back") is ready on the relay.'); fs.rm(file, { force: true }, () => {}); return; }
      } catch { /* retry */ }
      await sleep(3000);
    }
  }

  // After FFmpeg has stopped: send whatever is left, then tell the relay the stream ended.
  async finish(maxWaitMs) {
    this.scan();
    const until = Date.now() + maxWaitMs;
    while (this.queue.length && Date.now() < until) { this.pump(); await sleep(200); }
    this.finished = true;
    clearInterval(this.scanTimer); clearInterval(this.pumpTimer); clearInterval(this.reportTimer);
    const left = this.queue.length;
    try {
      await fetch(`${this.base}/end`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ lastSeq: this.lastSeq }),
        signal: AbortSignal.timeout(10000),
      });
    } catch { /* relay will time the session out on its own */ }
    if (!left) fs.rmSync(this.dir, { recursive: true, force: true });
    return { sent: this.sent, left };
  }
}

// Quick reachability check before starting (doesn't need the token).
export async function relayHealth(relayUrl) {
  try {
    const res = await fetch(`${relayUrl.replace(/\/$/, '')}/health`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return `answered ${res.status}`;
    return (await res.text()).includes('wavs-relay') ? null : 'something else answered at that address, not the WAVS relay';
  } catch (e) { return e.cause?.code || e.message; }
}
