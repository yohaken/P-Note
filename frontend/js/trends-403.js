/** Build 403 — read-only nutrition, body and progressive-overload trends. UI state is memory-only. */
import { resolveNutritionGoals, normalizeGoalMode, toDateKey } from './calorie.js?v=403';
import { parseMealCell } from './body-stats.js?v=403';
import { parseSetSpec, defaultMuscleNodes, legacyMuscleNodes, regionOfLeaf } from './muscle-tree.js?v=403';
import { libraryExerciseByName, regionById } from './muscle-map.js?v=403';
import { bodyMeasureInfo } from './measure-time.js?v=403';

export const TREND_RANGES = [14, 30, 90];
export const FALLBACK_PROTEIN = 165;

const DAY_MS = 86400000;
const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const text = (v) => (typeof v === 'string' ? v : '');

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function positive(v) {
  const n = num(v);
  return n != null && n > 0 ? n : null;
}

function round(n, digits = 1) {
  const f = 10 ** digits;
  return Math.round((n + Number.EPSILON) * f) / f;
}

function fmt(n, digits = 1) {
  if (n == null || !Number.isFinite(n)) return '—';
  return round(n, digits).toLocaleString('en-US', { maximumFractionDigits: digits });
}

function signed(n, digits = 1) {
  if (n == null || !Number.isFinite(n)) return '—';
  const r = round(n, digits);
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${fmt(Math.abs(r), digits)}`;
}

function axisNum(n) {
  if (Math.abs(n) >= 10000) return `${fmt(n / 1000, 0)}k`;
  if (Math.abs(n) >= 1000) return `${fmt(n / 1000, 1)}k`;
  return fmt(n, 1);
}

function validDate(d) {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = Date.parse(`${d}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === d;
}

