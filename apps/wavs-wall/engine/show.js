/**
 * The show: everything an operator sets up (screens, media, cues, lyrics look, triggers, settings).
 * Saved as one JSON file per show. normalizeShow() accepts anything and returns a complete, safe show,
 * so old or hand-edited files always load.
 */
import crypto from 'node:crypto';

/** Layers from bottom to top. Lyrics always sit on top of these and have their own settings. */
export const LAYERS = [
  { id: 'bg', name: 'Backgrounds', hint: 'Loops that run behind everything',
    defaults: { target: 'all', fit: 'cover', loop: true, audio: false, end: 'loop' } },
  { id: 'camera', name: 'Camera', hint: 'Live video from the ATEM or a capture device',
    defaults: { target: 'main', fit: 'cover', loop: true, audio: false, end: 'loop' } },
  { id: 'video', name: 'Videos', hint: 'Clips that play once, with sound',
    defaults: { target: 'main', fit: 'cover', loop: false, audio: true, end: 'clear' } },
  { id: 'graphics', name: 'Graphics', hint: 'Logos, titles and pictures placed where you want them. On/off switches.',
    defaults: { target: 'main', fit: 'contain', loop: true, audio: false, end: 'loop' } },
];
export const LAYER_IDS = LAYERS.map((l) => l.id);

export const VIDEO_EXT = ['mp4', 'm4v', 'mov', 'webm', 'mkv'];
export const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif'];
export const AUDIO_EXT = ['mp3', 'wav', 'm4a', 'aac', 'ogg'];

export function mediaKind(filename) {
  const ext = String(filename).split('.').pop().toLowerCase();
  if (VIDEO_EXT.includes(ext)) return 'video';
  if (IMAGE_EXT.includes(ext)) return 'image';
  if (AUDIO_EXT.includes(ext)) return 'audio';
  return null;
}

export const newId = (prefix = '') => prefix + crypto.randomBytes(5).toString('hex');

const num = (v, def, min = -Infinity, max = Infinity) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
const str = (v, def = '', max = 500) => (typeof v === 'string' ? v.slice(0, max) : def);
const bool = (v, def) => (typeof v === 'boolean' ? v : def);
const oneOf = (v, list, def) => (list.includes(v) ? v : def);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const arr = (v) => (Array.isArray(v) ? v : []);

/** This month's setup: a 1536x512 main wall with a 128x384 banner centred on each side. */
export function defaultScreens() {
  return [
    { id: 'left', name: 'Left banner', x: 0, y: 64, w: 128, h: 384, color: '#f59e0b' },
    { id: 'main', name: 'Main wall', x: 128, y: 0, w: 1536, h: 512, color: '#3b82f6' },
    { id: 'right', name: 'Right banner', x: 1664, y: 64, w: 128, h: 384, color: '#10b981' },
  ];
}

export function defaultShow(name = 'My show') {
  return normalizeShow({ name, canvas: { w: 1792, h: 512 }, screens: defaultScreens() });
}

function normBox(b, def = { x: 0, y: 0, w: 1, h: 1 }) {
  b = obj(b);
  const w = num(b.w, def.w, 0.01, 4);
  const h = num(b.h, def.h, 0.01, 4);
  return { x: num(b.x, def.x, -2, 2), y: num(b.y, def.y, -2, 2), w, h };
}

function normFx(f) {
  f = obj(f);
  return {
    blur: num(f.blur, 0, 0, 100),
    brightness: num(f.brightness, 1, 0, 3),
    contrast: num(f.contrast, 1, 0, 3),
    saturate: num(f.saturate, 1, 0, 3),
    hue: num(f.hue, 0, -180, 180),
    speed: num(f.speed, 1, 0.1, 4),
    mirror: bool(f.mirror, false),
    opacity: num(f.opacity, 1, 0, 1),
  };
}

export const CUE_KINDS = ['media', 'color', 'camera', 'text'];

