// Shared helpers for the WAVS encoder: config, .env, FFmpeg discovery,
// capture-device listing, hardware-encoder detection and input probing.
// Everything platform-specific is decided from encoder/config.json plus
// auto-detection here, so the same code runs on the dev machine and the Mac Studio.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ENCODER_DIR = path.dirname(fileURLToPath(import.meta.url));

// ---------- config + .env ----------

// config.json (shared, in git) + config.local.json (this computer only, NOT in git).
// Put per-machine settings (relay address, capture mode, sendTo) in config.local.json, so that
// updating the code with "git pull" never clashes with your own settings.
export function loadConfig() {
  const base = JSON.parse(fs.readFileSync(path.join(ENCODER_DIR, 'config.json'), 'utf8'));
  const localFile = path.join(ENCODER_DIR, 'config.local.json');
  if (!fs.existsSync(localFile)) return base;
  let local;
  try { local = JSON.parse(fs.readFileSync(localFile, 'utf8')); }
  catch (e) { throw new Error(`encoder/config.local.json is not valid JSON: ${e.message}`); }
  return deepMerge(base, local);
}

export function deepMerge(a, b) {
  if (Array.isArray(b) || typeof b !== 'object' || b === null) return b;
  const out = { ...(typeof a === 'object' && a && !Array.isArray(a) ? a : {}) };
  for (const [k, v] of Object.entries(b)) out[k] = k in out ? deepMerge(out[k], v) : v;
  return out;
}

// Change settings in config.local.json (creating it if needed), e.g. setLocalConfig({ sendTo: 'relay' }).
export function setLocalConfig(patch) {
  const localFile = path.join(ENCODER_DIR, 'config.local.json');
  const current = fs.existsSync(localFile) ? JSON.parse(fs.readFileSync(localFile, 'utf8')) : {};
  fs.writeFileSync(localFile, JSON.stringify(deepMerge(current, patch), null, 2) + '\n');
}

export function machineSettings(config, platform = process.platform) {
  const m = config.machines[platform];
  if (!m) throw new Error(`config.json has no "machines.${platform}" section.`);
  return m;
}

// Minimal .env reader (KEY=VALUE per line). Values are never printed.
export function loadEnv() {
  const env = {};
  for (const file of [path.join(ENCODER_DIR, '.env'), path.join(ENCODER_DIR, '..', '.env')]) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!m || line.trim().startsWith('#')) continue;
      let v = m[2];
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (!(m[1] in env)) env[m[1]] = v;
    }
  }
  return env;
}

// ---------- running commands ----------

export function run(cmd, args, { timeout = 20000 } = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
  const out = r.stdout || '';
  const err = r.stderr || '';
  return {
    ok: r.status === 0,
    missing: r.error?.code === 'ENOENT',
    timedOut: r.error?.code === 'ETIMEDOUT',
    code: r.status,
    out, err, all: out + err,
  };
}

function exists(p) { try { return fs.statSync(p).isFile(); } catch { return false; } }

// Find ffmpeg/ffprobe: config path, then PATH, then the usual install folders.
export function findTool(name, configured) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  const candidates = [];
  if (configured) candidates.push(configured);
  candidates.push(name);
  if (process.platform === 'darwin') candidates.push(`/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`);
  if (process.platform === 'win32') {
    candidates.push(`C:\\ffmpeg\\bin\\${exe}`, path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', exe));
  }
  for (const c of candidates) {
    if (c !== name && !exists(c)) continue;
    const r = run(c, ['-version'], { timeout: 10000 });
    if (r.ok) return c;
  }
  return null;
}