function shift(d, n) {
  return new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

function diff(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

function shortDate(d) {
  return `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;
}

const WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
function fullDate(d) {
  const wd = WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()];
  return `${wd} ${shortDate(d)}/${d.slice(0, 4)}`;
}

export function trendWindow(days = 30, today = toDateKey()) {
  const n = TREND_RANGES.includes(Number(days)) ? Number(days) : 30;
  const end = validDate(today) ? today : toDateKey();
  const start = shift(end, -(n - 1));
  return { days: n, start, end, prevStart: shift(start, -n), prevEnd: shift(start, -1) };
}

const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

function readDays(calorie) {
  const out = new Map();
  const days = Array.isArray(calorie?.days) ? calorie.days : [];
  for (const d of days) {
    if (!isObj(d) || !validDate(d.date) || d.deleted || d.deletedAt) continue;
    const prev = out.get(d.date);
    if (!prev || text(d.updatedAt) >= text(prev.updatedAt)) out.set(d.date, d);
  }
  return out;
}

function readMeals(day) {
  if (!day || !Array.isArray(day.meals)) return null;
  let found = false;
  let cal = 0;
  let prot = 0;
  for (const cell of day.meals) {
    if (typeof cell !== 'string' && typeof cell !== 'number') continue;
    const s = String(cell).trim();
    if (!s || !/\d/.test(s)) continue;
    const m = parseMealCell(s);
    if (m.empty || !Number.isFinite(m.cal) || !Number.isFinite(m.prot) || m.cal < 0 || m.prot < 0) continue;
    found = true;
    cal += m.cal;
    prot += m.prot;
  }
  return found ? { cal: round(cal, 0), prot: round(prot, 1) } : null;
}

/** Current protein target, using the same resolver as the calorie sheet. */
export function resolveTrendProteinTarget(calorie, today = toDateKey()) {
  const src = isObj(calorie) ? calorie : {};
  const end = validDate(today) ? today : toDateKey();
  const mode = normalizeGoalMode(typeof src.goalMode === 'string' ? src.goalMode : '');
  let target = null;
  let kcal = null;
  try {
    const days = [...readDays(src).values()]
      .filter((d) => d.date <= end)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((d) => ({
        date: d.date,
        weight: positive(d.weight),
        bodyFat: positive(d.bodyFat),
      }));
    const sheet = { ...src, goalMode: mode, days };
    const day = days.find((d) => d.date === end) || { date: end, weight: null, bodyFat: null };
    const goals = resolveNutritionGoals(sheet, day);
    target = positive(goals.goalProtG);
    if (mode === 'fixed') {
      const fixed = positive(src.fixedProtG);
      target = fixed != null && fixed >= 1 && fixed <= 400 ? positive(goals.goalProtG) : null;
    }
    kcal = positive(goals.goalKcal);
  } catch {
    target = null;
  }
  return {
    target: target ?? FALLBACK_PROTEIN,
    fallback: target == null,
    mode,
    kcal,
  };
}

export function computeNutritionTrends(calorie, days = 30, today = toDateKey()) {
  const win = trendWindow(days, today);
  const byDate = readDays(isObj(calorie) ? calorie : {});
  const goal = resolveTrendProteinTarget(calorie, win.end);
  const series = [];
  for (let i = 0; i < win.days; i += 1) {
    const date = shift(win.start, i);
    const day = byDate.get(date) || null;
    const meals = readMeals(day);
    const weight = day ? positive(day.weight) : null;
    let carried = false;
    if (weight != null) {
      try { carried = bodyMeasureInfo({ ...day, weight }, 'weight').kind === 'carried'; } catch { /* ignore */ }
    }
    series.push({
      date,
      cal: meals ? meals.cal : null,
      prot: meals ? meals.prot : null,
      weight,
      carried,
    });
  }
  const logged = series.filter((d) => d.prot != null);
  const weights = series.filter((d) => d.weight != null);
  const hits = logged.filter((d) => d.prot + 1e-9 >= goal.target * 0.9).length;
  const first = weights[0] || null;
  const last = weights[weights.length - 1] || null;
  return {
    ...win,
    ...goal,
    series,
    logged: logged.length,
    hits,
    hitPct: logged.length ? (hits / logged.length) * 100 : null,
    avgProt: mean(logged.map((d) => d.prot)),
    avgCal: mean(logged.map((d) => d.cal)),
    weightCount: weights.length,
    weightFirst: first,
    weightLast: last,
    weightDelta: weights.length >= 2 ? round(last.weight - first.weight, 2) : null,
  };
}

export function summarizeTrendSession(parts) {
  const list = [];
  for (const s of Array.isArray(parts) ? parts : []) {
    if (!isObj(s)) continue;
    const count = Number.isFinite(Number(s.count)) && Number(s.count) >= 1 ? Math.floor(Number(s.count)) : 1;
    const reps = positive(s.reps) || 0;
    const sec = positive(s.sec) || 0;
    if (!reps && !sec) continue;
    const kg = !sec && !s.bw ? positive(s.kg) : null;
    list.push({ count, reps: sec ? 0 : reps, kg, sec: sec || null });
  }
  if (!list.length) return null;
  const out = {
    parts: list,
    totalSets: 0,
    volume: 0,
    totalReps: 0,
    maxReps: 0,
    maxSec: 0,
    totalSec: 0,
    maxWeight: null,
    e1rm: null,
    best: null,
    summary: '',
  };
  for (const s of list) {
    out.totalSets += s.count;
    if (s.sec) {
      out.maxSec = Math.max(out.maxSec, s.sec);
      out.totalSec += s.sec * s.count;
      continue;
    }
    out.totalReps += s.reps * s.count;
    out.maxReps = Math.max(out.maxReps, s.reps);
    if (s.kg > 0 && s.reps > 0) {
      out.volume += s.kg * s.reps * s.count;
      out.maxWeight = Math.max(out.maxWeight || 0, s.kg);
      const e1rm = s.kg * (1 + s.reps / 30);
      if (!out.best || e1rm > out.best.e1rm || (e1rm === out.best.e1rm && s.kg > out.best.kg)) {
        out.best = { kg: s.kg, reps: s.reps, e1rm };
        out.e1rm = e1rm;
      }
    }
  }
  out.summary = list.map((s) => {
    if (s.sec) return s.count > 1 ? `${s.count}×${s.sec} วิ` : `${s.sec} วิ`;
    if (s.kg) return s.count > 1 ? `${s.count}×${s.reps} @${fmt(s.kg)} kg` : `${fmt(s.kg)} kg × ${s.reps}`;
    return s.count > 1 ? `${s.count}×${s.reps} ครั้ง` : `${s.reps} ครั้ง`;
  }).join(' · ');
  return out;
}

function exerciseLabels(tree) {
  let nodes = Array.isArray(tree.nodes) ? tree.nodes.filter((n) => isObj(n) && typeof n.id === 'string') : [];
  if (!nodes.length) {
    const legacy = isObj(tree.cells) && Object.keys(tree.cells).some((k) => k.startsWith('m-'));
    nodes = legacy ? legacyMuscleNodes() : defaultMuscleNodes();
  }
  return new Map(nodes.map((n) => [n.id, n]));
}

function describeExercise(id, tree, nodes) {
  let name = id;
  let group = '';
  let aliases = [];
  if (id.startsWith('m:')) {
    name = id.slice(2).trim() || id;
    try {
      const lib = libraryExerciseByName(name);
      if (lib) {
        aliases = [lib.name, lib.en, ...(Array.isArray(lib.aka) ? lib.aka : [])].filter((x) => typeof x === 'string');
        const r = regionById(lib.p?.[0]);
        if (r) {
          const parent = defaultMuscleNodes().find((n) => n.id === `r-${r.id}`)?.parentId;
          group = text(nodes.get(parent)?.name) || text(defaultMuscleNodes().find((n) => n.id === parent)?.name);
        }
      }
    } catch { /* unknown library name */ }
  } else {
    const node = nodes.get(id);
    const rid = regionOfLeaf(id);
    const renamed = rid && isObj(tree.regionNames) ? text(tree.regionNames[rid]?.name) : '';
    if (node) name = renamed || text(node.name) || id;
    else if (rid) name = renamed || text(regionById(rid)?.name) || id;
    if (node?.parentId) group = text(nodes.get(node.parentId)?.name);
  }
  return { name, group, search: [name, group, ...aliases].join(' ').toLowerCase() };
}

/** All valid logged exercises up to today. Never normalizes or mutates the input. */
export function readExerciseHistory(calorie, today = toDateKey()) {
  const tree = isObj(calorie?.muscleTree) ? calorie.muscleTree : {};
  const sets = isObj(tree.sets) ? tree.sets : {};
  const end = validDate(today) ? today : toDateKey();
  const grouped = new Map();
  for (const [key, entry] of Object.entries(sets)) {
    const bar = key.lastIndexOf('|');
    if (bar <= 0) continue;
    const id = key.slice(0, bar);
    const date = key.slice(bar + 1);
    if (!validDate(date) || date > end) continue;
    let raw = null;
    if (typeof entry === 'string') raw = entry;
    else if (isObj(entry) && !entry.deleted && !entry.deletedAt && typeof entry.v === 'string') raw = entry.v;
    if (!raw) continue;
    let session = null;
    try { session = summarizeTrendSession(parseSetSpec(raw)); } catch { session = null; }
    if (!session) continue;
    if (!grouped.has(id)) grouped.set(id, []);
    grouped.get(id).push({ date, ...session });
  }
  if (!grouped.size) return [];
  const nodes = exerciseLabels(tree);
  const out = [];
  for (const [id, sessions] of grouped) {
    sessions.sort((a, b) => a.date.localeCompare(b.date));
    const kind = sessions.some((s) => s.e1rm != null)
      ? 'weighted'
      : sessions.some((s) => s.maxReps > 0) ? 'bodyweight' : 'timed';
    out.push({ id, ...describeExercise(id, tree, nodes), kind, sessions, last: sessions[sessions.length - 1].date });
  }
  return out;
}

export function sortExercises(exercises, days = 30, today = toDateKey()) {
  const win = trendWindow(days, today);
  const freq = (e) => e.sessions.filter((s) => s.date >= win.start && s.date <= win.end).length;
  return exercises
    .map((e) => ({ e, f: freq(e) }))
    .sort((a, b) =>
      Number(b.f > 0) - Number(a.f > 0)
      || b.e.last.localeCompare(a.e.last)
      || b.f - a.f
      || b.e.sessions.length - a.e.sessions.length
      || a.e.name.localeCompare(b.e.name, 'th'))
    .map((x) => x.e);
}

function metricDefs(kind) {
  if (kind === 'bodyweight') {
    return [
      { id: 'e1rm', label: 'ครั้งสูงสุด', field: 'maxReps', unit: 'ครั้ง', zero: true },
      { id: 'max', label: 'ครั้งรวม', field: 'totalReps', unit: 'ครั้ง', zero: true },
      { id: 'volume', label: 'จำนวนเซ็ต', field: 'totalSets', unit: 'เซ็ต', zero: true },
    ];
  }
  if (kind === 'timed') {
    return [
      { id: 'e1rm', label: 'เวลาสูงสุด', field: 'maxSec', unit: 'วิ', zero: true },
      { id: 'max', label: 'เวลารวม', field: 'totalSec', unit: 'วิ', zero: true },
      { id: 'volume', label: 'จำนวนเซ็ต', field: 'totalSets', unit: 'เซ็ต', zero: true },
    ];
  }
  return [
    { id: 'e1rm', label: 'e1RM', field: 'e1rm', unit: 'kg', zero: false },
    { id: 'max', label: 'น้ำหนักสูงสุด', field: 'maxWeight', unit: 'kg', zero: false },
    { id: 'volume', label: 'โวลุ่ม', field: 'volume', unit: 'kg', zero: true },
  ];
}

function metricValue(session, field) {
  const v = session?.[field];
  return v != null && Number.isFinite(v) && (v > 0 || field === 'volume') ? v : null;
}

function aggregate(sessions, def) {
  const vals = sessions.map((s) => metricValue(s, def.field)).filter((v) => v != null);
  if (!vals.length) return null;
  if (def.id === 'volume' || (def.id === 'max' && (def.field === 'totalReps' || def.field === 'totalSec'))) {
    return mean(vals);
  }
  return Math.max(...vals);
}

export function computeExerciseProgress(exercise, days = 30, today = toDateKey(), metric = 'e1rm') {
  const win = trendWindow(days, today);
  const defs = metricDefs(exercise?.kind || 'weighted');
  const def = defs.find((d) => d.id === metric) || defs[0];
  const all = (exercise?.sessions || []).filter((s) => s.date <= win.end);
  const current = all.filter((s) => s.date >= win.start);
  const previous = all.filter((s) => s.date >= win.prevStart && s.date <= win.prevEnd);

  const primary = defs[0];
  let pr = null;
  for (const s of all) {
    const v = metricValue(s, primary.field);
    if (v == null || v <= 0) continue;
    const old = pr ? metricValue(pr, primary.field) : null;
    if (old == null || v > old) pr = s;
  }

  const cur = aggregate(current, def);
  const prev = aggregate(previous, def);
  const delta = cur != null && prev != null && prev > 0 ? ((cur - prev) / prev) * 100 : null;
  const maxOf = (field) => {
    const vals = current.map((s) => s[field]).filter((v) => v != null && Number.isFinite(v));
    return vals.length ? Math.max(...vals) : null;
  };
  return {
    ...win,
    def,
    defs,
    current,
    previous,
    pr,
    delta,
    e1rm: maxOf('e1rm'),
    maxWeight: maxOf('maxWeight'),
    volume: current.reduce((s, x) => s + x.volume, 0),
    totalSets: current.reduce((s, x) => s + x.totalSets, 0),
    maxReps: maxOf('maxReps'),
    totalReps: current.reduce((s, x) => s + x.totalReps, 0),
    maxSec: maxOf('maxSec'),
    totalSec: current.reduce((s, x) => s + x.totalSec, 0),
  };
}

/* ---------- UI ---------- */

const ui = {
  tab: 'summary',
  days: 30,
  exercise: null,
  metric: 'e1rm',
  query: '',
  filter: 'all',
  showAllExercises: false,
  showAllSessions: false,
  cross: {},
  scope: '',
};

const mounts = new WeakMap();
const bound = new WeakSet();

function btn(attrs, label, active = false, cls = '') {
  return `<button type="button" class="tr-btn ${cls}${active ? ' is-active' : ''}" ${attrs} aria-pressed="${active ? 'true' : 'false'}">${label}</button>`;
}

function kpi(id, label, value, sub = '') {
  return `<article class="tr-kpi" data-tr-kpi="${id}">
    <div class="tr-kpi-label">${esc(label)}</div>
    <div class="tr-kpi-value">${value}</div>
    ${sub ? `<div class="tr-kpi-sub">${sub}</div>` : ''}
  </article>`;
}

function val(n, unit, digits = 1) {
  return `${fmt(n, digits)}${n != null && Number.isFinite(n) ? `<small>${esc(unit)}</small>` : ''}`;
}

function emptyHtml(title, body, extra = '') {
  return `<div class="tr-empty" role="status"><strong>${esc(title)}</strong><p>${esc(body)}</p>${extra}</div>`;
}

function niceStep(raw) {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  const m = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return m * p;
}

function makeScale(values, zero = false) {
  const vals = values.filter((v) => v != null && Number.isFinite(v));
  if (!vals.length) return { min: 0, max: 1, ticks: [0, 0.5, 1] };
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (zero) {
    lo = 0;
    if (hi <= 0) hi = 1;
  } else {
    const span = hi - lo;
    const pad = span > 0 ? span * 0.15 : Math.max(1, Math.abs(hi) * 0.03);
    lo = Math.max(0, lo - pad);
    hi += pad;
  }
  const step = niceStep((hi - lo) / 3);
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const ticks = [];
  for (let t = min; t <= max + step * 1e-6; t += step) ticks.push(round(t, 6));
  return { min, max: max > min ? max : min + 1, ticks };
}

function chartCard(id, title, legend, unitNote = '') {
  return `<article class="tr-card tr-chart-card" data-tr-card="${id}">
    <header class="tr-card-head"><h3>${esc(title)}</h3>${unitNote ? `<span class="tr-muted">${esc(unitNote)}</span>` : ''}</header>
    <div class="tr-legend">${legend}</div>
    <div class="tr-readout" data-tr-readout="${id}" aria-live="polite"></div>
    <div class="tr-chart" data-tr-chart="${id}" role="slider" tabindex="0" aria-label="${esc(title)} · ลากหรือใช้ลูกศรเพื่อดูค่า" aria-valuemin="0"></div>
  </article>`;
}

function legendItem(kind, label) {
  return `<span><i class="tr-key tr-key-${kind}" aria-hidden="true"></i>${esc(label)}</span>`;
}

function nutritionHtml(ctx) {
  const d = computeNutritionTrends(ctx.data, ui.days, ctx.today);
  ctx.charts = new Map();
  const hasFood = d.logged > 0;
  const hasWeight = d.weightCount > 0;
  const targetNote = d.fallback ? 'ค่าเริ่มต้น 165 ก./วัน' : d.mode === 'fixed' ? 'เป้าที่ตั้งไว้' : 'คำนวณจากเป้าหมายของคุณ';

  let html = `<div class="tr-kpis">
    ${kpi('protein', 'โปรตีนเฉลี่ย / วัน', `${fmt(d.avgProt, 1)}<small>/ ${fmt(d.target)} ก.</small>`, esc(targetNote))}
    ${kpi('hits', 'วันที่ถึงเป้าโปรตีน', d.hitPct == null ? '—' : val(d.hitPct, '%', 0), `${d.hits}/${d.logged} วันที่บันทึก · ≥90% ของเป้า`)}
    ${kpi('calories', 'แคลอรี่เฉลี่ย / วัน', val(d.avgCal, 'kcal', 0), `บันทึกอาหาร ${d.logged}/${d.days} วัน`)}
    ${kpi('weight', 'น้ำหนักเปลี่ยนแปลง', d.weightDelta == null ? '—' : `${signed(d.weightDelta, 1)}<small>kg</small>`,
      d.weightDelta != null
        ? `${fmt(d.weightFirst.weight)} → ${fmt(d.weightLast.weight)} kg`
        : d.weightCount === 1 ? `ล่าสุด ${fmt(d.weightLast.weight)} kg · ต้องมี 2 วัน` : 'ยังไม่มีบันทึกน้ำหนัก')}
  </div>`;

  if (!hasFood && !hasWeight) {
    return html + emptyHtml(`ยังไม่มีข้อมูลใน ${d.days} วัน`, 'บันทึกมื้ออาหารหรือน้ำหนักในหน้าแคลอรี่ แล้วแนวโน้มจะแสดงที่นี่');
  }

  if (hasFood) {
    ctx.charts.set('protein', {
      id: 'protein',
      win: d,
      daily: true,
      type: 'bar',
      tone: 'protein',
      zero: true,
      reference: d.target,
      points: d.series.filter((x) => x.prot != null).map((x) => ({
        date: x.date,
        v: x.prot,
        hit: x.prot + 1e-9 >= d.target * 0.9,
        detail: `<strong>${fmt(x.prot)} ก.</strong> โปรตีน · เป้า ${fmt(d.target)} ก. · ${fmt(x.cal, 0)} kcal`,
      })),
    });
    html += chartCard('protein', 'โปรตีนรายวัน',
      legendItem('protein', `ถึง ≥90% ของเป้า`) + legendItem('protein-low', 'ต่ำกว่า 90%') + legendItem('target', `เป้า ${fmt(d.target)} ก.`),
      'ก./วัน');
  } else {
    html += emptyHtml('ยังไม่มีบันทึกอาหาร', `ช่วง ${d.days} วันนี้ยังไม่มีมื้ออาหารที่บันทึกไว้`);
  }

  if (hasFood || hasWeight) {
    ctx.charts.set('body', {
      id: 'body',
      win: d,
      daily: true,
      type: 'bar',
      tone: 'calorie',
      zero: true,
      dual: hasWeight,
      points: d.series.filter((x) => x.cal != null || x.weight != null).map((x) => ({
        date: x.date,
        v: x.cal,
        v2: x.weight,
        detail: `<strong>${x.cal == null ? '—' : fmt(x.cal, 0)}</strong> kcal · น้ำหนัก <strong>${x.weight == null ? '—' : fmt(x.weight)}</strong> kg${x.carried ? ' (ยกมา)' : ''}`,
      })),
    });
    html += chartCard('body', 'แคลอรี่และน้ำหนักตัว',
      (hasFood ? legendItem('calorie', 'แคลอรี่ (แกนซ้าย)') : '')
      + (hasWeight ? legendItem('weight', 'น้ำหนัก kg (แกนขวา)') : ''));
  }
  html += `<p class="tr-foot">เฉลี่ยจากวันที่บันทึกอาหาร รวมวันนี้ · แตะหรือลากบนกราฟเพื่อดูค่าแต่ละวัน</p>`;
  return html;
}

function filteredExercises(ctx) {
  const q = ui.query.trim().toLowerCase();
  return ctx.exercises.filter((e) => {
    if (ui.filter === 'weighted' && e.kind !== 'weighted') return false;
    if (ui.filter === 'bodyweight' && e.kind === 'weighted') return false;
    return !q || q.split(/\s+/).every((part) => e.search.includes(part));
  });
}

function exercisePickerList(ctx) {
  const list = filteredExercises(ctx);
  if (!list.length) return `<p class="tr-no-match">ไม่พบท่าที่ค้นหา</p>`;
  if (!list.some((e) => e.id === ui.exercise)) {
    ui.exercise = list[0].id;
    delete ui.cross.exercise;
  }
  let shown = list;
  if (!ui.showAllExercises && !ui.query.trim() && list.length > 6) {
    shown = list.slice(0, 6);
    if (!shown.some((e) => e.id === ui.exercise)) {
      const selected = list.find((e) => e.id === ui.exercise);
      if (selected) shown = [...list.slice(0, 5), selected];
    }
  }
  const chips = shown.map((e) => btn(
    `data-tr-exercise="${esc(e.id)}" title="${esc(e.group ? `${e.name} · ${e.group}` : e.name)}"`,
    esc(e.name),
    e.id === ui.exercise,
    'tr-chip',
  )).join('');
  const more = !ui.query.trim() && list.length > 6
    ? btn('data-tr-action="all-exercises"', ui.showAllExercises ? 'ย่อรายการ' : `ดูทั้งหมด (${list.length})`, false, 'tr-chip tr-more')
    : '';
  return `<div class="tr-chips">${chips}${more}</div>`;
}

function deltaBadge(p) {
  if (p.delta == null) {
    return `<span class="tr-badge" data-tr-delta="">— <span class="tr-badge-note">เทียบ ${p.days} วันก่อนหน้า</span></span>`;
  }
  const r = round(p.delta, 1);
  const tone = r > 0 ? 'is-up' : r < 0 ? 'is-down' : '';
  const arrow = r > 0 ? '▲ ' : r < 0 ? '▼ ' : '';
  const sign = r > 0 ? '+' : r < 0 ? '−' : '';
  return `<span class="tr-badge ${tone}" data-tr-delta="${r}">${arrow}${sign}${fmt(Math.abs(r), 1)}% <span class="tr-badge-note">${esc(p.def.label)} เทียบ ${p.days} วันก่อนหน้า</span></span>`;
}

function sessionMetricText(e, s) {
  if (e.kind === 'weighted') {
    if (s.e1rm != null) return `e1RM ${fmt(s.e1rm)} kg · โวลุ่ม ${fmt(s.volume, 0)} kg · ${s.totalSets} เซ็ต`;
    return `${fmt(s.totalReps, 0)} ครั้ง · ${s.totalSets} เซ็ต`;
  }
  if (e.kind === 'timed') return `สูงสุด ${fmt(s.maxSec, 0)} วิ · รวม ${fmt(s.totalSec, 0)} วิ · ${s.totalSets} เซ็ต`;
  return `สูงสุด ${fmt(s.maxReps, 0)} ครั้ง · รวม ${fmt(s.totalReps, 0)} ครั้ง · ${s.totalSets} เซ็ต`;
}

function exerciseDetailHtml(ctx) {
  ctx.charts = new Map();
  const list = filteredExercises(ctx);
  if (!list.length) return '';
  const e = list.find((x) => x.id === ui.exercise) || list[0];
  const p = computeExerciseProgress(e, ui.days, ctx.today, ui.metric);
  let prText = '';
  if (p.pr) {
    if (e.kind === 'weighted') prText = `PR ล่าสุด: ${fmt(p.pr.best.kg)} kg (e1RM ${fmt(p.pr.e1rm)} kg)`;
    else if (e.kind === 'timed') prText = `PR ล่าสุด: ${fmt(p.pr.maxSec, 0)} วิ`;
    else prText = `PR ล่าสุด: ${fmt(p.pr.maxReps, 0)} ครั้ง`;
  }
  const kindLabel = e.kind === 'weighted' ? 'เวท' : e.kind === 'timed' ? 'จับเวลา' : 'น้ำหนักตัว';
  let html = `<div class="tr-ex-head">
      <h3 data-tr-selected="${esc(e.id)}">${esc(e.name)}</h3>
      <span class="tr-muted">${esc([kindLabel, e.group].filter(Boolean).join(' · '))}</span>
    </div>
    <div class="tr-badges">
      ${prText ? `<span class="tr-badge is-pr" data-tr-pr title="${esc(fullDate(p.pr.date))}">${esc(prText)}</span>` : ''}
      ${deltaBadge(p)}
    </div>`;

  if (!p.current.length) {
    const wider = ui.days < 90 ? btn('data-tr-days="90"', 'ดู 90 วัน', false, 'tr-chip') : '';
    return html + emptyHtml(`ไม่มีบันทึกท่านี้ใน ${ui.days} วัน`, `เล่นครั้งล่าสุด ${fullDate(e.last)}`, wider);
  }

  if (e.kind === 'weighted') {
    html += `<div class="tr-kpis tr-kpis-4">
      ${kpi('e1rm', 'e1RM สูงสุด', val(p.e1rm, 'kg'))}
      ${kpi('max', 'น้ำหนักสูงสุด', val(p.maxWeight, 'kg'))}
      ${kpi('volume', 'โวลุ่มรวม', val(p.volume, 'kg', 0))}
      ${kpi('sets', 'จำนวนเซ็ต', val(p.totalSets, 'เซ็ต', 0))}
    </div>`;
  } else if (e.kind === 'timed') {
    html += `<div class="tr-kpis tr-kpis-3">
      ${kpi('e1rm', 'เวลาสูงสุด', val(p.maxSec, 'วิ', 0))}
      ${kpi('max', 'เวลารวม', val(p.totalSec, 'วิ', 0))}
      ${kpi('sets', 'จำนวนเซ็ต', val(p.totalSets, 'เซ็ต', 0))}
    </div>`;
  } else {
    html += `<div class="tr-kpis tr-kpis-3">
      ${kpi('e1rm', 'ครั้งสูงสุด / เซ็ต', val(p.maxReps, 'ครั้ง', 0))}
      ${kpi('max', 'ครั้งรวม', val(p.totalReps, 'ครั้ง', 0))}
      ${kpi('sets', 'จำนวนเซ็ต', val(p.totalSets, 'เซ็ต', 0))}
    </div>`;
  }

  const points = p.current
    .map((s) => ({
      date: s.date,
      v: metricValue(s, p.def.field),
      detail: `<strong>${esc(s.summary)}</strong><span class="tr-readout-sub">${fmt(metricValue(s, p.def.field), p.def.field === 'volume' ? 0 : 1)} ${esc(p.def.unit)} · ${esc(p.def.label)} · ${s.totalSets} เซ็ต</span>`,
    }))
    .filter((x) => x.v != null);

  html += `<article class="tr-card tr-chart-card" data-tr-card="exercise">
    <header class="tr-card-head"><h3>พัฒนาการ</h3><span class="tr-muted">${p.current.length} ครั้งที่เล่น</span></header>
    <div class="tr-segment" role="group" aria-label="ค่าที่แสดงในกราฟ">
      ${p.defs.map((d) => btn(`data-tr-metric="${d.id}"`, esc(d.label), d.id === p.def.id, 'tr-seg')).join('')}
    </div>`;
  if (points.length) {
    ctx.charts.set('exercise', {
      id: 'exercise',
      win: p,
      daily: false,
      type: p.def.id === 'volume' ? 'bar' : 'line',
      tone: 'exercise',
      zero: p.def.zero,
      points,
    });
    html += `<div class="tr-readout" data-tr-readout="exercise" aria-live="polite"></div>
      <div class="tr-chart" data-tr-chart="exercise" role="slider" tabindex="0" aria-label="พัฒนาการ ${esc(e.name)} · ${esc(p.def.label)}" aria-valuemin="0"></div>`;
  } else {
    html += emptyHtml('ไม่มีค่าสำหรับกราฟนี้', 'เลือกค่าอื่นหรือช่วงเวลาอื่นเพื่อดูพัฒนาการ');
  }
  html += '</article>';

  const recent = [...p.current].reverse();
  const shown = ui.showAllSessions ? recent : recent.slice(0, 5);
  html += `<article class="tr-card">
    <header class="tr-card-head"><h3>ครั้งล่าสุด</h3><span class="tr-muted">${p.current.length} ครั้ง</span></header>
    <ol class="tr-sessions">
      ${shown.map((s) => `<li><button type="button" class="tr-session" data-tr-session="${s.date}">
        <span class="tr-session-top"><strong>${esc(fullDate(s.date))}</strong>${p.pr && p.pr.date === s.date ? '<span class="tr-mini-pr">PR</span>' : ''}</span>
        <span class="tr-session-sets">${esc(s.summary)}</span>
        <span class="tr-session-meta">${esc(sessionMetricText(e, s))}</span>
      </button></li>`).join('')}
    </ol>
    ${recent.length > 5 ? btn('data-tr-action="all-sessions"', ui.showAllSessions ? 'แสดงน้อยลง' : `ดูทั้งหมด ${recent.length} ครั้ง`, false, 'tr-chip tr-wide') : ''}
  </article>`;
  if (e.kind === 'weighted') {
    html += '<p class="tr-foot">e1RM = น้ำหนัก × (1 + จำนวนครั้ง ÷ 30) จากเซ็ตที่ดีที่สุด · โวลุ่ม = น้ำหนัก × จำนวนครั้ง</p>';
  }
  return html;
}

function overloadHtml(ctx) {
  ctx.charts = new Map();
  ctx.exercises = sortExercises(readExerciseHistory(ctx.data, ctx.today), ui.days, ctx.today);
  if (!ctx.exercises.length) {
    return emptyHtml('ยังไม่มีบันทึกการเล่นเวท', 'บันทึกเซ็ตในหน้าออกกำลังกาย แล้วพัฒนาการของแต่ละท่าจะแสดงที่นี่');
  }
  const filters = [['all', 'ทั้งหมด'], ['weighted', 'เวท'], ['bodyweight', 'น้ำหนักตัว']];
  const list = exercisePickerList(ctx);
  return `<article class="tr-card tr-picker">
      <input type="search" class="tr-search" data-tr-search placeholder="ค้นหาท่าเล่น" aria-label="ค้นหาท่าเล่น" autocomplete="off" value="${esc(ui.query)}">
      <div class="tr-filters" role="group" aria-label="ประเภทท่าเล่น">
        ${filters.map(([id, label]) => btn(`data-tr-filter="${id}"`, label, ui.filter === id, 'tr-chip')).join('')}
      </div>
      <div data-tr-picker-list>${list}</div>
    </article>
    <div class="tr-detail" data-tr-detail>${exerciseDetailHtml(ctx)}</div>`;
}

function panelHtml(ctx) {
  const win = trendWindow(ui.days, ctx.today);
  let body;
  try {
    body = ui.tab === 'overload' ? overloadHtml(ctx) : nutritionHtml(ctx);
  } catch (err) {
    ctx.charts = new Map();
    body = emptyHtml('แสดงข้อมูลช่วงนี้ไม่ได้', 'ลองเลือกช่วงเวลาอื่น หรือกลับไปที่สรุปสุขภาพ');
  }
  return `<div class="tr-period">
      <div class="tr-segment" role="group" aria-label="ช่วงเวลาเทรนด์">
        ${TREND_RANGES.map((n) => btn(`data-tr-days="${n}"`, `${n} วัน`, ui.days === n, 'tr-seg')).join('')}
      </div>
      <span class="tr-period-dates">${esc(shortDate(win.start))} – ${esc(shortDate(win.end))}</span>
    </div>
    <div class="tr-body">${body}</div>`;
}

function drawChart(ctx, id) {
  const model = ctx.charts?.get(id);
  const host = ctx.el.querySelector(`[data-tr-chart="${id}"]`);
  if (!model || !host) return;
  const w = Math.max(240, Math.floor(host.clientWidth || 320));
  const h = 188;
  const padL = 42;
  const padR = model.dual ? 42 : 12;
  const padT = 12;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const n = model.win.days;
  const pts = model.points;

  const primaryVals = pts.map((p) => p.v).filter((v) => v != null);
  if (model.reference != null) primaryVals.push(model.reference);
  const sc = makeScale(primaryVals, model.zero);
  const sc2 = model.dual ? makeScale(pts.map((p) => p.v2), false) : null;
  const yOf = (v, s = sc) => padT + (1 - (v - s.min) / (s.max - s.min)) * plotH;
  const band = plotW / n;
  const xOf = (date) => padL + (diff(model.win.start, date) + 0.5) * band;

  let grid = '';
  if (primaryVals.length) {
    for (const t of sc.ticks) {
      const y = yOf(t).toFixed(1);
      grid += `<line class="tr-grid" x1="${padL}" x2="${padL + plotW}" y1="${y}" y2="${y}"/>
        <text class="tr-tick tr-ytick tr-ytick-left ${model.dual ? 'tr-tick-calorie' : ''}" x="${padL - 5}" y="${y}" text-anchor="end" dominant-baseline="middle">${esc(axisNum(t))}</text>`;
    }
  } else {
    grid += `<line class="tr-grid" x1="${padL}" x2="${padL + plotW}" y1="${padT + plotH}" y2="${padT + plotH}"/>`;
  }
  if (sc2) {
    for (const t of sc2.ticks) {
      const y = yOf(t, sc2).toFixed(1);
      grid += `<text class="tr-tick tr-ytick tr-ytick-right tr-tick-weight" x="${padL + plotW + 5}" y="${y}" text-anchor="start" dominant-baseline="middle">${esc(axisNum(t))}</text>`;
    }
  }

  const coords = pts.map((p) => {
    const x = xOf(p.date);
    const y = p.v != null ? yOf(p.v) : null;
    const y2 = p.v2 != null && sc2 ? yOf(p.v2, sc2) : null;
    return { ...p, x, y, y2 };
  });

  let marks = '';
  const barW = Math.max(1.5, Math.min(model.daily ? 22 : 28, band * 0.68));
  if (model.type === 'bar') {
    for (const p of coords) {
      if (p.y == null) continue;
      const base = yOf(sc.min);
      const bh = Math.max(p.v > 0 ? 1 : 0, base - p.y);
      const low = model.id === 'protein' && !p.hit ? ' is-low' : '';
      marks += `<rect class="tr-bar${low}" data-date="${p.date}" x="${(p.x - barW / 2).toFixed(1)}" y="${(base - bh).toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="${Math.min(2, barW / 3).toFixed(1)}"/>`;
    }
  } else {
    const line = coords.filter((p) => p.y != null);
    if (line.length > 1) {
      const str = line.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      marks += `<polygon class="tr-area" points="${line[0].x.toFixed(1)},${padT + plotH} ${str} ${line[line.length - 1].x.toFixed(1)},${padT + plotH}"/>`;
      marks += `<polyline class="tr-line" points="${str}"/>`;
    }
    for (const p of line) marks += `<circle class="tr-dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${line.length > 30 ? 2 : 3.2}"/>`;
  }
  if (sc2) {
    const line = coords.filter((p) => p.y2 != null);
    if (line.length > 1) {
      marks += `<polyline class="tr-line tr-line-weight" points="${line.map((p) => `${p.x.toFixed(1)},${p.y2.toFixed(1)}`).join(' ')}"/>`;
    }
    for (const p of line) {
      if (line.length <= 30 || p === line[line.length - 1]) {
        marks += `<circle class="tr-dot tr-dot-weight" cx="${p.x.toFixed(1)}" cy="${p.y2.toFixed(1)}" r="2.6"/>`;
      }
    }
  }
  if (model.reference != null) {
    const y = yOf(model.reference).toFixed(1);
    marks += `<line class="tr-target" data-tr-target="${model.reference}" x1="${padL}" x2="${padL + plotW}" y1="${y}" y2="${y}"/>`;
  }

  const tickIdx = [...new Set([0, Math.floor((n - 1) / 2), n - 1])];
  const xTicks = tickIdx.map((i, j) => {
    const date = shift(model.win.start, i);
    const x = j === 0 ? padL : j === tickIdx.length - 1 ? padL + plotW : xOf(date);
    const anchor = j === 0 ? 'start' : j === tickIdx.length - 1 ? 'end' : 'middle';
    return `<text class="tr-tick tr-xtick" data-x="${x.toFixed(1)}" x="${x.toFixed(1)}" y="${h - 8}" text-anchor="${anchor}">${shortDate(date)}</text>`;
  }).join('');

  host.innerHTML = `<svg class="tr-svg tr-tone-${model.tone}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true" focusable="false">
    ${grid}${marks}${xTicks}
    <g class="tr-cross" visibility="hidden">
      <line class="tr-cross-v" x1="0" x2="0" y1="${padT}" y2="${padT + plotH}"/>
      <line class="tr-cross-h" x1="${padL}" x2="${padL + plotW}" y1="0" y2="0"/>
      <circle class="tr-cross-dot" cx="0" cy="0" r="4.5"/>
      <circle class="tr-cross-dot tr-cross-dot2" cx="0" cy="0" r="4.5"/>
      <g class="tr-cross-x"><rect rx="4" height="20" width="40"/><text text-anchor="middle" dominant-baseline="central"></text></g>
      <g class="tr-cross-y"><rect rx="4" height="20" width="38"/><text text-anchor="middle" dominant-baseline="central"></text></g>
    </g>
  </svg>`;
  model.coords = coords;
  model.geom = { w, h, padL, padR, padT, padB, plotW, plotH };
  host.setAttribute('aria-valuemax', String(Math.max(0, coords.length - 1)));
  const selected = ui.cross[id];
  const idx = selected ? coords.findIndex((p) => p.date === selected) : -1;
  paintCross(ctx, id, idx);
}