export function normalizeCue(c, screenIds = []) {
  c = obj(c);
  const layer = oneOf(c.layer, LAYER_IDS, 'bg');
  const d = LAYERS.find((l) => l.id === layer).defaults;
  const targets = ['all', 'span', ...screenIds];
  return {
    id: str(c.id, '', 40) || newId('c_'),
    name: str(c.name, 'Untitled', 80) || 'Untitled',
    layer,
    kind: oneOf(c.kind, CUE_KINDS, 'media'),
    mediaId: str(c.mediaId, '', 40) || null,
    color: str(c.color, '#1e3a8a', 300),
    deviceId: str(c.deviceId, '', 300) || null,
    deviceLabel: str(c.deviceLabel, '', 200),
    text: str(c.text, '', 2000),
    textStyle: normTextStyle(c.textStyle),
    target: targets.includes(c.target) ? c.target : (targets.includes(d.target) ? d.target : 'span'),
    fit: oneOf(c.fit, ['cover', 'contain', 'stretch'], d.fit),
    loop: bool(c.loop, d.loop),
    audio: bool(c.audio, d.audio),
    volume: num(c.volume, 1, 0, 1),
    end: oneOf(c.end, ['loop', 'clear', 'hold', 'next'], c.loop === true ? 'loop' : d.end),
    fade: c.fade === null || c.fade === undefined || c.fade === '' ? null : num(c.fade, null, 0, 30),
    box: normBox(c.box),
    fx: normFx(c.fx),
    color2: str(c.color2, '', 50),
  };
}

function normTextStyle(t) {
  t = obj(t);
  return {
    font: str(t.font, 'Helvetica Neue', 80),
    size: num(t.size, 72, 6, 600),
    weight: oneOf(String(t.weight ?? '700'), ['300', '400', '500', '600', '700', '800', '900'], '700'),
    color: str(t.color, '#ffffff', 40),
    align: oneOf(t.align, ['left', 'center', 'right'], 'center'),
    valign: oneOf(t.valign, ['top', 'middle', 'bottom'], 'middle'),
    uppercase: bool(t.uppercase, false),
    italic: bool(t.italic, false),
    lineHeight: num(t.lineHeight, 1.15, 0.7, 3),
    shadow: num(t.shadow, 0.6, 0, 1),
    outline: num(t.outline, 0, 0, 20),
    outlineColor: str(t.outlineColor, '#000000', 40),
    bg: bool(t.bg, false),
    bgColor: str(t.bgColor, '#000000', 40),
    bgOpacity: num(t.bgOpacity, 0.5, 0, 1),
    autoFit: bool(t.autoFit, true),
  };
}

function normScreen(s, i) {
  s = obj(s);
  const palette = ['#3b82f6', '#f59e0b', '#10b981', '#ef4444', '#a855f7', '#ec4899', '#14b8a6', '#eab308'];
  return {
    id: (str(s.id, '', 40) || `screen${i + 1}`).replace(/[^\w-]/g, '_'),
    name: str(s.name, `Screen ${i + 1}`, 60) || `Screen ${i + 1}`,
    x: Math.round(num(s.x, 0, -20000, 20000)),
    y: Math.round(num(s.y, 0, -20000, 20000)),
    w: Math.round(num(s.w, 640, 8, 20000)),
    h: Math.round(num(s.h, 360, 8, 20000)),
    color: str(s.color, palette[i % palette.length], 20),
  };
}

