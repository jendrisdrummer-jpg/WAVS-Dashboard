#!/usr/bin/env node
// WAVS encoder — hardware check. Installs nothing and changes nothing.
// Run:  node encoder/check-hardware.js
// Prints a report and saves a copy to encoder/hardware-report.txt (paste that to Claude).

import fs from 'node:fs';
import path from 'node:path';
import {
  ENCODER_DIR, ENCODER_FAMILIES, AUTO_ORDER, loadConfig, findFfmpeg, ffmpegInfo, run,
  testEncoder, listDevices, listFormats, systemSummary,
} from './lib.js';

const lines = [];
const say = (s = '') => { console.log(s); lines.push(s); };
const head = (s) => { say(''); say(`=== ${s} ${'='.repeat(Math.max(0, 60 - s.length))}`); };
const yes = (b) => (b ? 'YES' : 'no');
const p = process.platform;

const config = loadConfig();

say('WAVS Encoder — hardware check');
say(`Date: ${new Date().toISOString()}`);

// ---------- computer ----------
head('Computer');
const sys = systemSummary();
say(`OS:   ${sys.os}`);
say(`CPU:  ${sys.cpu}`);
say(`RAM:  ${sys.ram}`);
if (p === 'darwin') {
  const hw = run('system_profiler', ['SPHardwareDataType']).out;
  for (const k of ['Model Name', 'Model Identifier', 'Chip', 'Total Number of Cores', 'Memory']) {
    const m = hw.match(new RegExp(`${k}:\\s*(.+)`));
    if (m) say(`${k}: ${m[1].trim()}`);
  }
  say(`macOS: ${run('sw_vers', ['-productVersion']).out.trim()}`);
}

// ---------- GPU ----------
head('Graphics (GPU)');
if (p === 'darwin') {
  const g = run('system_profiler', ['SPDisplaysDataType']).out;
  const names = [...g.matchAll(/Chipset Model:\s*(.+)/g)].map((m) => m[1].trim());
  const cores = [...g.matchAll(/Total Number of Cores:\s*(.+)/g)].map((m) => m[1].trim());
  names.forEach((n, i) => say(`${n}${cores[i] ? ` (${cores[i]} GPU cores)` : ''}`));
  if (!names.length) say('(could not read)');
} else if (p === 'win32') {
  const g = run('powershell', ['-NoProfile', '-Command',
    "Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name + '  |  driver ' + $_.DriverVersion }"]);
  say(g.out.trim() || '(could not read)');
  const smi = run('nvidia-smi', ['--query-gpu=name,driver_version', '--format=csv,noheader']);
  if (smi.ok) say(`NVIDIA driver: ${smi.out.trim()}`);
} else {
  const g = run('sh', ['-c', 'lspci 2>/dev/null | grep -iE "vga|3d|display"']);
  say(g.out.trim() || '(no GPU listed — normal for a cloud/virtual machine)');
  const smi = run('nvidia-smi', ['--query-gpu=name,driver_version', '--format=csv,noheader']);
  if (smi.ok) say(`NVIDIA: ${smi.out.trim()}`);
}

// ---------- Blackmagic driver ----------
head('Blackmagic Desktop Video driver');
const bmPaths = {
  darwin: ['/Applications/Blackmagic Desktop Video Setup.app', '/Library/Application Support/Blackmagic Design/Desktop Video'],
  win32: ['C:\\Program Files\\Blackmagic Design\\Blackmagic Desktop Video'],
  linux: ['/usr/lib/blackmagic/DesktopVideo', '/usr/bin/BlackmagicDesktopVideoSetup'],
}[p] || [];
const bmFound = bmPaths.filter((x) => fs.existsSync(x));
say(bmFound.length ? `Installed (${bmFound[0]})` : 'Not installed (only needed for UltraStudio / DeckLink devices)');

// ---------- FFmpeg ----------
head('FFmpeg');
const { ffmpeg, ffprobe } = findFfmpeg(config);
let info = null;
if (!ffmpeg) {
  say('NOT FOUND.');
  if (p === 'darwin') say('Install later with:  brew install ffmpeg   (needs Homebrew: https://brew.sh)');
  if (p === 'win32') say('Install later with:  winget install Gyan.FFmpeg   (then open a NEW terminal)');
  if (p === 'linux') say('Install later with:  sudo apt install ffmpeg');
} else {
  info = ffmpegInfo(ffmpeg);
  say(`Found:    ${ffmpeg}`);
  say(`ffprobe:  ${ffprobe || 'NOT FOUND (needed to read the input resolution/frame rate)'}`);
  say(`Version:  ${info.firstLine}`);
  say(`HEVC/AV1 over RTMP (FFmpeg 6.1+): ${yes(info.enhancedRtmp)}`);
  say(`RTMPS output:   ${yes(info.outputProtocols.has('rtmps') || /--enable-(openssl|gnutls|securetransport|mbedtls|schannel)/.test(info.configuration))}`);
  say(`SRT (stage 2):  ${yes(info.outputProtocols.has('srt') || info.outputProtocols.has('libsrt'))}`);
  say(`LUT filter (stage 4): ${yes(info.filters.lut3d)}`);
  say(`Live filter control / zmq (stage 5): ${yes(info.filters.zmq)}`);
  say(`Capture types: ${['avfoundation', 'dshow', 'v4l2', 'decklink'].filter((d) => info.devices.has(d)).join(', ') || 'none'}`);
  say(`Blackmagic native input (decklink): ${info.devices.has('decklink') ? 'YES' : 'no — Blackmagic devices would go through the OS capture system instead'}`);
}