export function findFfmpeg(config) {
  const ffmpeg = findTool('ffmpeg', config.ffmpegPath);
  let ffprobe = config.ffprobePath || null;
  if (!ffprobe && ffmpeg && ffmpeg !== 'ffmpeg') {
    const sibling = path.join(path.dirname(ffmpeg), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
    if (exists(sibling)) ffprobe = sibling;
  }
  ffprobe = findTool('ffprobe', ffprobe);
  return { ffmpeg, ffprobe };
}

// ---------- what this FFmpeg build can do ----------

export function ffmpegInfo(ff) {
  const v = run(ff, ['-hide_banner', '-version']);
  const firstLine = (run(ff, ['-version']).out.split('\n')[0] || '').trim();
  let major = 0, minor = 0;
  const m = firstLine.match(/version\s+n?(\d+)\.(\d+)/);
  if (m) { major = +m[1]; minor = +m[2]; }
  else if (/version\s+N-/.test(firstLine)) { major = 99; } // nightly/git build = newest
  const configuration = (v.out.match(/configuration:(.*)/) || [, ''])[1].trim();

  const encoders = new Set();
  for (const line of run(ff, ['-hide_banner', '-encoders']).out.split('\n')) {
    const e = line.match(/^\s*[VAS][.A-Z]{5}\s+(\S+)/);
    if (e) encoders.add(e[1]);
  }
  const devicesOut = run(ff, ['-hide_banner', '-devices']).out;
  const devices = new Set();
  for (const line of devicesOut.split('\n')) {
    const d = line.match(/^\s*D[E ]?\s+(\S+)/) || line.match(/^\s*\.?D\.?\s+(\S+)/);
    if (d) for (const n of d[1].split(',')) devices.add(n);
  }
  const protoOut = run(ff, ['-hide_banner', '-protocols']).out;
  const outputProtocols = new Set(protoOut.split(/Output:/)[1]?.split(/\s+/).filter(Boolean) || []);
  const inputProtocols = new Set(protoOut.split(/Output:/)[0]?.split(/\s+/).filter(Boolean) || []);
  const filtersOut = run(ff, ['-hide_banner', '-filters']).out;
  const hasFilter = (f) => new RegExp(`\\s${f}\\s`).test(filtersOut);

  return {
    firstLine, major, minor, configuration, encoders, devices,
    inputProtocols, outputProtocols,
    filters: { lut3d: hasFilter('lut3d'), zmq: hasFilter('zmq'), scale: hasFilter('scale') },
    // flv (RTMP) can carry HEVC/AV1 ("enhanced RTMP") from FFmpeg 6.1 on.
    enhancedRtmp: major > 6 || (major === 6 && minor >= 1),
    fpsModeOption: major > 5 || (major === 5 && minor >= 1) ? '-fps_mode' : '-vsync',
  };
}

// ---------- hardware encoders ----------

export const ENCODER_FAMILIES = {
  videotoolbox: { label: 'Apple VideoToolbox', h264: 'h264_videotoolbox', hevc: 'hevc_videotoolbox' },
  nvenc: { label: 'NVIDIA NVENC', h264: 'h264_nvenc', hevc: 'hevc_nvenc', av1: 'av1_nvenc' },
  qsv: { label: 'Intel Quick Sync', h264: 'h264_qsv', hevc: 'hevc_qsv', av1: 'av1_qsv' },
  amf: { label: 'AMD AMF', h264: 'h264_amf', hevc: 'hevc_amf', av1: 'av1_amf' },
  software: { label: 'Software (CPU) — not for shows', h264: 'libx264', hevc: 'libx265', av1: 'libsvtav1' },
};

export const AUTO_ORDER = {
  darwin: ['videotoolbox'],
  win32: ['nvenc', 'qsv', 'amf'],
  linux: ['nvenc', 'qsv'],
};

// Encoder options for CBR at `kbps` with a keyframe every `gop` frames.
// `variant` lets detection try a stricter option set first (e.g. VideoToolbox true CBR).
export function videoEncoderArgs(family, codec, kbps, gop, variant = 0) {
  const name = ENCODER_FAMILIES[family]?.[codec];
  if (!name) throw new Error(`${family} has no ${codec} encoder`);
  const k = `${kbps}k`;
  const a = ['-c:v', name, '-b:v', k, '-maxrate', k, '-bufsize', `${kbps * 2}k`, '-g', String(gop), '-keyint_min', String(gop)];
  switch (family) {
    case 'videotoolbox':
      a.push('-realtime', '1', '-allow_sw', '0');
      if (variant === 0) a.push('-constant_bit_rate', '1'); // true CBR (Apple Silicon); variant 1 = capped bitrate
      if (codec === 'h264') a.push('-profile:v', 'high');
      break;
    case 'nvenc':
      a.push('-preset', 'p5', '-tune', 'hq', '-rc', 'cbr');
      if (codec === 'h264') a.push('-profile:v', 'high');
      break;
    case 'qsv':
      a.push('-preset', 'medium');
      if (codec === 'h264') a.push('-profile:v', 'high');
      break;
    case 'amf':
      a.push('-usage', 'transcoding', '-rc', 'cbr');
      if (codec === 'h264') a.push('-profile:v', 'high');
      break;
    case 'software':
      if (codec === 'h264') a.push('-preset', 'veryfast', '-profile:v', 'high', '-x264-params', 'nal-hrd=cbr');
      if (codec === 'hevc') a.push('-preset', 'veryfast');
      if (codec === 'av1') { a.splice(a.indexOf('-maxrate'), 4); a.push('-preset', '10'); } // SVT-AV1 has no CBR
      break;
  }
  a.push('-pix_fmt', family === 'software' && codec !== 'h264' ? 'yuv420p' : 'nv12');
  return a;
}

const VARIANTS = { videotoolbox: [0, 1] };

// Really encode a few frames of test pattern to prove the encoder works on this machine.
export function testEncoder(ff, family, codec, width = 1920, height = 1080) {
  const name = ENCODER_FAMILIES[family]?.[codec];
  if (!name) return { ok: false, reason: 'not offered' };
  let last = 'failed';
  for (const variant of VARIANTS[family] || [0]) {
    const r = run(ff, ['-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', `testsrc2=size=${width}x${height}:rate=30`, '-frames:v', '20',
      ...videoEncoderArgs(family, codec, 6000, 60, variant), '-f', 'null', '-'], { timeout: 60000 });
    if (r.ok) return { ok: true, variant };
    const errLines = r.err.split('\n').map((l) => l.replace(/^\[[^\]]*\]\s*/, '').trim())
      .filter((l) => l && !/Nothing was written|Error while filtering|Conversion failed/.test(l));
    last = r.timedOut ? 'timed out' : (errLines.find((l) => /error|cannot|failed|not|unsupported|no device/i.test(l)) || errLines[0] || 'failed');
  }
  return { ok: false, reason: last };
}

