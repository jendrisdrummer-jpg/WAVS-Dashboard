// Dashboard page: shows one saved dashboard (a grid of widgets) and lets you build / edit them.
import { start, store, onRender, onMeters, esc, api, toast, uid, confirmBox, askText, can, fmtDuration } from './common.js';
import { currentInfo, firstUp } from './plan.js';
import { WIDGETS, CATEGORIES } from './widgets.js';

await start({ page: 'dash' });

const gridEl = document.getElementById('grid');
const palette = document.getElementById('palette');
const slot = document.querySelector('[data-slot]');
const slotRight = document.querySelector('[data-slot-right]');
const narrow = () => window.innerWidth < 800;

let current = null; // the dashboard object being shown
let builtFrom = ''; // JSON of the layout currently on screen (to spot remote changes)
let editing = false;
let editBase = ''; // when editing: the saved dashboard the edit started from
let editLayout = ''; // ... and the layout on screen then (to spot unsaved changes)
const live = new Map(); // widget id -> { def, widget, el, inst }

// ---------------------------------------------------------------- choose a dashboard

// A TV link (/tv/<organization>/<dashboard id>) always shows that one dashboard of that one
// organization, and keeps working when the dashboard is renamed. It's what "Copy TV link" gives.
const tv = location.pathname.match(/^\/tv\/([^/]+)\/([^/]+)/);
const tvOrg = tv && decodeURIComponent(tv[1]);
const tvDash = tv && decodeURIComponent(tv[2]);
// TV links are view-only: widgets leave out anything that changes the service, notes or
// checklists (a tap on a touchscreen TV must not move the live plan for everyone).
if (tv) document.body.classList.add('tv-view');

/** Full-screen note on a TV when its dashboard can't be shown right now. */
function tvNotice(title, detail) {
  for (const w of live.values()) w.inst?.destroy?.();
  live.clear();
  document.querySelector('.db-main').innerHTML = `<div class="tv-wait"><div><h1>${esc(title)}</h1><p>${esc(detail)}</p></div></div>`;
}

function pickDashboard() {
  if (tv) return store.dashboards.find((d) => d.id === tvDash) || null;
  const slug = location.pathname.startsWith('/d/') ? decodeURIComponent(location.pathname.slice(3)) : null;
  let saved = null;
  try { saved = localStorage.getItem('wavs-dashboard'); } catch { /* storage unavailable */ }
  return store.dashboards.find((d) => d.slug === slug)
    || store.dashboards.find((d) => d.id === saved)
    || store.dashboards[0];
}

function go(d) {
  if (!tv) {
    try { localStorage.setItem('wavs-dashboard', d.id); } catch { /* ignore */ }
    history.replaceState(null, '', `/d/${encodeURIComponent(d.slug)}${location.search}`);
  }
  current = d;
  build();
  renderHeader();
}

// ---------------------------------------------------------------- grid

const grid = window.GridStack.init({
  column: 12,
  margin: 5,
  float: true,
  staticGrid: true,
  handle: '.whead',
  cellHeight: 60,
  columnOpts: { breakpointForWindow: true, breakpoints: [{ w: 800, c: 1 }], layout: 'list' },
}, gridEl);

function fitRows() {
  if (!current) return;
  if (narrow()) { grid.cellHeight(70); return; }
  const top = gridEl.getBoundingClientRect().top + window.scrollY;
  const avail = window.innerHeight - top - 10;
  grid.cellHeight(Math.max(36, Math.floor(avail / (current.rows || 12))));
}
window.addEventListener('resize', () => fitRows());

function build() {
  for (const w of live.values()) w.inst?.destroy?.();
  live.clear();
  grid.removeAll(true);
  builtFrom = JSON.stringify(current);
  grid.batchUpdate();
  for (const def of current.widgets) addWidget(structuredClone(def));
  grid.batchUpdate(false);
  fitRows();
}

