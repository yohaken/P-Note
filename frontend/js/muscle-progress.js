/** Read-only progress cues from muscleTree.sets. Never writes. */
import {
  normalizeMuscleTree,
  parseSetSpec,
  formatMuscleColDate,
  weekdayShortTh,
} from './muscle-tree.js?v=391';

export const PROGRESS_POINTS = 5;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Pick the top set of a parsed list. Kind priority: kg > reps > sec.
 * @returns {{ kind: 'kg'|'reps'|'sec', kg: number|null, reps: number, sec: number|null } | null}
 */
function topOfSets(parts) {
  const list = Array.isArray(parts) ? parts : [];
  let bestKg = null;
  for (const s of list) {
    if (s.sec != null && s.sec > 0) continue;
    if (s.bw || s.kg == null || !(Number(s.kg) > 0)) continue;
    const kg = Number(s.kg);
    const reps = Number(s.reps) || 0;
    if (
      !bestKg
      || kg > bestKg.kg
      || (kg === bestKg.kg && reps > bestKg.reps)
    ) {
      bestKg = { kind: 'kg', kg, reps, sec: null };
    }
  }
  if (bestKg) return bestKg;

  let bestReps = null;
  for (const s of list) {
    if (s.sec != null) continue;
    const reps = Number(s.reps) || 0;
    if (!(reps > 0)) continue;
    if (!bestReps || reps > bestReps.reps) {
      bestReps = { kind: 'reps', kg: null, reps, sec: null };
    }
  }
  if (bestReps) return bestReps;

  let bestSec = null;
  for (const s of list) {
    const sec = s.sec != null ? Number(s.sec) : 0;
    if (!(sec > 0)) continue;
    if (!bestSec || sec > bestSec.sec) {
      bestSec = { kind: 'sec', kg: null, reps: 0, sec };
    }
  }
  return bestSec;
}

function sessionCount(parts) {
  return (Array.isArray(parts) ? parts : []).reduce((n, s) => n + (Number(s.count) || 1), 0);
}

function metricOf(top) {
  if (!top) return null;
  if (top.kind === 'kg') return top.kg;
  if (top.kind === 'reps') return top.reps;
  if (top.kind === 'sec') return top.sec;
  return null;
}

function unitOf(kind) {
  if (kind === 'kg') return 'กก.';
  if (kind === 'reps') return 'ครั้ง';
  if (kind === 'sec') return 'วิ';
  return '';
}

function labelOf(kind) {
  if (kind === 'kg') return 'น้ำหนักสูงสุด';
  if (kind === 'reps') return 'ครั้งสูงสุด';
  if (kind === 'sec') return 'เวลาสูงสุด';
  return '';
}

function roundDelta(kind, d) {
  if (kind === 'kg') return Math.round(d * 2) / 2;
  return Math.round(d);
}

function trendText(kind, values) {
  const n = values.length;
  const d = roundDelta(kind, values[n - 1] - values[0]);
  const unit = unitOf(kind);
  if (d > 0) return `+${d} ${unit} ใน ${n} ครั้งล่าสุด`;
  if (d < 0) return `\u2212${Math.abs(d)} ${unit} ใน ${n} ครั้งล่าสุด`;
  return `เท่าเดิมใน ${n} ครั้งล่าสุด`;
}

/**
 * Sessions for a row before beforeKey, newest-first.
 * @returns {Array<{ date: string, count: number, top: { kind: string, kg: number|null, reps: number, sec: number|null } }>}
 */
export function setSessions(tree, rowKey, beforeKey) {
  if (!rowKey || !beforeKey || !DATE_RE.test(beforeKey)) return [];
  const t = normalizeMuscleTree(tree);
  const prefix = `${rowKey}|`;
  const out = [];
  Object.entries(t.sets || {}).forEach(([k, e]) => {
    if (!k.startsWith(prefix)) return;
    const date = k.slice(prefix.length);
    if (!DATE_RE.test(date) || date.includes('|')) return;
    if (date >= beforeKey) return;
    const v = e?.v;
    if (!v) return;
    const parts = parseSetSpec(v);
    if (!parts.length) return;
    const top = topOfSets(parts);
    if (!top) return;
    out.push({ date, count: sessionCount(parts), top });
  });
  out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return out;
}