// Pick the encoder family for a codec: the configured one, or the first that works.
export function pickEncoder(ff, info, setting, codec) {
  const families = setting && setting !== 'auto' ? [setting] : (AUTO_ORDER[process.platform] || []);
  for (const f of families) {
    const name = ENCODER_FAMILIES[f]?.[codec];
    if (!name || !info.encoders.has(name)) continue;
    const t = testEncoder(ff, f, codec);
    if (t.ok) return { family: f, name, variant: t.variant, hardware: f !== 'software' };
  }
  if (setting && setting !== 'auto' && setting !== 'software') return null; // asked for one that doesn't work
  const sw = ENCODER_FAMILIES.software[codec];
  if (sw && info.encoders.has(sw) && testEncoder(ff, 'software', codec).ok) {
    return { family: 'software', name: sw, variant: 0, hardware: false };
  }
  return null;
}

// ---------- capture devices ----------

export function listDevices(ff, capture) {
  const video = [], audio = [];
  let raw = '';
  if (capture === 'avfoundation') {
    raw = run(ff, ['-hide_banner', '-f', 'avfoundation', '-list_devices', 'true', '-i', '']).all;
    let section = null;
    for (const line of raw.split('\n')) {
      if (/video devices:/i.test(line)) section = video;
      else if (/audio devices:/i.test(line)) section = audio;
      else {
        const m = line.match(/\]\s*\[(\d+)\]\s*(.+?)\s*$/);
        // Newer FFmpeg (8+) appends "  [uid:...]" to each name; the name alone is what -i needs.
        const name = m ? m[2].replace(/\s*\[uid:[^\]]*\]\s*$/, '') : '';
        if (m && section && !/^Capture screen/i.test(name)) section.push(name);
      }
    }
  } else if (capture === 'dshow') {
    raw = run(ff, ['-hide_banner', '-list_devices', 'true', '-f', 'dshow', '-i', 'dummy']).all;
    let section = null;
    for (const line of raw.split('\n')) {
      if (/DirectShow video devices/i.test(line)) { section = video; continue; }
      if (/DirectShow audio devices/i.test(line)) { section = audio; continue; }
      if (/Alternative name/i.test(line)) continue;
      const tagged = line.match(/"(.+?)"\s*\((video|audio|none)\)/);
      if (tagged) { if (tagged[2] === 'video') video.push(tagged[1]); if (tagged[2] === 'audio') audio.push(tagged[1]); continue; }
      const plain = line.match(/\]\s+"(.+?)"\s*$/);
      if (plain && section) section.push(plain[1]);
    }
  } else if (capture === 'decklink') {
    raw = run(ff, ['-hide_banner', '-f', 'decklink', '-list_devices', '1', '-i', 'dummy']).all;
    for (const line of raw.split('\n')) {
      const m = line.match(/\]\s*'(.+?)'\s*$/) || line.match(/\]\s*"(.+?)"\s*$/);
      if (m) video.push(m[1]);
    }
  } else if (capture === 'v4l2') {
    try {
      for (const d of fs.readdirSync('/sys/class/video4linux')) {
        const name = fs.readFileSync(`/sys/class/video4linux/${d}/name`, 'utf8').trim();
        video.push(`/dev/${d} (${name})`);
      }
    } catch { /* none */ }
  }
  return { video: [...new Set(video)], audio: [...new Set(audio)], raw };
}