function setBadge(g, label, cx, cy, w) {
  const t = g.querySelector('text');
  const r = g.querySelector('rect');
  const bw = Math.max(30, label.length * 7.2 + 10);
  const x = Math.min(Math.max(cx - bw / 2, 0), Math.max(0, w - bw));
  r.setAttribute('x', x.toFixed(1));
  r.setAttribute('y', (cy - 10).toFixed(1));
  r.setAttribute('width', bw.toFixed(1));
  t.setAttribute('x', (x + bw / 2).toFixed(1));
  t.setAttribute('y', cy.toFixed(1));
  t.textContent = label;
  return { x, bw };
}

function paintCross(ctx, id, idx) {
  const model = ctx.charts?.get(id);
  const host = ctx.el.querySelector(`[data-tr-chart="${id}"]`);
  const readout = ctx.el.querySelector(`[data-tr-readout="${id}"]`);
  if (!model || !host || !model.coords?.length) return;
  const active = idx >= 0 && idx < model.coords.length;
  const p = active ? model.coords[idx] : model.coords[model.coords.length - 1];
  const cross = host.querySelector('.tr-cross');
  if (!cross) return;
  cross.setAttribute('visibility', active ? 'visible' : 'hidden');
  host.classList.toggle('is-scrubbing', active);
  if (active) host.dataset.date = p.date;
  else delete host.dataset.date;
  host.setAttribute('aria-valuenow', String(active ? idx : model.coords.length - 1));

  if (readout) {
    readout.innerHTML = `<div class="tr-readout-date">${active ? '' : '<span class="tr-muted">ล่าสุด · </span>'}${esc(fullDate(p.date))}</div><div class="tr-readout-detail">${p.detail}</div>`;
    host.setAttribute('aria-valuetext', readout.textContent.replace(/\s+/g, ' ').trim());
  }
  for (const t of host.querySelectorAll('.tr-xtick, .tr-ytick')) t.setAttribute('visibility', 'visible');
  if (!active) return;

  const g = model.geom;
  const useSecond = p.y == null && p.y2 != null;
  const y = useSecond ? p.y2 : p.y;
  const v = useSecond ? p.v2 : p.v;
  const set = (sel, attrs) => {
    const el = cross.querySelector(sel);
    for (const [k, value] of Object.entries(attrs)) el.setAttribute(k, String(typeof value === 'number' ? Number(value.toFixed(1)) : value));
  };
  set('.tr-cross-v', { x1: p.x, x2: p.x });
  set('.tr-cross-h', { y1: y, y2: y });
  set('.tr-cross-dot', { cx: p.x, cy: y, visibility: 'visible' });
  cross.querySelector('.tr-cross-dot').classList.toggle('is-weight', useSecond);
  if (p.y2 != null && !useSecond) set('.tr-cross-dot2', { cx: p.x, cy: p.y2, visibility: 'visible' });
  else set('.tr-cross-dot2', { visibility: 'hidden' });

  const xb = setBadge(cross.querySelector('.tr-cross-x'), shortDate(p.date), p.x, g.h - 12, g.w);
  const yLabel = axisNum(round(v, 1));
  const yBadgeCenter = Math.min(Math.max(y, 10), g.h - g.padB);
  setBadge(cross.querySelector('.tr-cross-y'), yLabel, useSecond ? g.w - g.padR / 2 : g.padL / 2, yBadgeCenter, g.w);
  for (const t of host.querySelectorAll(useSecond ? '.tr-ytick-right' : '.tr-ytick-left')) {
    if (Math.abs(Number(t.getAttribute('y')) - yBadgeCenter) < 18) t.setAttribute('visibility', 'hidden');
  }
  for (const t of host.querySelectorAll('.tr-xtick')) {
    const x = Number(t.getAttribute('data-x'));
    const anchor = t.getAttribute('text-anchor');
    const left = anchor === 'start' ? x : anchor === 'end' ? x - 36 : x - 18;
    if (left < xb.x + xb.bw + 3 && left + 36 > xb.x - 3) t.setAttribute('visibility', 'hidden');
  }
}

