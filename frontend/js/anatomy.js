/**
 * anatomy.html — 3D muscle viewer UI: loading, tap / double-tap, info card, layers, regions, #hash deep links.
 * Read-only: no storage, no Firebase. Exercise photos load from jsDelivr (img-src); anatomy JSON stays same-origin.
 */
import { createViewer } from './anatomy-viewer.js?v=403';
import { loadAnatomyData, displayName, shortCite } from './anatomy-data.js?v=403';
import { appRegionsFor, exercisesFor, exercisesForItem, exerciseLabel, chemLinksFor, stripFor, regionStrip, stripSelectionKey, shortThaiName, anatomyExerciseDb } from './anatomy-links.js?v=403';
import { EXERCISE_DB as EXERCISE_DB_RAW, LIBRARY_IMAGE_IDS, EXERCISE_IMG_BASE } from './exercise-db.js?v=403';
import { exerciseLinkHref } from './exercise-link.js?v=403';
import { EQUIPMENT_TH, renderBodySvg } from './muscle-map.js?v=403';

const BUILD = document.querySelector('meta[name="pnote-build"]')?.content || '';
const base = new URL('../', import.meta.url);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const modelUrl = (f) => {
  const u = new URL(f.url, base);
  if (f.hash) u.searchParams.set('h', f.hash);
  return u.href;
};
const dataUrl = (p) => {
  const u = new URL(p, base);
  if (BUILD) u.searchParams.set('v', BUILD);
  return u.href;
};

const TOP_INSET = 64;
function topInset() {
  // Full-body view clears the legend; focused views retain the original framing.
  return document.body.classList.contains('has-heatmap') && !document.body.classList.contains('has-card') ? 142 : TOP_INSET;
}
const BOTTOM_INSET = 96;
const TAP_SLOP_TOUCH = 10;
const TAP_SLOP_MOUSE = 5;
const TAP_MAX_MS = 450;
const DOUBLE_MS = 320;
const DOUBLE_PX = 32;
const EVIDENCE = { A: 'หลักฐานดี', B: 'หลักฐานพอใช้', C: 'หลักฐานจำกัด / ความเห็นผู้เชี่ยวชาญ' };
let EXERCISE_DB = EXERCISE_DB_RAW;
let EX_BY_ID = new Map(EXERCISE_DB.map((e) => [e.id, e]));
const LIB_TO_FEDB = LIBRARY_IMAGE_IDS;
const FEDB_TO_LIB = new Map();
for (const [lib, fedb] of Object.entries(LIB_TO_FEDB)) {
  if (!FEDB_TO_LIB.has(fedb)) FEDB_TO_LIB.set(fedb, []);
  FEDB_TO_LIB.get(fedb).push(lib);
}

const state = {
  ready: false,
  map: null,
  appMap: null,
  sidecar: null,
  layerSnap: null,
  autoGhost: [],
  chemIds: [],
  data: null,
  boneByName: new Map(),
  normBone: null,
  sel: null, // { keys, unit, part, recId }
  strip: null,
  stripKey: null,
  exList: [],
  exId: null,
  side: 'front',
  loading: new Map(),
  stripLock: false,
};

let viewer = null;
let heatmap = null;
let heatSelection = null;
let stripScrollTimer = 0;
let swallowChipClick = false;

// ---------- boot ----------
function showError(text) {
  $('an-load').classList.add('is-done');
  $('an-error-text').textContent = text;
  $('an-error').hidden = false;
}

function setProgress(frac, label) {
  $('an-load-fill').style.transform = `scaleX(${Math.max(0.02, Math.min(1, frac)).toFixed(3)})`;
  if (label) $('an-load-text').textContent = label;
}