function addWidget(def) {
  const el = grid.addWidget(def.x == null
    ? { id: def.id, w: def.w, h: def.h, autoPosition: true }
    : { id: def.id, x: def.x, y: def.y, w: def.w, h: def.h });
  const content = el.querySelector('.grid-stack-item-content');
  const entry = { def, el };
  live.set(def.id, entry);
  mount(entry, content);
  return el;
}

/** Settings every widget has, whatever its type. */
// Content size steps (A− / A+ in edit mode, the widget's ⚙, and the dashboard's "Size").
const SIZES = [50, 60, 70, 80, 90, 100, 115, 130, 150, 175, 200];
const step = (v, dir) => {
  const i = SIZES.findIndex((s) => s >= v);
  return SIZES[Math.min(SIZES.length - 1, Math.max(0, (i < 0 ? SIZES.length - 1 : i) + dir))];
};
/** A widget's own size, or the dashboard's. */
const sizeOf = (def) => Number(def.options?.zoom) || current?.scale || 100;

/** Big-number widgets (clock, timers, countdowns…) size their contents from the widget's box. */
function fits(def) {
  const f = WIDGETS[def.type]?.fit;
  return typeof f === 'function' ? Boolean(f({ ...defaultsFor(def.type), ...def.options })) : Boolean(f);
}

/**
 * Content size. Fitting widgets: contents fill the box as you resize it, and A−/A+ make that a bit
 * smaller or bigger (--fit). Other widgets (lists, feeds, tables): everything inside is scaled, and
 * a bigger box shows more rather than bigger.
 */
function applySize(entry) {
  const z = sizeOf(entry.def) / 100;
  const wb = entry.content?.querySelector('.wbody');
  if (!wb) return;
  const fit = fits(entry.def);
  wb.classList.toggle('autofit', fit);
  wb.classList.toggle('scaled', !fit && z !== 1);
  wb.style.setProperty('--z', z);
  wb.style.setProperty('--fit', fit ? z : 1);
  const tag = entry.content.querySelector('.wsize');
  if (tag) {
    const manual = Boolean(Number(entry.def.options?.zoom));
    tag.textContent = fit && !manual && z === 1 ? 'Auto' : `${Math.round(z * 100)}%`;
    tag.title = manual ? 'Click to go back to automatic size' : fit ? 'Fits the widget: drag the corner to resize' : 'Same as the dashboard';
  }
}

const COMMON_OPTIONS = [
  { key: 'title', label: 'Title', type: 'text', group: 'Widget' },
  { key: 'hideTitle', label: 'Hide the title bar', type: 'checkbox', group: 'Widget' },
  { key: 'zoom', label: 'Content size', type: 'select', group: 'Widget', default: '', choices: () => [['', 'Automatic (fits the widget, or same as the dashboard)'], ...SIZES.map((v) => [String(v), `${v}%`])] },
];

function mount(entry, content) {
  const widget = WIDGETS[entry.def.type];
  const opts = { ...defaultsFor(entry.def.type), ...entry.def.options };
  content.innerHTML = `<div class="w ${widget?.chrome === false ? 'nochrome' : ''} ${opts.hideTitle ? 'notitle' : ''}">
    <div class="whead"><span class="wtitle">${esc(opts.title || widget?.title || entry.def.type)}</span>
      <span class="wactions"></span>
      <span class="wedit"><button data-act="smaller" title="Smaller contents">A−</button><button class="wsize" data-act="auto"></button><button data-act="bigger" title="Bigger contents">A+</button><button data-act="settings" title="Settings">⚙</button><button data-act="remove" title="Remove">✕</button></span></div>
    <div class="wframe"><div class="wbody"></div></div></div>`;
  const body = content.querySelector('.wbody');
  entry.content = content;
  applySize(entry);
  const actions = content.querySelector('.wactions');
  const ctx = {
    editing: () => editing,
    readonly: Boolean(tv),
    addAction(label, title, fn) {
      if (tv) return;
      const b = document.createElement('button');
      b.textContent = label;
      b.title = title;
      b.onclick = fn;
      actions.append(b);
    },
  };
  entry.widget = widget;
  try {
    entry.inst = widget ? widget.mount(body, opts, ctx) : null;
    if (!widget) body.innerHTML = `<div class="w-empty">Unknown widget “${esc(entry.def.type)}”</div>`;
    entry.inst?.update?.();
  } catch (err) {
    console.error(err);
    body.innerHTML = `<div class="w-empty" title="${esc(err.message)}">This widget failed to load</div>`;
  }
}

