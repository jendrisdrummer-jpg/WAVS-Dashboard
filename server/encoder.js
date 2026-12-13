// The Stream page's back end: starts, stops and watches the WAVS encoder (encoder/stream.js) and asks
// the cloud relay how the stream is doing, so nobody needs Terminal.
//
// The encoder runs as its own background process, NOT inside the dashboard: if the dashboard
// restarts (an update, a crash), the stream carries on, and the page picks it up again from
// encoder/run/status.json. Stream keys and the relay token are never sent to the browser.

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadConfig, loadEnv, setLocalConfig, machineSettings } from '../encoder/lib.js';

const ACTIVE = new Set(['starting', 'running', 'stopping', 'draining']);

export class EncoderControl {
  constructor(root) {
    this.root = root;
    this.dir = path.join(root, 'encoder');
    this.runDir = path.join(this.dir, 'run');
    this.statusFile = path.join(this.runDir, 'status.json');
    this.logFile = path.join(this.runDir, 'encoder.log');
    this.relayCache = { at: 0, data: null };
    this.check = { running: false, report: null, at: null };
  }

  // ---------------------------------------------------------------- reading

  readStatus() {
    let st = null;
    try { st = JSON.parse(fs.readFileSync(this.statusFile, 'utf8')); } catch { return null; }
    if (ACTIVE.has(st.phase) && !alive(st.pid)) {
      st.phase = 'failed';
      st.message = `The encoder stopped unexpectedly. ${st.recentErrors?.at(-1) || 'See the encoder log below.'}`;
    }
    st.running = ACTIVE.has(st.phase);
    st.problem = explain(st);
    return st;
  }

  options() {
    const config = loadConfig();
    const env = loadEnv();
    let machine = {};
    try { machine = machineSettings(config); } catch { /* unknown OS */ }
    const relay = config.relay || {};
    const ytKey = String(env[config.destinations.youtube.keyEnv] || '').trim();
    return {
      inputs: Object.entries(config.inputs).map(([name, i]) => ({ name, label: inputLabel(name, i), capture: i.capture, deviceOptions: i.deviceOptions || null })),
      presets: Object.keys(config.presets),
      defaults: {
        input: machine.input,
        sendTo: config.sendTo || 'youtube',
        delaySeconds: relay.delaySeconds || null,
        preset: config.presetSelection || 'auto',
        recording: config.recording?.enabled !== false,
      },
      relayUrl: relay.url || '',
      relayToken: Boolean(String(env[relay.tokenEnv] || '').trim()),
      youtubeKeyHere: Boolean(ytKey) && !/^paste|^x+$/i.test(ytKey),
    };
  }

  async state() {
    const status = this.readStatus();
    const opts = this.options();
    return { status, options: opts, relay: await this.relayStatus(), check: { running: this.check.running, at: this.check.at } };
  }