async function fetchJson(path) {
  const res = await fetch(dataUrl(path), { credentials: 'same-origin', cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

function bonesIndex(model) {
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  for (const b of model.list('bone')) {
    for (const n of [b.names?.latin, b.names?.english]) if (n) state.boneByName.set(norm(n), b);
  }
  state.normBone = norm;
}

function loadData() {
  return loadAnatomyData({ base: new URL('data/anatomy/', base).href, build: BUILD }).then((model) => {
    state.data = model;
    bonesIndex(model);
    return model;
  });
}

async function boot() {
  try {
    viewer = createViewer($('an-canvas'));
  } catch {
    showError('อุปกรณ์นี้เปิด WebGL ไม่ได้ จึงแสดงโมเดล 3 มิติไม่ได้');
    return;
  }
  viewer.setInsets(TOP_INSET, BOTTOM_INSET, { instant: true });
  try {
    const [map, appMap, sidecar, chem] = await Promise.all([
      fetchJson('data/anatomy/model-map.json'),
      fetchJson('data/anatomy/app-map.json'),
      fetchJson('data/anatomy/submuscles.json'),
      fetchJson('data/chem/manifest.json').catch(() => null),
    ]);
    state.map = map;
    state.appMap = appMap;
    state.sidecar = sidecar;
    EXERCISE_DB = anatomyExerciseDb(EXERCISE_DB_RAW, sidecar);
    EX_BY_ID = new Map(EXERCISE_DB.map((e) => [e.id, e]));
    state.chemIds = (chem?.entries || []).map((e) => (typeof e === 'string' ? e : e.id)).filter(Boolean);
    state.dataPromise = loadData().then(() => { if (state.sel) renderCard(); }).catch(() => {});

    const files = map.files;
    const total = (files.shell?.bytes || 1) + (files.skeleton?.bytes || 1);
    const got = { shell: 0, skeleton: 0 };
    const prog = (key) => (loaded) => {
      got[key] = loaded;
      const f = (got.shell + got.skeleton) / total;
      setProgress(f, `กำลังโหลดโมเดล ${Math.round(f * 100)}%`);
    };
    setProgress(0.02);
    await Promise.all([
      viewer.loadLayer('shell', modelUrl(files.shell), { bytes: files.shell.bytes, nodeMap: map.nodes, onProgress: prog('shell') }),
      viewer.loadLayer('skeleton', modelUrl(files.skeleton), { bytes: files.skeleton.bytes, kind: 'bone', onProgress: prog('skeleton') }),
    ]);
    await ensureLayer('deep');
    viewer.setLayerVisible('deep', false);
    applyRegionOverrides();
    applySurfaceConfig();
  } catch {
    showError('โหลดโมเดลไม่สำเร็จ ตรวจการเชื่อมต่อแล้วลองใหม่');
    return;
  }
  setProgress(1, 'พร้อม');
  viewer.preset('front');
  $('an-load').classList.add('is-done');
  bindUi();
  try {
    const { createHeatmap } = await import('./anatomy-heatmap.js?v=403');
    heatmap = createHeatmap({
      viewer,
      mapping: { map: state.map, appMap: state.appMap, sidecar: state.sidecar },
      getSelection: () => heatSelection,
      onLayout: syncCardLayout,
      onToggle: () => {
        viewer.setTopInset(topInset());
        if (!state.sel && !viewer.ui.region) viewer.preset(viewer.currentSide());
      },
    });
  } catch {
    $('an-heat-toggle').hidden = true;
  }
  await state.dataPromise;
  if (location.hash.length > 1) await applyHash();
  // The model is ready; remove any remaining loading indicator.
  $('an-load').classList.add('is-hidden');
  state.ready = true;
  setTimeout(() => $('an-hint').classList.add('is-gone'), 6000);
}

// ---------- layers ----------
function layerBtn(key) {
  return document.querySelector(`.an3-layer[data-layer="${key}"]`);
}

async function ensureLayer(key) {
  if (viewer.layers.has(key)) return true;
  if (state.loading.has(key)) return state.loading.get(key);
  const f = state.map.files[key];
  const btn = layerBtn(key);
  btn?.classList.add('is-loading');
  btn?.setAttribute('aria-busy', 'true');
  const p = viewer.loadLayer(key, modelUrl(f), { bytes: f.bytes, nodeMap: state.map.nodes, kind: key === 'skeleton' ? 'bone' : 'muscle' })
    .then(() => true)
    .catch(() => false)
    .finally(() => {
      btn?.classList.remove('is-loading');
      btn?.removeAttribute('aria-busy');
      state.loading.delete(key);
    });
  state.loading.set(key, p);
  return p;
}

function layerOn(key) {
  return layerBtn(key)?.getAttribute('aria-pressed') === 'true';
}

function applySurfaceConfig() {
  const ids = state.sidecar?.surfaceVisibleIds || [];
  viewer.setForceShow(ids);
  const hide = Object.entries(state.sidecar?.runtimeLayer || {}).filter(([, layer]) => layer === 'deep').map(([id]) => id);
  viewer.setHideWhenDeepOff(hide);
}

function applyRegionOverrides() {
  const over = state.sidecar?.regionOverrides || {};
  for (const u of viewer.units.values()) {
    if (u.id && over[u.id]) u.region = over[u.id];
  }
}

function snapLayers() {
  if (state.layerSnap) return;
  state.layerSnap = { shell: layerOn('shell'), deep: layerOn('deep'), skeleton: layerOn('skeleton') };
}

async function restoreLayers() {
  const snap = state.layerSnap;
  state.layerSnap = null;
  clearAutoGhost();
  if (!snap) return;
  await setLayer('shell', snap.shell);
  await setLayer('deep', snap.deep);
  await setLayer('skeleton', snap.skeleton);
  applySurfaceConfig();
}

function clearAutoGhost() {
  if (!state.autoGhost.length) return;
  for (const k of state.autoGhost) viewer.ui.ghost.delete(k);
  state.autoGhost = [];
  viewer.applyState();
}

function ghostCovers(ids, keepIds = []) {
  clearAutoGhost();
  const keep = new Set(keepIds || []);
  for (const id of ids || []) {
    if (keep.has(id)) continue;
    for (const u of viewer.units.values()) {
      if (u.id !== id) continue;
      if (viewer.ui.ghost.has(u.key)) continue;
      viewer.ui.ghost.add(u.key);
      state.autoGhost.push(u.key);
    }
  }
  if (state.autoGhost.length) viewer.applyState();
}

async function setLayer(key, on) {
  layerBtn(key)?.setAttribute('aria-pressed', on ? 'true' : 'false');
  if (on && !(await ensureLayer(key))) {
    layerBtn(key)?.setAttribute('aria-pressed', 'false');
    return;
  }
  if (viewer.layers.has(key)) viewer.setLayerVisible(key, layerOn(key));
  applySurfaceConfig();
  if (!state.strip && state.sel?.unit && state.sel.keys.every((k) => viewer.units.get(k)?.meshes.every((r) => r.hidden))) closeCard();
}

async function toggleLayer(key) {
  const on = !layerOn(key);
  if (key === 'deep' && on && layerOn('shell')) await setLayer('shell', false);
  if (key === 'shell' && !on && !layerOn('deep')) await setLayer('deep', true);
  await setLayer(key, on);
}

async function revealLayer(layer) {
  if (layer === 'deep') {
    if (layerOn('shell')) await setLayer('shell', false);
    if (!layerOn('deep')) await setLayer('deep', true);
  } else if (!layerOn(layer)) {
    await setLayer(layer, true);
  }
}

// ---------- selection ----------
function unitKeysFor(unit) {
  if (!unit.id) return [unit.key];
  return [...viewer.units.values()].filter((u) => u.id === unit.id).map((u) => u.key);
}

function unitForId(id) {
  const units = [...viewer.units.values()].filter((u) => u.id === id);
  return units.find((u) => u.side === 'l') || units[0] || null;
}

function recRegion(id) {
  if (!id) return null;
  if (id === 'musculus-serratus-anterior') return 'core';
  const rec = state.data?.get(id);
  if (rec?.region && state.sidecar?.regions?.[rec.region]) return rec.region;
  for (const [region, spec] of Object.entries(state.sidecar?.regions || {})) {
    if ((spec.items || []).some((it) => it.muscleId === id || (it.muscleIds || []).includes(id))) return region;
  }
  const node = Object.values(state.map?.nodes || {}).find((n) => n.id === id);
  return node?.region || rec?.region || null;
}

function keysForIds(ids) {
  const want = new Set(ids || []);
  return [...viewer.units.values()].filter((u) => want.has(u.id)).map((u) => u.key);
}

function selectUnit(unit, partNode, { keepStrip = false, item = null } = {}) {
  const part = item?.part || (partNode ? String(partNode).replace(/\.(l|r)$/, '') : null);
  const ids = item?.muscleIds?.length ? item.muscleIds : (unit?.id ? [unit.id] : []);
  const keys = ids.length ? keysForIds(ids) : (unit ? unitKeysFor(unit) : []);
  state.sel = { keys, unit, part, recId: unit?.id || item?.muscleId || null, fiber: item?.fiber || null, partMatch: item?.partMatch || null, stripKey: item?.key || state.stripKey };
  if (!keepStrip) state.strip = null;
  state.exId = null;
  viewer.select(keys, part, { partMatch: item?.partMatch || null, fiber: item?.fiber || null });
  if (unit.id) history.replaceState(null, '', `#${unit.id}`);
  else if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  renderCard();
}

function closeCard() {
  if (!state.sel && $('an-card').hidden) return;
  state.sel = null;
  state.strip = null;
  state.stripKey = null;
  state.exList = [];
  state.exId = null;
  viewer.select([]);
  $('an-card').hidden = true;
  heatSelection = null;
  heatmap?.renderBadge();
  $('an-strip').hidden = true;
  $('an-actions').hidden = true;
  document.body.classList.remove('has-card');
  syncCardLayout();
  viewer.setInsets(topInset(), BOTTOM_INSET);
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  restoreLayers().then(() => applySurfaceConfig());
}

function tappedMesh(sel) {
  if (!sel?.part || !sel.unit) return null;
  return sel.unit.meshes.find((r) => r.name.replace(/\.(l|r)$/, '') === sel.part) || null;
}

/** English model part name when the tapped mesh is a mapped head/part of a multi-part muscle. */
function partEnglish(sel) {
  const mesh = tappedMesh(sel);
  if (!mesh || sel.unit.meshes.length < 2) return sel?.part || null;
  return state.map.nodes[mesh.name]?.part ? mesh.en : sel.part;
}

function firstSentence(s) {
  const t = String(s || '').trim();
  const cut = t.search(/\s(?:ส่วนไหปลาร้า|ส่วน sternocostal|โดย|และยัง)/);
  if (cut > 40 && cut < 150) return t.slice(0, cut);
  return t.length > 150 ? `${t.slice(0, 148)}…` : t;
}

function list(items) {
  return `<ul class="an3-list">${items.join('')}</ul>`;
}

function textOf(v) {
  if (Array.isArray(v)) return v.map(textOf).filter(Boolean).join(' · ');
  if (v && typeof v === 'object') return v.text || v.note || v.summary || v.level || '';
  return v == null ? '' : String(v);
}

function regionName(id) {
  return state.appMap?.appRegions?.[id] || id;
}

function photoUrls(e) {
  return (e?.img || []).map((p) => EXERCISE_IMG_BASE + p);
}

function thumbSide(e) {
  const back = new Set(['lats', 'mid-back', 'lower-back', 'triceps', 'glutes', 'glute-med', 'hamstrings', 'calves', 'delt-rear']);
  return (e.p || []).some((r) => back.has(r)) ? 'back' : 'front';
}

function musclePaint(e) {
  return (id) => ((e.p || []).includes(id) ? { cls: 'xp-p' } : (e.s || []).includes(id) ? { cls: 'xp-s' } : {});
}

function photoHtml(e, { detail = false } = {}) {
  const urls = photoUrls(e);
  const name = exerciseLabel(e);
  if (!urls.length) {
    return `<span class="an3-ex-photo">${renderBodySvg(thumbSide(e), musclePaint(e), { label: name, mini: true })}</span>`;
  }
  if (detail) {
    const frames = urls.slice(0, 2).map((u, i) => `<img class="xp-frame xp-frame-${i}" src="${esc(u)}" alt="${esc(`${name} จังหวะที่ ${i + 1}`)}" decoding="async">`).join('');
    return `<div class="an3-detail-photo${urls.length > 1 ? ' is-anim' : ''}">${frames}</div>`;
  }
  return `<span class="an3-ex-photo"><img src="${esc(urls[0])}" alt="" loading="lazy" decoding="async"></span>`;
}

function exerciseRows(regions, item = null) {
  if (item) return exercisesForItem(item, EXERCISE_DB, state.sidecar, LIBRARY_IMAGE_IDS);
  const { primary, secondary } = exercisesFor(regions, EXERCISE_DB, LIBRARY_IMAGE_IDS);
  const seen = new Set();
  const rows = [];
  for (const e of [...primary, ...secondary]) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    rows.push(e);
    if (rows.length >= 20) break;
  }
  return rows;
}

function cuesFor(ex, rec) {
  const libs = new Set([ex.id, ...(FEDB_TO_LIB.get(ex.id) || [])]);
  const recs = [];
  if (rec) recs.push(rec);
  for (const it of state.strip?.items || []) {
    const r = it.muscleId && state.data?.get(it.muscleId);
    if (r && !recs.includes(r)) recs.push(r);
  }
  for (const r of recs) {
    for (const x of r.exercises || []) {
      if (!x.exerciseId || !libs.has(x.exerciseId)) continue;
      return [x.angleGrip, x.why].filter(Boolean).map((s) => {
        const t = String(s).trim();
        return t.length > 96 ? `${t.slice(0, 94)}…` : t;
      }).slice(0, 3);
    }
  }
  return [];
}

function cardsHtml(rows) {
  if (!rows.length) return '<p class="an3-note">ยังไม่มีท่าในแอปสำหรับส่วนนี้</p>';
  return `<div class="an3-exstrip" data-sec="exercises">${rows.map((e) => (
    `<button type="button" class="an3-excard" data-ex="${esc(e.id)}">${photoHtml(e)}<span class="an3-ex-name">${esc(exerciseLabel(e))}</span></button>`
  )).join('')}</div>`;
}

function detailHtml(ex, rec) {
  const i = Math.max(0, state.exList.findIndex((e) => e.id === ex.id));
  const eq = EQUIPMENT_TH[ex.eq] || '';
  const prim = (ex.p || []).map(regionName).filter(Boolean).join(' · ');
  const sec = (ex.s || []).map(regionName).filter(Boolean).join(' · ');
  const cues = cuesFor(ex, rec);
  let h = `<section class="an3-detail" id="an-detail" data-ex="${esc(ex.id)}">`;
  h += `<div class="an3-detail-nav"><button type="button" id="an-ex-prev" aria-label="ท่าก่อนหน้า">‹</button><span class="an3-detail-count">${i + 1} / ${state.exList.length}</span><button type="button" id="an-ex-next" aria-label="ท่าถัดไป">›</button></div>`;
  h += photoHtml(ex, { detail: true });
  h += `<h3 class="an3-detail-name">${esc(exerciseLabel(ex))}</h3>`;
  h += `<p class="an3-detail-meta">${[eq, prim ? `หลัก: ${prim}` : '', sec ? `ช่วย: ${sec}` : ''].filter(Boolean).join(' · ')}</p>`;
  if (cues.length) h += `<ul class="an3-cues">${cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`;
  h += `<a class="an3-loglink" href="${esc(exerciseLinkHref(ex.id))}">ไปบันทึกเซ็ต</a>`;
  h += '</section>';
  return h;
}

function chemSection(rec) {
  const links = chemLinksFor(rec, state.appMap, state.chemIds);
  if (!links.length) return '';
  return '<section class="an3-sec" data-sec="chem"><h3 class="an3-sec-title">สารในร่างกายที่เกี่ยวข้อง</h3><div class="an3-tags">'
    + links.map((c) => `<a class="an3-tag" href="${esc(c.href)}" data-chem="${esc(c.id)}" title="${esc(c.why)}">${esc(c.label)}</a>`).join('')
    + `</div>${links.some((c) => c.scope === 'skeletal') ? '<p class="an3-note">เกี่ยวกับกล้ามเนื้อโครงร่างทุกมัด ไม่ได้เจาะจงมัดนี้</p>' : ''}</section>`;
}

function detailsFor(rec, regions) {
  const d = state.data;
  const dl = (k, v) => (v ? `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>` : '');
  let h = '<details class="an3-more"><summary>รายละเอียดวิชาการ</summary>';
  if (rec) {
    const layer = rec.layer && d?.get(rec.layer) ? displayName(d.get(rec.layer)) : '';
    const aliases = (rec.names?.aliases || []).join(' · ');
    h += `<dl class="an3-dl">${dl('ละติน', rec.names?.latin)}${dl('อังกฤษ', rec.names?.english)}${dl('ชื่อไทย', rec.names?.thai)}${dl('ชื่ออื่น', aliases)}${dl('จุดเกาะต้น', rec.origin)}${dl('จุดเกาะปลาย', rec.insertion)}${dl('เส้นประสาท', rec.innervation)}${dl('หน้าที่', rec.function || rec.summary)}${dl('ชั้น', [layer, rec.layerNote].filter(Boolean).join(' — '))}</dl>`;
    const fn = rec ? firstSentence(rec.function || rec.summary) : '';
    if (fn && fn !== (rec.function || rec.summary)) h += `<p class="an3-note">${esc(fn)}</p>`;
    const parts = [...(rec.heads || []), ...(rec.members || [])];
    if (parts.length) {
      h += '<h3 class="an3-sec-title">หัว / ส่วน</h3>' + list(parts.map((p) => `<li><b>${esc(p.thai || p.english || p.latin)}</b>${p.latin ? ` <span class="an3-muted">${esc(p.latin)}</span>` : ''}${p.origin ? `<br>${esc(p.origin)}` : ''}${p.note ? `<br><span class="an3-muted">${esc(p.note)}</span>` : ''}</li>`));
    }
    if (rec.jointActions?.length) {
      h += '<h3 class="an3-sec-title">การทำงานที่ข้อต่อ</h3>' + list(rec.jointActions.map((j) => `<li>${esc(j.action)}${j.joint && d?.get(j.joint) ? ` <span class="an3-muted">${esc(displayName(d.get(j.joint)))}</span>` : ''}</li>`));
    }
    if (rec.exercises?.length) {
      h += '<h3 class="an3-sec-title">ท่าที่โหลดมัดนี้ (ตำรา)</h3>' + list(rec.exercises.map((x) => `<li><b>${esc(x.name)}</b>${x.evidence ? ` <span class="an3-ev" title="${esc(EVIDENCE[x.evidence] || '')}">${esc(x.evidence)}</span>` : ''}${x.angleGrip ? `<br>${esc(x.angleGrip)}` : ''}${x.why ? `<br><span class="an3-muted">${esc(x.why)}</span>` : ''}</li>`));
    }
    if (rec.mistakes) h += `<h3 class="an3-sec-title">ที่มักเข้าใจผิด</h3><p class="an3-note">${esc(textOf(rec.mistakes))}</p>`;
    if (rec.notes) h += `<p class="an3-note">${esc(textOf(rec.notes))}</p>`;
    const fiberNote = state.strip?.items?.find((it) => it.key === state.stripKey)?.note;
    if (fiberNote) h += `<p class="an3-note">${esc(fiberNote)}</p>`;
    if (rec.contested && rec.contestedNote) h += `<p class="an3-note"><b>ยังถกเถียง:</b> ${esc(rec.contestedNote)}</p>`;
    const ev = textOf(rec.evidence);
    if (ev) h += `<p class="an3-note">ระดับหลักฐาน: <span class="an3-ev">${esc(ev)}</span> ${esc(EVIDENCE[ev] || '')}</p>`;
    if (rec.sources?.length && d) {
      const cites = rec.sources.map((s) => d.get(s)).filter(Boolean).map((r) => shortCite(r));
      if (cites.length) h += `<p class="an3-note an3-muted">อ้างอิง: ${esc(cites.join(' · '))}</p>`;
    }
    h += chemSection(rec);
  } else {
    h += d ? '<p class="an3-note">ยังไม่มีข้อมูลรายมัดสำหรับโครงสร้างนี้ในตำราของแอป</p>' : '<p class="an3-note">กำลังโหลดข้อมูล…</p>';
  }
  if (regions.length) h += `<p class="an3-note">โซนกล้ามในแอป: ${esc(regions.map((r) => regionName(r)).join(' · '))}</p>`;
  h += '</details>';
  return h;
}

function boneRec(unit) {
  if (!state.normBone) return null;
  const m = unit.meshes[0];
  for (const t of [m?.la, m?.en, String(m?.en || '').replace(/^(left|right)\s+/i, '')]) {
    const r = state.boneByName.get(state.normBone(t));
    if (r) return r;
  }
  return null;
}

function paintStrip(strip, key) {
  const wrap = $('an-strip');
  const scroller = $('an-strip-scroller');
  if (!strip?.items?.length) {
    wrap.hidden = true;
    scroller.innerHTML = '';
    return;
  }
  wrap.hidden = false;
  scroller.innerHTML = strip.items.map((it) => (
    `<button type="button" class="an3-sub" role="tab" data-strip="${esc(it.key)}" aria-selected="${it.key === key ? 'true' : 'false'}">${esc(it.label)}</button>`
  )).join('');
  const on = scroller.querySelector(`[data-strip="${CSS.escape(key)}"]`);
  state.stripLock = true;
  on?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'auto' });
  requestAnimationFrame(() => { state.stripLock = false; });
}

