/**
 * anatomy.html — 3D muscle viewer UI: loading, tap / double-tap, info card, layers, regions, #hash deep links.
 * Read-only: same-origin fetches only, no storage, no Firebase.
 */
import { createViewer } from './anatomy-viewer.js?v=396';
import { loadAnatomyData, displayName, shortCite } from './anatomy-data.js?v=396';
import { appRegionsFor, exercisesFor, exerciseLabel, chemLinksFor } from './anatomy-links.js?v=396';
import { EXERCISE_DB, LIBRARY_IMAGE_IDS } from './exercise-db.js?v=396';
import { exerciseLinkHref } from './exercise-link.js?v=396';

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
const BOTTOM_INSET = 96;
const TAP_SLOP_TOUCH = 10;
const TAP_SLOP_MOUSE = 5;
const TAP_MAX_MS = 450;
const DOUBLE_MS = 320;
const DOUBLE_PX = 32;
const EVIDENCE = { A: 'หลักฐานดี', B: 'หลักฐานพอใช้', C: 'หลักฐานจำกัด / ความเห็นผู้เชี่ยวชาญ' };

const state = {
  ready: false,
  map: null,
  appMap: null,
  chemIds: [],
  data: null,
  boneByName: new Map(),
  normBone: null,
  sel: null, // { keys, unit, part, recId }
  side: 'front',
  loading: new Map(),
};

let viewer = null;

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
    const [map, appMap, chem] = await Promise.all([
      fetchJson('data/anatomy/model-map.json'),
      fetchJson('data/anatomy/app-map.json'),
      fetchJson('data/chem/manifest.json').catch(() => null),
    ]);
    state.map = map;
    state.appMap = appMap;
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
  } catch {
    showError('โหลดโมเดลไม่สำเร็จ ตรวจการเชื่อมต่อแล้วลองใหม่');
    return;
  }
  setProgress(1, 'พร้อม');
  viewer.preset('front');
  $('an-load').classList.add('is-done');
  bindUi();
  await state.dataPromise;
  if (location.hash.length > 1) await applyHash();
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

async function setLayer(key, on) {
  layerBtn(key)?.setAttribute('aria-pressed', on ? 'true' : 'false');
  if (on && !(await ensureLayer(key))) {
    layerBtn(key)?.setAttribute('aria-pressed', 'false');
    return;
  }
  if (viewer.layers.has(key)) viewer.setLayerVisible(key, layerOn(key));
  if (state.sel?.unit && state.sel.keys.every((k) => viewer.units.get(k)?.meshes.every((r) => r.hidden))) closeCard();
}

async function toggleLayer(key) {
  const on = !layerOn(key);
  if (key === 'deep' && on && layerOn('shell')) await setLayer('shell', false);
  if (key === 'shell' && !on && !layerOn('deep')) await setLayer('deep', true);
  await setLayer(key, on);
}

// ---------- selection ----------
function unitKeysFor(unit) {
  if (!unit.id) return [unit.key];
  return [...viewer.units.values()].filter((u) => u.id === unit.id).map((u) => u.key);
}

function selectUnit(unit, partNode) {
  const part = partNode ? partNode.replace(/\.(l|r)$/, '') : null;
  const keys = unitKeysFor(unit);
  state.sel = { keys, unit, part, recId: unit.id || null };
  viewer.select(keys, part);
  if (unit.id) history.replaceState(null, '', `#${unit.id}`);
  else if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  renderCard();
}