function defaultsFor(type) {
  const out = {};
  for (const o of [...COMMON_OPTIONS, ...(WIDGETS[type]?.options || [])]) {
    if (o.key === 'title') continue;
    if (o.default !== undefined) out[o.key] = o.default;
    else if (o.type === 'select' && o.choices) out[o.key] = o.choices()[0]?.[0] ?? '';
  }
  return out;
}

gridEl.addEventListener('click', (e) => {
  const b = e.target.closest('.wedit button');
  if (!b) return;
  const id = b.closest('.grid-stack-item').getAttribute('gs-id');
  const entry = live.get(id);
  if (b.dataset.act === 'auto') {
    entry.def.options = { ...entry.def.options, zoom: '' };
    applySize(entry);
    return;
  }
  if (b.dataset.act === 'smaller' || b.dataset.act === 'bigger') {
    const next = step(sizeOf(entry.def), b.dataset.act === 'bigger' ? 1 : -1);
    entry.def.options = { ...entry.def.options, zoom: next === (current.scale || 100) ? '' : String(next) };
    applySize(entry);
    return;
  }
  if (b.dataset.act === 'remove') {
    grid.removeWidget(entry.el);
    entry.inst?.destroy?.();
    live.delete(id);
  } else openSettings(entry);
});

// ---------------------------------------------------------------- widget settings dialog

const dlg = document.getElementById('settings');
const fieldsEl = document.getElementById('settings-fields');
// Cancel isn't a submit button, so Enter in a field applies (like the Apply button).
document.getElementById('settings-cancel').onclick = () => dlg.close('cancel');

function field(f, v) {
  const id = `f-${f.key}`;
  switch (f.type) {
    case 'checkbox':
      return `<label class="cb"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}> ${esc(f.label)}</label>`;
    case 'select':
      return `<label>${esc(f.label)}<select id="${id}">${f.choices().map(([val, lab]) => `<option value="${esc(val)}" ${String(v ?? '') === String(val) ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select></label>`;
    case 'multi':
      return `<div class="dlg-multi"><span>${esc(f.label)}</span><div class="mic-picks">${f.choices().map(([val, lab]) => `
        <label class="cb"><input type="checkbox" data-multi="${esc(f.key)}" value="${esc(val)}" ${(v || []).includes(val) ? 'checked' : ''}> ${esc(lab)}</label>`).join('')}</div></div>`;
    case 'textarea':
      return `<label>${esc(f.label)}<textarea id="${id}" rows="4">${esc(v ?? '')}</textarea></label>`;
    case 'number':
      return `<label>${esc(f.label)}<input type="number" id="${id}" value="${esc(v ?? '')}"></label>`;
    case 'mics':
      return `<div class="dlg-multi"><span>${esc(f.label)}</span><div class="mic-picks">${store.slots.map((s) => `
        <label class="cb"><input type="checkbox" data-multi="${esc(f.key)}" value="${esc(s.id)}" ${(v || []).includes(s.id) ? 'checked' : ''}> ${esc(s.label)} <span class="muted small">${esc(s.receiverName)}</span></label>`).join('')}</div></div>`;
    default:
      return `<label>${esc(f.label)}<input type="text" id="${id}" value="${esc(v ?? '')}" placeholder="${esc(f.placeholder || '')}"></label>`;
  }
}

function openSettings(entry) {
  const widget = entry.widget;
  const opts = { ...defaultsFor(entry.def.type), ...entry.def.options };
  document.getElementById('settings-title').textContent = `${widget?.title || entry.def.type} settings`;
  const fields = [
    ...COMMON_OPTIONS.map((f) => (f.key === 'title' ? { ...f, placeholder: widget?.title } : f)),
    ...(widget?.options || []).map((f) => ({ group: 'Settings', ...f })),
  ];
  // Fields are shown in sections, one per `group`, in the order the groups first appear.
  const groups = [...new Set(fields.map((f) => f.group))];
  fieldsEl.innerHTML = groups.map((g) => `<fieldset class="dlg-group"><legend>${esc(g)}</legend>
    ${fields.filter((f) => f.group === g).map((f) => field(f, opts[f.key])).join('')}</fieldset>`).join('');
  dlg.onclose = () => {
    if (dlg.returnValue !== 'ok') return;
    const next = {};
    for (const f of fields) {
      if (f.type === 'multi' || f.type === 'mics') {
        next[f.key] = [...fieldsEl.querySelectorAll(`[data-multi="${CSS.escape(f.key)}"]:checked`)].map((c) => c.value);
        continue;
      }
      const input = fieldsEl.querySelector(`#f-${f.key}`);
      next[f.key] = f.type === 'checkbox' ? input.checked : f.type === 'number' ? Number(input.value) : input.value;
    }
    if (!next.title) delete next.title;
    entry.def.options = next;
    entry.inst?.destroy?.();
    mount(entry, entry.el.querySelector('.grid-stack-item-content'));
  };
  dlg.returnValue = '';
  dlg.showModal();
}

