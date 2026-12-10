/**
 * The output window: draws the LED canvas at real pixel size from the top-left corner of the display
 * (where the Novastar processor starts reading), offset if Settings says so.
 */
import { Renderer } from './renderer.js';

const params = new URLSearchParams(location.search);
// Only the main output (the Mac app's output window, which loads /output?main=1) reports clip time,
// clip ends, media errors and devices. Any other /output page (a second computer, a browser tab) only
// draws: it must not move the operator's timers or overwrite the device list (P2-4).
const isMain = params.get('main') === '1';
const stage = document.getElementById('stage');
const status = document.getElementById('status');
let ws;
const renderer = new Renderer(stage, { role: 'output', report: (m) => isMain && ws?.readyState === 1 && ws.send(JSON.stringify(m)) });
let show = null;

function place() {
  if (!show) return;
  // 1 canvas pixel = 1 physical pixel, even on a Retina (scaled) display.
  const dpr = window.devicePixelRatio || 1;
  const o = show.settings.output;
  renderer.root.style.transform = `translate(${o.offsetX / dpr}px, ${o.offsetY / dpr}px) scale(${1 / dpr})`;
}
window.addEventListener('resize', place);
matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener?.('change', place);

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=output&main=${isMain ? 1 : 0}`);
  ws.onopen = () => { status.classList.remove('on'); scanDevices(false); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === 'hello' || m.type === 'show') {
      show = m.show;
      renderer.setShow(m.show);
      place();
    }
    if (m.type === 'hello' || m.type === 'live') renderer.setLive(m.live);
    if (m.type === 'scan-devices') scanDevices(true);
    if (m.type === 'reload') location.reload();
    if (m.type === 'identify') identify();
  };
  ws.onclose = () => {
    // Keep showing the last picture; just try to get the connection back.
    status.textContent = 'Reconnecting to WAVS Wall…';
    status.classList.add('on');
    setTimeout(connect, 1000);
  };
}

/** Tell the control page which capture devices and audio outputs this computer has. */
async function scanDevices(ask) {
  if (!isMain || !navigator.mediaDevices?.enumerateDevices) return; // only the main output's devices count
  try {
    let list = await navigator.mediaDevices.enumerateDevices();
    // Device names are hidden until camera access has been allowed once.
    if (ask && list.some((d) => d.kind === 'videoinput' && !d.label)) {
      const s = await navigator.mediaDevices.getUserMedia({ video: true }).catch(() => null);
      s?.getTracks().forEach((t) => t.stop());
      list = await navigator.mediaDevices.enumerateDevices();
    }
    const pick = (kind) => list.filter((d) => d.kind === kind).map((d, i) => ({ id: d.deviceId, label: d.label || `${kind === 'videoinput' ? 'Camera' : 'Output'} ${i + 1}` }));
    if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'devices', video: pick('videoinput'), audioout: pick('audiooutput') }));
  } catch { /* ignore */ }
}
navigator.mediaDevices?.addEventListener?.('devicechange', () => scanDevices(false));

function identify() {
  const d = document.getElementById('ident');
  d.classList.add('on');
  setTimeout(() => d.classList.remove('on'), 2500);
}

connect();