function currentRegions(rec, sel) {
  const strip = state.strip;
  const item = strip?.items?.find((it) => it.key === state.stripKey);
  if (item?.regions?.length) return item.regions;
  return rec?.kind === 'muscle' ? appRegionsFor(state.appMap, rec.id, partEnglish(sel)) : [];
}

function renderCard({ rec: forced = null } = {}) {
  if (!state.sel && !state.strip) return;
  if (!state.sel) {
    state.sel = { keys: [], unit: null, part: null, recId: null, fiber: null, partMatch: null, stripKey: state.stripKey, overview: true };
  }
  const sel = state.sel;
  const card = $('an-card');
  const d = state.data;
  const unit = sel.unit;
  let rec = forced || (sel.recId && d ? d.get(sel.recId) : null);
  if (!rec && unit?.kind === 'bone') rec = boneRec(unit);
  const mesh = unit?.meshes[0];
  const english = rec?.names?.english || (mesh ? mesh.en.replace(/^(left|right)\s+/i, '') : '');
  const item = state.strip?.items?.find((it) => it.key === state.stripKey);
  const title = item?.overview ? (state.strip?.title || english || '') : (item && !item.overview ? item.label : (displayName(rec) || english || rec?.names?.latin || sel.recId || ''));
  $('an-card-name').textContent = title;
  const sub = $('an-card-sub');
  const thaiCue = rec?.names?.thai || state.strip?.thai || '';
  if (thaiCue && thaiCue !== title) {
    sub.hidden = false;
    sub.textContent = thaiCue;
  } else {
    sub.hidden = true;
    sub.textContent = '';
  }
  $('an-card-part').hidden = true;
  $('an-card-fn').hidden = true;
  $('an-card-fn').textContent = '';
  const actions = $('an-actions');
  actions.hidden = !unit;
  if (unit) {
    actions.querySelector('[data-act="ghost"]').setAttribute('aria-pressed', String(sel.keys.every((k) => viewer.ui.ghost.has(k))));
    actions.querySelector('[data-act="isolate"]').setAttribute('aria-pressed', String(sel.keys.every((k) => viewer.ui.isolate.has(k))));
  }
  const isMuscle = rec ? rec.kind === 'muscle' : unit?.kind === 'muscle' || !!state.strip;
  if ((isMuscle && sel.recId) || state.strip) {
    if (!state.strip && sel.recId) state.strip = stripFor(sel.recId, { map: state.map, appMap: state.appMap, data: d, sidecar: state.sidecar });
    if (!state.stripKey) state.stripKey = stripSelectionKey(state.strip, sel);
  } else {
    state.strip = null;
    state.stripKey = null;
  }
  paintStrip(state.strip, state.stripKey);
  const stripItem = state.strip?.items?.find((it) => it.key === state.stripKey);
  const regions = isMuscle ? currentRegions(rec, sel) : [];
  state.exList = isMuscle ? exerciseRows(regions, stripItem) : [];
  let body = '';
  if (state.exId && state.exList.some((e) => e.id === state.exId)) {
    body += detailHtml(EX_BY_ID.get(state.exId) || state.exList.find((e) => e.id === state.exId), rec);
  } else {
    state.exId = null;
    if (isMuscle) body += cardsHtml(state.exList);
  }
  body += detailsFor(rec, regions);
  $('an-card-body').innerHTML = body;
  const bone = unit?.kind === 'bone' || rec?.kind === 'bone';
  heatSelection = (isMuscle || bone) ? {
    sel, strip: state.strip, stripKey: state.stripKey, rec, bone,
  } : null;
  heatmap?.renderBadge();
  card.hidden = false;
  document.body.classList.add('has-card');
  syncCardLayout();
  keepSelectionVisible();
}