export function normalizeShow(input) {
  const s = obj(input);
  const canvas = obj(s.canvas);
  let screens = arr(s.screens).slice(0, 32).map(normScreen);
  // Unique screen ids; 'all' and 'span' are reserved for targets.
  const seen = new Set(['all', 'span']);
  screens = screens.map((sc, i) => {
    let id = sc.id;
    while (seen.has(id)) id = `${sc.id}_${i}`;
    seen.add(id);
    return { ...sc, id };
  });
  if (!screens.length) screens = defaultScreens();
  const screenIds = screens.map((x) => x.id);

  const media = arr(s.media).slice(0, 5000).map((m) => {
    m = obj(m);
    return {
      id: str(m.id, '', 40) || newId('m_'),
      name: str(m.name, 'Media', 200),
      file: str(m.file, '', 300),
      kind: oneOf(m.kind, ['video', 'image', 'audio'], mediaKind(m.file) || 'video'),
      size: num(m.size, 0, 0),
    };
  }).filter((m) => m.file && !m.file.includes('/') && !m.file.includes('\\') && !m.file.startsWith('.'));

  const cueIds = new Set();
  const cues = arr(s.cues).slice(0, 2000).map((c) => normalizeCue(c, screenIds)).filter((c) => {
    if (cueIds.has(c.id)) return false;
    cueIds.add(c.id);
    return true;
  });

  const layers = {};
  const sl = obj(s.layers);
  for (const l of LAYERS) {
    const v = obj(sl[l.id]);
    layers[l.id] = { fade: num(v.fade, l.id === 'video' ? 0.5 : 1, 0, 30), opacity: num(v.opacity, 1, 0, 1) };
  }

  const ly = obj(s.lyrics);
  const pp = obj(ly.pp);
  const lyrics = {
    source: oneOf(ly.source, ['network', 'capture', 'off'], 'network'),
    pp: { host: str(pp.host, '127.0.0.1', 200).trim() || '127.0.0.1', port: Math.round(num(pp.port, 1025, 1, 65535)) },
    target: [...screenIds, 'span'].includes(ly.target) ? ly.target : (screenIds.includes('main') ? 'main' : screenIds[0]),
    box: normBox(ly.box, { x: 0.05, y: 0.08, w: 0.9, h: 0.84 }),
    style: normTextStyle(ly.style ?? {}),
    fade: num(ly.fade, 0.2, 0, 5),
    opacity: num(ly.opacity, 1, 0, 1),
    captureDeviceId: str(ly.captureDeviceId, '', 300) || null,
    captureDeviceLabel: str(ly.captureDeviceLabel, '', 200),
    captureBlend: oneOf(ly.captureBlend, ['screen', 'lighten', 'normal'], 'screen'),
    captureFit: oneOf(ly.captureFit, ['cover', 'contain', 'stretch'], 'contain'),
  };

  const cueIdList = cues.map((c) => c.id);
  const sceneIds = new Set();
  const scenes = arr(s.scenes).slice(0, 500).map((k) => normalizeScene(k, cueIdList)).filter((k) => {
    if (sceneIds.has(k.id)) return false;
    sceneIds.add(k.id);
    return true;
  });
  const triggers = arr(s.triggers).slice(0, 500).map((t) => {
    t = obj(t);
    return {
      id: str(t.id, '', 40) || newId('t_'),
      enabled: bool(t.enabled, true),
      field: oneOf(t.field, ['group', 'presentation', 'text'], 'group'),
      match: oneOf(t.match, ['contains', 'is', 'starts'], 'contains'),
      value: str(t.value, '', 200),
      action: oneOf(t.action, ['fire', 'clear', 'scene'], 'fire'),
      cueId: cueIdList.includes(t.cueId) ? t.cueId : null,
      sceneId: sceneIds.has(t.sceneId) ? t.sceneId : null,
      layer: oneOf(t.layer, LAYER_IDS, 'bg'),
    };
  });

  const st = obj(s.settings);
  const out = obj(st.output);
  const settings = {
    followPP: bool(st.followPP, true),
    master: num(st.master, 1, 0, 1),
    output: {
      displayId: st.output?.displayId == null ? null : String(st.output.displayId).slice(0, 40),
      windowed: bool(out.windowed, false),
      offsetX: Math.round(num(out.offsetX, 0, -10000, 10000)),
      offsetY: Math.round(num(out.offsetY, 0, -10000, 10000)),
      enabled: bool(out.enabled, true),
    },
    audioSinkId: str(st.audioSinkId, '', 300),
    audioSinkLabel: str(st.audioSinkLabel, '', 200),
  };

  return {
    version: 1,
    name: str(s.name, 'My show', 80) || 'My show',
    canvas: { w: Math.round(num(canvas.w, 1792, 16, 16384)), h: Math.round(num(canvas.h, 512, 16, 16384)) },
    screens,
    media,
    cues,
    scenes,
    layers,
    lyrics,
    triggers,
    settings,
  };
}