// Supported capture modes for one device (raw FFmpeg lines, for the report).
export function listFormats(ff, capture, device) {
  let r;
  if (capture === 'dshow') {
    r = run(ff, ['-hide_banner', '-f', 'dshow', '-list_options', 'true', '-i', `video=${device}`]);
    return uniqLines(r.all, /(pixel_format|vcodec)=|min s=|max s=/);
  }
  if (capture === 'avfoundation') {
    // Asking for an impossible frame rate makes AVFoundation print the supported modes.
    r = run(ff, ['-hide_banner', '-f', 'avfoundation', '-framerate', '1', '-i', `${device}:none`, '-t', '0.1', '-f', 'null', '-']);
    const modes = uniqLines(r.all, /\d+x\d+@\[|Supported (modes|pixel formats)|^\s+\w+\s*$/);
    if (modes.length) return modes;
    const errs = uniqLines(r.all, /error|not found|cannot|failed|denied|not supported/i).slice(-2);
    return errs.map((l) => `(could not open: ${l.trim()})`);
  }
  if (capture === 'decklink') {
    r = run(ff, ['-hide_banner', '-f', 'decklink', '-list_formats', '1', '-i', device]);
    return uniqLines(r.all, /\t|format_code|\d+x\d+/);
  }
  if (capture === 'v4l2') {
    r = run(ff, ['-hide_banner', '-f', 'v4l2', '-list_formats', 'all', '-i', device.split(' ')[0]]);
    return uniqLines(r.all, /Raw|Compressed/);
  }
  return [];
}

function uniqLines(text, re) {
  const seen = new Set();
  return text.split(/\r?\n/)
    .map((l) => l.replace(/^\[[^\]]*@ [0-9a-fx]+\]\s*/, '').trimEnd())
    .filter((l) => re.test(l) && !seen.has(l) && seen.add(l));
}

// Resolve "exact name" or {match:[...]} against the device list.
export function resolveDevice(spec, names) {
  if (!spec) return null;
  if (typeof spec === 'string') return spec;
  const words = (spec.match || []).map((w) => w.toLowerCase());
  return names.find((n) => words.some((w) => n.toLowerCase().includes(w))) || null;
}

// ---------- input: build FFmpeg input args + probe what the source really is ----------

// Returns { inputs: [[...args], ...], videoInput, audioInput, description }
export function buildInput(ff, input) {
  const opts = Object.entries(input.deviceOptions || {}).filter(([, v]) => v !== '' && v != null);
  const optArgs = opts.flatMap(([k, v]) => [`-${k}`, String(v)]);

  if (input.capture === 'test') {
    return {
      inputs: [
        ['-re', '-f', 'lavfi', '-i', `testsrc2=size=${input.size}:rate=${input.rate}`],
        ['-re', '-f', 'lavfi', '-i', 'sine=frequency=1000:sample_rate=48000'],
      ],
      audioIndex: 1, description: `test pattern ${input.size}`,
    };
  }

  const devs = listDevices(ff, input.capture);
  const video = resolveDevice(input.video, devs.video);
  if (!video) {
    throw new Error(`No ${input.capture} video device matches ${JSON.stringify(input.video)}.\n` +
      `Devices found: ${devs.video.join(', ') || 'none'}\nRun the hardware check and put the exact name in config.json.`);
  }
  const audio = input.audio ? resolveDevice(input.audio, devs.audio) : null;
  if (input.audio && !audio) {
    console.warn(`! No audio device matches ${JSON.stringify(input.audio)} — streaming with silent audio.`);
  }

  const tq = acceptsInputQueue(ff) ? ['-thread_queue_size', '1024'] : [];
  if (input.capture === 'avfoundation') {
    return { inputs: [[...tq, '-f', 'avfoundation', ...optArgs, '-i', `${video}:${audio || 'none'}`]],
      audioIndex: audio ? 0 : null, description: video + (audio ? ` + audio "${audio}"` : '') };
  }
  if (input.capture === 'dshow') {
    const spec = `video=${video}` + (audio ? `:audio=${audio}` : '');
    return { inputs: [[...tq, '-f', 'dshow', '-rtbufsize', '1024M', ...optArgs, '-i', spec]],
      audioIndex: audio ? 0 : null, description: video + (audio ? ` + audio "${audio}"` : '') };
  }
  if (input.capture === 'decklink') {
    return { inputs: [[...tq, '-f', 'decklink', ...optArgs, '-i', video]], audioIndex: 0, description: video };
  }
  if (input.capture === 'v4l2') {
    return { inputs: [[...tq, '-f', 'v4l2', ...optArgs, '-i', video.split(' ')[0]]], audioIndex: null, description: video };
  }
  throw new Error(`Unknown capture type "${input.capture}"`);
}