  async relayFetch(pathname, init = {}) {
    const config = loadConfig();
    const env = loadEnv();
    const relay = config.relay || {};
    const token = String(process.env[relay.tokenEnv] || env[relay.tokenEnv] || '').trim();
    if (!relay.url) throw new Error('No relay address in the encoder settings');
    if (!token) throw new Error('This computer has no relay token yet');
    const res = await fetch(`${relay.url.replace(/\/$/, '')}${pathname}`, {
      ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000),
    });
    if (res.status === 401) throw new Error("The relay refused this computer's token");
    if (res.status === 404) throw new Error('The relay needs an update for this (run the relay deploy once)');
    if (!res.ok) throw new Error(`The relay answered ${res.status}`);
    return res.json();
  }

  async relayStatus() {
    if (Date.now() - this.relayCache.at < 2000) return this.relayCache.data;
    let data;
    try { data = { ok: true, ...(await this.relayFetch('/status')) }; } catch (e) { data = { ok: false, error: niceError(e) }; }
    this.relayCache = { at: Date.now(), data };
    return data;
  }

  relayLog() { return this.relayFetch('/log'); }

  log(lines = 300) {
    let text = '';
    try {
      const size = fs.statSync(this.logFile).size;
      const fd = fs.openSync(this.logFile, 'r');
      const len = Math.min(size, 256 * 1024);
      const b = Buffer.alloc(len);
      fs.readSync(fd, b, 0, len, size - len);
      fs.closeSync(fd);
      text = b.toString('utf8');
    } catch { return { lines: [] }; }
    // FFmpeg's progress line rewrites itself with \r: keep only its latest version.
    const out = text.split('\n').map((l) => l.split('\r').filter((p) => p.trim()).pop() || '').filter((l) => l.trim());
    return { lines: out.slice(-lines) };
  }

  previewFile() {
    const f = path.join(this.runDir, 'preview.jpg');
    return fs.existsSync(f) ? f : null;
  }

  // ---------------------------------------------------------------- control

  start(body = {}) {
    const cur = this.readStatus();
    if (cur?.running) throw new Error('The encoder is already running');
    const config = loadConfig();
    const args = [path.join(this.dir, 'stream.js')];
    const input = String(body.input || '');
    if (input) {
      if (!config.inputs[input]) throw new Error(`Unknown input "${input}"`);
      args.push('--input', input);
    }
    const preset = String(body.preset || 'auto');
    if (preset !== 'auto') {
      if (!config.presets[preset]) throw new Error(`Unknown preset "${preset}"`);
      args.push('--preset', preset);
    }
    const sendTo = String(body.sendTo || config.sendTo || 'youtube');
    if (sendTo === 'relay') args.push('--relay');
    else if (sendTo === 'youtube') args.push('--direct');
    else if (sendTo === 'none') args.push('--record-only');
    else throw new Error('Choose where to send the stream');
    if (body.delaySeconds != null && body.delaySeconds !== '') {
      const d = Number(body.delaySeconds);
      if (!Number.isInteger(d) || d < 10 || d > 600) throw new Error('The delay must be 10 to 600 seconds');
      args.push('--delay', String(d));
    }
    if (body.seconds != null && body.seconds !== '') {
      const s = Number(body.seconds);
      if (!Number.isInteger(s) || s < 10 || s > 86400) throw new Error('The length must be 10 seconds to 24 hours');
      args.push('--seconds', String(s));
    }
    if (sendTo === 'none' && config.recording?.enabled === false) throw new Error('Recording is turned off (Settings on this page)');

    fs.mkdirSync(this.runDir, { recursive: true });
    try { fs.renameSync(this.logFile, path.join(this.runDir, 'encoder.previous.log')); } catch { /* first run */ }
    const fd = fs.openSync(this.logFile, 'a');
    // FFmpeg from Homebrew isn't on the PATH of programs started at login: add the usual places.
    const extra = process.platform === 'win32' ? [] : ['/opt/homebrew/bin', '/usr/local/bin'];
    const child = spawn(process.execPath, args, {
      cwd: this.root, detached: true, windowsHide: true, stdio: ['ignore', fd, fd],
      env: { ...process.env, PATH: [process.env.PATH, ...extra].filter(Boolean).join(path.delimiter) },
    });
    child.unref();
    fs.closeSync(fd);
    fs.writeFileSync(this.statusFile, JSON.stringify({ pid: child.pid, phase: 'starting', startedAt: Date.now(), updatedAt: Date.now(), message: 'Starting…', recentErrors: [] }));
    return { ok: true, pid: child.pid };
  }

  stop({ now = false } = {}) {
    const st = this.readStatus();
    if (!st?.running) throw new Error("The encoder isn't running");
    fs.writeFileSync(path.join(this.runDir, 'stop'), now ? 'now' : 'stop');
    return { ok: true };
  }

  // ---------------------------------------------------------------- settings

  saveSettings(body = {}) {
    const config = loadConfig();
    const patch = {};
    const platform = process.platform;
    if (body.input !== undefined) {
      if (!config.inputs[body.input]) throw new Error(`Unknown input "${body.input}"`);
      patch.machines = { [platform]: { input: body.input } };
    }
    if (body.sendTo !== undefined) {
      if (!['relay', 'youtube'].includes(body.sendTo)) throw new Error('Send to must be the relay or YouTube');
      patch.sendTo = body.sendTo;
    }
    if (body.delaySeconds !== undefined) {
      const d = body.delaySeconds === '' || body.delaySeconds == null ? null : Number(body.delaySeconds);
      if (d !== null && (!Number.isInteger(d) || d < 10 || d > 600)) throw new Error('The delay must be 10 to 600 seconds');
      patch.relay = { delaySeconds: d };
    }
    if (body.recording !== undefined) patch.recording = { enabled: Boolean(body.recording) };
    if (body.deviceOptions && body.deviceInput) {
      const inp = config.inputs[body.deviceInput];
      if (!inp) throw new Error(`Unknown input "${body.deviceInput}"`);
      const o = {};
      for (const k of ['framerate', 'video_size']) {
        const v = String(body.deviceOptions[k] ?? '').trim();
        if (v && !(k === 'framerate' ? /^\d+(\.\d+)?(\/\d+)?$/ : /^\d{3,4}x\d{3,4}$/).test(v)) throw new Error(k === 'framerate' ? 'Frame rate like 29.97 or 23.976' : 'Size like 1920x1080');
        o[k] = v;
      }
      patch.inputs = { [body.deviceInput]: { deviceOptions: o } };
    }
    setLocalConfig(patch);
    return this.options();
  }

  /** YouTube key: saved on this computer (for "straight to YouTube") and on the relay. */
  async setKey(dest, key) {
    const config = loadConfig();
    const d = config.destinations[dest];
    if (!d) throw new Error(`Unknown destination "${dest}"`);
    key = String(key || '').trim();
    if (!/^[\x21-\x7e]{6,400}$/.test(key)) throw new Error("That doesn't look like a stream key");
    setEnvValue(path.join(this.dir, '.env'), d.keyEnv, key);
    // relay/.env is what the relay deploy copies to the server: keep it in step.
    setEnvValue(path.join(this.root, 'relay', '.env'), d.keyEnv, key);
    let relay = 'not sent';
    try {
      await this.relayFetch(`/keys/${encodeURIComponent(dest)}`, { method: 'PUT', body: key });
      relay = 'saved';
    } catch (e) { relay = niceError(e); }
    this.relayCache.at = 0;
    return { ok: true, relay };
  }

  /** The hardware check (encoder/check-hardware.js): runs in the background, a minute or so. */
  runCheck() {
    if (this.check.running) return { running: true };
    this.check.running = true;
    const extra = process.platform === 'win32' ? [] : ['/opt/homebrew/bin', '/usr/local/bin'];
    const child = spawn(process.execPath, [path.join(this.dir, 'check-hardware.js')], {
      cwd: this.root, windowsHide: true, stdio: 'ignore',
      env: { ...process.env, PATH: [process.env.PATH, ...extra].filter(Boolean).join(path.delimiter) },
    });
    const done = () => { this.check.running = false; this.check.at = Date.now(); };
    child.on('exit', done);
    child.on('error', done);
    return { running: true };
  }

  checkReport() {
    try { return { running: this.check.running, report: fs.readFileSync(path.join(this.dir, 'hardware-report.txt'), 'utf8') }; } catch { return { running: this.check.running, report: null }; }
  }
}