/** Dock the region chips to the card's actual height, clear of the left toolbar. */
function syncCardLayout() {
  const card = $('an-card');
  const bar = $('an-regions');
  const toolsEl = $('an-tools');
  const legend = $('an-heat-legend');
  toolsEl.style.removeProperty('top');
  toolsEl.classList.remove('is-compact');
  toolsEl.style.removeProperty('--an-tool-cols');
  legend?.classList.remove('is-side');
  legend?.style.removeProperty('left');
  card.style.removeProperty('max-height');
  if (card.hidden) {
    document.body.style.removeProperty('--an-card-h');
    bar.classList.remove('is-clear');
    bar.style.removeProperty('--an-chips-left');
    return;
  }
  let h = card.getBoundingClientRect().height;
  const cardBottomOffset = parseFloat(getComputedStyle(card).bottom) || 0;
  document.body.style.setProperty('--an-card-h', `${h}px`);
  let cardTop = innerHeight - cardBottomOffset - h;
  const barH = bar.offsetHeight || 44;
  let barBottom = cardTop - 8;
  let barTop = barBottom - barH;
  const rightOfTools = () => {
    let right = toolsEl.getBoundingClientRect().right;
    for (const el of toolsEl.querySelectorAll('button, .an3-face')) {
      if (el.closest('[hidden]')) continue;
      right = Math.max(right, el.getBoundingClientRect().right);
    }
    return right;
  };
  let tools = toolsEl.getBoundingClientRect();
  const legendOn = legend && !legend.hidden;
  if (barTop < tools.bottom + 6 && barBottom > tools.top - 6) {
    const headerBottom = document.querySelector('.an3-top').getBoundingClientRect().bottom + 6;
    let safeTop = headerBottom;
    if (legendOn) safeTop = Math.max(safeTop, legend.getBoundingClientRect().bottom + 6);

    // Use the space beside the heatmap toggle when the sheet needs more room.
    if (legendOn && tools.height > barTop - 6 - safeTop) {
      legend.classList.add('is-side');
      legend.style.setProperty('left', `${Math.ceil(rightOfTools() + 8)}px`);
      safeTop = headerBottom;
    }

    const wanted = barTop - 6 - tools.height;
    const nextTop = Math.max(safeTop, Math.min(tools.top, wanted));
    toolsEl.style.setProperty('top', `${nextTop}px`);
    tools = toolsEl.getBoundingClientRect();

    if (tools.bottom > cardTop - 6) {
      // A tall sheet needs a shorter toolbar. Keep the legend at the top.
      const count = [...toolsEl.querySelectorAll('button')].filter((b) => !b.closest('[hidden]')).length;
      let compactTop = headerBottom;
      if (legendOn) {
        legend.classList.remove('is-side');
        legend.style.removeProperty('left');
        compactTop = Math.max(compactTop, legend.getBoundingClientRect().bottom + 4);
      }
      // Allow a small reduction of the sheet to avoid spreading the toolbar too widely.
      const rows = Math.max(1, Math.floor((barTop - 6 - compactTop + 16) / 44));
      const cols = Math.min(count, Math.max(2, Math.ceil(count / rows)));
      toolsEl.classList.add('is-compact');
      toolsEl.style.setProperty('--an-tool-cols', String(cols));
      toolsEl.style.setProperty('top', `${compactTop}px`);
      tools = toolsEl.getBoundingClientRect();
      const deficit = tools.bottom + 6 - barTop;
      if (deficit > 0) {
        card.style.setProperty('max-height', `${Math.max(0, h - deficit)}px`);
        h = card.getBoundingClientRect().height;
        document.body.style.setProperty('--an-card-h', `${h}px`);
        cardTop = innerHeight - cardBottomOffset - h;
        barBottom = cardTop - 8;
        barTop = barBottom - barH;
      }
    }
  }
  const clear = barTop >= tools.bottom + 6 || barBottom <= tools.top - 6;
  bar.style.setProperty('--an-chips-left', `${Math.ceil(rightOfTools() + 6)}px`);
  bar.classList.toggle('is-clear', clear);
  bar.scrollLeft = 0;
}