// ---------------------------------------------------------------- palette (edit mode)

// Widgets with presets are listed once per preset (e.g. "Mic board", "Mic rows", "Photo tiles").
document.getElementById('pal-list').innerHTML = CATEGORIES.map((cat) => `
  <div class="pal-cat">${esc(cat)}</div>
  ${Object.entries(WIDGETS).filter(([, w]) => w.category === cat).map(([type, w]) => (w.presets
    ? w.presets.map((p, i) => `<button class="pal-item" data-type="${type}" data-preset="${i}"><span>${p.icon || w.icon}</span>${esc(p.name)}</button>`).join('')
    : `<button class="pal-item" data-type="${type}"><span>${w.icon}</span>${esc(w.title)}</button>`)).join('')}`).join('');

palette.addEventListener('click', (e) => {
  const b = e.target.closest('[data-type]');
  if (!b) return;
  const w = WIDGETS[b.dataset.type];
  const preset = b.dataset.preset != null ? w.presets[Number(b.dataset.preset)] : null;
  const size = preset?.size || w.size;
  const def = { id: uid(), type: b.dataset.type, w: Math.min(size.w, 12), h: size.h, options: structuredClone(preset?.options || {}) };
  const el = addWidget(def);
  el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
});

function setEditing(on) {
  // Edit a copy, so Rename / Rows / Content size are undone by Cancel (the saved one stays as it was).
  if (on && !editing) {
    editBase = JSON.stringify(current);
    current = structuredClone(current);
    editLayout = JSON.stringify(layout());
  }
  editing = on;
  document.body.classList.toggle('editing', on);
  palette.classList.toggle('hidden', !on);
  grid.setStatic(!on);
  renderHeader();
  setTimeout(fitRows);
}

/** What Save stores: the widgets where they are now, plus the dashboard's name, rows and size. */
function layout() {
  const pos = new Map(grid.save(false).map((n) => [String(n.id), n]));
  const widgets = [...live.values()].map(({ def }) => {
    const n = pos.get(def.id) || {};
    return { ...def, x: n.x ?? 0, y: n.y ?? 0, w: n.w ?? def.w, h: n.h ?? def.h };
  });
  return { widgets, rows: current.rows, scale: current.scale || 100, name: current.name };
}

const unsaved = () => editing && JSON.stringify(layout()) !== editLayout;

async function save() {
  // Someone else saved this dashboard while we were editing: Save replaces their version.
  const fresh = store.dashboards.find((d) => d.id === current.id);
  if (fresh && JSON.stringify(fresh) !== editBase
    && !await confirmBox(`Someone else saved “${fresh.name}” while you were editing. Saving replaces their changes with yours.`, { title: 'Save anyway?', ok: 'Save anyway', danger: true })) return;
  try {
    current = await api('PUT', `/api/dashboards/${current.id}`, layout());
    builtFrom = JSON.stringify(current);
    setEditing(false);
    toast('Dashboard saved');
  } catch (err) { toast(err.message, true); }
}