// ---------------------------------------------------------------- helpers

function alive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

function inputLabel(name, i) {
  const known = {
    'elgato-mac': 'Elgato capture (Mac)', 'elgato-windows': 'Elgato capture (Windows)',
    'blackmagic-mac': 'Blackmagic capture (Mac)', 'blackmagic-windows': 'Blackmagic capture (Windows)',
    'blackmagic-native': 'Blackmagic, full control (special FFmpeg)', 'mac-camera': "This Mac's camera + mic (testing)",
    'test-pattern-1080': 'Test pattern 1080p 29.97', 'test-pattern-2398': 'Test pattern 1080p 23.98', 'test-pattern-4k': 'Test pattern 4K 29.97',
  };
  return known[name] || i.label || name;
}

/** Plain words for the usual reasons the encoder stops. */
function explain(st) {
  if (st.phase !== 'failed') return null;
  const text = `${st.message || ''} ${(st.recentErrors || []).join(' ')}`;
  if (/authori[sz]|permission/i.test(text)) return 'macOS blocked the camera/capture device. Open System Settings → Privacy & Security → Camera (and Microphone) and turn it on for "node", then start again.';
  if (/no (input|device)|not found|could not find|cannot find|didn't find/i.test(text) && /device|input/i.test(text)) return 'The capture device was not found. Check it is plugged in, and pick the right input.';
  if (/stream key/i.test(text)) return 'There is no YouTube stream key on this computer. Add it under Settings on this page.';
  if (/relay token/i.test(text)) return 'This computer has no relay token. Run the relay setup once (relay/deploy/README.md).';
  return null;
}

function niceError(e) {
  const code = e.cause?.code || (e.name === 'TimeoutError' ? 'TIMEOUT' : '');
  return {
    ENOTFOUND: 'no internet connection (or the relay address is wrong)', EAI_AGAIN: 'no internet connection',
    ECONNREFUSED: 'the relay is not running', TIMEOUT: 'the relay did not answer', ECONNRESET: 'connection dropped',
  }[code] || e.message;
}

/** Set NAME=value in a .env file, keeping every other line. Never logged. */
function setEnvValue(file, name, value) {
  let lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/) : [];
  const re = new RegExp(`^\\s*${name}\\s*=`);
  if (lines.some((l) => re.test(l))) lines = lines.map((l) => (re.test(l) ? `${name}=${value}` : l));
  else {
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    lines.push(`${name}=${value}`, '');
  }
  fs.writeFileSync(file, lines.join('\n'), { mode: 0o600 });
}