function selectAt(ctx, host, clientX) {
  const id = host.dataset.trChart;
  const model = ctx.charts?.get(id);
  const svg = host.querySelector('svg');
  if (!model?.coords?.length || !svg) return;
  const rect = svg.getBoundingClientRect();
  if (!rect.width) return;
  const x = ((clientX - rect.left) / rect.width) * model.geom.w;
  let best = 0;
  let dist = Infinity;
  model.coords.forEach((p, i) => {
    const d = Math.abs(p.x - x);
    if (d < dist) { dist = d; best = i; }
  });
  const date = model.coords[best].date;
  if (ui.cross[id] === date && host.dataset.date === date) return;
  ui.cross[id] = date;
  paintCross(ctx, id, best);
}

function drawAll(ctx) {
  if (ui.tab === 'summary') return;
  for (const id of ctx.charts?.keys() || []) drawChart(ctx, id);
}

function refreshData(ctx) {
  try {
    ctx.data = ctx.getData() || null;
    ctx.today = ctx.getToday ? ctx.getToday() : toDateKey();
  } catch {
    ctx.data = null;
  }
}

function renderPanel(ctx, { keepFocus = true } = {}) {
  const panel = ctx.el.querySelector('#tr-panel');
  const summary = ctx.el.querySelector('#tr-summary');
  if (!panel || !summary) return;
  refreshData(ctx);
  for (const tab of ctx.el.querySelectorAll('[data-tr-tab]')) {
    const on = tab.dataset.trTab === ui.tab;
    tab.classList.toggle('is-active', on);
    tab.setAttribute('aria-selected', on ? 'true' : 'false');
    tab.tabIndex = on ? 0 : -1;
  }
  summary.hidden = ui.tab !== 'summary';
  panel.hidden = ui.tab === 'summary';
  if (ui.tab === 'summary') {
    panel.innerHTML = '';
    ctx.charts = new Map();
    return;
  }
  panel.setAttribute('aria-labelledby', `tr-tab-${ui.tab}`);

  const active = document.activeElement;
  let restore = null;
  if (keepFocus && active && panel.contains(active)) {
    for (const attr of ['data-tr-days', 'data-tr-exercise', 'data-tr-filter', 'data-tr-metric', 'data-tr-action', 'data-tr-session', 'data-tr-chart']) {
      if (active.hasAttribute(attr)) {
        restore = `[${attr}="${CSS.escape(active.getAttribute(attr))}"]`;
        break;
      }
    }
  }
  panel.innerHTML = panelHtml(ctx);
  drawAll(ctx);
  if (restore) panel.querySelector(restore)?.focus({ preventScroll: true });
}