// Older FFmpeg wants -thread_queue_size on live inputs; some newer builds reject it there.
const queueCache = new Map();
function acceptsInputQueue(ff) {
  if (!queueCache.has(ff)) {
    queueCache.set(ff, run(ff, ['-hide_banner', '-loglevel', 'error', '-thread_queue_size', '64',
      '-f', 'lavfi', '-i', 'anullsrc', '-t', '0.1', '-f', 'null', '-']).ok);
  }
  return queueCache.get(ff);
}

// "29.97" / "23.976" / "30000/1001" / "30" -> { num, den }
export function parseRate(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  if (t.includes('/')) { const [n, d] = t.split('/').map(Number); return n > 0 && d > 0 ? { num: n, den: d } : null; }
  const x = Number(t);
  if (!(x > 0)) return null;
  for (const base of [24, 30, 60, 120]) {          // NTSC rates: 23.976, 29.97, 59.94, 119.88
    if (Math.abs(x - base * 1000 / 1001) < 0.01) return { num: base * 1000, den: 1001 };
  }
  return Number.isInteger(x) ? { num: x, den: 1 } : { num: Math.round(x * 1000), den: 1000 };
}

const saneFps = (r) => { if (!r || r === '0/0') return null; const [n, d] = r.split('/').map(Number); const f = n / (d || 1); return f >= 1 && f <= 240 ? { num: n, den: d || 1 } : null; };

// Ask ffprobe what the first input actually delivers: size, frame rate, audio.
export function probeInput(ffprobe, inputArgs) {
  const clean = [];
  for (let i = 0; i < inputArgs.length; i++) {
    if (inputArgs[i] === '-thread_queue_size' || inputArgs[i] === '-re') { if (inputArgs[i] === '-thread_queue_size') i++; continue; }
    clean.push(inputArgs[i]);
  }
  const r = run(ffprobe, ['-hide_banner', '-v', 'error', '-show_streams', '-of', 'json', ...clean], { timeout: 30000 });
  if (!r.ok) {
    const modes = uniqLines(r.err, /\d+x\d+@\[/);
    const hint = modes.length
      ? `\nThe device offers these modes:\n${modes.map((l) => `   ${l.trim()}`).join('\n')}\n` +
        'Set deviceOptions.framerate (and video_size) for this input in encoder/config.json to match your program feed, e.g. "29.97" or "23.976".'
      : '';
    throw new Error(`Could not read the input (ffprobe): ${r.err.trim().split('\n').slice(-3).join(' | ') || 'timed out'}${hint}`);
  }
  const streams = JSON.parse(r.out).streams || [];
  const v = streams.find((s) => s.codec_type === 'video');
  if (!v) throw new Error('The input has no video stream.');
  // AVFoundation can report its clock (e.g. 1000000/1) as r_frame_rate, so sanity-check both fields,
  // then fall back to the frame rate the device was asked for.
  const asked = inputArgs.indexOf('-framerate') >= 0 ? parseRate(inputArgs[inputArgs.indexOf('-framerate') + 1]) : null;
  const picked = saneFps(v.avg_frame_rate) || saneFps(v.r_frame_rate) || asked || { num: 0, den: 1 };
  const { num, den } = picked;
  return {
    width: v.width, height: v.height, fpsNum: num, fpsDen: den || 1, fps: num / (den || 1),
    pixFmt: v.pix_fmt, hasAudio: streams.some((s) => s.codec_type === 'audio'),
  };
}

export function fpsLabel(fps) { return String(Math.round(fps * 100) / 100); }

export function systemSummary() {
  return {
    os: `${os.type()} ${os.release()} (${process.platform}/${process.arch})`,
    cpu: `${os.cpus()[0]?.model || 'unknown'} × ${os.cpus().length} threads`,
    ram: `${Math.round(os.totalmem() / 1024 ** 3)} GB`,
  };
}