/** Layers a scene can set. Lyrics is on/off only. */
export const SCENE_LAYERS = ['bg', 'camera', 'video', 'graphics', 'lyrics'];

/**
 * A scene fires several things at once: it takes the wall to a state.
 *   cueIds: what to put on (at most one per layer for bg/camera/video; any number of graphics).
 *   clear:  layers to empty if the scene puts nothing on them (for graphics: remove graphics not in the scene).
 *   lyrics: 'on' | 'off' | 'keep'.
 */
export function normalizeScene(k, cueIdList = []) {
  k = obj(k);
  const ids = [...new Set(arr(k.cueIds).filter((id) => typeof id === 'string' && cueIdList.includes(id)))].slice(0, 50);
  return {
    id: str(k.id, '', 40) || newId('s_'),
    name: str(k.name, 'Scene', 120) || 'Scene',
    color: /^#[0-9a-f]{6}$/i.test(k.color) ? k.color : '',
    cueIds: ids,
    clear: [...new Set(arr(k.clear).filter((l) => SCENE_LAYERS.includes(l) && l !== 'lyrics'))],
    lyrics: oneOf(k.lyrics, ['on', 'off', 'keep'], 'keep'),
  };
}

/** Find a scene: id, exact name (any case), "scene/2", or its number in the list. */
export function resolveScene(show, ref) {
  if (ref === undefined || ref === null) return null;
  const r = String(ref).trim();
  if (!r) return null;
  const scenes = show.scenes || [];
  const byId = scenes.find((k) => k.id === r);
  if (byId) return byId;
  const lower = r.toLowerCase();
  const byName = scenes.find((k) => k.name.toLowerCase() === lower);
  if (byName) return byName;
  const m = /^(?:scenes?\s*[/:.\s]\s*)?(\d+)$/i.exec(r);
  if (m) return scenes[Number(m[1]) - 1] || null;
  return null;
}

/** Find a cue from what an operator or Companion sends: id, exact name, "layer/3", "bg:3", or a plain number. */
export function resolveCue(show, ref) {
  if (ref === undefined || ref === null) return null;
  const r = String(ref).trim();
  if (!r) return null;
  const byId = show.cues.find((c) => c.id === r);
  if (byId) return byId;
  const lower = r.toLowerCase();
  const byName = show.cues.find((c) => c.name.toLowerCase() === lower);
  if (byName) return byName;
  const m = /^([a-z]+)\s*[/:.\s]\s*(\d+)$/i.exec(r);
  if (m) {
    const layer = layerAlias(m[1]);
    if (layer) return show.cues.filter((c) => c.layer === layer)[Number(m[2]) - 1] || null;
  }
  if (/^\d+$/.test(r)) return orderedCues(show)[Number(r) - 1] || null;
  return null;
}

/** Cues in the order the operator sees them: by layer from the top row down, then as listed. */
export function orderedCues(show) {
  return LAYERS.flatMap((l) => show.cues.filter((c) => c.layer === l.id));
}

export function layerAlias(name) {
  const n = String(name || '').toLowerCase();
  const map = {
    bg: 'bg', background: 'bg', backgrounds: 'bg', loop: 'bg', loops: 'bg',
    camera: 'camera', cam: 'camera', cameras: 'camera', live: 'camera',
    video: 'video', videos: 'video', clip: 'video', clips: 'video',
    graphics: 'graphics', graphic: 'graphics', gfx: 'graphics', logo: 'graphics',
    lyrics: 'lyrics', text: 'lyrics',
  };
  return map[n] || null;
}