function cardInset() {
  const card = $('an-card');
  if (card.hidden) return BOTTOM_INSET;
  // Keep the established framing; the chip bar is now docked directly above the sheet.
  return Math.min(card.offsetHeight + 16, innerHeight * 0.64);
}

/** Shift the model above the card only when the card would cover the selected muscle. */
function keepSelectionVisible() {
  if (!state.sel?.keys.length || !viewer) return;
  const pts = state.sel.keys.map((k) => viewer.unitCenter(k)).filter(Boolean);
  if (!pts.length) return;
  const c = [0, 1, 2].map((i) => pts.reduce((s, p) => s + p[i], 0) / pts.length);
  const p = viewer.projectPoint(c);
  if (p.behind || p.y > innerHeight - cardInset() - 12) viewer.setInsets(topInset(), cardInset());
}

/** Frame `keys` in the space left above the card. */
function focusSel(keys, normal = null, side = null) {
  viewer.setInsets(topInset(), cardInset());
  viewer.focusKeys(keys, normal, side ? { side } : {});
}

async function applyStripItem(item) {
  if (!item) return;
  if (item.overview) {
    viewer.select([]);
    await restoreLayers();
    state.stripKey = item.key;
    state.sel = { keys: [], unit: null, part: null, recId: null, fiber: null, partMatch: null, stripKey: item.key, overview: true };
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    const region = state.strip?.group;
    paintStrip(state.strip, state.stripKey);
    renderCard();
    if (region) {
      viewer.setTopInset(topInset());
      viewer.setRegion(region);
    }
    if (item.view === 'front' || item.view === 'back') setSide(item.view);
    applySurfaceConfig();
    return;
  }
  snapLayers();
  if (item.layer === 'deep') {
    await ensureLayer('deep');
    await setLayer('deep', true);
  }
  let unit = item.muscleId ? unitForId(item.muscleId) : state.sel?.unit;
  if (item.muscleId && !unit) {
    await revealLayer('deep');
    unit = unitForId(item.muscleId);
  }
  if (!unit && item.muscleIds?.[0]) unit = unitForId(item.muscleIds[0]);
  if (!unit && state.sel?.unit) unit = state.sel.unit;
  if (!unit) return;
  selectUnit(unit, item.part, { keepStrip: true, item });
  applySurfaceConfig();
  state.stripKey = item.key;
  paintStrip(state.strip, state.stripKey);
  const covers = state.sidecar?.covers?.[item.muscleId] || [];
  if (item.layer === 'deep' && covers.length) ghostCovers(covers, item.muscleIds || (item.muscleId ? [item.muscleId] : []));
  else clearAutoGhost();
  if (item.view === 'front' || item.view === 'back') setSide(item.view);
  if (state.sel?.keys?.length) focusSel(state.sel.keys, null, item.view || null);
  renderCard();
}

