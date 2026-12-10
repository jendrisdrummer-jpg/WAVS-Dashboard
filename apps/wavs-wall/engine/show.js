/**
 * The show: everything an operator sets up (screens, media, cues, lyrics look, triggers, settings).
 * Saved as one JSON file per show. normalizeShow() accepts anything and returns a complete, safe show,
 * so old or hand-edited files always load.
 */
import crypto from 'node:crypto';

/**
 * Layers. A show has its own list, TOP FIRST (show.layers[0] is Layer 1, drawn over everything else).
 * Lyrics always sit on top of all of them and have their own settings.
 * Any cue can go on any layer. A layer is 'single' (one thing at a time; firing replaces it with a crossfade)
 * or 'stack' (several things at once, each an on/off switch; e.g. logos and lower thirds).
 *
 * Shows from 0.1.x had four fixed rows. They load as four layers with the same ids (so cues, triggers,
 * Companion buttons like /api/clear/bg and saved wall state keep working): LEGACY_LAYERS, bottom to top.
 */
export const MAX_LAYERS = 12;
export const LAYER_MODES = ['single', 'stack'];
export const GENERIC_DEFAULTS = { target: 'all', fit: 'cover', loop: true, audio: false, end: 'loop' };
export const LEGACY_LAYERS = [
  { id: 'bg', name: 'Backgrounds', hint: 'Loops that run behind everything',
    defaults: { target: 'all', fit: 'cover', loop: true, audio: false, end: 'loop' } },
  { id: 'camera', name: 'Camera', hint: 'Live video from the ATEM or a capture device',
    defaults: { target: 'main', fit: 'cover', loop: true, audio: false, end: 'loop' } },
  { id: 'video', name: 'Videos', hint: 'Clips that play once, with sound',
    defaults: { target: 'main', fit: 'cover', loop: false, audio: true, end: 'clear' } },
  { id: 'graphics', name: 'Graphics', hint: 'Logos, titles and pictures placed where you want them. On/off switches.',
    defaults: { target: 'main', fit: 'contain', loop: true, audio: false, end: 'loop' } },
];
export const LAYERS = LEGACY_LAYERS; // old name, kept for anything that imported it
const LEGACY_IDS = LEGACY_LAYERS.map((l) => l.id);

/** New shows: Layer 1 (top) to Layer n, one thing at a time on each; the operator renames, adds and switches modes. */
export function defaultLayers(n = 4) {
  return Array.from({ length: n }, (_, i) => ({
    id: `l${i + 1}`, name: `Layer ${i + 1}`, mode: 'single', fade: 1, opacity: 1, defaults: { ...GENERIC_DEFAULTS },
  }));
}

function normDefaults(d, def = GENERIC_DEFAULTS) {
  d = obj(d);
  return {
    target: str(d.target, def.target, 40) || def.target,
    fit: oneOf(d.fit, ['cover', 'contain', 'stretch'], def.fit),
    loop: bool(d.loop, def.loop),
    audio: bool(d.audio, def.audio),
    end: oneOf(d.end, ['loop', 'clear', 'hold', 'next'], def.end),
  };
}

/** Accepts the new list, an 0.1.x object ({ bg: { fade, opacity }, ... }), or nothing. */
export function normalizeLayers(input, hasLegacyCues = false) {
  if (Array.isArray(input) && input.length) {
    const seen = new Set(['all', 'lyrics', 'span']);
    return input.slice(0, MAX_LAYERS).map((l, i) => {
      l = obj(l);
      let id = (str(l.id, '', 40) || `l${i + 1}`).replace(/[^\w-]/g, '_');
      while (seen.has(id)) id = `${id}_${i + 1}`;
      seen.add(id);
      const legacy = LEGACY_LAYERS.find((x) => x.id === id);
      return {
        id,
        name: str(l.name, '', 40).trim() || legacy?.name || `Layer ${i + 1}`,
        mode: oneOf(l.mode, LAYER_MODES, id === 'graphics' ? 'stack' : 'single'),
        fade: num(l.fade, id === 'video' ? 0.5 : 1, 0, 30),
        opacity: num(l.opacity, 1, 0, 1),
        defaults: normDefaults(l.defaults, legacy?.defaults || GENERIC_DEFAULTS),
      };
    });
  }
  const old = obj(input);
  if (!hasLegacyCues && !Object.keys(old).some((k) => LEGACY_IDS.includes(k))) return defaultLayers(4);
  return [...LEGACY_LAYERS].reverse().map((l) => {
    const v = obj(old[l.id]);
    return {
      id: l.id, name: l.name, mode: l.id === 'graphics' ? 'stack' : 'single',
      fade: num(v.fade, l.id === 'video' ? 0.5 : 1, 0, 30), opacity: num(v.opacity, 1, 0, 1), defaults: { ...l.defaults },
    };
  });
}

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