// ---------------------------------------------------------------- header controls

// Live service and current item, next to the dashboard picker (updated every second).
let pillsHtml = '';
function updatePills() {
  const el = document.getElementById('top-pills');
  if (!el) return;
  const sc = store.schedule || {};
  const live = sc.liveId && sc.services?.find((s) => s.id === sc.liveId);
  const svc = store.service || {};
  const info = svc.plan ? currentInfo(svc) : null;
  const item = info?.item || (svc.plan ? firstUp(svc) : null);
  const since = live?.liveAt ? Math.max(0, (Date.now() - new Date(live.liveAt)) / 1000) : null;
  const html = `${live
    ? `<div class="top-pill live" title="${esc(live.name)} has been live for this long"><b>LIVE ${since != null ? fmtDuration(since) : ''}</b></div>`
    : '<div class="top-pill idle"><small>Service</small><b>Not live</b></div>'}
    ${item ? `<div class="top-pill cur-item"><small>${info ? 'Current item' : 'Up next'}</small><b>${esc(item.title)}${item.key ? ` <span class="chip key">${esc(item.key)}</span>` : ''}</b></div>` : ''}`;
  if (html !== pillsHtml) { pillsHtml = html; el.innerHTML = html; }
}
setInterval(updatePills, 1000);
onRender(updatePills);

function renderHeader() {
  slot.innerHTML = `<select id="dash-pick" class="dash-pick" aria-label="Dashboard" ${editing ? 'disabled' : ''}>
      ${store.dashboards.map((d) => `<option value="${d.id}" ${d.id === current?.id ? 'selected' : ''}>${esc(d.id === current?.id ? current.name : d.name)}</option>`).join('')}
    </select>${editing ? '' : '<div class="top-pills" id="top-pills"></div>'}`;
  pillsHtml = '';
  updatePills();
  slotRight.innerHTML = editing
    ? `<label class="small muted">Rows <input id="rows" type="number" min="4" max="40" value="${current.rows || 12}" style="width:56px"></label>
       <label class="small muted" title="Size of the contents of every widget (each widget can override it with A− / A+)">Content
         <select id="dscale">${SIZES.map((v) => `<option value="${v}" ${v === (current.scale || 100) ? 'selected' : ''}>${v}%</option>`).join('')}</select></label>
       <button class="btn small" id="rename">Rename</button>
       <button class="btn small" id="dup">Duplicate</button>
       <button class="btn small" id="new">New</button>
       <button class="btn small danger" id="del">Delete</button>
       <button class="btn small" id="cancel">Cancel</button>
       <button class="btn small primary" id="save">Save</button>`
    // Changing dashboards (and TV links, which carry a key on the website) needs producer access.
    : `${can('producer') ? `<button class="btn small" id="edit" title="Add, move and resize widgets">✎ Edit</button>
       <button class="btn small" id="tvlink" title="Copy a link for a TV or sign player (e.g. AbleSign on a Fire TV) that always shows this dashboard">📺 TV link</button>` : ''}
       <button class="btn small" id="kiosk" title="Full screen without the header (for TVs)">⛶</button>`;
  slot.querySelector('#dash-pick').onchange = (e) => go(store.dashboards.find((d) => d.id === e.target.value));
  const on = (id, fn) => { const el = slotRight.querySelector(`#${id}`); if (el) el.onclick = fn; };
  on('edit', () => setEditing(true));
  on('tvlink', async () => {
    const url = `${store.config.tvBase}/tv/${encodeURIComponent(store.config.orgId)}/${encodeURIComponent(current.id)}${store.config.tvQuery || ''}`;
    try { await navigator.clipboard.writeText(url); toast(`TV link for “${current.name}” copied. Paste it into AbleSign (or the TV's browser).`); } catch { await askText(`TV link for “${current.name}”`, url); }
  });
  on('kiosk', () => { const u = new URL(location.href); u.searchParams.set('kiosk', '1'); location.href = u; });
  on('save', save);
  on('cancel', () => { current = store.dashboards.find((d) => d.id === current.id) || current; setEditing(false); build(); });
  on('rename', async () => {
    const name = await askText('Dashboard name', current.name);
    if (name?.trim()) { current.name = name.trim(); renderHeader(); toast('Name changes when you Save'); }
  });
  on('dup', () => createDashboard(`${current.name} copy`, current.id));
  on('new', () => createDashboard('New dashboard'));
  on('del', async () => {
    if (!await confirmBox(`Delete the “${current.name}” dashboard?`)) return;
    try {
      await api('DELETE', `/api/dashboards/${current.id}`);
      setEditing(false);
      go(store.dashboards.find((d) => d.id !== current.id));
    } catch (err) { toast(err.message, true); }
  });
  const rows = slotRight.querySelector('#rows');
  if (rows) rows.onchange = () => { current.rows = Math.min(40, Math.max(4, Number(rows.value) || 12)); fitRows(); };
  const dscale = slotRight.querySelector('#dscale');
  if (dscale) dscale.onchange = () => { current.scale = Number(dscale.value); for (const en of live.values()) applySize(en); };
}