function openExercise(id) {
  if (!state.exList.some((e) => e.id === id)) return;
  state.exId = id;
  renderCard();
}

function stepExercise(dir) {
  if (!state.exList.length) return;
  const i = Math.max(0, state.exList.findIndex((e) => e.id === state.exId));
  const n = (i + dir + state.exList.length) % state.exList.length;
  state.exId = state.exList[n].id;
  renderCard();
}

function nearestStripKey() {
  const scroller = $('an-strip-scroller');
  const mid = scroller.scrollLeft + scroller.clientWidth / 2;
  let best = null;
  let dist = Infinity;
  for (const btn of scroller.querySelectorAll('.an3-sub')) {
    const c = btn.offsetLeft + btn.offsetWidth / 2;
    const d = Math.abs(c - mid);
    if (d < dist) { dist = d; best = btn.dataset.strip; }
  }
  return best;
}

// ---------- actions ----------
function syncShowAll() {
  const ui = viewer.ui;
  $('an-showall').hidden = !(ui.hidden.size || ui.ghost.size || ui.isolate.size);
}

function act(kind) {
  const sel = state.sel;
  if (!sel?.unit) return;
  const ui = viewer.ui;
  if (kind === 'hide') {
    for (const k of sel.keys) { ui.hidden.add(k); ui.ghost.delete(k); ui.isolate.delete(k); }
    closeCard();
    viewer.applyState();
  } else if (kind === 'ghost') {
    const on = !sel.keys.every((k) => ui.ghost.has(k));
    for (const k of sel.keys) {
      if (on) { ui.ghost.add(k); ui.isolate.delete(k); } else ui.ghost.delete(k);
    }
    viewer.applyState();
    renderCard();
  } else if (kind === 'isolate') {
    const on = !sel.keys.every((k) => ui.isolate.has(k));
    ui.isolate.clear();
    if (on) for (const k of sel.keys) { ui.isolate.add(k); ui.ghost.delete(k); ui.hidden.delete(k); }
    viewer.applyState();
    renderCard();
    if (on) focusSel(sel.keys);
  } else if (kind === 'focus') {
    focusSel(sel.keys);
  }
  syncShowAll();
}