function closeCard() {
  if (!state.sel && $('an-card').hidden) return;
  state.sel = null;
  viewer.select([]);
  $('an-card').hidden = true;
  document.body.classList.remove('has-card');
  viewer.setInsets(TOP_INSET, BOTTOM_INSET);
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

function tappedMesh(sel) {
  if (!sel?.part || !sel.unit) return null;
  return sel.unit.meshes.find((r) => r.name.replace(/\.(l|r)$/, '') === sel.part) || null;
}

/** English model part name when the tapped mesh is a mapped head/part of a multi-part muscle. */
function partEnglish(sel) {
  const mesh = tappedMesh(sel);
  if (!mesh || sel.unit.meshes.length < 2) return null;
  return state.map.nodes[mesh.name]?.part ? mesh.en : null;
}

function partLabel(sel) {
  const en = partEnglish(sel);
  return en ? en.replace(/\s+of\s+.*$/i, '').replace(/\s+muscle$/i, '') : '';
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

function exerciseSection(regions) {
  const { primary, secondary } = exercisesFor(regions, EXERCISE_DB, LIBRARY_IMAGE_IDS);
  if (!primary.length && !secondary.length) return { head: '', all: '' };
  const chip = (e, cls) => `<a class="an3-tag an3-ex${cls}" href="${esc(exerciseLinkHref(e.id))}" data-ex="${esc(e.id)}">${esc(exerciseLabel(e))}</a>`;
  let head = '<section class="an3-sec" data-sec="exercises"><h3 class="an3-sec-title">ท่าฝึกในแอป</h3><div class="an3-tags">';
  head += primary.slice(0, 4).map((e) => chip(e, '')).join('');
  head += secondary.slice(0, primary.length ? 2 : 4).map((e) => chip(e, ' an3-tag-2')).join('');
  head += '</div></section>';
  const allList = (rows) => list(rows.map((e) => `<li data-ex="${esc(e.id)}"><a class="an3-exlink" href="${esc(exerciseLinkHref(e.id))}">${esc(exerciseLabel(e))}${e.th && e.en ? ` <span class="an3-muted">${esc(e.en)}</span>` : ''}</a></li>`));
  let all = `<details class="an3-all"><summary>ดูท่าทั้งหมด (${primary.length + secondary.length})</summary>`;
  if (primary.length) all += `<p class="an3-note">เน้นมัดนี้ (${primary.length})</p>${allList(primary)}`;
  if (secondary.length) all += `<p class="an3-note">มัดนี้ช่วย (${secondary.length})</p>${allList(secondary)}`;
  all += '</details>';
  return { head, all };
}

function chemSection(rec) {
  const links = chemLinksFor(rec, state.appMap, state.chemIds);
  if (!links.length) return '';
  return '<section class="an3-sec" data-sec="chem"><h3 class="an3-sec-title">สารในร่างกายที่เกี่ยวข้อง</h3><div class="an3-tags">'
    + links.map((c) => `<a class="an3-tag" href="${esc(c.href)}" data-chem="${esc(c.id)}" title="${esc(c.why)}">${esc(c.label)}</a>`).join('')
    + `</div>${links.some((c) => c.scope === 'skeletal') ? '<p class="an3-note">เกี่ยวกับกล้ามเนื้อโครงร่างทุกมัด ไม่ได้เจาะจงมัดนี้</p>' : ''}</section>`;
}

function detailsFor(rec, regions, allExercises) {
  const d = state.data;
  const dl = (k, v) => (v ? `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>` : '');
  let h = '<details class="an3-more"><summary>เพิ่มเติม</summary>';
  if (rec) {
    const layer = rec.layer && d?.get(rec.layer) ? displayName(d.get(rec.layer)) : '';
    h += `<dl class="an3-dl">${dl('ละติน', rec.names?.latin)}${dl('จุดเกาะต้น', rec.origin)}${dl('จุดเกาะปลาย', rec.insertion)}${dl('เส้นประสาท', rec.innervation)}${dl('หน้าที่', rec.function || rec.summary)}${dl('ชั้น', [layer, rec.layerNote].filter(Boolean).join(' — '))}</dl>`;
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
    if (rec.contested && rec.contestedNote) h += `<p class="an3-note"><b>ยังถกเถียง:</b> ${esc(rec.contestedNote)}</p>`;
    const ev = textOf(rec.evidence);
    if (ev) h += `<p class="an3-note">ระดับหลักฐาน: <span class="an3-ev">${esc(ev)}</span> ${esc(EVIDENCE[ev] || '')}</p>`;
    if (rec.sources?.length && d) {
      const cites = rec.sources.map((s) => d.get(s)).filter(Boolean).map((r) => shortCite(r));
      if (cites.length) h += `<p class="an3-note an3-muted">อ้างอิง: ${esc(cites.join(' · '))}</p>`;
    }
  } else {
    h += d ? '<p class="an3-note">ยังไม่มีข้อมูลรายมัดสำหรับโครงสร้างนี้ในตำราของแอป</p>' : '<p class="an3-note">กำลังโหลดข้อมูล…</p>';
  }
  if (regions.length) h += `<p class="an3-note">โซนกล้ามในแอป: ${esc(regions.map((r) => state.appMap.appRegions[r] || r).join(' · '))}</p>`;
  h += allExercises;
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

function renderCard({ rec: forced = null } = {}) {
  const sel = state.sel;
  if (!sel) return;
  const card = $('an-card');
  const d = state.data;
  const unit = sel.unit;
  let rec = forced || (sel.recId && d ? d.get(sel.recId) : null);
  if (!rec && unit?.kind === 'bone') rec = boneRec(unit);
  const mesh = unit?.meshes[0];
  const english = rec?.names?.english || (mesh ? mesh.en.replace(/^(left|right)\s+/i, '') : '');
  const thai = rec?.names?.thai || null;
  $('an-card-name').textContent = thai || english || sel.recId || '';
  const side = unit?.side === 'l' ? 'ซ้าย' : unit?.side === 'r' ? 'ขวา' : '';
  const where = sel.keys.length > 1 ? 'ทั้งสองข้าง' : side;
  const latin = rec ? '' : (mesh ? mesh.la : '');
  $('an-card-sub').textContent = [thai ? english : '', latin && latin !== english ? latin : '', where].filter(Boolean).join(' · ');
  const pl = partLabel(sel);
  $('an-card-part').hidden = !pl;
  $('an-card-part').textContent = pl ? `ส่วนที่แตะ: ${pl}` : '';
  const fn = rec ? firstSentence(rec.function || rec.summary) : unit?.kind === 'bone' ? 'กระดูก' : d ? 'ยังไม่มีข้อมูลรายมัดในแอป' : '';
  $('an-card-fn').textContent = fn;
  const actions = card.querySelector('.an3-actions');
  actions.hidden = !unit;
  if (unit) {
    actions.querySelector('[data-act="ghost"]').setAttribute('aria-pressed', String(sel.keys.every((k) => viewer.ui.ghost.has(k))));
    actions.querySelector('[data-act="isolate"]').setAttribute('aria-pressed', String(sel.keys.every((k) => viewer.ui.isolate.has(k))));
  }
  const isMuscle = rec ? rec.kind === 'muscle' : unit?.kind === 'muscle';
  const regions = rec?.kind === 'muscle' ? appRegionsFor(state.appMap, rec.id, partEnglish(sel)) : [];
  const ex = exerciseSection(regions);
  let body = ex.head;
  if (isMuscle) body += chemSection(rec);
  body += detailsFor(rec, regions, ex.all);
  $('an-card-body').innerHTML = body;
  card.hidden = false;
  document.body.classList.add('has-card');
  keepSelectionVisible();
}

function cardInset() {
  const card = $('an-card');
  return card.hidden ? BOTTOM_INSET : Math.min(card.offsetHeight + 16, innerHeight * 0.6);
}

/** Shift the model above the card only when the card would cover the selected muscle. */
function keepSelectionVisible() {
  if (!state.sel?.keys.length || !viewer) return;
  const pts = state.sel.keys.map((k) => viewer.unitCenter(k)).filter(Boolean);
  if (!pts.length) return;
  const c = [0, 1, 2].map((i) => pts.reduce((s, p) => s + p[i], 0) / pts.length);
  const p = viewer.projectPoint(c);
  if (p.behind || p.y > innerHeight - cardInset() - 12) viewer.setInsets(TOP_INSET, cardInset());
}

/** Frame `keys` in the space left above the card. */
function focusSel(keys, normal = null) {
  viewer.setInsets(TOP_INSET, cardInset());
  viewer.focusKeys(keys, normal);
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

function setRegionChip(region) {
  markChip(region);
  if (region) viewer.setRegion(region);
  else { viewer.setRegion(null); viewer.preset(state.side); }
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
async function revealLayer(layer) {
  if (layer === 'deep') {
    if (layerOn('shell')) await setLayer('shell', false);
    if (!layerOn('deep')) await setLayer('deep', true);
  } else if (!layerOn(layer)) {
    await setLayer(layer, true);
  }
}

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
  canvas.addEventListener('pointerup', (e) => end(e, false));
  canvas.addEventListener('pointercancel', (e) => end(e, true));

  function onTap(x, y, now) {
    const isDouble = !!lastTap && now - lastTap.t < DOUBLE_MS && Math.hypot(x - lastTap.x, y - lastTap.y) < DOUBLE_PX;
    // the first tap may have shifted the model (card inset), so a double tap acts on what the first tap hit
    const hit = isDouble ? lastTap.hit : viewer.pickAt(x, y);
    lastTap = isDouble ? null : { t: now, x, y, hit };
    if (hit) {
      const u = hit.rec.unit;
      const part = hit.rec.name.replace(/\.(l|r)$/, '');
      if (!(state.sel?.keys.includes(u.key) && state.sel.part === part)) selectUnit(u, hit.rec.name);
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

// ---------- wiring ----------
function bindUi() {
  bindGestures($('an-canvas'));
  $('an-card-close').addEventListener('click', closeCard);
  $('an-card').addEventListener('click', (e) => {
    const b = e.target.closest('.an3-act');
    if (b) act(b.dataset.act);
  });
  $('an-showall').addEventListener('click', showAll);
  for (const b of document.querySelectorAll('.an3-layer')) b.addEventListener('click', () => toggleLayer(b.dataset.layer));
  for (const b of document.querySelectorAll('.an3-chip')) b.addEventListener('click', () => setRegionChip(b.dataset.region));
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
    if (e.key === 'Escape' && !dlg.open) closeCard();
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
  selected: () => (state.sel ? { id: state.sel.recId, keys: [...state.sel.keys], part: state.sel.part, name: $('an-card-name').textContent } : null),
  screenPoint: (id, side = 'l') => (viewer ? viewer.screenPointOf(id.includes(':') ? id : `${id}:${side}`) : null),
  pick: (x, y) => {
    const h = viewer?.pickAt(x, y);
    return h ? { key: h.rec.unit.key, id: h.rec.unit.id, node: h.rec.name, dist: h.dist } : null;
  },
  center: (id, side = 'l') => (viewer ? viewer.unitCenter(id.includes(':') ? id : `${id}:${side}`) : null),
  pixels: () => (viewer ? viewer.samplePixels() : null),
  layers: () => (viewer ? [...viewer.layers.values()].map((L) => ({ key: L.key, visible: L.visible, tris: L.tris })) : []),
  ui: () => (viewer ? { hidden: [...viewer.ui.hidden], ghost: [...viewer.ui.ghost], isolate: [...viewer.ui.isolate], region: viewer.ui.region } : null),
  stats: () => (viewer ? viewer.stats() : null),
  resetPerf: () => viewer?.resetPerf(),
  busy: () => !!viewer && (viewer.isTweening() || state.loading.size > 0),
});
Object.defineProperty(window, '__anatomyDebug', { value: debug, writable: false, configurable: false });

boot();