/** Layers a brand-new show starts with: named for what usually goes on them (any layer can hold anything). */
export function starterLayers() {
  const L = defaultLayers(4);
  const names = ['Graphics', 'Video', 'Camera', 'Background'];
  L.forEach((l, i) => { l.name = names[i]; });
  L[0].mode = 'stack'; // logos and lower thirds: several at once
  L[0].defaults = { ...L[0].defaults, fit: 'contain' };
  L[1].defaults = { ...L[1].defaults, loop: false, audio: true, end: 'clear' }; // clips with sound play once
  return L;
}
export function defaultShow(name = 'My show') {
  // Lyrics start off: a new show doesn't expect ProPresenter until someone sets it up.
  return normalizeShow({ name, canvas: { w: 1792, h: 512 }, screens: defaultScreens(), layers: starterLayers(), lyrics: { source: 'off' } });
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

export function normalizeCue(c, screenIds = [], layers = normalizeLayers(null, true)) {
  c = obj(c);
  // A cue whose layer was removed goes to the bottom layer.
  const L = layers.find((l) => l.id === c.layer) || layers.at(-1);
  const layer = L.id;
  const d = L.defaults;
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

  const rawCues = arr(s.cues).slice(0, 2000);
  const layers = normalizeLayers(s.layers, rawCues.some((c) => LEGACY_IDS.includes(obj(c).layer)));
  const layerIds = layers.map((l) => l.id);
  const cueIds = new Set();
  const cues = rawCues.map((c) => normalizeCue(c, screenIds, layers)).filter((c) => {
    if (cueIds.has(c.id)) return false;
    cueIds.add(c.id);
    return true;
  });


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
  const scenes = arr(s.scenes).slice(0, 1000).map((k) => normalizeScene(k, cues, layers)).filter((k) => {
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
      layer: [...layerIds, 'lyrics', 'all'].includes(t.layer) ? t.layer : layerIds.at(-1),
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
    version: 2,
    name: str(s.name, 'My show', 80) || 'My show',
    folder: str(s.folder, '', 60).trim(), // a folder in the shows list ('' = none)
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

/**
 * The service list: scenes in service order, with section headers between them (like a ProPresenter playlist).
 * A scene takes the wall to a state in one step:
 *   set[layerId]: missing = leave that layer alone; null = clear it;
 *     single layer: a cue id;  stack layer: { on: [cue ids], only: true|false } (only: turn off the others).
 *   lyrics: 'on' | 'off' | 'keep'.
 * A header ({ kind: 'header', name, color }) just labels a section.
 * Scenes saved by builds before 0.2 ({ cueIds, clear }) are converted.
 */
export function normalizeScene(k, cues = [], layers = normalizeLayers(null, true)) {
  k = obj(k);
  const kind = oneOf(k.kind, ['scene', 'header'], 'scene');
  const base = {
    id: str(k.id, '', 40) || newId('s_'),
    kind,
    name: str(k.name, '', 120).trim() || (kind === 'header' ? 'Section' : 'Scene'),
    color: /^#[0-9a-f]{6}$/i.test(k.color) ? k.color : '',
  };
  if (kind === 'header') return base;
  const cueById = new Map(cues.map((c) => [c.id, c]));
  const set = {};
  const raw = obj(k.set);
  if (!Object.keys(raw).length && (Array.isArray(k.cueIds) || Array.isArray(k.clear))) {
    // Old form: cueIds go on their own layers; 'clear' layers empty if nothing goes on them.
    const clear = arr(k.clear);
    for (const id of arr(k.cueIds)) {
      const c = cueById.get(id);
      if (!c) continue;
      const L = layers.find((l) => l.id === c.layer);
      if (!L) continue;
      if (L.mode === 'stack') { raw[L.id] ??= { on: [], only: clear.includes(L.id) }; raw[L.id].on.push(id); }
      else raw[L.id] = id;
    }
    for (const l of layers) if (clear.includes(l.id) && !(l.id in raw)) raw[l.id] = null;
  }
  for (const l of layers) {
    if (!(l.id in raw)) continue;
    const v = raw[l.id];
    if (v === null) { set[l.id] = null; continue; }
    if (l.mode === 'stack') {
      // A plain id or list (e.g. the layer was switched from single to stack) means "just these".
      const list = typeof v === 'string' ? [v] : Array.isArray(v) ? v : arr(obj(v).on);
      const on = [...new Set(list.filter((id) => cueById.has(id)))].slice(0, 50);
      set[l.id] = { on, only: typeof v === 'object' && !Array.isArray(v) ? bool(v.only, true) : true };
    } else {
      const id = typeof v === 'string' ? v : Array.isArray(v) ? v.at(-1) : obj(v).on?.at?.(-1);
      if (cueById.has(id)) set[l.id] = id;
    }
  }
  return { ...base, set, lyrics: oneOf(k.lyrics, ['on', 'off', 'keep'], 'keep'), notes: str(k.notes, '', 1000) };
}

/** The scenes you can fire, in service order (headers left out). */
export const playableScenes = (show) => (show.scenes || []).filter((k) => k.kind !== 'header');

/** Find a layer: id, name (any case), its number from the top ("1", "layer 2", "l2"), or an 0.1.x row name. */
export function resolveLayer(show, ref) {
  if (ref === undefined || ref === null) return null;
  const r = String(ref).trim().toLowerCase();
  if (!r) return null;
  if (r === 'lyrics' || r === 'text') return 'lyrics';
  if (r === 'all') return 'all';
  const layers = show.layers || [];
  const hit = layers.find((l) => l.id.toLowerCase() === r) || layers.find((l) => l.name.toLowerCase() === r);
  if (hit) return hit.id;
  const m = /^(?:layer\s*|l)?(\d+)$/.exec(r);
  if (m) return layers[Number(m[1]) - 1]?.id || null;
  const legacy = layerAlias(r);
  return legacy && layers.some((l) => l.id === legacy) ? legacy : null;
}

/** Find a scene: id, exact name (any case), "scene/2", or its number in the list. */
export function resolveScene(show, ref) {
  if (ref === undefined || ref === null) return null;
  const r = String(ref).trim();
  if (!r || r.length > 200) return null; // long input: no regex backtracking on junk
  const scenes = playableScenes(show);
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
  if (!r || r.length > 200) return null; // long input: no regex backtracking on junk
  const byId = show.cues.find((c) => c.id === r);
  if (byId) return byId;
  const lower = r.toLowerCase();
  const byName = show.cues.find((c) => c.name.toLowerCase() === lower);
  if (byName) return byName;
  const m = /^((?:layer\s*)?[a-z0-9][\w-]*)\s*[/:.\s]\s*(\d+)$/i.exec(r);
  if (m) {
    const layer = resolveLayer(show, m[1]);
    if (layer && layer !== 'lyrics' && layer !== 'all') return show.cues.filter((c) => c.layer === layer)[Number(m[2]) - 1] || null;
  }
  if (/^\d+$/.test(r)) return orderedCues(show)[Number(r) - 1] || null;
  return null;
}

/** Cues in the order the operator sees them: by layer from the top row down, then as listed. */
export function orderedCues(show) {
  return (show.layers || []).flatMap((l) => show.cues.filter((c) => c.layer === l.id));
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