function showAll() {
  const ui = viewer.ui;
  ui.hidden.clear();
  ui.ghost.clear();
  ui.isolate.clear();
  viewer.applyState();
  syncShowAll();
  if (state.sel) renderCard();
}

function markChip(region) {
  for (const b of document.querySelectorAll('.an3-chip')) b.setAttribute('aria-pressed', String(b.dataset.region === region));
}

async function setRegionChip(region) {
  markChip(region);
  if (!region) {
    closeCard();
    viewer.setRegion(null);
    viewer.preset(state.side);
    return;
  }
  viewer.setRegion(region);
  const strip = regionStrip(region, { map: state.map, appMap: state.appMap, data: state.data, sidecar: state.sidecar });
  if (!strip) return;
  state.strip = strip;
  state.stripKey = strip.items[0].key;
  await applyStripItem(strip.items[0]);
}

function setSide(side) {
  state.side = side;
  $('an-flip-label').textContent = side === 'front' ? 'หลัง' : 'หน้า';
  $('an-flip').setAttribute('aria-label', side === 'front' ? 'หมุนไปด้านหลัง' : 'หมุนไปด้านหน้า');
}

function resetAll() {
  closeCard();
  showAll();
  markChip('');
  viewer.ui.region = null;
  viewer.applyState();
  setSide('front');
  viewer.preset('front');
}

// ---------- hash deep link ----------
async function applyHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!id || state.sel?.recId === id) return;
  let units = [...viewer.units.values()].filter((u) => u.id === id);
  const inMap = Object.entries(state.map.nodes).filter(([, n]) => n.id === id);
  const shellNode = inMap.some(([, n]) => n.layer === 'shell');
  if (inMap.length && !shellNode) {
    await revealLayer('deep');
    units = [...viewer.units.values()].filter((u) => u.id === id);
  } else if (units.length && !units.some((u) => u.meshes.some((r) => !r.hidden))) {
    await revealLayer(units[0].meshes[0].layer);
  }
  if (units.length) {
    viewer.ui.region = null;
    markChip('');
    selectUnit(units.find((u) => u.side === 'l') || units[0], null);
    focusSel(state.sel.keys);
    return;
  }
  if (!state.data) {
    try { await (state.dataPromise || loadData()); } catch { return; }
  }
  const rec = state.data?.get(id);
  if (!rec || !rec.names) return;
  state.sel = { keys: [], unit: null, part: null, recId: id };
  viewer.select([]);
  renderCard({ rec });
}

// ---------- gestures ----------
/** When the input happened, not when the handler ran: a long frame must not turn a tap into a press. */
const evTime = (e) => (e.timeStamp > 0 ? e.timeStamp : performance.now());

function bindGestures(canvas) {
  const active = new Set();
  let g = null;
  let lastTap = null;
  canvas.addEventListener('pointerdown', (e) => {
    active.add(e.pointerId);
    if (active.size === 1) g = { id: e.pointerId, x: e.clientX, y: e.clientY, t: evTime(e), moved: 0, multi: false, touch: e.pointerType !== 'mouse' };
    else if (g) g.multi = true;
    $('an-hint').classList.add('is-gone');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (g && e.pointerId === g.id) g.moved = Math.max(g.moved, Math.hypot(e.clientX - g.x, e.clientY - g.y));
  });
  const end = (e, cancelled) => {
    active.delete(e.pointerId);
    if (!g) return;
    if (active.size > 0) { g.multi = true; return; }
    const t = g;
    g = null;
    const now = evTime(e);
    if (e.pointerId !== t.id || cancelled || t.multi || t.moved > (t.touch ? TAP_SLOP_TOUCH : TAP_SLOP_MOUSE) || now - t.t > TAP_MAX_MS) {
      lastTap = null;
      return;
    }
    onTap(e.clientX, e.clientY, now);
  };
  canvas.addEventListener('pointerup', (e) => {
    swallowChipClick = true;
    setTimeout(() => { swallowChipClick = false; }, 450);
    end(e, false);
  });
  canvas.addEventListener('pointercancel', (e) => end(e, true));

  function onTap(x, y, now) {
    const isDouble = !!lastTap && now - lastTap.t < DOUBLE_MS && Math.hypot(x - lastTap.x, y - lastTap.y) < DOUBLE_PX;
    // the first tap may have shifted the model (card inset), so a double tap acts on what the first tap hit
    const hit = isDouble ? lastTap.hit : viewer.pickAt(x, y);
    lastTap = isDouble ? null : { t: now, x, y, hit };
    if (hit) {
      const u = hit.rec.unit;
      const part = hit.rec.name.replace(/\.(l|r)$/, '');
      if (!(state.sel?.keys.includes(u.key) && state.sel.part === part)) {
        const region = u.region || recRegion(u.id);
        if (region) {
          markChip(region);
          viewer.ui.region = region;
          viewer.applyState();
          state.strip = regionStrip(region, { map: state.map, appMap: state.appMap, data: state.data, sidecar: state.sidecar });
        }
        selectUnit(u, hit.rec.name, { keepStrip: !!state.strip });
        applySurfaceConfig();
        if (state.strip) {
          state.stripKey = stripSelectionKey(state.strip, state.sel);
          paintStrip(state.strip, state.stripKey);
          renderCard();
        }
      }
      if (isDouble) focusSel([u.key], hit.normal);
    } else {
      closeCard();
      if (isDouble) {
        markChip('');
        viewer.setRegion(null);
        viewer.preset(state.side);
      }
    }
  }
}