// ---------- GStreamer ----------
head('GStreamer (for comparison only)');
const gst = run('gst-launch-1.0', ['--version']);
if (gst.missing || !gst.ok) say('Not installed.');
else {
  say(gst.out.split('\n')[0]);
  const els = ['decklinkvideosrc', 'avfvideosrc', 'mfvideosrc', 'ksvideosrc', 'v4l2src', 'vtenc_h264', 'nvh264enc', 'qsvh264enc', 'srtsink', 'rtmp2sink'];
  say(`Elements: ${els.map((e) => `${e}=${run('gst-inspect-1.0', [e]).ok ? 'yes' : 'no'}`).join('  ')}`);
}

// ---------- hardware encoders ----------
if (ffmpeg) {
  head('Video encoders (real test encodes)');
  say('Each one actually encodes a few frames of test pattern. "listed" = in this FFmpeg; "works" = this machine can run it.');
  const families = [...(AUTO_ORDER[p] || []), 'software'];
  for (const f of families) {
    for (const codec of ['h264', 'hevc', 'av1']) {
      const name = ENCODER_FAMILIES[f][codec];
      if (!name) continue;
      const label = `${ENCODER_FAMILIES[f].label} ${codec.toUpperCase().padEnd(4)} (${name})`;
      if (!info.encoders.has(name)) { say(`  ${label.padEnd(58)} not in this FFmpeg`); continue; }
      const t0 = Date.now();
      const hd = testEncoder(ffmpeg, f, codec, 1920, 1080);
      if (!hd.ok) { say(`  ${label.padEnd(58)} listed, does NOT work: ${hd.reason}`); continue; }
      const hdMs = Date.now() - t0;
      const t1 = Date.now();
      const uhd = testEncoder(ffmpeg, f, codec, 3840, 2160);
      const extra = f === 'videotoolbox' ? (hd.variant === 0 ? ', true CBR' : ', capped bitrate (no true CBR)') : '';
      say(`  ${label.padEnd(58)} WORKS 1080p (${hdMs} ms)${extra}; 4K: ${uhd.ok ? `works (${Date.now() - t1} ms)` : 'no'}`);
    }
  }
}

// ---------- capture devices ----------
if (ffmpeg) {
  const captures = { darwin: ['avfoundation'], win32: ['dshow'], linux: ['v4l2'] }[p] || [];
  if (info.devices.has('decklink')) captures.push('decklink');
  const interesting = /elgato|game capture|cam link|blackmagic|ultrastudio|decklink|intensity/i;
  for (const cap of captures) {
    head(`Capture devices (${cap})`);
    const d = listDevices(ffmpeg, cap);
    say(`Video: ${d.video.length ? '' : 'none found'}`);
    d.video.forEach((n) => say(`   "${n}"${interesting.test(n) ? '   <-- capture card' : ''}`));
    if (cap !== 'decklink' && cap !== 'v4l2') {
      say(`Audio: ${d.audio.length ? '' : 'none found'}`);
      d.audio.forEach((n) => say(`   "${n}"${interesting.test(n) ? '   <-- capture card' : ''}`));
    }
    if (p === 'darwin' && cap === 'avfoundation' && !d.video.length) {
      say('   (If the Elgato is plugged in: macOS may be blocking camera access. System Settings > Privacy & Security > Camera, allow Terminal, then run again.)');
    }
    for (const n of d.video) {
      say('');
      say(`Supported modes for "${n}":`);
      const f = listFormats(ffmpeg, cap, n);
      if (!f.length) say('   (device did not list modes)');
      f.slice(0, 40).forEach((l) => say(`   ${l.trim()}`));
      if (f.length > 40) say(`   ... ${f.length - 40} more`);
    }
  }
}

// ---------- GStreamer device monitor ----------
if (gst.ok) {
  head('GStreamer device monitor (video sources)');
  const mon = run('gst-device-monitor-1.0', ['Video/Source'], { timeout: 15000 });
  const names = [...mon.out.matchAll(/name\s*:\s*(.+)/g)].map((m) => m[1].trim());
  say(names.length ? names.map((n) => `   "${n}"`).join('\n') : '   none / not available');
}

// ---------- what config.json will use ----------
head('What config.json is set to use on this computer');
const m = config.machines[p];
if (m) {
  say(`Input:   "${m.input}"  -> ${JSON.stringify(config.inputs[m.input])}`);
  say(`Encoder: ${m.videoEncoder}`);
} else say(`No machines.${p} section in config.json`);

const file = path.join(ENCODER_DIR, 'hardware-report.txt');
fs.writeFileSync(file, lines.join('\n') + '\n');
say('');
say(`Report saved to: ${file}`);
say('Nothing was installed or changed.');