async function createDashboard(name, copyFrom) {
  if (unsaved() && !await confirmBox(`Your changes to “${current.name}” aren't saved yet. They'll be lost.`, { title: 'Discard your changes?', ok: 'Discard', danger: true })) return;
  const n = await askText('Name for the new dashboard (e.g. "Camera Ops", "Lobby TV")', name);
  if (!n?.trim()) return;
  try {
    const d = await api('POST', '/api/dashboards', { name: n.trim(), copyFrom });
    setEditing(false);
    store.dashboards = [...store.dashboards.filter((x) => x.id !== d.id), d];
    go(d);
    setEditing(true);
  } catch (err) { toast(err.message, true); }
}

// ---------------------------------------------------------------- live updates

let namesKey = '';
onRender(() => {
  const names = store.dashboards.map((d) => `${d.id}:${d.name}`).join();
  if (names !== namesKey) { namesKey = names; if (current) renderHeader(); }
  // Someone else saved this dashboard: show their version (unless we're mid-edit).
  if (!editing && current) {
    const fresh = store.dashboards.find((d) => d.id === current.id);
    if (!fresh) {
      if (tv) { current = null; tvNotice('This dashboard was deleted', 'Copy a new TV link from the dashboard you want on this screen.'); return; }
      go(store.dashboards[0]); return;
    }
    if (JSON.stringify(fresh) !== builtFrom) { current = fresh; build(); renderHeader(); }
  }
  for (const w of live.values()) w.inst?.update?.();
});
onMeters(() => { for (const w of live.values()) w.inst?.meters?.(); });
setInterval(() => { for (const w of live.values()) w.inst?.update?.(); }, 1000);

if (tv && store.config.orgId !== tvOrg) {
  // Locked to another organization: wait (the page reloads by itself when the host switches back).
  const name = store.config.orgs.find((o) => o.id === tvOrg)?.name;
  if (name) tvNotice(`Waiting for ${name}`, `The dashboard computer is showing ${store.config.org.name} right now. This screen comes back by itself when it switches to ${name}.`);
  else tvNotice('This organization was removed', 'Copy a new TV link from the dashboard you want on this screen.');
} else if (tv && !pickDashboard()) {
  tvNotice('This dashboard was deleted', 'Copy a new TV link from the dashboard you want on this screen.');
} else go(pickDashboard());
// From Home → "New dashboard". Take ?new=1 out of the address first, so a reload (or a bookmark)
// doesn't ask again.
const params = new URLSearchParams(location.search);
if (params.has('new')) {
  params.delete('new');
  const q = params.toString();
  history.replaceState(null, '', `${location.pathname}${q ? `?${q}` : ''}`);
  if (can('producer')) createDashboard('New dashboard');
}