function bindCard() {
  const card = $('an-card');
  if (typeof ResizeObserver !== 'undefined') {
    let layoutFrame = 0;
    const observer = new ResizeObserver(() => {
      if (layoutFrame) return;
      layoutFrame = requestAnimationFrame(() => {
        layoutFrame = 0;
        syncCardLayout();
      });
    });
    observer.observe(card);
    observer.observe($('an-tools'));
  }
  addEventListener('resize', syncCardLayout);
  card.addEventListener('click', (e) => {
    const sub = e.target.closest('.an3-sub');
    if (sub) {
      const item = state.strip?.items.find((it) => it.key === sub.dataset.strip);
      applyStripItem(item);
      return;
    }
    const cardBtn = e.target.closest('.an3-excard');
    if (cardBtn) {
      openExercise(cardBtn.dataset.ex);
      return;
    }
    if (e.target.closest('#an-ex-prev')) { stepExercise(-1); return; }
    if (e.target.closest('#an-ex-next')) { stepExercise(1); return; }
  });
  const scroller = $('an-strip-scroller');
  let stripUser = false;
  const settle = () => {
    if (state.stripLock || !state.strip || !stripUser) return;
    const key = nearestStripKey();
    if (!key || key === state.stripKey) return;
    const item = state.strip.items.find((it) => it.key === key);
    applyStripItem(item);
  };
  scroller.addEventListener('pointerdown', () => { stripUser = true; });
  scroller.addEventListener('scroll', () => {
    clearTimeout(stripScrollTimer);
    stripScrollTimer = setTimeout(settle, 90);
  }, { passive: true });
  scroller.addEventListener('scrollend', () => { settle(); stripUser = false; });

  let swipe = null;
  card.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#an-detail')) return;
    swipe = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  card.addEventListener('pointerup', (e) => {
    if (!swipe || e.pointerId !== swipe.id) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
    stepExercise(dx < 0 ? 1 : -1);
  });
}

// ---------- wiring ----------
function bindUi() {
  bindGestures($('an-canvas'));
  bindCard();
  $('an-card-close').addEventListener('click', closeCard);
  $('an-tools').addEventListener('click', (e) => {
    const b = e.target.closest('.an3-act');
    if (b) act(b.dataset.act);
  });
  $('an-showall').addEventListener('click', showAll);
  for (const b of document.querySelectorAll('.an3-layer')) b.addEventListener('click', () => toggleLayer(b.dataset.layer));
  document.addEventListener('pointerdown', (e) => {
    if (e.target.closest?.('.an3-chip')) swallowChipClick = false;
  }, true);
  document.addEventListener('click', (e) => {
    if (!swallowChipClick) return;
    if (e.target.closest?.('.an3-chip')) {
      e.preventDefault();
      e.stopPropagation();
    }
    swallowChipClick = false;
  }, true);
  for (const b of document.querySelectorAll('.an3-chip')) b.addEventListener('click', () => { setRegionChip(b.dataset.region); });
  $('an-flip').addEventListener('click', () => {
    const next = viewer.currentSide() === 'front' ? 'back' : 'front';
    setSide(next);
    if (viewer.ui.region) { markChip(''); viewer.ui.region = null; viewer.applyState(); }
    viewer.preset(next);
  });
  $('an-reset').addEventListener('click', resetAll);
  const dlg = $('an-credits');
  $('an-info').addEventListener('click', () => (dlg.showModal ? dlg.showModal() : dlg.setAttribute('open', '')));
  $('an-credits-close').addEventListener('click', () => (dlg.close ? dlg.close() : dlg.removeAttribute('open')));
  addEventListener('hashchange', applyHash);
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !dlg.open) {
      if (state.exId) { state.exId = null; renderCard(); return; }
      closeCard();
    }
    if (state.exId && e.key === 'ArrowRight') stepExercise(1);
    if (state.exId && e.key === 'ArrowLeft') stepExercise(-1);
  });
  viewer.controls.addEventListener('end', () => setSide(viewer.currentSide()));
}

$('an-retry').addEventListener('click', () => location.reload());
addEventListener('pagehide', (e) => {
  if (!e.persisted && viewer) { viewer.dispose(); viewer = null; }
});
addEventListener('pageshow', (e) => {
  if (e.persisted && !viewer) location.reload();
});

const debug = Object.freeze({
  ready: () => state.ready,
  build: BUILD,
  camera: () => (viewer ? viewer.cameraState() : null),
  selected: () => (state.sel ? { id: state.sel.recId, keys: [...state.sel.keys], part: state.sel.part, fiber: state.sel.fiber, name: $('an-card-name').textContent, strip: state.stripKey, exercise: state.exId } : null),
  highlight: () => (viewer ? viewer.highlightInfo() : null),
  strip: () => (state.strip ? { group: state.strip.group, key: state.stripKey, labels: state.strip.items.map((it) => it.label) } : null),
  side: () => (viewer ? viewer.currentSide() : null),
  screenPoint: (id, side = 'l') => (viewer ? viewer.screenPointOf(id.includes(':') ? id : `${id}:${side}`) : null),
  pick: (x, y) => {
    const h = viewer?.pickAt(x, y);
    return h ? { key: h.rec.unit.key, id: h.rec.unit.id, node: h.rec.name, dist: h.dist } : null;
  },
  center: (id, side = 'l') => (viewer ? viewer.unitCenter(id.includes(':') ? id : `${id}:${side}`) : null),
  pixels: () => (viewer ? viewer.samplePixels() : null),
  layers: () => (viewer ? [...viewer.layers.values()].map((L) => ({ key: L.key, visible: L.visible, tris: L.tris })) : []),
  ui: () => (viewer ? { hidden: [...viewer.ui.hidden], ghost: [...viewer.ui.ghost], isolate: [...viewer.ui.isolate], region: viewer.ui.region } : null),
  heatmap: () => (viewer ? { ...(heatmap?.info() || { active: false, meshes: [] }), render: viewer.heatmapInfo() } : null),
  renderHash: () => (viewer ? viewer.renderHash() : null),
  pixelAt: (x, y) => (viewer ? viewer.pixelAt(x, y) : null),
  stats: () => (viewer ? viewer.stats() : null),
  resetPerf: () => viewer?.resetPerf(),
  busy: () => !!viewer && (viewer.isTweening() || state.loading.size > 0),
});
Object.defineProperty(window, '__anatomyDebug', { value: debug, writable: false, configurable: false });
Object.defineProperty(window, '__an3', { value: debug, writable: false, configurable: false });

boot();