function updateExerciseSearch(ctx) {
  const listHost = ctx.el.querySelector('[data-tr-picker-list]');
  const detail = ctx.el.querySelector('[data-tr-detail]');
  if (!listHost || !detail) return;
  listHost.innerHTML = exercisePickerList(ctx);
  detail.innerHTML = exerciseDetailHtml(ctx);
  drawAll(ctx);
}

function switchTab(ctx, tab) {
  if (!['summary', 'trends', 'overload'].includes(tab)) return;
  const changed = ui.tab !== tab;
  ui.tab = tab;
  renderPanel(ctx);
  if (changed) {
    const nav = ctx.el.querySelector('.tr-top');
    if (nav) {
      const r = nav.getBoundingClientRect();
      if (r.top < 0) nav.scrollIntoView({ block: 'start' });
    }
  }
}

function bind(el) {
  if (bound.has(el)) return;
  bound.add(el);
  const get = () => mounts.get(el);
  let drag = null;

  el.addEventListener('click', (event) => {
    const ctx = get();
    const target = event.target?.closest?.('button');
    if (!ctx || !target || !el.contains(target)) return;

    if (target.hasAttribute('data-tr-tab')) {
      switchTab(ctx, target.dataset.trTab);
      return;
    }
    if (target.hasAttribute('data-tr-days')) {
      const n = Number(target.dataset.trDays);
      if (TREND_RANGES.includes(n)) {
        ui.days = n;
        ui.showAllSessions = false;
        renderPanel(ctx);
      }
      return;
    }
    if (target.hasAttribute('data-tr-exercise')) {
      ui.exercise = target.dataset.trExercise;
      ui.showAllSessions = false;
      delete ui.cross.exercise;
      renderPanel(ctx);
      return;
    }
    if (target.hasAttribute('data-tr-filter')) {
      ui.filter = target.dataset.trFilter;
      ui.showAllSessions = false;
      delete ui.cross.exercise;
      renderPanel(ctx);
      return;
    }
    if (target.hasAttribute('data-tr-metric')) {
      ui.metric = target.dataset.trMetric;
      renderPanel(ctx);
      return;
    }
    if (target.dataset.trAction === 'all-exercises') {
      ui.showAllExercises = !ui.showAllExercises;
      updateExerciseSearch(ctx);
      return;
    }
    if (target.dataset.trAction === 'all-sessions') {
      ui.showAllSessions = !ui.showAllSessions;
      renderPanel(ctx);
      return;
    }
    if (target.hasAttribute('data-tr-session')) {
      const model = ctx.charts?.get('exercise');
      const idx = model?.coords?.findIndex((p) => p.date === target.dataset.trSession) ?? -1;
      if (idx >= 0) {
        ui.cross.exercise = target.dataset.trSession;
        paintCross(ctx, 'exercise', idx);
        el.querySelector('[data-tr-card="exercise"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  });

  el.addEventListener('input', (event) => {
    const ctx = get();
    if (!ctx || !event.target?.matches?.('[data-tr-search]')) return;
    ui.query = event.target.value || '';
    updateExerciseSearch(ctx);
  });

  el.addEventListener('pointerdown', (event) => {
    const ctx = get();
    const host = event.target?.closest?.('[data-tr-chart]');
    if (!ctx || !host || !el.contains(host)) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    drag = { host, id: event.pointerId, x: event.clientX, y: event.clientY, type: event.pointerType, moved: false };
    if (event.pointerType === 'mouse') {
      selectAt(ctx, host, event.clientX);
      try { host.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    } else {
      // Show on touch; a vertical swipe still scrolls the page.
      selectAt(ctx, host, event.clientX);
    }
  });

  el.addEventListener('pointermove', (event) => {
    const ctx = get();
    if (!ctx) return;
    if (drag && drag.id === event.pointerId) {
      const dx = Math.abs(event.clientX - drag.x);
      const dy = Math.abs(event.clientY - drag.y);
      if (drag.type !== 'mouse' && dy > 10 && dy > dx && !drag.moved) return;
      if (dx > 3) drag.moved = true;
      if (drag.type !== 'mouse' && drag.moved) {
        try {
          if (!drag.host.hasPointerCapture(event.pointerId)) drag.host.setPointerCapture(event.pointerId);
        } catch { /* ignore */ }
      }
      selectAt(ctx, drag.host, event.clientX);
      return;
    }
    if (event.pointerType === 'mouse') {
      const host = event.target?.closest?.('[data-tr-chart]');
      if (host && el.contains(host)) selectAt(ctx, host, event.clientX);
    }
  });

  const end = (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const ctx = get();
    if (ctx && event.type === 'pointerup' && drag.moved) selectAt(ctx, drag.host, event.clientX);
    try {
      if (drag.host.hasPointerCapture(event.pointerId)) drag.host.releasePointerCapture(event.pointerId);
    } catch { /* ignore */ }
    // Keep the last crosshair visible, like the enlarged health charts.
    drag = null;
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);

  el.addEventListener('keydown', (event) => {
    const ctx = get();
    if (!ctx) return;
    const tab = event.target?.closest?.('[data-tr-tab]');
    if (tab && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      const tabs = [...el.querySelectorAll('[data-tr-tab]')];
      let i = tabs.indexOf(tab);
      if (event.key === 'Home') i = 0;
      else if (event.key === 'End') i = tabs.length - 1;
      else i = (i + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      event.preventDefault();
      switchTab(ctx, tabs[i].dataset.trTab);
      tabs[i].focus({ preventScroll: true });
      return;
    }
    const host = event.target?.closest?.('[data-tr-chart]');
    if (!host) return;
    const id = host.dataset.trChart;
    const model = ctx.charts?.get(id);
    if (!model?.coords?.length) return;
    let i = model.coords.findIndex((p) => p.date === ui.cross[id]);
    if (i < 0) i = model.coords.length - 1;
    if (event.key === 'ArrowLeft') i -= 1;
    else if (event.key === 'ArrowRight') i += 1;
    else if (event.key === 'Home') i = 0;
    else if (event.key === 'End') i = model.coords.length - 1;
    else return;
    event.preventDefault();
    i = Math.max(0, Math.min(model.coords.length - 1, i));
    ui.cross[id] = model.coords[i].date;
    paintCross(ctx, id, i);
  });
}

/**
 * Add sub-tabs to the freshly rendered health sheet.
 * getData returns the current calorie payload; nothing here writes user data.
 */
export function mountHealthTrends(el, { getData, getToday = toDateKey, scope = '' } = {}) {
  if (!el || typeof getData !== 'function') return;
  const prev = mounts.get(el);
  prev?.observer?.disconnect();

  if (ui.scope !== scope) {
    Object.assign(ui, {
      tab: 'summary', days: 30, exercise: null, metric: 'e1rm', query: '',
      filter: 'all', showAllExercises: false, showAllSessions: false, cross: {}, scope,
    });
  }

  const ctx = { el, getData, getToday, data: null, today: '', charts: new Map(), exercises: [], observer: null };
  mounts.set(el, ctx);

  const summary = document.createElement('div');
  summary.id = 'tr-summary';
  summary.className = 'tr-summary';
  summary.setAttribute('role', 'tabpanel');
  summary.setAttribute('aria-labelledby', 'tr-tab-summary');
  while (el.firstChild) summary.appendChild(el.firstChild);

  const top = document.createElement('div');
  top.className = 'tr-top';
  const tabs = [['summary', 'สรุป'], ['trends', 'เทรนด์'], ['overload', 'พัฒนาการท่าเล่น']];
  top.innerHTML = `<h2 class="chs-title">สรุปสุขภาพ</h2>
    <div class="tr-tabs" role="tablist" aria-label="มุมมองสรุปสุขภาพ">
      ${tabs.map(([id, label]) => `<button type="button" role="tab" id="tr-tab-${id}" class="tr-tab" data-tr-tab="${id}" aria-controls="${id === 'summary' ? 'tr-summary' : 'tr-panel'}" aria-selected="false">${label}</button>`).join('')}
    </div>`;
  summary.querySelector('.chs-head > .chs-title')?.remove();

  const panel = document.createElement('div');
  panel.id = 'tr-panel';
  panel.className = 'tr-panel';
  panel.setAttribute('role', 'tabpanel');
  panel.hidden = true;

  el.append(top, summary, panel);
  bind(el);
  renderPanel(ctx, { keepFocus: false });

  if (typeof ResizeObserver !== 'undefined') {
    let width = panel.clientWidth;
    ctx.observer = new ResizeObserver(() => {
      if (!panel.isConnected) {
        ctx.observer?.disconnect();
        return;
      }
      const next = panel.clientWidth;
      if (next && Math.abs(next - width) > 1) {
        width = next;
        drawAll(ctx);
      }
    });
    ctx.observer.observe(panel);
  }
}