/** @returns {string} */
export function topSetText(session) {
  const top = session?.top;
  if (!top) return '';
  if (top.kind === 'kg') {
    if (!top.reps) return `${top.kg} กก.`;
    return `${top.kg} กก. × ${top.reps}`;
  }
  if (top.kind === 'reps') return `${top.reps} ครั้ง · น้ำหนักตัว`;
  if (top.kind === 'sec') return `${top.sec} วิ`;
  return '';
}

/**
 * @returns {{ points: string, last: { x: number, y: number } }}
 */
export function sparklinePoints(values, { w = 96, h = 44, pad = 6 } = {}) {
  const vals = Array.isArray(values) ? values.map(Number) : [];
  const n = vals.length;
  if (n < 1) return { points: '', last: { x: pad, y: h / 2 } };
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const spanX = n === 1 ? 0 : (w - 2 * pad) / (n - 1);
  const flat = max === min;
  const pts = vals.map((v, i) => {
    const x = Number((pad + i * spanX).toFixed(1));
    const y = flat
      ? Number((h / 2).toFixed(1))
      : Number((pad + ((max - v) / (max - min)) * (h - 2 * pad)).toFixed(1));
    return { x, y };
  });
  return {
    points: pts.map((p) => `${p.x},${p.y}`).join(' '),
    last: pts[pts.length - 1],
  };
}

/**
 * @returns {null | { last: object, k: string, v: string, series: null | object }}
 */
export function progressCue(tree, rowKey, beforeKey) {
  const sessions = setSessions(tree, rowKey, beforeKey);
  if (!sessions.length) return null;
  const last = sessions[0];
  const k = `ครั้งก่อน · ${weekdayShortTh(last.date)} ${formatMuscleColDate(last.date)}`;
  const v = `${topSetText(last)} · ${last.count} เซ็ต`;

  const kind = last.top.kind;
  const same = [];
  for (const s of sessions) {
    if (s.top.kind !== kind) continue;
    same.push(s);
    if (same.length >= PROGRESS_POINTS) break;
  }
  // oldest → newest for series
  same.reverse();
  let series = null;
  if (same.length >= 2) {
    const values = same.map((s) => metricOf(s.top));
    const dates = same.map((s) => s.date);
    const spark = sparklinePoints(values);
    const unit = unitOf(kind);
    series = {
      kind,
      unit,
      values,
      dates,
      points: spark.points,
      last: spark.last,
      trend: trendText(kind, values),
      aria: `${labelOf(kind)} ${values.length} ครั้งล่าสุด ${values.join(', ')} ${unit}`,
    };
  }
  return { last, k, v, series };
}

/** One-pass newest parsable session per rowKey before beforeKey. */
export function lastSessionsByRow(tree, beforeKey) {
  const map = new Map();
  if (!beforeKey || !DATE_RE.test(beforeKey)) return map;
  const t = normalizeMuscleTree(tree);
  Object.entries(t.sets || {}).forEach(([k, e]) => {
    const bar = k.indexOf('|');
    if (bar < 0) return;
    const rowKey = k.slice(0, bar);
    const date = k.slice(bar + 1);
    if (!DATE_RE.test(date) || date.includes('|')) return;
    if (date >= beforeKey) return;
    const v = e?.v;
    if (!v) return;
    const parts = parseSetSpec(v);
    if (!parts.length) return;
    const top = topOfSets(parts);
    if (!top) return;
    const session = { date, count: sessionCount(parts), top };
    const prev = map.get(rowKey);
    if (!prev || session.date > prev.date) map.set(rowKey, session);
  });
  return map;
}

export function guideLastText(session) {
  if (!session?.top) return '';
  return `ครั้งก่อน ${formatMuscleColDate(session.date)} · ${topSetText(session)}`;
}
