/**
 * Calorie spreadsheet (Phase 1) — day rows matching the personal sheet layout.
 * Meals are "kcal,protein" cells; derived columns are computed, not stored.
 */

import { nowIso, nowMs, compareStamp, newerStampIso, stampMs, clampStampMs } from './clock.js?v=406';
import {
  cellKey,
  CARDIO_NAME_RE,
  flattenMuscleRows,
  isCardioMove,
  isCardioName,
  isCardioNode,
  isMuscleGroupId,
  leafForLabel,
  leafLabelPath,
  mergeMuscleTreeField,
  muscleLeafIndex,
  muscleSlotsForDate,
  normalizeMuscleTree,
  setMoveLogNames,
  toMuscleLayout,
} from './muscle-tree.js?v=406';
import {
  compactLogbookForStorage,
  mergeLogbook,
  normalizeLogbook,
} from './logbook.js?v=406';
import {
  MEASURE_FIELDS,
  validMt,
  bodyMeasureInfo,
  formatMeasureAt,
  carryStampForField,
} from './measure-time.js?v=406';
import {
  BODY_AVG_WINDOWS,
  DEFAULT_VISIBLE_AVG_WINDOWS,
  computeBodyFatEstimate,
  computeRollingBodyStats,
  normalizeBodyFatEst,
  parseMealCell,
} from './body-stats.js?v=406';
import {
  formatCompactNumber,
  formatCompactSigned,
  formatFullNumber,
  formatTitleNumber,
} from './format-num.js?v=406';

export { parseMealCell };
export { formatCompactNumber, formatCompactSigned, formatFullNumber, formatTitleNumber };

export const CALORIE_PAYLOAD_VERSION = 1;
export const DEFAULT_PROTEIN_FACTOR = 1.5;
/** g protein per kg LBM (or per kg bodyweight if no body-fat%) in TDEE mode. */
export const DEFAULT_TDEE_PROTEIN_FACTOR = 2;
export const DEFAULT_KCAL_PER_KG = 7700;
/** Fallback base when profile (สูง/วันเกิด) or weight is incomplete. */
export const DEFAULT_BASE_KCAL = 1784;
export const DEFAULT_HEIGHT_CM = 170;
export const DEFAULT_AGE = 30;
export const DEFAULT_SEX = 'male';
/** Default birthday ≈ age 30 on Jan 1 (only used when migrating old `age`). */
export const DEFAULT_BIRTH_DATE = `${new Date().getFullYear() - DEFAULT_AGE}-01-01`;
/** Visible meal columns start at 7 and grow one at a time as they fill; the max only guards the doc size. */
export const MIN_MEAL_SLOTS = 7;
export const MAX_MEAL_SLOTS = 99;
/** Exercise burn slots per day (label + kcal each); mus = sum of slots. */
export const MIN_EXERCISE_SLOTS = 3;
export const MAX_EXERCISE_SLOTS = 30;
/** @deprecated use MIN_MEAL_SLOTS — kept for older imports */
export const MEAL_SLOTS = MIN_MEAL_SLOTS;
/** Compact frequent-use lists (meal / exercise). */
export const FREQ_TOP = 18;

const THAI_DAYS_SHORT = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const THAI_MONTHS_SHORT = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
];

function clampNum(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function round(n, digits = 2) {
  if (!Number.isFinite(n)) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/** Parse "130,27" / "130 27" / "130" → { cal, prot }. */
export function formatMealCell(cal, prot) {
  if (!Number.isFinite(cal) && !Number.isFinite(prot)) return '';
  const c = Number.isFinite(cal) ? Math.round(cal) : 0;
  const p = Number.isFinite(prot) ? Math.round(prot) : 0;
  if (!c && !p) return '';
  // Always store "cal,prot" so the comma pattern stays consistent.
  return `${c},${p}`;
}

/** Thai copy when meal text fails the required "int,int" pattern. */
export const MEAL_PATTERN_HINT = 'รูปแบบไม่ถูก — ต้องเป็นจำนวนเต็มคั่นด้วยคอมมา เช่น 130,27';

/**
 * Quick-add meal text → { cal, prot, label }.
 * Required pattern: integers with a comma — "130,27" or "ข้าวต้ม 180,12".
 * Rejects decimals, spaces/semicolons as separators, and cal-only ("350").
 */
export function parseQuickMeal(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  // Optional label before the pair; pair must be digits,digits at end.
  const m = s.match(/^(?:(.+?)\s+)?(\d+),(\d+)$/);
  if (!m) return null;
  const cal = Number(m[2]);
  const prot = Number(m[3]);
  if (!Number.isInteger(cal) || !Number.isInteger(prot) || cal < 0 || prot < 0 || !(cal > 0 || prot > 0)) return null;
  const label = String(m[1] || '').trim().slice(0, 80);
  return { cal, prot, label };
}

/**
 * Quick-add exercise text → { burn, label }.
 * Accepts "150", "ไหล่ 30kg 150", "คาร์ดิโอ 200".
 */
export function parseQuickExercise(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  const nums = [...s.matchAll(/(\d+(?:\.\d+)?)/g)].map((x) => Number(x[1]));
  if (!nums.length) return null;
  // Prefer the last number as burn kcal (names often have weights earlier).
  const burn = Math.round(nums[nums.length - 1]);
  if (!Number.isFinite(burn) || burn <= 0) return null;
  let label = s;
  const last = String(nums[nums.length - 1]);
  const idx = s.lastIndexOf(last);
  if (idx >= 0) label = `${s.slice(0, idx)}${s.slice(idx + last.length)}`;
  label = label.replace(/\s+/g, ' ').trim().replace(/[,\s]+$/g, '').slice(0, 80);
  return { burn, label: label || `ออกกำลัง ${burn}` };
}

/**
 * Stored exercise cell: "burn,label" (label optional).
 * "0,label" = strength mark (logged move, burns no kcal).
 */
export function parseExerciseCell(raw) {
  const s = String(raw || '').trim();
  if (!s) return { burn: 0, label: '', empty: true };
  const m = s.match(/^(\d+)(?:,([^,]*))?$/);
  if (!m) return { burn: 0, label: '', empty: true };
  const burn = Number(m[1]);
  const label = String(m[2] || '').trim().slice(0, 40);
  if (!Number.isInteger(burn) || burn < 0 || (burn === 0 && !label)) {
    return { burn: 0, label: '', empty: true };
  }
  return { burn, label, empty: false };
}

export function formatExerciseCell(burn, label = '') {
  const b = Math.round(Number(burn));
  const lab = String(label || '').trim().slice(0, 40);
  if (!Number.isFinite(b) || b < 0 || (b === 0 && !lab)) return '';
  return lab ? `${b},${lab}` : `${b},`;
}

/**
 * Labels of cardio leaves in the tree last passed to normalizeCalorie — a cardio move whose
 * name doesn't sound like cardio (or lost the word in the 40-char cut) still keeps its kcal.
 */
let treeCardioLabels = new Set();

function rememberTreeCardioLabels(moveIndex) {
  const next = new Set();
  moveIndex.forEach((leaves, label) => { if (leaves.some((l) => l.cardio)) next.add(label); });
  treeCardioLabels = next;
}

/**
 * Lifestyle burn activities stored as freeform exercise cells (not muscle-tree cardio).
 * Keep kcal via isCardioLabel / normalizeExercises — do NOT add these names to CARDIO_NAME_RE.
 */
export const LIFESTYLE_SEX_LABEL = 'เซ็กส์ ❤️';
export const LIFESTYLE_ORAL_LABEL = 'ถูกออรัลเซ็กส์';

export const LIFESTYLE_BURN = Object.freeze({
  sex: Object.freeze({
    kind: 'sex',
    label: LIFESTYLE_SEX_LABEL,
    defaultKcal: 100,
    kcalPerMin: 4,
    defaultMin: null,
  }),
  oral: Object.freeze({
    kind: 'oral',
    label: LIFESTYLE_ORAL_LABEL,
    /** Math.round(15 × 1.5) — JS half-up, not banker's. */
    defaultKcal: Math.round(15 * 1.5),
    kcalPerMin: 1.5,
    defaultMin: 15,
  }),
});

/** Canonical label match; strips an optional " · Nนาที" / trailing minutes hint if present. */
export function lifestyleBurnKind(label) {
  const raw = String(label || '').trim();
  if (!raw) return null;
  const base = raw
    .replace(/\s*·\s*\d+\s*นาที\s*$/u, '')
    .replace(/\s+\d+\s*นาที\s*$/u, '')
    .trim();
  if (base === LIFESTYLE_SEX_LABEL) return 'sex';
  if (base === LIFESTYLE_ORAL_LABEL) return 'oral';
  return null;
}

export function isLifestyleBurnLabel(label) {
  return lifestyleBurnKind(label) != null;
}

export function lifestyleBurnSpec(kindOrLabel) {
  const kind = kindOrLabel === 'sex' || kindOrLabel === 'oral'
    ? kindOrLabel
    : lifestyleBurnKind(kindOrLabel);
  return kind ? LIFESTYLE_BURN[kind] : null;
}

/** kcal from minutes at the activity rate (Math.round). */
export function lifestyleKcalFromMinutes(kindOrLabel, minutes) {
  const spec = lifestyleBurnSpec(kindOrLabel);
  const min = Number(minutes);
  if (!spec || !Number.isFinite(min) || min <= 0) return null;
  return Math.round(min * spec.kcalPerMin);
}

/** Only cardio (and lifestyle burn) keep kcal · bare "ออกกำลัง 150" is legacy cardio. */
export function isCardioLabel(label) {
  const s = String(label || '').trim();
  if (!s || /^ออกกำลัง \d+$/.test(s)) return true;
  if (isLifestyleBurnLabel(s)) return true;
  if (treeCardioLabels.has(s)) return true;
  const [parent, ...rest] = s.split(' · ');
  return rest.length ? isCardioMove(rest.join(' · '), parent) : isCardioName(s);
}

export function normalizeExercises(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const item of list) {
    const cell = String(item || '').trim();
    if (!cell) continue;
    const p = parseExerciseCell(cell);
    if (p.empty) continue;
    out.push(formatExerciseCell(isCardioLabel(p.label) ? p.burn : 0, p.label));
    if (out.length >= MAX_EXERCISE_SLOTS) break;
  }
  return out;
}

export function sumExerciseBurn(exercises) {
  let sum = 0;
  normalizeExercises(exercises).forEach((cell) => {
    sum += parseExerciseCell(cell).burn || 0;
  });
  return sum > 0 ? Math.round(sum) : 0;
}

/** Tombstone TTL / cap for day.exAt (per-entry exercise merge stamps). */
export const EX_AT_TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const EX_AT_MAX_ENTRIES = 60;

/**
 * Per-entry key: label + 1-based occurrence in the day's freeform list.
 * Cells stay plain "kcal,label"; occurrence only lives in exAt / pending ops.
 */
export function exerciseEntryKey(label, n = 1) {
  const lab = String(label || '').trim().slice(0, 40);
  const num = Math.max(1, Math.round(Number(n)) || 1);
  return `${lab}#${num}`;
}

/**
 * Display order for a day's exercise entries (label#n keys).
 * Keys are always derived from STORED day.exercises occurrence — never from
 * display order — so reordering cannot renumber exAt / pending ops.
 */
export function normalizeExOrder(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    // Allow commas in keys (array slots — not stamp,key packed). Dropping
    // them used to silently lose order for labels that contain ",".
    const key = String(item || '').trim().slice(0, 60);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
    if (out.length >= MAX_EXERCISE_SLOTS) break;
  }
  return out;
}

/** label#n keys for a stored exercises list (occurrence order). */
function exerciseKeysFromList(list) {
  const keys = [];
  const counts = new Map();
  for (const cell of normalizeExercises(list)) {
    const p = parseExerciseCell(cell);
    if (p.empty) continue;
    const n = (counts.get(p.label) || 0) + 1;
    counts.set(p.label, n);
    keys.push(exerciseEntryKey(p.label, n));
  }
  return keys;
}

/**
 * Map a caller (pre-save) order onto keys of the newly built exercises list.
 * Identity when the old key still exists; otherwise assign the next free
 * same-label key (so deleting ท่า1#1 remaps surviving ท่า1#2 → ท่า1#1).
 */
function remapExOrderToNextKeys(order, exercises) {
  const nextKeys = exerciseKeysFromList(exercises);
  const nextSet = new Set(nextKeys);
  const nextByLabel = new Map();
  for (const k of nextKeys) {
    const { label } = parseExerciseEntryKey(k);
    if (!nextByLabel.has(label)) nextByLabel.set(label, []);
    nextByLabel.get(label).push(k);
  }
  const seen = new Set();
  const out = [];
  for (const oldKey of normalizeExOrder(order)) {
    if (nextSet.has(oldKey) && !seen.has(oldKey)) {
      seen.add(oldKey);
      out.push(oldKey);
      continue;
    }
    const { label } = parseExerciseEntryKey(oldKey);
    const pool = nextByLabel.get(label) || [];
    const free = pool.find((k) => !seen.has(k));
    if (!free) continue;
    seen.add(free);
    out.push(free);
  }
  for (const k of nextKeys) {
    if (!seen.has(k)) out.push(k);
  }
  return out;
}

/** Stable-sort entries by exOrder; unknown keys keep relative order at the end. */
function applyExOrder(entries, order) {
  const ord = normalizeExOrder(order);
  if (!ord.length || !entries?.length) return entries || [];
  const rank = new Map(ord.map((k, i) => [k, i]));
  return entries
    .map((e, i) => ({
      e,
      i,
      r: e?.key && rank.has(e.key) ? rank.get(e.key) : ord.length + i,
    }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.e);
}

export function parseExerciseEntryKey(key) {
  const s = String(key || '').trim();
  const m = s.match(/^(.*)#(\d+)$/);
  if (!m) return { label: s.slice(0, 40), n: 1 };
  return {
    label: String(m[1] || '').trim().slice(0, 40),
    n: Math.max(1, Number(m[2]) || 1),
  };
}

/** Parse one exAt string: "~stamp,label#n" / "-~stamp,label#n" (ISO stamps ok). */
export function parseExAtEntry(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const dead = s.charAt(0) === '-';
  const body = dead ? s.slice(1) : s;
  const comma = body.indexOf(',');
  if (comma < 0) return null;
  const stampRaw = body.slice(0, comma).trim();
  const key = body.slice(comma + 1).trim();
  if (!key || key.includes(',')) return null;
  const stamp = expandStamp(stampRaw);
  if (!stamp && stampRaw !== '+') {
    // Allow empty only if truly empty; otherwise keep raw for compareStamp=0.
    if (!stampRaw) return null;
  }
  return { key, stamp: stamp || stampRaw, dead };
}

function formatExAtEntry(entry) {
  if (!entry?.key) return '';
  const stamp = expandStamp(entry.stamp || '') || String(entry.stamp || '');
  if (!stamp) return '';
  return `${entry.dead ? '-' : ''}${stamp},${entry.key}`;
}

function formatExAtEntryCompact(entry) {
  if (!entry?.key) return '';
  const stamp = compactStamp(entry.stamp || '');
  if (!stamp) return '';
  return `${entry.dead ? '-' : ''}${stamp},${entry.key}`;
}

/** Normalize exAt to expanded-ISO strings; newer stamp wins; equal stamp → prefer alive. */
export function normalizeExAt(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const byKey = new Map();
  for (const item of list) {
    const p = parseExAtEntry(item);
    if (!p) continue;
    const prev = byKey.get(p.key);
    if (!prev) {
      byKey.set(p.key, p);
      continue;
    }
    const cmp = compareStamp(p.stamp, prev.stamp);
    if (cmp > 0) byKey.set(p.key, p);
    else if (cmp === 0 && prev.dead && !p.dead) byKey.set(p.key, p);
  }
  return [...byKey.values()]
    .sort((a, b) => {
      const c = compareStamp(a.stamp, b.stamp);
      if (c !== 0) return c;
      return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    })
    .map(formatExAtEntry)
    .filter(Boolean);
}

/**
 * Build label#n → { cell, stamp, dead } from exercises + exAt.
 * When treeLabels is set, only freeform cells get occurrence keys (tree rows ignored).
 * Sparse merge keys (e.g. jog#2,#3 after deleting #1) are recovered by zipping
 * stamp-sorted alive exAt entries with list-order cells when keys aren't 1..n.
 */
export function buildExerciseEntryMap(exercises, exAt, fallbackStamp = '', treeLabels = null) {
  const map = new Map();
  const fb = expandStamp(fallbackStamp || '') || String(fallbackStamp || '');
  const atByKey = new Map();
  for (const raw of normalizeExAt(exAt)) {
    const p = parseExAtEntry(raw);
    if (p) atByKey.set(p.key, p);
  }

  const freeformCells = [];
  const cellCountByLabel = new Map();
  for (const cell of normalizeExercises(exercises)) {
    const p = parseExerciseCell(cell);
    if (p.empty) continue;
    if (treeLabels && treeLabels.has(p.label)) continue;
    freeformCells.push(cell);
    cellCountByLabel.set(p.label, (cellCountByLabel.get(p.label) || 0) + 1);
  }

  const aliveFreeform = [];
  for (const at of atByKey.values()) {
    if (at.dead) continue;
    const { label } = parseExerciseEntryKey(at.key);
    if (treeLabels && treeLabels.has(label)) continue;
    aliveFreeform.push(at);
  }

  let sparse = false;
  const aliveByLabel = new Map();
  for (const at of aliveFreeform) {
    const { label, n } = parseExerciseEntryKey(at.key);
    if (!aliveByLabel.has(label)) aliveByLabel.set(label, []);
    aliveByLabel.get(label).push(n);
  }
  for (const [label, ns] of aliveByLabel) {
    const count = cellCountByLabel.get(label) || 0;
    const sorted = [...ns].sort((a, b) => a - b);
    if (sorted.length !== count) {
      sparse = true;
      break;
    }
    for (let i = 0; i < sorted.length; i += 1) {
      if (sorted[i] !== i + 1) {
        sparse = true;
        break;
      }
    }
    if (sparse) break;
  }
  // Alive keys for a label with zero cells also mark sparse (merge kept keys only).
  if (!sparse) {
    for (const label of aliveByLabel.keys()) {
      if (!cellCountByLabel.has(label)) {
        sparse = true;
        break;
      }
    }
  }

  if (sparse && aliveFreeform.length === freeformCells.length && freeformCells.length > 0) {
    // Round-trip merge output: cells were emitted in stamp/key order with original keys.
    const sortedAlive = [...aliveFreeform].sort((a, b) => {
      const c = compareStamp(a.stamp, b.stamp);
      if (c !== 0) return c;
      return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    });
    for (let i = 0; i < freeformCells.length; i += 1) {
      const at = sortedAlive[i];
      map.set(at.key, { cell: freeformCells[i], stamp: at.stamp || fb, dead: false });
    }
  } else {
    const counts = new Map();
    for (const cell of freeformCells) {
      const p = parseExerciseCell(cell);
      const n = (counts.get(p.label) || 0) + 1;
      counts.set(p.label, n);
      const key = exerciseEntryKey(p.label, n);
      const at = atByKey.get(key);
      map.set(key, {
        cell,
        stamp: at && !at.dead && at.stamp ? at.stamp : fb,
        dead: false,
      });
    }
  }

  for (const [key, at] of atByKey) {
    if (!at.dead) continue;
    if (treeLabels) {
      const { label } = parseExerciseEntryKey(key);
      if (treeLabels.has(label)) continue;
    }
    if (map.has(key)) continue; // alive cell wins over stale tombstone here; merge compares stamps
    map.set(key, { cell: '', stamp: at.stamp, dead: true });
  }
  return map;
}

/**
 * Stamp / tombstone exAt entries after an exercises patch.
 * Freeform and tree-backed labels both get delete tombstones so a remote
 * copy cannot resurrect a cleared row on merge. Alive tree markers still
 * mark a tree-only day as a new client (non-empty exAt).
 */
export function stampExAt(prevDay, nextExercises, now, entryAt = '', treeLabels = null) {
  const prevEx = normalizeExercises(prevDay?.exercises);
  const nextEx = normalizeExercises(nextExercises);
  const prevFb = prevDay?.musAt || (prevEx.length ? prevDay?.updatedAt : '') || '';
  const prevMap = buildExerciseEntryMap(prevEx, prevDay?.exAt, prevFb, treeLabels);
  const counts = new Map();
  const nextFree = [];
  for (const cell of nextEx) {
    const p = parseExerciseCell(cell);
    if (p.empty) continue;
    if (treeLabels && treeLabels.has(p.label)) continue;
    const n = (counts.get(p.label) || 0) + 1;
    counts.set(p.label, n);
    nextFree.push({ key: exerciseEntryKey(p.label, n), cell });
  }
  const nextKeySet = new Set(nextFree.map((e) => e.key));
  const out = new Map();

  // Preserve prior tombstones (TTL prune happens on compact) — freeform + tree.
  for (const raw of normalizeExAt(prevDay?.exAt)) {
    const p = parseExAtEntry(raw);
    if (p?.dead) out.set(p.key, { key: p.key, stamp: p.stamp, dead: true });
  }
  for (const [key, ent] of prevMap) {
    if (ent.dead) out.set(key, { key, stamp: ent.stamp, dead: true });
  }

  for (const { key, cell } of nextFree) {
    const prev = prevMap.get(key);
    if (prev && !prev.dead && prev.cell === cell && prev.stamp) {
      out.set(key, { key, stamp: prev.stamp, dead: false });
      continue;
    }
    const stamp = pickMealStamp(entryAt, prev?.stamp || '', now);
    out.set(key, { key, stamp, dead: false });
  }

  for (const [key, ent] of prevMap) {
    if (ent.dead) continue;
    const { label } = parseExerciseEntryKey(key);
    if (treeLabels && treeLabels.has(label)) continue;
    if (nextKeySet.has(key)) continue;
    const stamp = pickMealStamp(entryAt, ent.stamp || '', now);
    out.set(key, { key, stamp, dead: true });
  }

  // Tree-backed: alive markers for present cells; tombstones for removed ones.
  if (treeLabels && treeLabels.size) {
    const prevAtByKey = new Map();
    for (const raw of normalizeExAt(prevDay?.exAt)) {
      const p = parseExAtEntry(raw);
      if (p) prevAtByKey.set(p.key, p);
    }
    // Prior tree cells may lack exAt markers (legacy) — still tombstone by key.
    const prevTreeCounts = new Map();
    for (const cell of prevEx) {
      const p = parseExerciseCell(cell);
      if (p.empty || !treeLabels.has(p.label)) continue;
      const n = (prevTreeCounts.get(p.label) || 0) + 1;
      prevTreeCounts.set(p.label, n);
      const key = exerciseEntryKey(p.label, n);
      if (!prevAtByKey.has(key)) {
        prevAtByKey.set(key, { key, stamp: prevFb, dead: false });
      }
    }
    const nextTreeKeys = new Set();
    const treeCounts = new Map();
    for (const cell of nextEx) {
      const p = parseExerciseCell(cell);
      if (p.empty || !treeLabels.has(p.label)) continue;
      const n = (treeCounts.get(p.label) || 0) + 1;
      treeCounts.set(p.label, n);
      const key = exerciseEntryKey(p.label, n);
      nextTreeKeys.add(key);
      const prevAt = prevAtByKey.get(key);
      const stamp = prevAt && !prevAt.dead && prevAt.stamp
        ? prevAt.stamp
        : pickMealStamp(entryAt, '', now);
      out.set(key, { key, stamp, dead: false });
    }
    for (const [key, prevAt] of prevAtByKey) {
      const { label } = parseExerciseEntryKey(key);
      if (!treeLabels.has(label)) continue;
      if (nextTreeKeys.has(key)) continue;
      if (prevAt.dead) {
        if (!out.has(key)) out.set(key, { key, stamp: prevAt.stamp, dead: true });
        continue;
      }
      const stamp = pickMealStamp(entryAt, prevAt.stamp || '', now);
      out.set(key, { key, stamp, dead: true });
    }
  }

  return normalizeExAt([...out.values()].map(formatExAtEntry));
}

/**
 * Keep alive tree markers and tombstones (freeform + tree); prune tombs by
 * TTL and cap at EX_AT_MAX_ENTRIES (oldest tombs first).
 */
export function pruneExAt(exAt, { treeLabels: _treeLabels = null, now = Date.now() } = {}) {
  // treeLabels kept for call-site compatibility; tombs apply to freeform + tree.
  let list = [];
  for (const raw of normalizeExAt(exAt)) {
    const p = parseExAtEntry(raw);
    if (!p) continue;
    if (p.dead) {
      const t = stampMs(p.stamp);
      if (t && now - t >= EX_AT_TOMBSTONE_TTL_MS) continue;
    }
    list.push(p);
  }
  while (list.length > EX_AT_MAX_ENTRIES) {
    const tombs = list
      .filter((p) => p.dead)
      .sort((a, b) => stampMs(a.stamp) - stampMs(b.stamp));
    if (!tombs.length) break;
    const dropKey = tombs[0].key;
    const dropStamp = tombs[0].stamp;
    list = list.filter((p) => !(p.dead && p.key === dropKey && p.stamp === dropStamp));
  }
  return normalizeExAt(list.map(formatExAtEntry));
}

/**
 * Labels whose every exAt entry is a delete tombstone. A label with any alive
 * #n stays: per-key tombs (e.g. #2 of two) are already resolved by merge, and
 * dropping the whole label would eat the surviving occurrences.
 */
function tombstonedExerciseLabels(exAt) {
  const dead = new Set();
  const alive = new Set();
  for (const raw of normalizeExAt(exAt)) {
    const p = parseExAtEntry(raw);
    if (!p) continue;
    (p.dead ? dead : alive).add(parseExerciseEntryKey(p.key).label);
  }
  for (const label of alive) dead.delete(label);
  return dead;
}

/** Lifestyle burns only (เซ็กส์ / ถูกออรัล) — for fixed/tdee goal bump. */
export function sumLifestyleBurn(exercises) {
  let sum = 0;
  normalizeExercises(exercises).forEach((cell) => {
    const p = parseExerciseCell(cell);
    if (isLifestyleBurnLabel(p.label)) sum += p.burn || 0;
  });
  return sum > 0 ? Math.round(sum) : 0;
}

/** Join muscle-group labels for today card / tooltips. */
export function formatExerciseDisplay(day) {
  const parts = normalizeExercises(day?.exercises).map((cell) => {
    const p = parseExerciseCell(cell);
    return p.label || `${p.burn}`;
  });
  return parts.filter(Boolean).join(' · ');
}

/** Compact exercise chips for spreadsheet note column (scroll when 3+). */
export function renderExerciseTableHtml(day) {
  const cells = normalizeExercises(day?.exercises);
  if (!cells.length) return '';
  const full = formatExerciseDisplay(day);
  const chips = cells
    .map((cell) => {
      const p = parseExerciseCell(cell);
      if (p.burn === 0) return `<span class="cal-exercise-chip is-mark">${esc(p.label)}</span>`;
      const text = p.label ? `${p.label} ${p.burn}` : String(p.burn);
      const life = lifestyleBurnKind(p.label);
      const lifeCls = life === 'sex' ? ' is-lifestyle is-sex' : life === 'oral' ? ' is-lifestyle is-oral' : '';
      const burnCls = life ? '' : ' is-burn';
      return `<span class="cal-exercise-chip${burnCls}${lifeCls}">${esc(text)}</span>`;
    })
    .join('');
  const scroll = cells.length > 2 ? ' is-scrollable' : '';
  const dayId = esc(day?.id || '');
  const editHint = `${full} · แตะเพื่อแก้ / เคลียร์แล้วบันทึก`;
  return `<div class="cal-exercise-fit${scroll}" data-cal-exercise-day="${dayId}" role="button" tabindex="-1" aria-label="แก้ท่า ${esc(full)}" title="${esc(editHint)}">${chips}</div>`;
}

/** Muscle groups played (label prefix before " · ", cardio/lifestyle excluded) + kcal that cuts the balance. */
export function exerciseDaySummary(day) {
  const groups = [];
  normalizeExercises(day?.exercises).forEach((cell) => {
    const p = parseExerciseCell(cell);
    const group = String(p.label || '').split(' · ')[0].trim();
    if (!group || CARDIO_NAME_RE.test(group) || isLifestyleBurnLabel(group) || groups.includes(group)) return;
    groups.push(group);
  });
  const kcal = Number.isFinite(day?.mus) && day.mus > 0 ? Math.round(day.mus) : 0;
  return { groups, kcal };
}

/** Spreadsheet mus cell overlay: group names on top, −kcal (orange) below. */
export function renderMusSummaryHtml(day) {
  const { groups, kcal } = exerciseDaySummary(day);
  if (!groups.length && !kcal) return '';
  const names = groups.length ? `<span class="cal-mus-groups">${esc(groups.join(' '))}</span>` : '';
  const cut = kcal ? `<span class="cal-mus-cut">−${kcal}</span>` : '';
  return `<span class="cal-mus-sum" aria-hidden="true">${names}${cut}</span>`;
}

export function musCellWrapHtml(row, id, title) {
  const sum = renderMusSummaryHtml(row);
  const hasMus = row.mus != null && row.mus !== '';
  const cls = sum ? ' has-sum' : hasMus ? ' has-value' : '';
  return `<span class="cal-input-wrap${cls}">${sum}<input class="cal-cell" data-cal-field="mus" data-day-id="${id}" value="${row.mus ?? ''}" inputmode="numeric" readonly aria-label="ออกกำลัง" title="${esc(title)}"></span>`;
}

/** Quick-edit sheet text from exercise slots (label,kcal per line). */
export function formatExercisesForEdit(day) {
  const cells = normalizeExercises(day?.exercises);
  if (!cells.length) {
    const mus = Number.isFinite(day?.mus) && day.mus > 0 ? Math.round(day.mus) : null;
    const note = String(day?.note || '').trim();
    if (mus && note) return `${note},${mus}`;
    if (mus) return String(mus);
    return '';
  }
  return cells
    .map((cell) => {
      const p = parseExerciseCell(cell);
      return p.label ? `${p.label},${p.burn}` : String(p.burn);
    })
    .join('\n');
}

/**
 * Parse exercise list text into stored cells.
 * Accepts:
 * - multiline "ท่า,แคล" (preferred)
 * - "อก 120 · ไหล 80"
 * - single "อก 120" / "150"
 */
export function parseExerciseList(text, { maxItems = MAX_EXERCISE_SLOTS } = {}) {
  const s = String(text || '').trim();
  if (!s) return [];
  let parts = s.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  if (parts.length === 1 && /·/.test(parts[0])) {
    parts = parts[0].split(/\s*·\s*/).map((x) => x.trim()).filter(Boolean);
  }
  const out = [];
  for (const part of parts) {
    if (out.length >= maxItems) break;
    // Preferred: "ท่า,แคล"
    const labelFirst = part.match(/^(.+?)\s*,\s*(\d+)\s*$/);
    if (labelFirst && !/^\d+$/.test(labelFirst[1].trim())) {
      const label = labelFirst[1].trim().slice(0, 40);
      const burn = Number(labelFirst[2]);
      if (label && Number.isInteger(burn) && burn >= 0) {
        out.push(formatExerciseCell(burn, label));
        continue;
      }
    }
    // Storage / alt: "แคล,ท่า"
    const burnFirst = part.match(/^(\d+)\s*,\s*(.*)$/);
    if (burnFirst) {
      const burn = Number(burnFirst[1]);
      const label = String(burnFirst[2] || '').trim().slice(0, 40);
      if (Number.isInteger(burn) && burn > 0) {
        out.push(formatExerciseCell(burn, label || `ออกกำลัง ${burn}`));
        continue;
      }
    }
    const parsed = parseQuickExercise(part);
    if (!parsed) continue;
    out.push(formatExerciseCell(parsed.burn, parsed.label));
  }
  return normalizeExercises(out);
}

function distributeInt(total, n) {
  const t = Math.round(Number(total)) || 0;
  const count = Math.max(1, n);
  const base = Math.floor(t / count);
  let rem = t - base * count;
  return Array.from({ length: count }, () => {
    const v = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
    return v;
  });
}

/** Split legacy mus + note labels into per-muscle exercise slots. */
function migrateLegacyExercises(row) {
  const existing = normalizeExercises(row.exercises);
  if (existing.length) {
    return { ...row, exercises: existing, mus: sumExerciseBurn(existing) || null };
  }
  const mus = Number.isFinite(row.mus) && row.mus > 0 ? Math.round(row.mus) : null;
  if (!mus) return { ...row, exercises: [] };

  const noteRaw = String(row.note || '').trim();
  const allBits = noteRaw
    ? noteRaw.split(/\s*·\s*/).map((x) => x.trim()).filter(Boolean)
    : [];
  const exerciseBits = allBits.filter((bit) => !looksLikeMealFragment(bit));
  const mealBits = allBits.filter((bit) => looksLikeMealFragment(bit));

  let exercises;
  if (!exerciseBits.length) {
    exercises = [formatExerciseCell(mus, 'ออกกำลัง')];
  } else {
    const burns = distributeInt(mus, exerciseBits.length);
    exercises = exerciseBits.map((bit, i) => {
      const parsed = parseQuickExercise(bit);
      const label = (parsed?.label || bit).slice(0, 40);
      return formatExerciseCell(burns[i], label);
    });
  }
  const note = mealBits.join(' · ').slice(0, 200);
  return { ...row, exercises: normalizeExercises(exercises), mus, note };
}

/** True when a day row has logged exercise burn. */
export function dayHasExercise(day) {
  if (!day) return false;
  if (normalizeExercises(day.exercises).length) return true;
  return Number.isFinite(day.mus) && day.mus > 0;
}

/** Remove all exercise burn for a day (keeps meal-only note fragments). */
export function clearDayExercises(calorie, dayId) {
  const sheet = normalizeCalorie(calorie);
  const day = sheet.days.find((d) => d.id === dayId);
  if (!day) return sheet;
  const noteRaw = String(day.note || '').trim();
  const mealNote = noteRaw
    ? noteRaw
      .split(/\s*·\s*/)
      .map((x) => x.trim())
      .filter(Boolean)
      .filter((bit) => looksLikeMealFragment(bit))
      .join(' · ')
      .slice(0, 200)
    : '';
  return patchDay(sheet, dayId, { exercises: [], mus: null, note: mealNote });
}

/** Ensure a day exists (clone body from last), return { sheet, day }. */
export function ensureDay(calorie, dateKey = toDateKey()) {
  const { sheet, day, created } = addDayFromLast(calorie, dateKey);
  return { sheet, day, created };
}

/**
 * Put meal into the first empty slot; grow slots up to MAX_MEAL_SLOTS.
 * opts.label: name for the day note instead of the one in `text` (e.g. several foods joined, longer than 80).
 */
export function appendQuickMeal(calorie, text, dateKey = toDateKey(), opts = {}) {
  const parsed = parseQuickMeal(text);
  if (!parsed) {
    const err = new Error(MEAL_PATTERN_HINT);
    err.code = 'bad_meal';
    throw err;
  }
  const { sheet, day } = ensureDay(calorie, dateKey);
  const meals = expandMealsForEdit(day.meals);
  let slot = meals.findIndex((c) => parseMealCell(c).empty);
  if (slot < 0) {
    if (meals.length >= MAX_MEAL_SLOTS) {
      const err = new Error(`มื้อครบ ${MAX_MEAL_SLOTS} ช่องแล้ว`);
      err.code = 'meals_full';
      throw err;
    }
    meals.push('');
    slot = meals.length - 1;
  }
  meals[slot] = formatMealCell(parsed.cal, parsed.prot);
  let note = String(day.note || '');
  const label = opts.label != null ? String(opts.label).trim() : parsed.label;
  if (label) {
    note = note ? `${note} · ${label}` : label;
    note = note.slice(0, 200);
  }
  const textKey = String(text || '').trim().slice(0, 48);
  let next = patchDay(sheet, day.id, { meals: normalizeMeals(meals), note }, { mealAt: opts.at || '' });
  next = recordFrequent(next, 'meal', textKey, parsed);
  return {
    sheet: next,
    slot: slot + 1,
    parsed,
    dayId: day.id,
  };
}

/** Append one muscle-group burn slot; mus = sum of all slots (separate from meals/note). */
export function appendQuickExercise(calorie, text, dateKey = toDateKey()) {
  const { sheet, parsed, mus, exercises, dayId } = appendQuickExercises(calorie, text, dateKey);
  return { sheet, parsed, mus, exercises, dayId };
}

/** Max poses accepted in one quick-add submit. */
export const QUICK_EXERCISE_BATCH = 3;

/**
 * Append up to 3 poses from multiline "ท่า,แคล" (or legacy formats).
 * @returns {{ sheet, parsed, dayId, exercises, mus, added }}
 */
export function appendQuickExercises(calorie, text, dateKey = toDateKey()) {
  const cells = parseExerciseList(text, { maxItems: QUICK_EXERCISE_BATCH });
  if (!cells.length) {
    const err = new Error('ใส่ท่า,1 หรือ คาดิโอ,แคล ได้สูงสุด 3 บรรทัด เช่น\nอก,1\nคาดิโอ,200');
    err.code = 'bad_exercise';
    throw err;
  }
  const rawParts = String(text || '').trim().split(/\n+/).map((x) => x.trim()).filter(Boolean);
  const sepParts = rawParts.length === 1 && /·/.test(rawParts[0])
    ? rawParts[0].split(/\s*·\s*/).map((x) => x.trim()).filter(Boolean)
    : rawParts;
  if (sepParts.length > QUICK_EXERCISE_BATCH) {
    const err = new Error(`บันทึกได้ทีละ ${QUICK_EXERCISE_BATCH} ท่า · เหลือให้เพิ่มรอบถัดไป`);
    err.code = 'batch_full';
    throw err;
  }
  const { sheet, day } = ensureDay(calorie, dateKey);
  let exercises = [...normalizeExercises(day.exercises)];
  const room = MAX_EXERCISE_SLOTS - exercises.length;
  if (room <= 0) {
    const err = new Error(`ออกกำลังครบ ${MAX_EXERCISE_SLOTS} รายการต่อวันแล้ว`);
    err.code = 'exercises_full';
    throw err;
  }
  const toAdd = cells.slice(0, room);
  exercises = normalizeExercises([...exercises, ...toAdd]);
  const mus = sumExerciseBurn(exercises) || null;
  let next = patchDay(sheet, day.id, { exercises, mus });
  toAdd.forEach((cell) => {
    const p = parseExerciseCell(cell);
    const key = p.label || String(p.burn);
    next = recordFrequent(next, 'mus', key, p);
  });
  const parsed = parseExerciseCell(toAdd[0]);
  return {
    sheet: next,
    parsed: { burn: parsed.burn, label: parsed.label },
    dayId: day.id,
    exercises,
    mus,
    added: toAdd.length,
  };
}

/**
 * Pose names previously logged (for suggestion chips — reduce typo → new pose).
 * @returns {{ label: string, count: number }[]}
 */
export function listExercisePoseNames(calorie, limit = 12) {
  const sheet = normalizeCalorie(calorie);
  const counts = new Map();
  sheet.days.forEach((day) => {
    normalizeExercises(day.exercises).forEach((cell) => {
      const p = parseExerciseCell(cell);
      const label = String(p.label || '').trim().slice(0, 40);
      if (!label || looksLikeMealFragment(label)) return;
      counts.set(label, (counts.get(label) || 0) + 1);
    });
  });
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'th'))
    .slice(0, Math.max(1, limit))
    .map(([label, count]) => ({ label, count }));
}

/**
 * Meal pairs (kcal,prot) counted across every day in the calorie sheet.
 * Most-used first — keeps repeating menus selectable so they don't "disappear".
 * @returns {{ text: string, label: string, count: number }[]}
 */
export function listMealHistoryFrequent(calorie, limit = FREQ_TOP) {
  const sheet = normalizeCalorie(calorie);
  const counts = new Map();
  sheet.days.forEach((day) => {
    const meals = Array.isArray(day?.meals) ? day.meals : [];
    meals.forEach((cell) => {
      const m = parseMealCell(cell);
      if (m.empty || !(m.cal > 0 || m.prot > 0)) return;
      const text = formatMealCell(m.cal, m.prot);
      if (!text) return;
      const prev = counts.get(text);
      if (prev) prev.count += 1;
      else counts.set(text, { text, label: text, count: 1 });
    });
  });
  return [...counts.values()]
    .sort((a, b) => (b.count - a.count) || a.text.localeCompare(b.text, 'th'))
    .slice(0, Math.max(1, limit));
}

/**
 * Exercise entries counted from full history (preferred chip text: ท่า,แคล).
 * @returns {{ text: string, label: string, count: number }[]}
 */
export function listExerciseHistoryFrequent(calorie, limit = FREQ_TOP) {
  const sheet = normalizeCalorie(calorie);
  const counts = new Map();
  sheet.days.forEach((day) => {
    normalizeExercises(day?.exercises).forEach((cell) => {
      const p = parseExerciseCell(cell);
      if (p.empty) return;
      const pose = String(p.label || '').trim().slice(0, 40);
      if (pose && looksLikeMealFragment(pose)) return;
      const text = pose ? `${pose},${p.burn}` : String(p.burn);
      const label = text;
      const prev = counts.get(text);
      if (prev) prev.count += 1;
      else counts.set(text, { text, label, count: 1 });
    });
  });
  return [...counts.values()]
    .sort((a, b) => (b.count - a.count) || a.text.localeCompare(b.text, 'th'))
    .slice(0, Math.max(1, limit));
}

/** YYYY-MM-DD in Asia/Bangkok (en-CA → YYYY-MM-DD). */
const DAY_KEY_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const DATE_KEY_CACHE = new Map();

export function toDateKey(date) {
  if (typeof date === 'string') {
    const hit = DATE_KEY_CACHE.get(date);
    if (hit !== undefined) return hit;
    const d = new Date(date);
    if (Number.isNaN(d.getTime())) return toDateKey(new Date(nowMs()));
    const key = DAY_KEY_FMT.format(d);
    if (DATE_KEY_CACHE.size > 4000) DATE_KEY_CACHE.clear();
    DATE_KEY_CACHE.set(date, key);
    return key;
  }
  const d = arguments.length === 0
    ? new Date(nowMs())
    : (date instanceof Date ? date : new Date(date));
  if (Number.isNaN(d.getTime())) return toDateKey(new Date(nowMs()));
  return DAY_KEY_FMT.format(d);
}

export function parseDateKey(key) {
  const m = String(key || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  // Bangkok noon (UTC 05:00) — stable across device TZ; local-midnight breaks
  // toDateKey(parseDateKey(k)) on UTC+8/+9 (returns k−1).
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 5, 0, 0));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Age in full years on a given date (Date or YYYY-MM-DD). */
export function ageFromBirthDate(birthDate, onDate = new Date()) {
  const b = typeof birthDate === 'string' ? parseDateKey(birthDate) : birthDate;
  if (!b) return null;
  let on = onDate instanceof Date ? onDate : parseDateKey(onDate);
  if (!on) on = new Date();
  let age = on.getUTCFullYear() - b.getUTCFullYear();
  const m = on.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && on.getUTCDate() < b.getUTCDate())) age -= 1;
  if (age < 0 || age > 120) return null;
  return age;
}

/** Prefer birthDate; migrate legacy `age` → approx Jan 1. */
export function resolveBirthDate(src = {}) {
  if (src.birthDate && parseDateKey(src.birthDate)) {
    return toDateKey(parseDateKey(src.birthDate));
  }
  const age = clampNum(src.age, 10, 100, DEFAULT_AGE);
  const y = new Date().getFullYear() - Math.round(age);
  return `${y}-01-01`;
}

function normalizeFreqList(raw) {
  const src = Array.isArray(raw) ? raw : [];
  const out = [];
  const seen = new Set();
  for (const item of src) {
    if (!item || typeof item !== 'object') continue;
    const text = String(item.text || '').trim().slice(0, 48);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    const label = String(item.label || text).trim().slice(0, 28);
    const count = Math.max(1, Math.round(Number(item.count) || 1));
    const lastAt = String(item.lastAt || '').slice(0, 40);
    out.push({ text, label, count, lastAt });
  }
  out.sort((a, b) => {
    if ((b.count || 0) !== (a.count || 0)) return (b.count || 0) - (a.count || 0);
    return String(b.lastAt || '').localeCompare(String(a.lastAt || ''));
  });
  return out.slice(0, FREQ_TOP);
}

function newestFreqLastAtMs(list) {
  let max = 0;
  for (const item of list || []) {
    const t = stampMs(item?.lastAt);
    if (t > max) max = t;
  }
  return max;
}

/**
 * Union freqMeals / freqMus by text. Keep the higher count and newer lastAt.
 * A newer explicit clear stamp drops items whose lastAt is not after the clear.
 */
export function mergeFreqLists(aRaw, bRaw, aClearedAt = '', bClearedAt = '') {
  const a = normalizeFreqList(aRaw);
  const b = normalizeFreqList(bRaw);
  const clearMs = Math.max(stampMs(aClearedAt), stampMs(bClearedAt));
  const byText = new Map();
  for (const item of [...a, ...b]) {
    const prev = byText.get(item.text);
    if (!prev) {
      byText.set(item.text, { ...item });
      continue;
    }
    const newer = compareStamp(item.lastAt, prev.lastAt) >= 0 ? item : prev;
    byText.set(item.text, {
      text: item.text,
      label: newer.label || prev.label || item.text,
      count: Math.max(prev.count || 0, item.count || 0),
      lastAt: newer.lastAt || prev.lastAt || '',
    });
  }
  let out = [...byText.values()];
  if (clearMs > 0) {
    out = out.filter((item) => stampMs(item.lastAt) > clearMs);
  }
  const clearedAt = stampMs(aClearedAt) >= stampMs(bClearedAt)
    ? (aClearedAt || bClearedAt || '')
    : (bClearedAt || aClearedAt || '');
  return {
    list: normalizeFreqList(out),
    clearedAt,
  };
}

/**
 * Do not let an incoming [] wipe a populated list unless a newer clear stamp
 * says the user cleared it.
 */
export function guardFreqList(prevList, nextList, nextClearedAt = '') {
  const prev = normalizeFreqList(prevList);
  const next = normalizeFreqList(nextList);
  if (next.length) return next;
  if (!prev.length) return next;
  const clearMs = stampMs(nextClearedAt);
  if (clearMs > 0 && clearMs >= newestFreqLastAtMs(prev)) return next;
  return prev;
}

export function withLogbook(calorie, nextLogbook) {
  const sheet = normalizeCalorie(calorie);
  return {
    ...sheet,
    logbook: normalizeLogbook(nextLogbook),
  };
}

/** Record a successful quick-add; keep only top FREQ_TOP by count then recency. */
export function recordFrequent(calorie, kind, text, parsed) {
  const sheet = normalizeCalorie(calorie);
  const key = kind === 'mus' ? 'freqMus' : 'freqMeals';
  const t = String(text || '').trim().slice(0, 48);
  if (!t) return sheet;
  let label = '';
  if (kind === 'mus') {
    label = parsed?.label
      ? `${String(parsed.label).slice(0, 16)} ${parsed.burn}`
      : String(parsed?.burn ?? t);
  } else {
    const cal = Number.isFinite(parsed?.cal) ? Math.round(parsed.cal) : '';
    const prot = Number.isFinite(parsed?.prot) ? Math.round(parsed.prot) : 0;
    const pair = cal === '' ? t : `${cal},${prot}`;
    label = parsed?.label
      ? `${String(parsed.label).slice(0, 14)} ${pair}`
      : pair;
  }
  label = String(label).trim().slice(0, 28);
  const list = [...(sheet[key] || [])];
  const idx = list.findIndex((x) => x.text === t);
  if (idx >= 0) {
    list[idx] = {
      ...list[idx],
      label: label || list[idx].label,
      count: (list[idx].count || 0) + 1,
      lastAt: nowIso(),
    };
  } else {
    list.push({ text: t, label: label || t, count: 1, lastAt: nowIso() });
  }
  list.sort((a, b) => {
    if ((b.count || 0) !== (a.count || 0)) return (b.count || 0) - (a.count || 0);
    return String(b.lastAt || '').localeCompare(String(a.lastAt || ''));
  });
  return {
    ...sheet,
    [key]: list.slice(0, FREQ_TOP),
    updatedAt: nowIso(),
  };
}

export function topFrequent(calorie, kind) {
  const sheet = normalizeCalorie(calorie);
  const list = kind === 'mus' ? sheet.freqMus : sheet.freqMeals;
  // Defensive re-sort: most used first (count ↓, then recency).
  return [...(list || [])].sort((a, b) => {
    if ((b.count || 0) !== (a.count || 0)) return (b.count || 0) - (a.count || 0);
    return String(b.lastAt || '').localeCompare(String(a.lastAt || ''));
  });
}

/** Compact date: D/M/YY (no leading zeros). */
export function formatDateDisplay(dateKey) {
  const d = parseDateKey(dateKey);
  if (!d) return String(dateKey || '');
  return `${d.getUTCDate()}/${d.getUTCMonth() + 1}/${String(d.getUTCFullYear()).slice(-2)}`;
}

/** Day-of-month (1–31) only — month/year come from the month header above. */
export function dayNumberFromKey(dateKey) {
  const d = parseDateKey(dateKey);
  if (!d) return '';
  return String(d.getUTCDate());
}

export function thaiDayName(dateKey) {
  const d = parseDateKey(dateKey);
  if (!d) return '';
  return THAI_DAYS_SHORT[d.getUTCDay()] || '';
}

/** 'YYYY-MM' from a date key. */
export function monthKeyFromDate(dateKey) {
  const d = parseDateKey(dateKey);
  if (!d) return String(dateKey || '').slice(0, 7);
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${d.getUTCFullYear()}-${m}`;
}

/** Initial / incremental window for the calorie table (calendar months). */
export const CAL_TABLE_INITIAL_MONTHS = 3;
export const CAL_TABLE_LOAD_MONTHS = 3;
/** Cap only for render/totals — normalizeCalorie keeps all days. */
export const MAX_RENDER_DAYS = 400;

/**
 * Newest-first rows → keep days in the newest N calendar months.
 * @returns {{ rows: object[], monthKeys: string[], hasMore: boolean, totalMonths: number }}
 */
export function sliceRowsByMonthCount(rows, monthCount) {
  if (!rows?.length || monthCount <= 0) {
    return { rows: [], monthKeys: [], hasMore: false, totalMonths: 0 };
  }
  const monthKeys = [];
  for (const r of rows) {
    const k = r.monthKey || monthKeyFromDate(r.date);
    if (!monthKeys.includes(k)) monthKeys.push(k);
  }
  const allowed = new Set(monthKeys.slice(0, monthCount));
  const sliced = rows.filter((r) => allowed.has(r.monthKey || monthKeyFromDate(r.date)));
  return {
    rows: sliced,
    monthKeys,
    hasMore: monthKeys.length > monthCount,
    totalMonths: monthKeys.length,
  };
}

/** Table date cell: always D/M (e.g. 24/9). */
export function formatDateTableCell(dateKey, _prevDateKey = '') {
  const d = parseDateKey(dateKey);
  if (!d) return String(dateKey || '');
  return `${d.getUTCDate()}/${d.getUTCMonth() + 1}`;
}

export function formatMonthLabel(monthKey) {
  const m = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return String(monthKey || '');
  const month = Number(m[2]);
  const name = THAI_MONTHS_SHORT[month - 1] || m[2];
  return `${name} ${m[1].slice(-2)}`;
}

function emptyTotals() {
  return {
    addCal: 0,
    prot: 0,
    balance: 0,
    blKg: null,
    base: 0,
    bsum: 0,
    mus: 0,
    days: 0,
  };
}

function accumulateTotals(into, metrics) {
  into.addCal += metrics.addCal || 0;
  into.prot += metrics.prot || 0;
  into.balance += metrics.balance || 0;
  into.base += metrics.base || 0;
  into.bsum += metrics.bsum || 0;
  into.mus += metrics.mus || 0;
  into.days += 1;
}

function finalizeTotals(raw, kcalPerKg, proteinFactor) {
  const balance = raw.balance;
  return {
    addCal: round(raw.addCal, 0),
    prot: round(raw.prot, 1),
    balance: round(balance, 0),
    blKg: kcalPerKg ? round(balance / kcalPerKg, 2) : null,
    base: round(raw.base, 0),
    bsum: round(raw.bsum, 0),
    mus: round(raw.mus, 0),
    days: raw.days,
    proteinFactor,
  };
}

/**
 * Mifflin–St Jeor BMR (kcal/day).
 * male: 10w + 6.25h - 5a + 5 · female: 10w + 6.25h - 5a - 161
 */
export function computeBmr({ weightKg, heightCm, ageYears, sex } = {}) {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return null;
  if (!Number.isFinite(heightCm) || heightCm < 100) return null;
  if (!Number.isFinite(ageYears) || ageYears < 10) return null;
  const offset = sex === 'female' ? -161 : 5;
  return Math.round(10 * weightKg + 6.25 * heightCm - 5 * ageYears + offset);
}

/** Lean body mass from weight + body-fat %. */
export function computeLbm(weightKg, bodyFatPct) {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return null;
  if (!Number.isFinite(bodyFatPct) || bodyFatPct < 3 || bodyFatPct > 60) return null;
  return round(weightKg * (1 - bodyFatPct / 100), 2);
}

/**
 * Katch–McArdle BMR from lean mass (preferred when body-fat % is known).
 * BMR = 370 + 21.6 × LBM(kg)
 */
export function computeBmrKatch(lbmKg) {
  if (!Number.isFinite(lbmKg) || lbmKg <= 0) return null;
  return Math.round(370 + 21.6 * lbmKg);
}

export const ACTIVITY_LEVELS = {
  sedentary: { id: 'sedentary', label: 'นั่งทำงาน · ออกน้อย', factor: 1.2 },
  light: { id: 'light', label: 'เบา 1–3 วัน/สัปดาห์', factor: 1.375 },
  moderate: { id: 'moderate', label: 'ปานกลาง 3–5 วัน/สัปดาห์', factor: 1.55 },
  active: { id: 'active', label: 'หนัก 6–7 วัน/สัปดาห์', factor: 1.725 },
  very: { id: 'very', label: 'หนักมาก / งานกายแรง', factor: 1.9 },
};

export const GOAL_MODES = {
  classic: { id: 'classic', label: 'เดิม · ×กก. + BMR' },
  tdee: { id: 'tdee', label: 'TDEE · จากไขมัน%' },
  fixed: { id: 'fixed', label: 'กำหนดตายตัว' },
};

export const TDEE_BIAS = {
  cut: { id: 'cut', label: 'ลดไขมัน (−15%)', factor: 0.85 },
  maintain: { id: 'maintain', label: 'รักษาน้ำหนัก', factor: 1 },
  bulk: { id: 'bulk', label: 'เพิ่มมวล (+10%)', factor: 1.1 },
};

export function normalizeGoalMode(raw) {
  const s = String(raw || '').trim();
  if (s === 'tdee' || s === 'fixed') return s;
  return 'classic';
}

export function normalizeActivityLevel(raw) {
  const s = String(raw || '').trim();
  return ACTIVITY_LEVELS[s] ? s : 'moderate';
}

export function normalizeTdeeBias(raw) {
  const s = String(raw || '').trim();
  return TDEE_BIAS[s] ? s : 'maintain';
}

/**
 * Resolve daily nutrition targets for a day.
 * classic — protein = weight × proteinFactor; no fixed kcal goal (balance vs BMR+burn)
 * tdee    — Katch–McArdle (or Mifflin fallback) × activity × bias → kcal; macros derived
 * fixed   — user-set kcal / protein / carb / fat
 */
export function resolveNutritionGoals(sheet = {}, day = null) {
  const mode = normalizeGoalMode(sheet.goalMode);
  const weight = resolveDayWeight(day || {}, sheet);
  const ageYears =
    ageFromBirthDate(sheet?.birthDate, day?.date || toDateKey())
    ?? (Number.isFinite(sheet?.age) ? sheet.age : null);
  const mifflin = computeBmr({
    weightKg: weight,
    heightCm: sheet?.heightCm,
    ageYears,
    sex: sheet?.sex,
  });
  const bodyFatPct = resolveDayBodyFat(day, sheet);
  const lbm = computeLbm(weight, bodyFatPct);
  const katch = computeBmrKatch(lbm);
  const bmr = katch ?? mifflin;
  const activityId = normalizeActivityLevel(sheet.activityLevel);
  const activityFactor = ACTIVITY_LEVELS[activityId].factor;
  const tdee = bmr != null ? Math.round(bmr * activityFactor) : null;
  const biasId = normalizeTdeeBias(sheet.tdeeBias);
  const biasFactor = TDEE_BIAS[biasId].factor;

  const empty = {
    mode,
    weight,
    bodyFatPct,
    lbm,
    bmr,
    bmrSource: katch != null ? 'katch' : (mifflin != null ? 'mifflin' : null),
    activityLevel: activityId,
    activityFactor,
    tdee,
    tdeeBias: biasId,
    goalKcal: null,
    goalProtG: null,
    goalCarbG: null,
    goalFatG: null,
    hint: '',
  };

  if (mode === 'classic') {
    const pf = Number.isFinite(sheet.proteinFactor) ? sheet.proteinFactor : DEFAULT_PROTEIN_FACTOR;
    const goalProtG = weight != null ? round(weight * pf, 1) : null;
    return {
      ...empty,
      goalProtG,
      hint: goalProtG != null ? `โปรตีน ${goalProtG} ก = น้ำหนัก × ${pf}` : 'ใส่น้ำหนักเพื่อคำนวณเป้าโปรตีน',
    };
  }

  if (mode === 'fixed') {
    const goalKcal = normalizeOptionalGoal(sheet.fixedKcal, 800, 6000);
    const goalProtG = normalizeOptionalGoal(sheet.fixedProtG, 1, 400);
    const goalCarbG = normalizeOptionalGoal(sheet.fixedCarbG, 0, 800);
    const goalFatG = normalizeOptionalGoal(sheet.fixedFatG, 0, 300);
    return {
      ...empty,
      goalKcal: goalKcal != null ? Math.round(goalKcal) : null,
      goalProtG: goalProtG != null ? round(goalProtG, 1) : null,
      goalCarbG: goalCarbG != null ? round(goalCarbG, 1) : null,
      goalFatG: goalFatG != null ? round(goalFatG, 1) : null,
      hint: 'เป้าตายตัวจากที่ตั้งไว้',
    };
  }

  // tdee
  if (tdee == null) {
    return {
      ...empty,
      hint: bodyFatPct == null
        ? 'ใส่ไขมัน% + น้ำหนัก/ส่วนสูง/วันเกิด เพื่อคำนวณ TDEE'
        : 'ใส่น้ำหนัก/ส่วนสูง/วันเกิด เพื่อคำนวณ TDEE',
    };
  }
  const goalKcal = Math.round(tdee * biasFactor);
  // Protein: user factor × LBM when possible, else × bodyweight (default 2.0 g/kg).
  const tdeePf = clampNum(sheet.tdeeProteinFactor, 0.5, 4, DEFAULT_TDEE_PROTEIN_FACTOR);
  let goalProtG = null;
  let protBase = null;
  if (lbm != null) {
    goalProtG = round(lbm * tdeePf, 1);
    protBase = 'LBM';
  } else if (weight != null) {
    goalProtG = round(weight * tdeePf, 1);
    protBase = 'กก.';
  }
  const protKcal = goalProtG != null ? goalProtG * 4 : 0;
  // Fat ≈ 25% of goal kcal
  let goalFatG = round((goalKcal * 0.25) / 9, 1);
  let fatKcal = goalFatG * 9;
  let carbKcal = goalKcal - protKcal - fatKcal;
  if (carbKcal < 0) {
    // Scale fat down if protein alone overshoots.
    goalFatG = round(Math.max(0, (goalKcal - protKcal) * 0.25) / 9, 1);
    fatKcal = goalFatG * 9;
    carbKcal = Math.max(0, goalKcal - protKcal - fatKcal);
  }
  const goalCarbG = round(carbKcal / 4, 1);
  const protHint = goalProtG != null
    ? `โปรตีน ${goalProtG} ก = ${tdeePf}×${protBase}`
    : null;
  return {
    ...empty,
    goalKcal,
    goalProtG,
    goalCarbG,
    goalFatG,
    tdeeProteinFactor: tdeePf,
    hint: [
      katch != null
        ? `TDEE ${tdee} · BMR Katch ${bmr} · ${TDEE_BIAS[biasId].label}`
        : `TDEE ${tdee} · BMR Mifflin ${bmr} (ยังไม่มีไขมัน%) · ${TDEE_BIAS[biasId].label}`,
      protHint,
    ].filter(Boolean).join(' · '),
  };
}

export function computeBmi(weightKg, heightCm) {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return null;
  if (!Number.isFinite(heightCm) || heightCm < 100) return null;
  const m = heightCm / 100;
  return round(weightKg / (m * m), 1);
}

/** Weight for a day: own value, else nearest older day, else any known. */
export function resolveDayWeight(day, sheet) {
  if (Number.isFinite(day?.weight) && day.weight > 0) return day.weight;
  const days = Array.isArray(sheet?.days) ? sheet.days : [];
  const older = days
    .filter((d) => d.date < day?.date && Number.isFinite(d.weight) && d.weight > 0)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  if (older[0]) return older[0].weight;
  const any = days.find((d) => Number.isFinite(d.weight) && d.weight > 0);
  return any?.weight ?? null;
}

/** Body-fat % for a day: own value, else nearest older logged day, else the settings value. */
export function resolveDayBodyFat(day, sheet) {
  if (Number.isFinite(day?.bodyFat)) return day.bodyFat;
  const days = Array.isArray(sheet?.days) ? sheet.days : [];
  const date = day?.date || '9999-12-31';
  const older = days
    .filter((d) => d.date <= date && Number.isFinite(d.bodyFat))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  if (older[0]) return older[0].bodyFat;
  return normalizeOptionalGoal(sheet?.bodyFatPct, 3, 60);
}

/** Auto base (BMR) for a day from that day's weight + body profile. */
export function resolveDayBase(day, sheet) {
  const weight = resolveDayWeight(day, sheet);
  const ageYears =
    ageFromBirthDate(sheet?.birthDate, day?.date || toDateKey())
    ?? (Number.isFinite(sheet?.age) ? sheet.age : null);
  const bmr = computeBmr({
    weightKg: weight,
    heightCm: sheet?.heightCm,
    ageYears,
    sex: sheet?.sex,
  });
  if (bmr != null) return bmr;
  const fb = Number.isFinite(sheet?.defaultBase) ? sheet.defaultBase : DEFAULT_BASE_KCAL;
  return Math.round(fb);
}

/**
 * Last non-null waist / weight walking newest → oldest. Base is always derived.
 * @param {object} calorie
 * @param {{ before?: string }} [opts] — when `before` is a YYYY-MM-DD key, only
 *   consider rows with `date < before` (so a new past row carries from the
 *   nearest *earlier* day, not a later one).
 */
export function lastKnownBody(calorie, opts = {}) {
  const sheet = normalizeCalorie(calorie);
  const before = String(opts?.before || '').slice(0, 10);
  const hasBefore = /^\d{4}-\d{2}-\d{2}$/.test(before);
  let waist = null;
  let weight = null;
  let waistAt = '';
  let weightAt = '';
  let waistCarryAt = '';
  let weightCarryAt = '';
  let waistSourceDate = '';
  let weightSourceDate = '';
  for (const d of sheet.days) {
    if (hasBefore && !(String(d.date || '') < before)) continue;
    if (waist == null && Number.isFinite(d.waist)) {
      waist = d.waist;
      waistAt = d.waistAt || '';
      waistCarryAt = carryStampForField(d, 'waist');
      waistSourceDate = d.date || '';
    }
    if (weight == null && Number.isFinite(d.weight)) {
      weight = d.weight;
      weightAt = d.weightAt || '';
      weightCarryAt = carryStampForField(d, 'weight');
      weightSourceDate = d.date || '';
    }
    if (waist != null && weight != null) break;
  }
  const base = resolveDayBase({
    weight,
    waist,
    date: hasBefore ? before : toDateKey(),
  }, sheet);
  return {
    waist, weight, base, waistAt, weightAt,
    waistCarryAt, weightCarryAt, waistSourceDate, weightSourceDate,
  };
}

export function createEmptyCalorie(overrides = {}) {
  return normalizeCalorie({
    version: CALORIE_PAYLOAD_VERSION,
    updatedAt: '',
    proteinFactor: DEFAULT_PROTEIN_FACTOR,
    kcalPerKg: DEFAULT_KCAL_PER_KG,
    defaultBase: DEFAULT_BASE_KCAL,
    heightCm: DEFAULT_HEIGHT_CM,
    birthDate: DEFAULT_BIRTH_DATE,
    sex: DEFAULT_SEX,
    goalWaistCm: null,
    goalWeightKg: null,
    days: [],
    freqMeals: [],
    freqMus: [],
    ...overrides,
  });
}

/** Optional numeric goal — empty/invalid → null (unset). */
function normalizeOptionalGoal(raw, min, max) {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  if (n < min || n > max) return null;
  return round(n, 1);
}

/**
 * Progress toward a lower-is-better body goal (waist / weight).
 * remaining > 0 = still above goal; ≤ 0 = at/under goal.
 */
export function computeBodyGoalProgress(current, goal) {
  if (!Number.isFinite(goal) || goal <= 0) {
    return { set: false, current: Number.isFinite(current) ? current : null, goal: null };
  }
  const cur = Number.isFinite(current) ? current : null;
  if (cur == null) {
    return { set: true, current: null, goal, remaining: null, met: false, pct: null };
  }
  const remaining = round(cur - goal, 1);
  const met = remaining <= 0;
  // How far from a soft start (goal + 20% or +10 units) — for a simple bar.
  const span = Math.max(goal * 0.2, 10);
  const pct = met ? 100 : Math.max(0, Math.min(99, round((1 - remaining / span) * 100, 0)));
  return { set: true, current: cur, goal, remaining, met, pct };
}

/** Compact store: keep used meals + pad to MIN; drop trailing empties beyond MIN. */
export function normalizeMeals(raw) {
  const src = Array.isArray(raw) ? raw : [];
  const cells = src
    .slice(0, MAX_MEAL_SLOTS)
    .map((s) => String(s ?? '').trim().slice(0, 32));
  let lastUsed = -1;
  cells.forEach((c, i) => {
    // parseMealCell marks every non-blank string as present.
    if (c) lastUsed = i;
  });
  const need = Math.min(MAX_MEAL_SLOTS, Math.max(MIN_MEAL_SLOTS, lastUsed + 2));
  const out = [];
  for (let i = 0; i < need; i += 1) out.push(cells[i] || '');
  return out;
}

/** Cap for durable applied pending-op ids on the calorie payload (ring). */
export const OP_LOG_MAX = 2000;
const OP_LOG_MAX_AGE_MS = 7 * 86400000;

/** Coerce / dedupe / trim applied-op id list; accept legacy string ids or {id,at}. */
export function normalizeOpLog(raw) {
  const src = Array.isArray(raw) ? raw : [];
  const out = [];
  const seen = new Set();
  const cutoff = nowMs() - OP_LOG_MAX_AGE_MS;
  for (const item of src) {
    let id = '';
    let at = '';
    if (typeof item === 'string') {
      id = item.trim().slice(0, 64);
      at = '';
    } else if (item && typeof item === 'object') {
      id = String(item.id || '').trim().slice(0, 64);
      at = String(item.at || '').trim();
    }
    if (!id || seen.has(id)) continue;
    if (at && stampMs(at) < cutoff) continue;
    seen.add(id);
    out.push({ id, at: at || nowIso() });
  }
  return out.length > OP_LOG_MAX ? out.slice(-OP_LOG_MAX) : out;
}

/**
 * Union applied-op ids from either side (remote-then-local order, dedupe, capped).
 * Survives mergeCalorieByUpdatedAt so a device that marked ops at enqueue time
 * still skips them after a cloud merge.
 */
export function mergeOpLogs(localRaw, remoteRaw) {
  return normalizeOpLog([...(Array.isArray(remoteRaw) ? remoteRaw : []), ...(Array.isArray(localRaw) ? localRaw : [])]);
}

/**
 * Keep trailing empty slots that carry a clear stamp — trimming them would
 * drop the stamp and let the other device's older value come back.
 */
function padMealsToStamps(meals, mealsAt) {
  const at = Array.isArray(mealsAt) ? mealsAt : [];
  let last = -1;
  at.forEach((s, i) => { if (s) last = i; });
  const out = [...meals];
  while (out.length <= last && out.length < MAX_MEAL_SLOTS) out.push('');
  return out;
}

/** Ensure editable length with one empty slot when possible. */
export function expandMealsForEdit(raw) {
  const meals = normalizeMeals(raw);
  const full = meals.every((c) => !parseMealCell(c).empty);
  if (full && meals.length < MAX_MEAL_SLOTS) meals.push('');
  return meals;
}

/** Shared column count for table header across all days. */
export function mealColumnCount(calorie) {
  // Column count only depends on meal cells, so skip a full sheet normalize.
  rememberTreeCardioLabels(treeMoveIndex(normalizeMuscleTree(calorie?.muscleTree)));
  const days = Array.isArray(calorie?.days) ? calorie.days : [];
  let maxUsed = 0;
  for (const d of days) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.meals)) continue;
    const n = Math.min(d.meals.length, MAX_MEAL_SLOTS);
    for (let i = n - 1; i >= maxUsed; i -= 1) {
      if (String(d.meals[i] ?? '').trim().slice(0, 32)) {
        maxUsed = i + 1;
        break;
      }
    }
  }
  return Math.min(MAX_MEAL_SLOTS, Math.max(MIN_MEAL_SLOTS, maxUsed + 1));
}

/**
 * Lossless day-row stamp encoding for Firestore: "~" + epochMs.toString(36).
 * "+" (mealsPrev typed-into-empty marker) and "" pass through untouched.
 * Accepts legacy ISO forever; already-compact input is idempotent.
 */
export function compactStamp(s) {
  const raw = String(s ?? '');
  if (!raw) return '';
  if (raw === '+') return '+';
  if (raw.charAt(0) === '~') {
    const ms = parseInt(raw.slice(1), 36);
    if (Number.isFinite(ms) && ms > 0) return `~${ms.toString(36)}`;
    return raw;
  }
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return raw;
  return `~${ms.toString(36)}`;
}

/** Inverse of compactStamp — always yields canonical ISO (or "+" / "" / garbage as-is). */
const EXPAND_STAMP_CACHE = new Map();

export function expandStamp(s) {
  const raw = String(s ?? '');
  if (!raw) return '';
  if (raw === '+') return '+';
  const hit = EXPAND_STAMP_CACHE.get(raw);
  if (hit !== undefined) return hit;
  const out = expandStampUncached(raw);
  if (EXPAND_STAMP_CACHE.size > 20000) EXPAND_STAMP_CACHE.clear();
  EXPAND_STAMP_CACHE.set(raw, out);
  return out;
}

function expandStampUncached(raw) {
  if (raw.charAt(0) === '~') {
    const ms = parseInt(raw.slice(1), 36);
    if (!Number.isFinite(ms) || ms <= 0) return raw;
    return new Date(ms).toISOString();
  }
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return raw;
  return new Date(ms).toISOString();
}

function trimTrailingEmpty(arr) {
  const out = Array.isArray(arr) ? arr.slice() : [];
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

/** Drop null/blank/empty fields + encode stamps; id is derived on read. */
export function compactDayRowForStorage(day, { treeLabels = null } = {}) {
  const d = day && typeof day === 'object' ? day : {};
  const mealsIn = Array.isArray(d.meals) ? d.meals.map((c) => String(c ?? '')) : [];
  const atIn = Array.isArray(d.mealsAt) ? d.mealsAt.map((s) => String(s ?? '')) : [];
  const prevIn = Array.isArray(d.mealsPrev) ? d.mealsPrev.map((s) => String(s ?? '')) : [];
  const maxLen = Math.max(mealsIn.length, atIn.length, prevIn.length);
  let last = -1;
  for (let i = 0; i < maxLen; i += 1) {
    if (String(mealsIn[i] || '').trim() || atIn[i] || prevIn[i]) last = i;
  }
  let meals = last < 0 ? [] : mealsIn.slice(0, last + 1);
  let mealsAt = last < 0 ? [] : atIn.slice(0, last + 1);
  let mealsPrev = last < 0 ? [] : prevIn.slice(0, last + 1);
  while (meals.length < last + 1) meals.push('');
  while (mealsAt.length < last + 1) mealsAt.push('');
  while (mealsPrev.length < last + 1) mealsPrev.push('');
  meals = trimTrailingEmpty(meals);
  mealsAt = trimTrailingEmpty(mealsAt.map(compactStamp));
  mealsPrev = trimTrailingEmpty(mealsPrev.map(compactStamp));

  const out = { date: String(d.date || '') };
  if (d.waist != null && d.waist !== '') out.waist = d.waist;
  if (d.weight != null && d.weight !== '') out.weight = d.weight;
  if (d.bodyFat != null && d.bodyFat !== '') out.bodyFat = d.bodyFat;
  if (d.neck != null && d.neck !== '') out.neck = d.neck;
  if (d.mus != null && d.mus !== '') out.mus = d.mus;
  if (d.base != null && d.base !== '') out.base = d.base;
  const note = String(d.note || '');
  if (note) out.note = note;
  const exercises = Array.isArray(d.exercises) ? d.exercises : [];
  if (exercises.length) out.exercises = exercises;
  if (meals.length) out.meals = meals;
  if (mealsAt.length) out.mealsAt = mealsAt;
  if (mealsPrev.length) out.mealsPrev = mealsPrev;

  const exAtPruned = pruneExAt(d.exAt, { treeLabels, now: nowMs() });
  if (exAtPruned.length) {
    out.exAt = exAtPruned.map((raw) => {
      const p = parseExAtEntry(raw);
      return p ? formatExAtEntryCompact(p) : '';
    }).filter(Boolean);
  }

  const exOrder = normalizeExOrder(d.exOrder);
  if (exOrder.length) out.exOrder = exOrder;

  for (const key of [
    'waistAt', 'weightAt', 'bodyFatAt', 'neckAt',
    'waistMt', 'weightMt', 'bodyFatMt', 'neckMt',
    'musAt', 'noteAt', 'exOrderAt', 'updatedAt',
  ]) {
    const c = compactStamp(d[key] || '');
    if (c) out[key] = c;
  }
  return out;
}

/** Compact calorie.bodyFatEst for storage (strip empties). */
function calorieBodyFatEstCompact(est) {
  const n = normalizeBodyFatEst(est);
  const out = {
    rfmMult: n.rfmMult,
    navyMult: n.navyMult,
  };
  if (n.calibrations.length) out.calibrations = n.calibrations;
  return out;
}

/**
 * Compact calorie.days for Firestore (drops/trims + ~base36 stamps).
 * Sets compactV=1. Does NOT touch calorie.updatedAt / profileAt / homePinsAt / muscleTreeAt.
 */
export function compactCalorieForStorage(calorie) {
  if (!calorie || typeof calorie !== 'object') return calorie;
  const treeLabels = new Set(treeMoveIndex(normalizeMuscleTree(calorie.muscleTree)).keys());
  const days = Array.isArray(calorie.days)
    ? calorie.days.map((d) => compactDayRowForStorage(d, { treeLabels }))
    : [];
  const out = { ...calorie, days, compactV: 1 };
  if (hasMeaningfulBodyFatEst(calorie.bodyFatEst)) {
    out.bodyFatEst = calorieBodyFatEstCompact(calorie.bodyFatEst);
  } else {
    delete out.bodyFatEst;
  }
  const logbook = compactLogbookForStorage(calorie.logbook);
  if (logbook) out.logbook = logbook;
  else delete out.logbook;
  return out;
}

export function createDayRow(partial = {}) {
  const date = partial.date ? toDateKey(partial.date) : toDateKey();
  const updatedAt = expandStamp(partial.updatedAt || '');
  // Expand mealsAt before pad so trailing clear-stamps still extend meals.
  const mealsAtRaw = Array.isArray(partial.mealsAt)
    ? partial.mealsAt.map((s) => expandStamp(s || ''))
    : partial.mealsAt;
  const meals = padMealsToStamps(normalizeMeals(partial.meals), mealsAtRaw);
  return {
    // Always date-derived — legacy UUIDs drop on normalize so push/id checks agree.
    id: `day-${date}`,
    date,
    waist: partial.waist == null || partial.waist === '' ? null : Number(partial.waist),
    weight: partial.weight == null || partial.weight === '' ? null : Number(partial.weight),
    bodyFat: partial.bodyFat == null || partial.bodyFat === '' ? null : Number(partial.bodyFat),
    neck: partial.neck == null || partial.neck === '' ? null : Number(partial.neck),
    meals,
    mealsAt: normalizeMealsAt(mealsAtRaw, meals, updatedAt),
    mealsPrev: normalizeMealsPrev(partial.mealsPrev, meals),
    mus: partial.mus == null || partial.mus === '' ? null : Number(partial.mus),
    exercises: normalizeExercises(partial.exercises),
    exAt: normalizeExAt(partial.exAt),
    exOrder: normalizeExOrder(partial.exOrder),
    base: partial.base == null || partial.base === '' ? null : Number(partial.base),
    note: String(partial.note || '').slice(0, 200),
    waistAt: expandStamp(partial.waistAt || ''),
    weightAt: expandStamp(partial.weightAt || ''),
    bodyFatAt: expandStamp(partial.bodyFatAt || ''),
    neckAt: expandStamp(partial.neckAt || ''),
    waistMt: expandStamp(partial.waistMt || ''),
    weightMt: expandStamp(partial.weightMt || ''),
    bodyFatMt: expandStamp(partial.bodyFatMt || ''),
    neckMt: expandStamp(partial.neckMt || ''),
    musAt: expandStamp(partial.musAt || ''),
    noteAt: expandStamp(partial.noteAt || ''),
    exOrderAt: expandStamp(partial.exOrderAt || ''),
    // Do NOT fabricate a "now" stamp for existing rows — that lets stale
    // legacy data win merges against genuinely newer cloud content.
    updatedAt,
  };
}

/**
 * Align per-slot meal edit times to the meal cells. A provided stamp is kept
 * even for an empty cell (that empty = an intentional clear), while a slot
 * with no stamp falls back to the day stamp only when it has content.
 */
function normalizeMealsAt(mealsAt, meals, fallbackAt) {
  const at = Array.isArray(mealsAt) ? mealsAt : [];
  const fb = expandStamp(fallbackAt || '');
  return meals.map((cell, i) => {
    if (at[i]) return expandStamp(String(at[i])).slice(0, 40);
    if (!String(cell || '').trim()) return '';
    return fb ? fb.slice(0, 40) : '';
  });
}

/**
 * Per-slot origin of the current meal: '+' = typed into an empty slot,
 * otherwise the stamp of the value it replaced ('' = unknown / legacy).
 * Lets a merge tell two devices' concurrent adds apart from a real edit.
 */
function normalizeMealsPrev(mealsPrev, meals) {
  const prev = Array.isArray(mealsPrev) ? mealsPrev : [];
  return meals.map((_, i) => expandStamp(String(prev[i] || '')).slice(0, 40));
}

export function normalizeDayRow(raw, fallbackBase = DEFAULT_BASE_KCAL) {
  if (!raw || typeof raw !== 'object') {
    return createDayRow({ base: fallbackBase });
  }
  const row = createDayRow(raw);
  if (!Number.isFinite(row.waist)) row.waist = null;
  if (!Number.isFinite(row.weight)) row.weight = null;
  if (!Number.isFinite(row.bodyFat) || row.bodyFat < 3 || row.bodyFat > 60) row.bodyFat = null;
  if (!Number.isFinite(row.neck) || row.neck < 25 || row.neck > 80) row.neck = null;
  if (!Number.isFinite(row.mus)) row.mus = null;
  if (!Number.isFinite(row.base)) row.base = null;
  for (const f of MEASURE_FIELDS) {
    const key = `${f}Mt`;
    if (row[key] == null) row[key] = '';
  }
  return migrateLegacyExercises(row);
}

export function normalizeCalorie(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const proteinFactor = clampNum(src.proteinFactor, 0.5, 4, DEFAULT_PROTEIN_FACTOR);
  const tdeeProteinFactor = clampNum(src.tdeeProteinFactor, 0.5, 4, DEFAULT_TDEE_PROTEIN_FACTOR);
  const kcalPerKg = clampNum(src.kcalPerKg, 1000, 20000, DEFAULT_KCAL_PER_KG);
  const defaultBase = clampNum(src.defaultBase, 800, 5000, DEFAULT_BASE_KCAL);
  const heightCm = clampNum(src.heightCm, 100, 250, DEFAULT_HEIGHT_CM);
  const birthDate = resolveBirthDate(src);
  const age =
    ageFromBirthDate(birthDate, toDateKey())
    ?? clampNum(src.age, 10, 100, DEFAULT_AGE);
  const sex = src.sex === 'female' ? 'female' : 'male';
  const muscleTree = normalizeMuscleTree(src.muscleTree);
  const moveIndex = treeMoveIndex(muscleTree);
  rememberTreeCardioLabels(moveIndex);
  const markDates = markedTreeDates(muscleTree);
  const days = (Array.isArray(src.days) ? src.days : [])
    .filter((d) => d && typeof d === 'object')
    .map((d) => {
      const row = normalizeDayRow(d, defaultBase);
      return reconcileTreeExercises(row, muscleTree, moveIndex, markDates.has(row.date));
    })
    // Newest first — easier to log today at the top.
    .sort((a, b) => (a.date > b.date ? -1 : a.date < b.date ? 1 : 0));
  return {
    version: CALORIE_PAYLOAD_VERSION,
    // Do NOT fabricate "now" — existing sheets without a stamp must merge as
    // "oldest", not as "newest".
    updatedAt: src.updatedAt || '',
    // Profile/goal edits carry their own stamp so a meal/day edit on the other
    // device cannot clobber height/sex/goals (and vice versa).
    profileAt: src.profileAt || '',
    proteinFactor: round(proteinFactor, 2),
    tdeeProteinFactor: round(tdeeProteinFactor, 2),
    kcalPerKg: Math.round(kcalPerKg),
    defaultBase: Math.round(defaultBase),
    heightCm: Math.round(heightCm),
    birthDate,
    age: Math.round(age),
    sex,
    goalWaistCm: normalizeOptionalGoal(src.goalWaistCm, 40, 200),
    goalWeightKg: normalizeOptionalGoal(src.goalWeightKg, 30, 300),
    /** Nutrition target mode: classic | tdee | fixed */
    goalMode: normalizeGoalMode(src.goalMode),
    bodyFatPct: normalizeOptionalGoal(src.bodyFatPct, 3, 60),
    activityLevel: normalizeActivityLevel(src.activityLevel),
    tdeeBias: normalizeTdeeBias(src.tdeeBias),
    fixedKcal: normalizeOptionalGoal(src.fixedKcal, 800, 6000),
    fixedProtG: normalizeOptionalGoal(src.fixedProtG, 1, 400),
    fixedCarbG: normalizeOptionalGoal(src.fixedCarbG, 0, 800),
    fixedFatG: normalizeOptionalGoal(src.fixedFatG, 0, 300),
    freqMeals: normalizeFreqList(src.freqMeals),
    freqMus: normalizeFreqList(src.freqMus),
    freqMealsClearedAt: String(src.freqMealsClearedAt || '').slice(0, 40),
    freqMusClearedAt: String(src.freqMusClearedAt || '').slice(0, 40),
    /** Pinned health widgets on home dash — synced via Firestore with calorie payload */
    homePins: normalizeHomePins(src.homePins),
    /**
     * Bumped only when homePins change. Do NOT fall back to sheet updatedAt —
     * a later meal edit must not look like a newer pin layout.
     * Legacy: if pins exist without a stamp, borrow updatedAt once so they still merge.
     */
    homePinsAt: (() => {
      const pins = normalizeHomePins(src.homePins);
      const stamped = String(src.homePinsAt || '').trim();
      if (stamped) return stamped;
      return pins.length ? String(src.updatedAt || '') : '';
    })(),
    /** Hierarchical muscle log (tree × date cells). Own stamp like homePins. */
    muscleTree,
    muscleTreeAt: String(src.muscleTreeAt || '').trim() || muscleTree.updatedAt || '',
    /** Generic id-keyed health logbook (hormone / labs / symptoms). */
    logbook: normalizeLogbook(src.logbook),
    /** Applied pending-op ids (ring) — skips replays on flush. Older clients ignore. */
    opLog: normalizeOpLog(src.opLog),
    /** RFM / Navy body-fat estimate multipliers + calibrations (inside calorie). */
    bodyFatEst: src.bodyFatEst != null && src.bodyFatEst !== ''
      ? normalizeBodyFatEst(src.bodyFatEst)
      : undefined,
    days,
  };
}

export function hasMeaningfulBodyFatEst(raw) {
  if (raw == null || raw === '') return false;
  const n = normalizeBodyFatEst(raw);
  return n.rfmMult !== 1 || n.navyMult !== 1 || n.calibrations.length > 0;
}

/** True when a day is an auto-created blank shell (inherited body ok). */
export function isBlankPlaceholderDay(day) {
  if (!day || typeof day !== 'object') return true;
  const meals = Array.isArray(day.meals) ? day.meals : [];
  if (meals.some((c) => String(c || '').trim())) return false;
  if (normalizeExercises(day.exercises).length) return false;
  if (String(day.note || '').trim()) return false;
  if (day.mus != null && day.mus !== '' && Number.isFinite(Number(day.mus))) return false;
  if (day.bodyFat != null && day.bodyFat !== '' && Number.isFinite(Number(day.bodyFat))) return false;
  if (day.neck != null && day.neck !== '' && Number.isFinite(Number(day.neck))) return false;
  return true;
}

/** Day-cell label → tree leaves using it (see muscleLeafIndex). */
function treeMoveIndex(tree) {
  return muscleLeafIndex(tree).byLabel;
}

/**
 * Keep a day cell next to the table's slots? Freeform labels stay; a strength label is
 * only a copy of the table; cardio kcal typed before the table had a cell for it stays too
 * — unless that label has an exAt delete tombstone (intentional clear must stick).
 */
function keepBesideSlots(cell, tree, moveIndex, dateKey, deadLabels = null) {
  const p = parseExerciseCell(cell);
  if (deadLabels?.has(p.label)) return false;
  const leaves = moveIndex.get(p.label);
  if (!leaves) return true;
  if (!(p.burn > 0) || !leaves.some((l) => l.cardio)) return false;
  return !leaves.some((l) => tree.cells[cellKey(l.id, dateKey)] > 0);
}

/**
 * Tree-backed entries: strength marks burn 0 kcal, cardio takes the cell kcal.
 * Pure (no stamps) so every device derives the same row.
 */
/**
 * A cell written under a leaf's old label (renamed / moved, maybe on another device):
 * a copy of the table goes, typed cardio kcal moves to the current label.
 * @returns {string|null} cell to keep (null = drop)
 */
function resolveAliasCell(cell, tree, moveIndex, dateKey) {
  const p = parseExerciseCell(cell);
  const alias = tree.aliases?.[p.label];
  if (!alias || moveIndex.has(p.label)) return cell;
  const leaf = muscleLeafIndex(tree).byId.get(alias.id);
  if (!leaf) return cell;
  if (!(p.burn > 0) || !leaf.cardio || tree.cells[cellKey(leaf.id, dateKey)] > 0) return null;
  return formatExerciseCell(p.burn, leaf.label);
}

/** Date keys that have at least one positive muscle-table cell. */
function markedTreeDates(tree) {
  const dates = new Set();
  const cells = tree.cells || {};
  for (const key in cells) {
    if (cells[key] > 0) dates.add(key.slice(key.lastIndexOf('|') + 1));
  }
  return dates;
}

function reconcileTreeExercises(day, tree, moveIndex, hasMarks = true) {
  if (!day?.date || !moveIndex.size) return day;
  const deadLabels = tombstonedExerciseLabels(day.exAt);
  // A 0-kcal "group · move" cell whose move left the tree (renamed/removed) carries nothing.
  const orig = normalizeExercises(day.exercises);
  const list = orig.map((cell) => resolveAliasCell(cell, tree, moveIndex, day.date)).filter((cell) => {
    if (!cell) return false;
    const p = parseExerciseCell(cell);
    if (deadLabels.has(p.label)) return false;
    return p.burn > 0 || !p.label.includes(' · ') || moveIndex.has(p.label);
  });
  // Table slots stay even when exAt has a tomb — a fresh cell mark is the
  // re-add path; orphan day-cell copies are dropped via keepBesideSlots.
  const slots = hasMarks ? muscleSlotsForDate(tree, day.date) : [];
  let exercises;
  if (slots.length) {
    // The table is the source of truth for dates it has marks on.
    const kept = list.filter((cell) => keepBesideSlots(cell, tree, moveIndex, day.date, deadLabels));
    exercises = normalizeExercises([...slots.map((s) => formatExerciseCell(s.burn, s.label)), ...kept]);
  } else {
    if (!orig.length && !deadLabels.size) return day;
    // No table marks this date: a strength move listed here was never logged.
    exercises = list.filter((cell) => {
      const leaves = moveIndex.get(parseExerciseCell(cell).label);
      return !leaves || leaves.some((l) => l.cardio);
    });
  }
  const mus = sumExerciseBurn(exercises) || null;
  if (JSON.stringify(exercises) === JSON.stringify(orig) && mus === (day.mus ?? null)) return day;
  return { ...day, exercises, mus };
}

/**
 * Rebuild a day's exercise slots from muscle leaf cells for that date,
 * keeping freeform slots whose labels are not tree leaves.
 */
/**
 * staleLabels: label → leaf ids it stood for in prevTree (leaves removed from the tree).
 * A cell copied from those leaves' table cells goes; cardio kcal typed without a cell stays.
 */
export function applyMuscleDayExercises(sheet, tree, dateKey, { staleLabels = null, prevTree = null } = {}) {
  const t = normalizeMuscleTree(tree || sheet?.muscleTree);
  const moveIndex = treeMoveIndex(t);
  const prevCells = prevTree ? normalizeMuscleTree(prevTree).cells : {};
  let { sheet: next, day } = ensureDay(sheet, dateKey);
  const deadLabels = tombstonedExerciseLabels(day.exAt);
  const muscleSlots = muscleSlotsForDate(t, dateKey).map((s) =>
    formatExerciseCell(s.burn, s.label),
  );
  const kept = normalizeExercises(day.exercises).filter((cell) => {
    const p = parseExerciseCell(cell);
    if (p.empty) return false;
    const staleIds = staleLabels?.get(p.label);
    if (staleIds && (!(p.burn > 0) || staleIds.some((id) => prevCells[cellKey(id, dateKey)] > 0))) return false;
    return true;
  }).map((cell) => resolveAliasCell(cell, t, moveIndex, dateKey))
    .filter((cell) => cell && keepBesideSlots(cell, t, moveIndex, dateKey, deadLabels));
  const exercises = normalizeExercises([...muscleSlots, ...kept]);
  const mus = sumExerciseBurn(exercises) || null;
  return patchDay(next, day.id, { exercises, mus });
}

/** Burn values offered by the exercise wheel (fine at the low end, then coarser). */
export const EXERCISE_BURN_STEPS = (() => {
  const out = [];
  for (let v = 1; v < 10; v += 1) out.push(v);
  for (let v = 10; v < 100; v += 5) out.push(v);
  for (let v = 100; v <= 1000; v += 10) out.push(v);
  return out;
})();

/**
 * Every loggable move from the muscle tree, grouped for the picker wheels.
 * A category without children is itself the move.
 * @returns {{ id: string, name: string, moves: { id: string, name: string, label: string }[] }[]}
 */
export function exercisePickerCatalog(tree) {
  const t = toMuscleLayout(tree).tree;
  const rows = flattenMuscleRows(t);
  const groups = [];
  rows.forEach((r) => {
    if (r.depth !== 0) return;
    const kids = rows.filter((c) => c.depth === 1 && c.parentId === r.id);
    if (!kids.length && isMuscleGroupId(r.id)) return;
    const moves = kids.length
      ? kids.map((c) => ({ id: c.id, name: c.name, label: leafLabelPath(t, c.id), cardio: isCardioNode(t, c.id) }))
      : [{ id: r.id, name: r.name, label: r.name, cardio: isCardioNode(t, r.id) }];
    groups.push({ id: r.id, name: r.name, moves });
  });
  return groups;
}

/**
 * A day's exercises as editable entries: tree moves carry nodeId, freeform
 * labels (not in the tree) keep nodeId null.
 * Keys (label#n) are assigned from STORED day.exercises occurrence order, then
 * the list is stable-sorted by day.exOrder for display only.
 * @returns {{ nodeId: string|null, label: string, burn: number, key: string, cardio?: boolean }[]}
 */
export function dayExerciseEntries(calorie, day) {
  const t = toMuscleLayout(calorie?.muscleTree).tree;
  const { leaves, byLabel } = muscleLeafIndex(t);
  const dateKey = day?.date;
  const out = [];
  const seen = new Set();
  const counts = new Map();
  const nextKey = (label) => {
    const lab = String(label || '').trim().slice(0, 40);
    const n = (counts.get(lab) || 0) + 1;
    counts.set(lab, n);
    return exerciseEntryKey(lab, n);
  };
  normalizeExercises(day?.exercises).forEach((raw) => {
    const cell = resolveAliasCell(raw, t, byLabel, dateKey);
    if (!cell) return;
    const p = parseExerciseCell(cell);
    if (p.empty) return;
    const known = leafForLabel(t, p.label, dateKey);
    const move = leafForLabel(t, p.label, dateKey, seen);
    if (known) {
      if (!move) {
        // Same cardio typed twice with no table cell (two runs): add it to the first entry.
        const first = out.find((e) => e.nodeId && e.cardio && e.label === known.label);
        if (first && p.burn > 0 && !(dateKey && t.cells[cellKey(first.nodeId, dateKey)] > 0)) {
          first.burn = Math.min(5000, first.burn + p.burn);
        }
        return;
      }
      // Strength rows store the mark in the table cell; the day row holds 0 kcal.
      const value = dateKey ? t.cells[cellKey(move.id, dateKey)] : null;
      if (!move.cardio && !(value > 0)) return;
      if (move.cardio && !(value > 0) && !(p.burn > 0)) return;
      seen.add(move.id);
      out.push({
        nodeId: move.id,
        label: move.label,
        burn: value > 0 ? value : p.burn,
        cardio: move.cardio,
        key: nextKey(move.label),
      });
      return;
    }
    // A 0-kcal "group · move" copy of a row that is no longer in the table carries nothing.
    if (!(p.burn > 0) && p.label.includes(' · ')) return;
    const label = p.label || `ออกกำลัง ${p.burn}`;
    out.push({
      nodeId: null,
      label,
      burn: p.burn,
      cardio: isCardioLabel(p.label),
      key: nextKey(label),
    });
  });
  if (dateKey) {
    leaves.forEach((m) => {
      const burn = t.cells[cellKey(m.id, dateKey)];
      if (!(burn > 0) || seen.has(m.id)) return;
      seen.add(m.id);
      out.push({
        nodeId: m.id,
        label: m.label,
        burn,
        cardio: m.cardio,
        key: nextKey(m.label),
      });
    });
  }
  return applyExOrder(out, day?.exOrder);
}

/**
 * Replace a day's exercises with the picker entries — writes tree cells for
 * tree moves (so the muscle table stays in step) and keeps freeform entries.
 * Stored day.exercises freeform order is preserved (survivors keep position;
 * new freeform append) so label#n / exAt keys are never renumbered by a
 * display reorder. Pass `{ order }` to set day.exOrder (view-layer only).
 * The tree (in the converted layout) is only saved when the entries change a cell or the move log.
 */
export function setDayExerciseEntries(calorie, dateKey, entries, opts = {}) {
  const { sheet, day } = ensureDay(calorie, dateKey);
  let tree = toMuscleLayout(sheet.muscleTree).tree;
  const want = new Map();
  const freeformWant = [];
  (entries || []).forEach((e, i) => {
    const burn = Math.round(Number(e?.burn));
    if (e?.nodeId) {
      if (burn > 0) want.set(e.nodeId, burn);
      return;
    }
    const cell = formatExerciseCell(burn, e?.label);
    if (!cell) return;
    freeformWant.push({
      i,
      cell,
      burn,
      label: String(e?.label || '').trim().slice(0, 40),
      key: String(e?.key || '').trim(),
    });
  });
  const cells = { ...tree.cells };
  let treeChanged = false;
  muscleLeafIndex(tree).leaves.forEach((m) => {
    const key = cellKey(m.id, dateKey);
    const val = want.has(m.id) ? Math.min(5000, want.get(m.id)) : null;
    if ((cells[key] ?? null) === val) return;
    if (val == null) delete cells[key];
    else cells[key] = val;
    treeChanged = true;
  });
  if (treeChanged) tree = normalizeMuscleTree({ ...tree, cells, updatedAt: nowIso() });
  if (!want.size && !freeformWant.length && tree.moveLog?.[dateKey]?.names?.length) {
    tree = setMoveLogNames(tree, dateKey, []);
    treeChanged = true;
  }
  const next = treeChanged
    ? { ...sheet, muscleTree: tree, muscleTreeAt: nowIso() }
    : sheet;
  // Unsaved, the day row must match the stored tree's labels (what normalizeCalorie rebuilds from).
  const slotTree = treeChanged ? tree : normalizeMuscleTree(sheet.muscleTree);
  const slots = muscleSlotsForDate(slotTree, dateKey).map((s) => formatExerciseCell(s.burn, s.label));
  const moveIndex = muscleLeafIndex(slotTree).byLabel;
  // Keep prior freeform cell order (key = occurrence in STORED list); append new.
  const prevFree = [];
  for (const cell of normalizeExercises(day.exercises)) {
    const p = parseExerciseCell(cell);
    if (p.empty) continue;
    if (moveIndex.has(p.label)) continue;
    prevFree.push(cell);
  }
  const usedWant = new Set();
  const wantByKey = new Map();
  freeformWant.forEach((w) => {
    if (w.key) wantByKey.set(w.key, w);
  });
  const nextFree = [];
  const prevCounts = new Map();
  for (const cell of prevFree) {
    const p = parseExerciseCell(cell);
    const n = (prevCounts.get(p.label) || 0) + 1;
    prevCounts.set(p.label, n);
    const key = exerciseEntryKey(p.label, n);
    let hit = wantByKey.get(key);
    if (hit && usedWant.has(hit.i)) hit = null;
    if (!hit) {
      hit = freeformWant.find((w) => !usedWant.has(w.i) && w.label === p.label) || null;
    }
    if (!hit) continue; // deleted
    usedWant.add(hit.i);
    const cellNext = formatExerciseCell(hit.burn, hit.label);
    if (cellNext) nextFree.push(cellNext);
  }
  freeformWant.forEach((w) => {
    if (usedWant.has(w.i)) return;
    usedWant.add(w.i);
    nextFree.push(w.cell);
  });
  const exercises = normalizeExercises([...slots, ...nextFree]);
  const mus = sumExerciseBurn(exercises) || null;
  const prevEx = normalizeExercises(day.exercises);
  // Order-only saves must not rewrite exercises (keeps label#n / exAt stable).
  const sameEx = JSON.stringify(exercises) === JSON.stringify(prevEx);
  const patch = {};
  if (!sameEx) {
    patch.exercises = exercises;
    patch.mus = mus;
  }
  if (opts.order !== undefined) {
    // Remap pre-save keys onto post-save numbering (delete can renumber #n).
    patch.exOrder = remapExOrderToNextKeys(opts.order, exercises);
  } else {
    // Keep prior order for survivors; append keys for newly added freeform/tree rows.
    const prevOrder = normalizeExOrder(day.exOrder);
    if (prevOrder.length) {
      const nextKeys = exerciseKeysFromList(exercises);
      const nextSet = new Set(nextKeys);
      const kept = prevOrder.filter((k) => nextSet.has(k));
      const keptSet = new Set(kept);
      const added = nextKeys.filter((k) => !keptSet.has(k));
      patch.exOrder = [...kept, ...added];
    }
  }
  if (!Object.keys(patch).length) return next;
  return patchDay(next, day.id, patch, {
    entryAt: opts.entryAt || opts.at || '',
  });
}

/** Per-day derived metrics (matches sheet columns). Base = auto BMR. */
export function computeDayMetrics(day, sheet = {}) {
  const kpkg = Number.isFinite(sheet.kcalPerKg) ? sheet.kcalPerKg : DEFAULT_KCAL_PER_KG;

  let addCal = 0;
  let prot = 0;
  (day?.meals || []).forEach((cell) => {
    const m = parseMealCell(cell);
    addCal += m.cal;
    prot += m.prot;
  });

  const weight = Number.isFinite(day?.weight) ? day.weight : null;
  const waist = Number.isFinite(day?.waist) ? day.waist : null;
  const mus = Number.isFinite(day?.mus) ? day.mus : 0;
  const base = resolveDayBase(day, sheet);
  const bsum = base + mus;
  const goals = resolveNutritionGoals(sheet, day);
  const protTarget = goals.goalProtG;
  const pRm = protTarget != null ? prot - protTarget : null;
  const goalKcal = goals.goalKcal;
  const lifestyleKcal = sumLifestyleBurn(day?.exercises);
  const useGoal = (goals.mode === 'tdee' || goals.mode === 'fixed') && goalKcal != null;
  // fixed/tdee: lifestyle burns raise that day's eat goal; classic already counts them in mus.
  const effectiveGoalKcal = useGoal ? Math.round(goalKcal + lifestyleKcal) : null;
  const kcalToGoal = effectiveGoalKcal != null ? addCal - effectiveGoalKcal : null;
  const classicBalance = addCal - bsum;
  // Spreadsheet / charts: vs day's energy goal in tdee|fixed; vs BMR+mus in classic.
  const balance = useGoal ? kcalToGoal : classicBalance;
  const blKg = kpkg && balance != null ? balance / kpkg : null;
  // %bl stays relative to BMR+mus (classic burn), not the diet goal.
  const pctBl = bsum ? (classicBalance / bsum) * 100 : null;
  const goalLineKcal = useGoal ? effectiveGoalKcal : round(bsum, 0);
  const bmi = computeBmi(resolveDayWeight(day, sheet), sheet.heightCm);

  return {
    addCal: round(addCal, 0),
    prot: round(prot, 1),
    pRm: pRm == null ? null : round(pRm, 1),
    balance: balance == null ? null : round(balance, 0),
    blKg: blKg == null ? null : round(blKg, 2),
    mus: round(mus, 0),
    base: round(base, 0),
    bsum: round(bsum, 0),
    pctBl: pctBl == null ? null : round(pctBl, 1),
    weight,
    waist,
    bmi,
    protTarget: protTarget == null ? null : round(protTarget, 1),
    goalMode: goals.mode,
    goalKcal: goalKcal == null ? null : Math.round(goalKcal),
    lifestyleKcal,
    effectiveGoalKcal,
    kcalToGoal: kcalToGoal == null ? null : round(kcalToGoal, 0),
    /** Middle/threshold kcal for that day: effectiveGoal (tdee|fixed) or BMR+mus (classic). */
    goalLineKcal,
    goalLineKind: useGoal ? 'goal' : 'base',
    goalCarbG: goals.goalCarbG,
    goalFatG: goals.goalFatG,
    tdee: goals.tdee,
    nutritionHint: goals.hint,
  };
}

/**
 * Rolling 7-day summary ending on endKey (inclusive).
 * Simple numbers + spark series for a lightweight dashboard.
 */
export function computeWeekSummary(calorie, endKey = toDateKey()) {
  const sheet = normalizeCalorie(calorie);
  const end = parseDateKey(endKey) || parseDateKey(toDateKey()) || new Date();
  const keys = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(
      end.getUTCFullYear(),
      end.getUTCMonth(),
      end.getUTCDate() - i,
      5, 0, 0,
    ));
    keys.push(toDateKey(d));
  }
  const byDate = new Map(sheet.days.map((d) => [d.date, d]));
  const series = keys.map((date) => {
    const day = byDate.get(date) || null;
    const metrics = day ? computeDayMetrics(day, sheet) : null;
    return { date, day, metrics, dayName: thaiDayName(date) };
  });
  const logged = series.filter((x) => x.day);
  let addCalSum = 0;
  let balSum = 0;
  let musSum = 0;
  let protSum = 0;
  let protTargetSum = 0;
  let protTargetDays = 0;
  const weights = [];
  const balBars = [];
  logged.forEach((x) => {
    const m = x.metrics;
    addCalSum += m.addCal || 0;
    balSum += m.balance || 0;
    musSum += m.mus || 0;
    protSum += m.prot || 0;
    if (m.protTarget != null) {
      protTargetSum += m.protTarget;
      protTargetDays += 1;
    }
    if (Number.isFinite(x.day.weight)) weights.push(x.day.weight);
    balBars.push({
      date: x.date,
      dayName: x.dayName,
      bal: m.balance || 0,
    });
  });
  // Fill bal bars for all 7 calendar days (0 if no log) for a stable strip.
  const balSpark = series.map((x) => ({
    date: x.date,
    dayName: x.dayName,
    bal: x.metrics ? x.metrics.balance || 0 : null,
    hasDay: Boolean(x.day),
  }));
  const weightSpark = series.map((x) =>
    x.day && Number.isFinite(x.day.weight) ? x.day.weight : null,
  );
  const n = logged.length;
  const weightDelta =
    weights.length >= 2 ? round(weights[weights.length - 1] - weights[0], 1) : null;
  const startLabel = formatDateDisplay(keys[0]);
  const endLabel = formatDateDisplay(keys[6]);
  const protRemain =
    protTargetDays > 0 ? round(protTargetSum - protSum, 1) : null;
  // Today's protein (end of window) for a clear “ยังขาดอีก…” cue.
  const todayEntry = series[series.length - 1];
  const todayProt = todayEntry?.metrics?.prot ?? null;
  const todayProtTarget = todayEntry?.metrics?.protTarget ?? null;
  const todayProtRemain =
    todayProtTarget != null && todayProt != null
      ? round(todayProtTarget - todayProt, 1)
      : null;
  return {
    startKey: keys[0],
    endKey: keys[6],
    label: `${startLabel}–${endLabel}`,
    daysLogged: n,
    avgCal: n ? Math.round(addCalSum / n) : null,
    balSum: n ? round(balSum, 0) : null,
    musSum: n ? round(musSum, 0) : null,
    protSum: n ? round(protSum, 1) : null,
    protTargetSum: protTargetDays ? round(protTargetSum, 1) : null,
    protRemain,
    todayProt,
    todayProtTarget,
    todayProtRemain,
    weightDelta,
    weightLast: weights.length ? weights[weights.length - 1] : null,
    weightSpark,
    balSpark,
    balBars,
  };
}

/** Tiny SVG sparkline for weight (nulls skipped / gaps). */
export function renderWeightSparkSvg(values, { width = 120, height = 28 } = {}) {
  const pts = [];
  values.forEach((v, i) => {
    if (v != null && Number.isFinite(v)) pts.push({ i, v });
  });
  if (pts.length < 2) {
    return `<svg class="cd-spark" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true"></svg>`;
  }
  const min = Math.min(...pts.map((p) => p.v));
  const max = Math.max(...pts.map((p) => p.v));
  const span = max - min || 1;
  const n = values.length;
  const pad = 2;
  const coords = pts.map((p) => {
    const x = pad + (p.i / Math.max(1, n - 1)) * (width - pad * 2);
    const y = height - pad - ((p.v - min) / span) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return `<svg class="cd-spark" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">
    <polyline fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" points="${coords.join(' ')}"/>
  </svg>`;
}

/** Compact HTML for the week dashboard strip. */
export function renderWeekDashHtml(summary) {
  if (!summary) return '';
  const avg = summary.avgCal == null ? '—' : summary.avgCal;
  const bal =
    summary.balSum == null ? '—' : formatSigned(summary.balSum, 0);
  const mus = summary.musSum == null ? '—' : summary.musSum;
  const balTone =
    summary.balSum == null || summary.balSum === 0
      ? ''
      : summary.balSum > 0
        ? 'is-pos'
        : 'is-neg';
  const wDelta =
    summary.weightDelta == null
      ? '—'
      : `${summary.weightDelta > 0 ? '+' : ''}${summary.weightDelta}`;
  const wTone =
    summary.weightDelta == null || summary.weightDelta === 0
      ? ''
      : summary.weightDelta > 0
        ? 'is-pos'
        : 'is-neg';
  const spark = renderWeightSparkSvg(summary.weightSpark || []);
  const maxAbs = Math.max(
    1,
    ...(summary.balSpark || []).map((b) => (b.bal == null ? 0 : Math.abs(b.bal))),
  );
  const bars = (summary.balSpark || [])
    .map((b) => {
      if (!b.hasDay || b.bal == null) {
        return `<span class="cd-bar is-empty" title="${esc(b.dayName)}"><i style="height:2px"></i><em>${esc(b.dayName)}</em></span>`;
      }
      const h = Math.max(4, Math.round((Math.abs(b.bal) / maxAbs) * 22));
      const cls = b.bal > 0 ? 'is-pos' : b.bal < 0 ? 'is-neg' : 'is-zero';
      return `<span class="cd-bar ${cls}" title="${esc(b.dayName)} ${formatSigned(b.bal, 0)}"><i style="height:${h}px"></i><em>${esc(b.dayName)}</em></span>`;
    })
    .join('');

  const todayP = summary.todayProt == null ? '—' : summary.todayProt;
  const todayGoal = summary.todayProtTarget == null ? '—' : summary.todayProtTarget;
  const todayNeed =
    summary.todayProtRemain == null
      ? '—'
      : summary.todayProtRemain > 0
        ? `ขาด ${summary.todayProtRemain}`
        : summary.todayProtRemain < 0
          ? `เกิน ${Math.abs(summary.todayProtRemain)}`
          : 'ครบเป้า';
  const todayPTone =
    summary.todayProtRemain == null
      ? ''
      : summary.todayProtRemain > 0
        ? 'is-neg'
        : summary.todayProtRemain < 0
          ? 'is-pos'
          : '';
  const weekP = summary.protSum == null ? '—' : summary.protSum;
  const weekGoal = summary.protTargetSum == null ? '—' : summary.protTargetSum;
  const weekNeed =
    summary.protRemain == null
      ? '—'
      : summary.protRemain > 0
        ? `ขาด ${summary.protRemain}`
        : summary.protRemain < 0
          ? `เกิน ${Math.abs(summary.protRemain)}`
          : 'ครบ';
  const weekPTone =
    summary.protRemain == null
      ? ''
      : summary.protRemain > 0
        ? 'is-neg'
        : summary.protRemain < 0
          ? 'is-pos'
          : '';

  return `
    <div class="cd-head">
      <span class="cd-title">7 วันล่าสุด</span>
      <span class="cd-sub">${esc(summary.label)} · ${summary.daysLogged} วัน</span>
    </div>
    <div class="cd-metrics">
      <span class="cd-metric">cal เฉลี่ย <strong>${esc(avg)}</strong></span>
      <span class="cd-metric ${balTone}">bal รวม <strong>${esc(bal)}</strong></span>
      <span class="cd-metric">mus <strong>${esc(mus)}</strong></span>
      <span class="cd-metric ${wTone}">กก <strong>${esc(wDelta)}</strong></span>
    </div>
    <div class="cd-prot">
      <div class="cd-prot-block">
        <span class="cd-prot-label">โปรตีนวันนี้</span>
        <span class="cd-prot-line">กิน <strong>${esc(todayP)}</strong> / เป้า <strong>${esc(todayGoal)}</strong> ก.</span>
        <span class="cd-prot-need ${todayPTone}">${esc(todayNeed)}</span>
      </div>
      <div class="cd-prot-block">
        <span class="cd-prot-label">โปรตีน 7 วัน</span>
        <span class="cd-prot-line">กิน <strong>${esc(weekP)}</strong> / เป้า <strong>${esc(weekGoal)}</strong> ก.</span>
        <span class="cd-prot-need ${weekPTone}">${esc(weekNeed)}</span>
      </div>
    </div>
    <div class="cd-spark-row">
      <span class="cd-spark-label">กก</span>
      ${spark}
      <span class="cd-spark-delta ${wTone}">${esc(wDelta)}</span>
    </div>
    <div class="cd-spark-row cd-spark-row-bars">
      <span class="cd-spark-label">บาลานซ์</span>
      <div class="cd-bars">${bars}</div>
    </div>`;
}

/** Waist risk (Asian cutoffs): male ≥90, female ≥80 cm. */
export function waistRiskZone(waistCm, sex) {
  if (!Number.isFinite(waistCm) || waistCm <= 0) return null;
  const limit = sex === 'female' ? 80 : 90;
  if (waistCm < limit - 5) return { level: 'ok', label: 'ปกติ', limit };
  if (waistCm < limit) return { level: 'watch', label: 'ใกล้เกณฑ์', limit };
  return { level: 'high', label: 'เสี่ยง', limit };
}

/** Ideal weight range from height at BMI 18.5–24.9 */
export function idealWeightRange(heightCm) {
  if (!Number.isFinite(heightCm) || heightCm < 100) return null;
  const m = heightCm / 100;
  return {
    low: round(18.5 * m * m, 1),
    high: round(24.9 * m * m, 1),
  };
}

/** Rolling calendar window of day metrics for summary charts. */
export function computeTrendSeries(calorie, dayCount = 14, endKey = toDateKey()) {
  const n = Math.max(1, Math.min(366, Math.round(dayCount) || 14));
  const sheet = normalizeCalorie(calorie);
  const end = parseDateKey(endKey) || parseDateKey(toDateKey()) || new Date();
  const keys = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(
      end.getUTCFullYear(),
      end.getUTCMonth(),
      end.getUTCDate() - i,
      5, 0, 0,
    ));
    keys.push(toDateKey(d));
  }
  const byDate = new Map(sheet.days.map((d) => [d.date, d]));
  const dates = [];
  const labels = [];
  const waist = [];
  const weight = [];
  const cal = [];
  const prot = [];
  const protTarget = [];
  const balance = [];
  const blKg = [];
  const mus = [];
  const goalLineKcal = [];
  const goalLineKind = [];
  let logged = 0;
  keys.forEach((date) => {
    const day = byDate.get(date) || null;
    const m = day ? computeDayMetrics(day, sheet) : null;
    dates.push(date);
    labels.push(thaiDayName(date));
    if (day) logged += 1;
    waist.push(day && Number.isFinite(day.waist) ? day.waist : null);
    weight.push(day && Number.isFinite(day.weight) ? day.weight : null);
    cal.push(m ? m.addCal : null);
    prot.push(m ? m.prot : null);
    protTarget.push(m?.protTarget ?? null);
    balance.push(m ? m.balance : null);
    blKg.push(m ? m.blKg : null);
    mus.push(m && (m.mus || 0) > 0 ? m.mus : day ? 0 : null);
    goalLineKcal.push(m && m.goalLineKcal != null ? m.goalLineKcal : null);
    goalLineKind.push(m ? m.goalLineKind || null : null);
  });
  return {
    dayCount: n,
    dates,
    labels,
    waist,
    weight,
    cal,
    prot,
    protTarget,
    balance,
    blKg,
    mus,
    goalLineKcal,
    goalLineKind,
    logged,
    startLabel: formatDateDisplay(keys[0]),
    endLabel: formatDateDisplay(keys[keys.length - 1]),
  };
}

/** Skip meal-cell-like note fragments when mining exercise poses. */
function looksLikeMealFragment(s) {
  const t = String(s || '').trim();
  if (!t) return true;
  if (/^\d+(\.\d+)?\s*,\s*\d+(\.\d+)?$/.test(t)) return true;
  if (/^\d+(\.\d+)?$/.test(t) && Number(t) > 50) return true;
  return false;
}

/**
 * Most recent day with exercise logged (any history), and gap from endKey (usually today).
 * @returns {{ lastKey: string|null, lastLabel: string|null, daysSince: number|null }}
 */
export function computeLastExerciseInfo(calorie, endKey = toDateKey()) {
  const sheet = normalizeCalorie(calorie);
  let lastKey = null;
  sheet.days.forEach((day) => {
    if (!day?.date || day.date > endKey) return;
    const hasEx = normalizeExercises(day.exercises).length > 0
      || (Number.isFinite(day.mus) && day.mus > 0);
    if (!hasEx) return;
    if (!lastKey || day.date > lastKey) lastKey = day.date;
  });
  if (!lastKey) {
    return { lastKey: null, lastLabel: null, daysSince: null };
  }
  const end = parseDateKey(endKey);
  const last = parseDateKey(lastKey);
  const daysSince = end && last
    ? Math.max(0, Math.round((end.getTime() - last.getTime()) / 86400000))
    : null;
  return {
    lastKey,
    lastLabel: formatDateDisplay(lastKey),
    daysSince,
  };
}

function exerciseNudgeLine(lastExercise) {
  if (!lastExercise?.lastKey) {
    return {
      text: 'ยังไม่มีบันทึกออกกำลัง · วันนี้ลองกด ออกกำลัง',
      tone: 'is-idle',
    };
  }
  const n = lastExercise.daysSince;
  if (n === 0) {
    return { text: 'ออกกำลังครั้งล่าสุด · วันนี้', tone: 'is-ok' };
  }
  if (n === 1) {
    return {
      text: 'ออกกำลังครั้งล่าสุด · เมื่อวาน · วันนี้ยังไม่เล่น',
      tone: 'is-watch',
    };
  }
  return {
    text: `ออกกำลังครั้งล่าสุด · ${lastExercise.lastLabel} · ห่างจากวันนี้ ${n} วัน`,
    tone: n >= 4 ? 'is-nudge' : 'is-watch',
  };
}

function renderBurnChartNudgeHtml(ex, { compact = false } = {}) {
  const { text, tone } = exerciseNudgeLine(ex?.lastExercise);
  if (!text) return '';
  const cls = compact ? ' chs-chart-nudge-compact' : '';
  return `<p class="chs-chart-nudge ${tone}${cls}">${esc(text)}</p>`;
}

function renderBurnChartCardHtml(ex, t, { pinId = 'ex-mus', className = '', wide = false, compact = false, editTitle = '' } = {}) {
  const musPts = (ex?.mus || []).filter((v) => v != null && Number.isFinite(v) && v > 0);
  const musLast = musPts.length ? musPts[musPts.length - 1] : null;
  const dayCount = Math.max(1, Number(ex?.dayCount) || 1);
  const isRange = dayCount > 1;
  const musSum = Number.isFinite(ex?.musSum)
    ? ex.musSum
    : musPts.reduce((s, v) => s + v, 0);
  /** 1 วัน = ค่าวันนี้ตามปกติ · หลายวัน = รวมเบิร์นทั้งช่วงที่เลือก */
  const musDisplay = isRange ? (musPts.length ? musSum : null) : musLast;
  const musTone = musDisplay == null || musDisplay === 0 ? '' : 'is-pos';
  const unit = isRange ? 'kcal รวม' : 'kcal';
  const compactTitle = isRange ? 'เบิร์นรวม' : 'เบิร์น';
  const wideClass = wide ? ' chs-chart-card-wide' : '';
  const pinClass = pinId ? ' is-pinnable' : '';
  const pinAttr = pinId ? ` data-pin-id="${esc(pinId)}"` : '';
  const titleAttr = editTitle ? ` title="${esc(editTitle)}"` : '';
  const compactClass = compact ? ' is-compact' : '';
  const head = compact
    ? `<div class="chs-chart-top is-compact"><span class="chs-compact-head"><span class="chs-compact-title">${esc(compactTitle)}</span><strong class="chs-compact-val">${esc(musDisplay ?? '—')}<span class="chs-chart-unit">${esc(unit)}</span></strong></span></div>`
    : `<div class="chs-chart-top">
      <h3>เบิร์นคาดิโอ</h3>
      <p class="chs-chart-last">${esc(musDisplay ?? '—')}<span class="chs-chart-unit">${esc(unit)}</span></p>
    </div>`;
  return `<article class="chs-chart-card${wideClass} ${musTone}${pinClass}${compactClass} ${esc(className)}"${pinAttr}${titleAttr}>
    ${head}
    ${renderBurnChartNudgeHtml(ex, { compact })}
    ${renderSeriesChartSvg(ex?.mus || [], {
      className: 'chs-chart-svg is-burn',
      unit: 'kcal',
      digits: 0,
      labels: ex?.labels,
      dates: t?.dates,
      yLabel: 'kcal',
      xLabel: 'วัน',
      title: compact ? compactTitle : 'เบิร์นคาดิโอ',
      compact,
      valueLabels: true,
    })}
  </article>`;
}

/**
 * Exercise group stats from live day rows only (no freqMus chip fallback —
 * cleared mus/notes must disappear from สรุป).
 */
export function computeExerciseStats(calorie, dayCount = 14, endKey = toDateKey()) {
  const sheet = normalizeCalorie(calorie);
  const trend = computeTrendSeries(sheet, dayCount, endKey);
  const poseMap = new Map();
  const bump = (label, burn = 0) => {
    const key = String(label || '').trim().slice(0, 40);
    if (!key || looksLikeMealFragment(key)) return;
    const prev = poseMap.get(key) || { label: key, count: 0, burn: 0 };
    prev.count += 1;
    if (Number.isFinite(burn) && burn > 0) prev.burn += burn;
    poseMap.set(key, prev);
  };
  const end = parseDateKey(endKey) || parseDateKey(toDateKey()) || new Date();
  const start = new Date(Date.UTC(
    end.getUTCFullYear(),
    end.getUTCMonth(),
    end.getUTCDate() - (trend.dayCount - 1),
    5, 0, 0,
  ));
  const startKey = toDateKey(start);
  sheet.days.forEach((day) => {
    if (!day?.date || day.date < startKey || day.date > endKey) return;
    const cells = normalizeExercises(day.exercises);
    if (cells.length) {
      cells.forEach((cell) => {
        const p = parseExerciseCell(cell);
        bump(p.label || 'ออกกำลัง', p.burn);
      });
      return;
    }
    if (!Number.isFinite(day.mus) || day.mus <= 0) return;
    bump('ออกกำลัง', day.mus);
  });
  const poses = [...poseMap.values()]
    .sort((a, b) => b.count - a.count || b.burn - a.burn)
    .map((p) => ({
      label: p.label,
      count: p.count,
      burn: round(p.burn, 0),
    }));
  const musSum = trend.mus.reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0);
  return {
    poses,
    mus: trend.mus,
    labels: trend.labels,
    musSum: round(musSum, 0),
    dayCount: trend.dayCount,
    startLabel: trend.startLabel,
    endLabel: trend.endLabel,
    lastExercise: computeLastExerciseInfo(sheet, endKey),
  };
}

/** HH:MM (Asia/Bangkok) — h23 so midnight is 00:xx, not 24:xx. */
const MEAL_AT_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Hour-of-day (0–23) from ISO stamp in Bangkok; null if unparseable. */
function hourFromStamp(stamp) {
  const t = new Date(String(stamp || ''));
  if (Number.isNaN(t.getTime())) return null;
  return Number(MEAL_AT_FMT.format(t).slice(0, 2));
}

/** Bangkok YYYY-MM-DD for a stamp (local helper — avoid measure-time import cycle). */
const MEAL_BKK_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function bangkokDayOfStamp(stamp) {
  const ms = stampMs(stamp);
  if (!ms) return '';
  try {
    return MEAL_BKK_DAY.format(new Date(ms));
  } catch {
    return '';
  }
}

/**
 * Save-time label for one meal slot, or '' when there is no real per-slot
 * stamp. Legacy slots carry a fabricated day stamp in mealsAt but no
 * mealsPrev — those must stay blank (never show an invented time).
 * Backdated meals stamp mealsAt = now (edit day ≠ row day) → hide the clock
 * (same rule as bodyMeasureInfo for post-row stamps).
 */
export function mealSlotTimeLabel(day, i) {
  const meals = Array.isArray(day?.meals) ? day.meals : [];
  if (parseMealCell(meals[i]).empty) return '';
  const prev = Array.isArray(day?.mealsPrev) ? day.mealsPrev : [];
  if (!String(prev[i] || '').trim()) return '';
  const at = Array.isArray(day?.mealsAt) ? day.mealsAt : [];
  const ms = clampStampMs(stampMs(at[i]));
  if (!ms) return '';
  const rowDate = String(day?.date || '').slice(0, 10);
  const stampDay = bangkokDayOfStamp(new Date(ms).toISOString());
  if (rowDate && stampDay && stampDay !== rowDate) return '';
  return MEAL_AT_FMT.format(new Date(ms));
}

/**
 * When meals were logged (mealsAt stamp, not edit) inside the trend window.
 * @returns {{ hourCounts: number[], totalLogs: number, stampedLogs: number, peakHour: number|null, peakCount: number, dayCount: number, startLabel: string, endLabel: string }}
 */
export function computeMealTimeStats(calorie, dayCount = 14, endKey = toDateKey()) {
  const sheet = normalizeCalorie(calorie);
  const n = Math.max(1, Math.min(366, Math.round(dayCount) || 14));
  const end = parseDateKey(endKey) || parseDateKey(toDateKey()) || new Date();
  const start = new Date(Date.UTC(
    end.getUTCFullYear(),
    end.getUTCMonth(),
    end.getUTCDate() - (n - 1),
    5, 0, 0,
  ));
  const startKey = toDateKey(start);
  const hourCounts = Array.from({ length: 24 }, () => 0);
  let totalLogs = 0;
  let stampedLogs = 0;

  sheet.days.forEach((day) => {
    if (!day?.date || day.date < startKey || day.date > endKey) return;
    const meals = normalizeMeals(day.meals);
    const at = Array.isArray(day.mealsAt) ? day.mealsAt : [];
    const rowDate = String(day.date || '').slice(0, 10);
    meals.forEach((cell, i) => {
      if (parseMealCell(cell).empty) return;
      totalLogs += 1;
      const slotStamp = String(at[i] || '').trim();
      const fallback = String(day.updatedAt || '').trim();
      // Ignore stamps whose Bangkok day ≠ the row date (backdated edits).
      const slotDay = slotStamp ? bangkokDayOfStamp(slotStamp) : '';
      const useSlot = Boolean(slotStamp && (!rowDate || !slotDay || slotDay === rowDate));
      const fbDay = !useSlot && fallback ? bangkokDayOfStamp(fallback) : '';
      const useFb = !useSlot && Boolean(fallback && (!rowDate || !fbDay || fbDay === rowDate));
      const stamp = useSlot ? slotStamp : (useFb ? fallback : '');
      if (!stamp) return;
      const hour = hourFromStamp(stamp);
      if (hour == null) return;
      if (useSlot) stampedLogs += 1;
      hourCounts[hour] += 1;
    });
  });

  let peakHour = null;
  let peakCount = 0;
  hourCounts.forEach((c, h) => {
    if (c > peakCount) {
      peakCount = c;
      peakHour = h;
    }
  });

  return {
    hourCounts,
    totalLogs,
    stampedLogs,
    peakHour,
    peakCount,
    dayCount: n,
    startLabel: formatDateDisplay(startKey),
    endLabel: formatDateDisplay(endKey),
  };
}

function formatHourRange(h) {
  if (h == null || !Number.isFinite(h)) return '—';
  const hh = Math.max(0, Math.min(23, Math.round(h)));
  const next = (hh + 1) % 24;
  const pad = (x) => String(x).padStart(2, '0');
  return `${pad(hh)}:00–${pad(next)}:00`;
}

function mealTimeNudgeLine(stats) {
  if (!stats?.totalLogs) {
    return { text: 'ยังไม่มีมื้อในช่วงนี้ · บันทึกมื้อเพื่อดูรอบเวลากิน', tone: 'is-idle' };
  }
  const approx = stats.stampedLogs < stats.totalLogs;
  const peak = stats.peakHour != null && stats.peakCount > 0
    ? `มักบันทึกช่วง ${formatHourRange(stats.peakHour)} น.`
    : 'ยังไม่มีเวลาบันทึก';
  const tail = `${stats.totalLogs} มื้อ · ${stats.startLabel}–${stats.endLabel}`;
  const approxNote = approx ? ' · บางมื้อใช้เวลาวันโดยประมาณ' : '';
  return { text: `${peak} · ${tail}${approxNote}`, tone: 'is-ok' };
}

/** 2-hour bucket histogram (12 bars) from 24 hourly counts. */
function renderMealTimeHistSvg(hourCounts, { width = 300, height = 96, compact = false } = {}) {
  const bins = [];
  for (let b = 0; b < 12; b += 1) {
    let sum = 0;
    for (let h = b * 2; h < b * 2 + 2; h += 1) sum += hourCounts[h] || 0;
    bins.push(sum);
  }
  const w = width;
  const h = compact ? 72 : height;
  const total = bins.reduce((s, v) => s + v, 0);
  if (total < 1) {
    return `<svg class="chs-chart-svg is-hist${compact ? ' is-compact' : ''}" viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="ยังไม่มีข้อมูลรอบเวลากิน">
      <text class="chs-chart-empty-text" x="${w / 2}" y="${h / 2}" text-anchor="middle">ไม่มีข้อมูล</text>
    </svg>`;
  }
  const max = Math.max(1, ...bins);
  const padL = compact ? 24 : 22;
  const padR = compact ? 4 : 4;
  const padT = compact ? 10 : 12;
  const padB = compact ? 16 : 20;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const barW = plotW / bins.length;
  const bars = bins
    .map((v, i) => {
      const bh = Math.max(v > 0 ? 2 : 0, (v / max) * plotH);
      const x = padL + i * barW + barW * 0.14;
      const bw = barW * 0.72;
      const y = padT + plotH - bh;
      return `<rect class="chs-hist-bar" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="1.4" />`;
    })
    .join('');
  const xLabels = bins
    .map((_, i) => {
      if (compact && i % 3 !== 0 && i !== bins.length - 1) return '';
      const hour = i * 2;
      const x = padL + i * barW + barW / 2;
      const anchor = i === 0 ? 'start' : i === bins.length - 1 ? 'end' : 'middle';
      return `<text class="chs-chart-tick chs-chart-tick-x" x="${x.toFixed(1)}" y="${(h - 3).toFixed(1)}" text-anchor="${anchor}">${hour}</text>`;
    })
    .join('');
  const yMaxLabel = `<text class="chs-chart-tick chs-chart-tick-y" x="${padL - 2}" y="${(padT + 4).toFixed(1)}" text-anchor="end">${max}</text>`;
  const axis = `<line class="chs-chart-axis" x1="${padL}" y1="${(padT + plotH).toFixed(1)}" x2="${(padL + plotW).toFixed(1)}" y2="${(padT + plotH).toFixed(1)}" />`;
  const title = !compact
    ? `<text class="chs-chart-axis-label chs-chart-axis-y" x="${padL}" y="8">Y · มื้อ</text>`
    : '';
  const scaleBlock = compact
    ? ''
    : `<p class="chs-chart-scale"><span>Y: จำนวนมื้อ (สูงสุด ${max})</span><span>X: ชั่วโมง (0–22)</span></p>`;
  return `<svg class="chs-chart-svg is-hist${compact ? ' is-compact' : ' has-axes'}" viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="กราฟรอบเวลาบันทึกมื้อ">
    ${title}${axis}${bars}${yMaxLabel}${xLabels}
  </svg>${scaleBlock}`;
}

function renderMealTimeChartCardHtml(stats, { pinId = '', className = '', wide = false, compact = false } = {}) {
  const { text, tone } = mealTimeNudgeLine(stats);
  const peakLabel = stats?.peakHour != null && stats.peakCount > 0
    ? formatHourRange(stats.peakHour)
    : '—';
  const mealCount = stats?.totalLogs ?? 0;
  const wideClass = wide ? ' chs-chart-card-wide' : '';
  const pinClass = pinId ? ' is-pinnable' : '';
  const pinAttr = pinId ? ` data-pin-id="${esc(pinId)}"` : '';
  const compactClass = compact ? ' is-compact' : '';
  const head = compact
    ? `<div class="chs-chart-top is-compact"><span class="chs-compact-head"><span class="chs-compact-title">รอบกิน</span><strong class="chs-compact-val">${esc(peakLabel)}<span class="chs-chart-unit">น.</span></strong></span></div>`
    : `<div class="chs-chart-top">
      <h3>รอบเวลากิน</h3>
      <p class="chs-chart-last">${esc(peakLabel)}<span class="chs-chart-unit"> น.</span></p>
    </div>`;
  const sub = compact && mealCount > 0
    ? `<p class="cd-mealtime-sub">${esc(mealCount)} มื้อ · ${esc(stats.startLabel)}–${esc(stats.endLabel)}</p>`
    : '';
  return `<article class="chs-chart-card${wideClass}${pinClass}${compactClass} ${esc(className)}"${pinAttr}>
    ${head}
    ${sub}
    <p class="chs-chart-nudge ${tone}${compact ? ' chs-chart-nudge-compact' : ''}">${esc(text)}</p>
    ${renderMealTimeHistSvg(stats?.hourCounts || [], { compact })}
  </article>`;
}

function renderMealTimeChartHtml(stats) {
  return renderMealTimeChartCardHtml(stats, { wide: true });
}

/** Drop freqMus chips when no day still has any exercise logged. */
export function pruneFrequentMus(calorie) {
  const sheet = normalizeCalorie(calorie);
  if (sheet.days.some(dayHasExercise)) return sheet;
  if (!(sheet.freqMus || []).length) return sheet;
  const now = nowIso();
  return { ...sheet, freqMus: [], freqMusClearedAt: now, updatedAt: now };
}

/** Preset ranges for health trend charts (days back, inclusive). */
export const HEALTH_TREND_RANGES = [
  { days: 1, label: '1 วัน' },
  { days: 3, label: '3 วัน' },
  { days: 7, label: '7 วัน' },
  { days: 14, label: '14 วัน' },
  { days: 30, label: '1 เดือน' },
  { days: 90, label: '3 เดือน' },
  { days: 180, label: '6 เดือน' },
  { days: 365, label: '1 ปี' },
];

export function normalizeTrendDays(raw, fallback = 7) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  const allowed = new Set(HEALTH_TREND_RANGES.map((r) => r.days));
  if (allowed.has(n)) return n;
  return fallback;
}

/** Nice step for axis ticks (1 / 2 / 5 × 10^n). */
function niceNum(range, roundUp) {
  const r = Math.abs(Number(range)) || 1;
  const exp = Math.floor(Math.log10(r));
  const base = 10 ** exp;
  const frac = r / base;
  let nice;
  if (roundUp) {
    if (frac <= 1) nice = 1;
    else if (frac <= 2) nice = 2;
    else if (frac <= 5) nice = 5;
    else nice = 10;
  } else if (frac < 1.5) nice = 1;
  else if (frac < 3) nice = 2;
  else if (frac < 7) nice = 5;
  else nice = 10;
  return nice * base;
}

/**
 * Axis scale from data min/max. Signed series always include 0.
 * @returns {{ min: number, max: number, ticks: number[] }}
 */
export function niceAxisScale(minV, maxV, { signed = false, tickTarget = 3, yFloor = null } = {}) {
  let lo = Number(minV);
  let hi = Number(maxV);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    return { min: signed ? -1 : 0, max: 1, ticks: signed ? [-1, 0, 1] : [0, 1] };
  }
  if (yFloor != null && Number.isFinite(Number(yFloor))) {
    lo = Number(yFloor);
  }
  if (signed) {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  if (lo === hi) {
    if (signed && lo === 0) {
      lo = -1;
      hi = 1;
    } else {
      const pad = Math.abs(lo) * 0.05 || 1;
      lo -= pad;
      hi += pad;
    }
  } else {
    const pad = (hi - lo) * 0.08;
    lo -= pad;
    hi += pad;
  }
  if (signed) {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  const span = niceNum(hi - lo, false);
  const step = niceNum(span / Math.max(1, tickTarget - 1), true) || 1;
  let niceMin = Math.floor(lo / step) * step;
  let niceMax = Math.ceil(hi / step) * step;
  if (signed) {
    niceMin = Math.min(niceMin, 0);
    niceMax = Math.max(niceMax, 0);
  }
  if (yFloor != null && Number.isFinite(Number(yFloor))) {
    niceMin = Math.max(niceMin, Number(yFloor));
    if (niceMax <= niceMin) niceMax = niceMin + (step || 1);
  }
  if (niceMin === niceMax) {
    niceMin -= step;
    niceMax += step;
  }
  const ticks = [];
  const maxIter = 12;
  for (let i = 0, v = niceMin; i < maxIter && v <= niceMax + step * 0.5; i += 1, v += step) {
    ticks.push(round(v, 6));
  }
  if (!ticks.length) ticks.push(niceMin, niceMax);
  return { min: niceMin, max: niceMax, ticks };
}

function formatAxisTick(v, digits = 0) {
  if (!Number.isFinite(v)) return '';
  return formatCompactNumber(v, { digits, tight: true });
}

function shortDateTick(dateKey) {
  const d = parseDateKey(dateKey);
  if (!d) return '';
  return `${d.getUTCDate()}/${d.getUTCMonth() + 1}`;
}

/** Pick start / mid / end indices for X ticks. */
function xTickIndices(n, { enlarged = false, plotW = 240 } = {}) {
  if (n <= 1) return [0];
  if (n === 2) return [0, 1];
  if (enlarged) {
    // ~48px per "14/11" label at enlarged 11px — avoid packing too many candidates.
    const maxTicks = Math.max(3, Math.min(7, Math.floor(plotW / 48) + 1));
    if (n <= maxTicks) return Array.from({ length: n }, (_, i) => i);
    const count = Math.min(maxTicks, n);
    const out = [];
    for (let k = 0; k < count; k += 1) {
      out.push(Math.round((k / (count - 1)) * (n - 1)));
    }
    return [...new Set(out)].sort((a, b) => a - b);
  }
  if (n <= 5) return Array.from({ length: n }, (_, i) => i);
  const mid = Math.floor((n - 1) / 2);
  return [...new Set([0, mid, n - 1])].sort((a, b) => a - b);
}

/** Approx SVG text width for short date ticks (tabular-nums). */
function estimateXTickWidth(text, fontSize) {
  return Math.max(22, String(text || '').length * fontSize * 0.62);
}

function xTickLabelBounds(i, n, x, text, fontSize) {
  const w = estimateXTickWidth(text, fontSize);
  if (i === 0) return { left: x, right: x + w };
  if (i === n - 1) return { left: x - w, right: x };
  return { left: x - w / 2, right: x + w / 2 };
}

/** Drop crowded mid ticks; always keep start + end. Prefer gap over overlap. */
function thinCrowdedXTicks(indices, n, xAt, labelAt, { fontSize = 8, minGap = 6 } = {}) {
  if (!indices?.length) return [];
  if (indices.length <= 2) return indices.slice();
  const first = indices[0];
  const last = indices[indices.length - 1];
  const lastBounds = xTickLabelBounds(last, n, xAt(last), labelAt(last), fontSize);
  const out = [first];
  let prevBounds = xTickLabelBounds(first, n, xAt(first), labelAt(first), fontSize);
  for (const i of indices.slice(1, -1)) {
    const b = xTickLabelBounds(i, n, xAt(i), labelAt(i), fontSize);
    if (b.left < prevBounds.right + minGap) continue;
    if (b.right + minGap > lastBounds.left) continue;
    out.push(i);
    prevBounds = b;
  }
  // If start/end themselves collide (very narrow), still keep both — caller prefers ends visible.
  out.push(last);
  return out;
}

/** Pick which data points get tiny value labels (first/last/extrema/changes). */
function pickValueLabelPts(pts, { maxLabels = 8 } = {}) {
  if (!pts?.length) return [];
  if (pts.length <= 6) return pts;
  const byI = new Map();
  const add = (p) => {
    if (p) byI.set(p.i, p);
  };
  add(pts[0]);
  add(pts[pts.length - 1]);
  let minP = pts[0];
  let maxP = pts[0];
  for (const p of pts) {
    if (p.v < minP.v) minP = p;
    if (p.v > maxP.v) maxP = p;
  }
  add(minP);
  add(maxP);
  for (let k = 1; k < pts.length; k += 1) {
    if (pts[k].v !== pts[k - 1].v) add(pts[k]);
  }
  let picked = [...byI.values()].sort((a, b) => a.i - b.i);
  if (picked.length <= maxLabels) return picked;
  // Keep ends + thin the middle by index gap.
  const keep = new Set([picked[0].i, picked[picked.length - 1].i]);
  const mid = picked.slice(1, -1);
  const step = Math.ceil(mid.length / Math.max(1, maxLabels - 2));
  for (let k = 0; k < mid.length; k += step) keep.add(mid[k].i);
  // Prefer extrema still in the thinned set.
  keep.add(minP.i);
  keep.add(maxP.i);
  picked = picked.filter((p) => keep.has(p.i));
  if (picked.length <= maxLabels) return picked;
  return [picked[0], ...picked.slice(1, -1).slice(0, maxLabels - 2), picked[picked.length - 1]];
}

/** Thai label for the balance chart's middle/threshold line (เป้า / ฐาน). */
function formatGoalLineLabel(kcal, kind) {
  if (kcal == null || !Number.isFinite(kcal)) return '';
  const prefix = kind === 'goal' ? 'เป้า' : 'ฐาน';
  return `${prefix} ${Math.round(kcal)}`;
}

/**
 * Zero-at-goal reference series for Balance / blKg charts.
 * Values are already (intake − goal), so the threshold sits at y=0.
 */
function balanceGoalRefConfig(t) {
  const kcals = t?.goalLineKcal || [];
  const kinds = t?.goalLineKind || [];
  const referenceValues = kcals.map((g) => (g != null && Number.isFinite(g) ? 0 : null));
  const goalLineLabels = kcals.map((g, i) => formatGoalLineLabel(g, kinds[i]));
  const finite = [];
  kcals.forEach((g, i) => {
    if (g != null && Number.isFinite(g)) finite.push({ g, k: kinds[i] || 'base' });
  });
  let referenceLegend = '';
  if (finite.length) {
    const same = finite.every((x) => x.g === finite[0].g && x.k === finite[0].k);
    if (same) {
      referenceLegend = `— — ${formatGoalLineLabel(finite[0].g, finite[0].k)}`;
    } else {
      // Goals vary in the window — no frozen stale number on the card legend.
      const anyGoal = finite.some((x) => x.k === 'goal');
      referenceLegend = anyGoal ? '— — เป้า' : '— — ฐาน';
    }
  }
  return {
    referenceValues,
    referenceLegend,
    goalLineKcal: kcals,
    goalLineLabels,
  };
}

/**
 * Line / area SVG with labeled X/Y axes and a readable value scale.
 * nulls in values = gaps. X = day; Y = metric unit (กก. / ซม. / kcal / …).
 */
export function renderSeriesChartSvg(
  values,
  {
    width = 300,
    height = 96,
    signed = false,
    className = 'chs-chart-svg',
    unit = '',
    digits = 0,
    labels = null,
    dates = null,
    xLabel = 'วัน',
    yLabel = '',
    title = '',
    referenceValues = null,
    referenceLegend = '',
    /** Per-day absolute goal/base kcal (for tip / scrub label when ref is at y=0). */
    goalLineKcal = null,
    /** Per-day Thai labels e.g. "เป้า 2450" / "ฐาน 1807". */
    goalLineLabels = null,
    compact = false,
    /** Large stock-style chart (overlay). */
    enlarged = false,
    /** Tiny numbers above sparse data points. */
    valueLabels = true,
    yFloor = null,
    bands = null,
  } = {},
) {
  const pts = [];
  (values || []).forEach((v, i) => {
    if (v != null && Number.isFinite(v)) pts.push({ i, v });
  });
  const refPts = [];
  (referenceValues || []).forEach((v, i) => {
    if (v != null && Number.isFinite(v)) refPts.push({ i, v });
  });
  const w = width;
  const h = compact ? 72 : height;
  const yAxisName = yLabel || unit || '';
  if (pts.length < 1 && refPts.length < 1) {
    return `<svg class="${esc(className)}${compact ? ' is-compact' : ''}${enlarged ? ' is-enlarged' : ''}" viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="ยังไม่มีข้อมูลกราฟ">
      <text class="chs-chart-empty-text" x="${w / 2}" y="${h / 2}" text-anchor="middle">ไม่มีข้อมูล</text>
    </svg>`;
  }

  const allV = [...pts.map((p) => p.v), ...refPts.map((p) => p.v)];
  const rawMin = Math.min(...allV);
  const rawMax = Math.max(...allV);
  const tickTarget = compact ? 2 : enlarged ? 5 : 3;
  const scale = niceAxisScale(rawMin, rawMax, { signed, tickTarget, yFloor });
  let { min, max, ticks: yTicks } = scale;
  if (compact && yTicks.length > 2) {
    yTicks = [yTicks[0], yTicks[yTicks.length - 1]];
  }
  const span = max - min || 1;
  const n = Math.max((values || []).length, 2);

  const padL = compact ? 28 : enlarged ? 44 : 30;
  const padR = compact ? 4 : enlarged ? 14 : 6;
  const padT = compact
    ? valueLabels ? 14 : 10
    : enlarged
      ? valueLabels ? 22 : 18
      : valueLabels ? 18 : 14;
  const padB = compact ? 16 : enlarged ? 30 : 18;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const xAt = (i) => padL + (i / (n - 1)) * plotW;
  const yAt = (v) => padT + (1 - (v - min) / span) * plotH;

  const coords = pts.map((p) => `${xAt(p.i).toFixed(1)},${yAt(p.v).toFixed(1)}`);
  const last = pts[pts.length - 1];

  const bandRects = Array.isArray(bands) && bands.length && n > 1
    ? bands.map((b) => {
      const from = Math.max(0, Number(b.fromIdx) || 0);
      const to = Math.max(from, Number(b.toIdx) || from);
      const x = xAt(from);
      const wBand = Math.max(4, xAt(to) - xAt(from) + (plotW / (n - 1)) * 0.6);
      return `<rect class="chs-chart-band" x="${x.toFixed(1)}" y="${padT}" width="${wBand.toFixed(1)}" height="${plotH.toFixed(1)}" />`;
    }).join('')
    : '';
  const grid = compact
    ? ''
    : yTicks
      .map((tv) => {
        const y = yAt(tv).toFixed(1);
        return `<line class="chs-chart-grid" x1="${padL}" x2="${(padL + plotW).toFixed(1)}" y1="${y}" y2="${y}" />`;
      })
      .join('');
  const yTickLabels = yTicks
    .map((tv) => {
      const y = yAt(tv).toFixed(1);
      return `<text class="chs-chart-tick chs-chart-tick-y" x="${padL - 2}" y="${y}" text-anchor="end" dominant-baseline="middle">${esc(formatAxisTick(tv, digits))}</text>`;
    })
    .join('');

  const xLabelAt = (i) => {
    const dateKey = Array.isArray(dates) ? dates[i] : null;
    const dayName = Array.isArray(labels) ? labels[i] : '';
    return dateKey ? shortDateTick(dateKey) : String(dayName || i + 1);
  };
  const xIdxRaw = compact ? (n <= 1 ? [0] : [0, n - 1]) : xTickIndices(n, { enlarged, plotW });
  const xTickFont = enlarged ? 11 : 8;
  const xIdx = compact
    ? xIdxRaw
    : thinCrowdedXTicks(xIdxRaw, n, xAt, xLabelAt, { fontSize: xTickFont, minGap: enlarged ? 8 : 4 });
  const xTickLabels = xIdx
    .map((i) => {
      const text = xLabelAt(i);
      if (!text) return '';
      const x = xAt(i).toFixed(1);
      const anchor = i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
      return `<text class="chs-chart-tick chs-chart-tick-x" x="${x}" y="${(h - 2).toFixed(1)}" text-anchor="${anchor}">${esc(text)}</text>`;
    })
    .join('');

  const axisLines = `
    <line class="chs-chart-axis" x1="${padL}" y1="${padT}" x2="${padL}" y2="${(padT + plotH).toFixed(1)}" />
    <line class="chs-chart-axis" x1="${padL}" y1="${(padT + plotH).toFixed(1)}" x2="${(padL + plotW).toFixed(1)}" y2="${(padT + plotH).toFixed(1)}" />`;

  const yTitle = !compact && yAxisName
    ? `<text class="chs-chart-axis-label chs-chart-axis-y" x="${padL}" y="${enlarged ? 11 : 9}">${esc(`Y · ${yAxisName}`)}</text>`
    : '';

  let zeroLine = '';
  if (signed && min < 0 && max > 0) {
    const y0 = yAt(0);
    zeroLine = `<line class="chs-chart-zero" x1="${padL}" x2="${(padL + plotW).toFixed(1)}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}" />`;
  }

  let area = '';
  if (pts.length >= 2) {
    const baseY = signed && min < 0 && max > 0 ? yAt(0) : padT + plotH;
    area = `<polygon class="chs-chart-area" points="${xAt(pts[0].i).toFixed(1)},${baseY.toFixed(1)} ${coords.join(' ')} ${xAt(last.i).toFixed(1)},${baseY.toFixed(1)}" />`;
  }
  const refCoords = refPts.map((p) => `${xAt(p.i).toFixed(1)},${yAt(p.v).toFixed(1)}`);
  const refsAreFlatZero =
    refPts.length > 0 && refPts.every((p) => p.v === 0) && signed;
  const refLine =
    refPts.length >= 2
      ? `<polyline class="chs-chart-refline${refsAreFlatZero ? ' is-goal-zero' : ''}" fill="none" points="${refCoords.join(' ')}" />`
      : refPts.length === 1
        ? `<circle class="chs-chart-refline-dot${refsAreFlatZero ? ' is-goal-zero' : ''}" cx="${xAt(refPts[0].i).toFixed(1)}" cy="${yAt(refPts[0].v).toFixed(1)}" r="2.2" />`
        : '';
  // In-plot goal/base label for Balance/blKg (not protein — that keeps scale legend only).
  let refLabelHtml = '';
  if (refPts.length && !compact && Array.isArray(goalLineLabels)) {
    const lastRef = refPts[refPts.length - 1];
    const labelText =
      goalLineLabels[lastRef.i] ||
      (refsAreFlatZero ? referenceLegend.replace(/^—\s*—\s*/, '').trim() : '') ||
      '';
    if (labelText) {
      const lx = Math.min(padL + plotW - 2, xAt(lastRef.i) + (enlarged ? 8 : 4));
      const ly = yAt(lastRef.v) - (enlarged ? 8 : 6);
      const yClamp = Math.max(padT + 8, Math.min(padT + plotH - 4, ly));
      refLabelHtml = `<text class="chs-chart-refline-label" x="${lx.toFixed(1)}" y="${yClamp.toFixed(1)}" text-anchor="end" dominant-baseline="auto">${esc(labelText)}</text>`;
    }
  }
  const line =
    pts.length >= 2
      ? `<polyline class="chs-chart-line" fill="none" points="${coords.join(' ')}" />`
      : '';
  const dotR = compact ? 2 : enlarged ? 2.8 : 2.4;
  const showValueLabels = valueLabels && !enlarged;
  const labeledPts = showValueLabels
    ? pickValueLabelPts(pts, { maxLabels: compact ? 5 : 8 })
    : [];
  const dotPts = showValueLabels
    ? labeledPts
    : pts.length
      ? [last]
      : [];
  const dots = dotPts
    .map((p) => `<circle class="chs-chart-dot" cx="${xAt(p.i).toFixed(1)}" cy="${yAt(p.v).toFixed(1)}" r="${dotR}" />`)
    .join('');
  const valLabels = showValueLabels
    ? labeledPts
      .map((p) => {
        const x = xAt(p.i);
        const y = yAt(p.v);
        const text = signed ? formatSigned(p.v, digits) : formatCompactNumber(p.v, { digits, tight: Math.abs(p.v) >= 1000 });
        const above = y - 5;
        const yText = above < padT + 2 ? y + 9 : above;
        const anchor = p.i === 0 ? 'start' : p.i === n - 1 ? 'end' : 'middle';
        return `<text class="chs-chart-val" x="${x.toFixed(1)}" y="${yText.toFixed(1)}" text-anchor="${anchor}">${esc(text)}</text>`;
      })
      .join('')
    : '';
  const refLegendHtml = !compact && referenceLegend && refPts.length
    ? `<span class="chs-chart-ref-legend">${esc(referenceLegend)}</span>`
    : '';

  const scaleHint = `${yAxisName || 'ค่า'} ${formatAxisTick(min, digits)}–${formatAxisTick(max, digits)} · แกน X วัน`;
  const scaleBlock = compact || enlarged
    ? ''
    : `<p class="chs-chart-scale"><span>Y: ${esc(yAxisName || 'ค่า')} (${esc(formatAxisTick(min, digits))}–${esc(formatAxisTick(max, digits))})</span>${refLegendHtml}<span>X: ${esc(xLabel || 'วัน')}</span></p>`;
  const axesClass = compact ? '' : ' has-axes';
  const scrubPts = pts.map((p) => {
    const dateKey = Array.isArray(dates) ? dates[p.i] : null;
    const dayName = Array.isArray(labels) ? labels[p.i] : '';
    const dateLabel = dateKey ? shortDateTick(dateKey) : String(dayName || p.i + 1);
    const gKcal =
      Array.isArray(goalLineKcal) && goalLineKcal[p.i] != null && Number.isFinite(goalLineKcal[p.i])
        ? goalLineKcal[p.i]
        : null;
    const gLabel = (Array.isArray(goalLineLabels) && goalLineLabels[p.i]) || '';
    return {
      i: p.i,
      x: Number(xAt(p.i).toFixed(1)),
      y: Number(yAt(p.v).toFixed(1)),
      v: p.v,
      d: dateKey || '',
      t: dateLabel,
      g: gKcal,
      gl: gLabel || null,
    };
  });
  const seriesPayload = {
    values: Array.isArray(values) ? values.map((v) => (v == null || !Number.isFinite(v) ? null : v)) : [],
    dates: Array.isArray(dates) ? dates : null,
    labels: Array.isArray(labels) ? labels : null,
    unit: unit || yAxisName || '',
    digits,
    signed: Boolean(signed),
    referenceValues: Array.isArray(referenceValues)
      ? referenceValues.map((v) => (v == null || !Number.isFinite(v) ? null : v))
      : null,
    referenceLegend: referenceLegend || '',
    goalLineKcal: Array.isArray(goalLineKcal)
      ? goalLineKcal.map((v) => (v == null || !Number.isFinite(v) ? null : v))
      : null,
    goalLineLabels: Array.isArray(goalLineLabels)
      ? goalLineLabels.map((s) => (s == null ? null : String(s)))
      : null,
    title: title || '',
    className: String(className || 'chs-chart-svg').replace(/\bis-compact\b/g, '').trim(),
    xLabel: xLabel || 'วัน',
    yLabel: yAxisName,
  };
  const geom = { padL, padT, padR, padB, plotW, plotH, w, h };
  const crossR = compact ? 3.2 : enlarged ? 5 : 3.8;
  const hit = `<rect class="chs-chart-hit" x="${padL}" y="${padT}" width="${plotW.toFixed(1)}" height="${plotH.toFixed(1)}" fill="transparent" tabindex="-1" />`;
  const cross = `<g class="chs-chart-cross" hidden aria-hidden="true">
    <line class="chs-chart-cross-v" x1="0" y1="${padT}" x2="0" y2="${(padT + plotH).toFixed(1)}" />
    <line class="chs-chart-cross-h" x1="${padL}" y1="0" x2="${(padL + plotW).toFixed(1)}" y2="0" />
    <circle class="chs-chart-cross-dot" cx="0" cy="0" r="${crossR}" />
    <g class="chs-chart-cross-xlabel">
      <rect class="chs-chart-cross-xlabel-bg" x="0" y="0" width="0" height="0" rx="3.5" ry="3.5" />
      <text class="chs-chart-cross-xlabel-t" x="0" y="0" text-anchor="middle" dominant-baseline="middle"></text>
    </g>
    <g class="chs-chart-cross-ylabel">
      <rect class="chs-chart-cross-ylabel-bg" x="0" y="0" width="0" height="0" rx="3.5" ry="3.5" />
      <text class="chs-chart-cross-ylabel-t" x="0" y="0" text-anchor="middle" dominant-baseline="middle"></text>
    </g>
  </g>`;
  const wrapClass = `chs-chart-wrap${enlarged ? ' is-enlarged' : ''}${compact ? ' is-compact' : ''}`;
  const goalZeroAttr = refsAreFlatZero ? ' data-chs-goal-zero="1"' : '';
  const metaAttr = ` data-chs-digits="${digits}" data-chs-signed="${signed ? '1' : '0'}" data-chs-unit="${esc(unit || yAxisName || '')}" data-chs-points="${esc(JSON.stringify(scrubPts))}" data-chs-geom="${esc(JSON.stringify(geom))}" data-chs-series="${esc(JSON.stringify(seriesPayload))}"${goalZeroAttr}`;
  return `<div class="${wrapClass}" data-chs-chart="1"${metaAttr}>
    <svg class="${esc(className)} is-interactive${signed ? ' is-signed' : ''}${refPts.length ? ' has-refline' : ''}${refsAreFlatZero ? ' has-goal-zero' : ''}${compact ? ' is-compact' : axesClass}${enlarged ? ' is-enlarged' : ''}" viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="${esc(scaleHint)}">${yTitle}${bandRects}${grid}${axisLines}${zeroLine}${area}${refLine}${refLabelHtml}${line}${dots}${valLabels}${yTickLabels}${xTickLabels}${cross}${hit}</svg>
    <div class="chs-chart-tip" hidden></div>
    ${scaleBlock}
  </div>`;
}

function parseChsJsonAttr(wrap, name, fallback) {
  try {
    const raw = wrap.getAttribute(name);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function formatChsTip(wrap, p) {
  const digits = Number(wrap.getAttribute('data-chs-digits')) || 0;
  const signed = wrap.getAttribute('data-chs-signed') === '1';
  const unit = wrap.getAttribute('data-chs-unit') || '';
  const val = signed ? formatSigned(p.v, digits) : formatCompactNumber(p.v, { digits, tight: Math.abs(p.v) >= 1000 });
  const unitBit = unit ? ` ${unit}` : '';
  // Prefer short axis date (14/11) over raw ISO key (2026-11-14).
  const dateBit = p.t || (p.d ? shortDateTick(p.d) : '') || '';
  const goalBit = p.gl ? ` · ${p.gl}` : '';
  return dateBit ? `${dateBit} · ${val}${unitBit}${goalBit}` : `${val}${unitBit}${goalBit}`;
}

function clientToSvgPoint(svg, clientX, clientY) {
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  try {
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const local = pt.matrixTransform(ctm.inverse());
    return { x: local.x, y: local.y };
  } catch {
    const rect = svg.getBoundingClientRect();
    const vb = svg.viewBox?.baseVal;
    if (!vb || !rect.width) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * vb.width,
      y: ((clientY - rect.top) / rect.height) * vb.height,
    };
  }
}

function nearestChsPoint(pts, x) {
  let best = null;
  let bestD = Infinity;
  for (const p of pts) {
    if (p == null || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const d = Math.abs(p.x - x);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function layoutAxisBadge(textEl, bgEl, cx, cy, { padX = 5, padY = 3, minW = 22, h = 14 } = {}) {
  if (!textEl || !bgEl) return;
  textEl.setAttribute('x', String(cx));
  textEl.setAttribute('y', String(cy));
  let tw = minW;
  try {
    const box = textEl.getBBox();
    if (box && Number.isFinite(box.width) && box.width > 0) tw = box.width;
  } catch {
    tw = Math.max(minW, String(textEl.textContent || '').length * 5.2);
  }
  const bw = Math.max(minW, tw + padX * 2);
  const bh = h;
  bgEl.setAttribute('x', String(cx - bw / 2));
  bgEl.setAttribute('y', String(cy - bh / 2));
  bgEl.setAttribute('width', String(bw));
  bgEl.setAttribute('height', String(bh));
}

function hideChsScrub(wrap) {
  if (!wrap) return;
  wrap.classList.remove('is-scrubbing');
  const cross = wrap.querySelector('.chs-chart-cross');
  const tip = wrap.querySelector('.chs-chart-tip');
  if (cross) cross.setAttribute('hidden', '');
  if (tip) {
    tip.hidden = true;
    tip.textContent = '';
  }
}

function showChsScrub(wrap, clientX, clientY, { keepClass = true } = {}) {
  const svg = wrap.querySelector('svg.chs-chart-svg');
  const cross = wrap.querySelector('.chs-chart-cross');
  const tip = wrap.querySelector('.chs-chart-tip');
  if (!svg || !cross || !tip) return false;
  const pts = parseChsJsonAttr(wrap, 'data-chs-points', []);
  if (!Array.isArray(pts) || !pts.length) return false;
  const local = clientToSvgPoint(svg, clientX, clientY);
  if (!local) return false;
  const p = nearestChsPoint(pts, local.x);
  if (!p) return false;

  const geom = parseChsJsonAttr(wrap, 'data-chs-geom', null) || {};
  const padL = Number(geom.padL) || 30;
  const padT = Number(geom.padT) || 14;
  const plotW = Number(geom.plotW) || 1;
  const plotH = Number(geom.plotH) || 1;
  const svgH = Number(geom.h) || (svg.viewBox?.baseVal?.height || 96);

  const vLine = cross.querySelector('.chs-chart-cross-v');
  const hLine = cross.querySelector('.chs-chart-cross-h');
  const dot = cross.querySelector('.chs-chart-cross-dot');
  if (vLine) {
    vLine.setAttribute('x1', String(p.x));
    vLine.setAttribute('x2', String(p.x));
  }
  if (hLine) {
    hLine.setAttribute('y1', String(p.y));
    hLine.setAttribute('y2', String(p.y));
  }
  if (dot) {
    dot.setAttribute('cx', String(p.x));
    dot.setAttribute('cy', String(p.y));
  }

  const digits = Number(wrap.getAttribute('data-chs-digits')) || 0;
  const signed = wrap.getAttribute('data-chs-signed') === '1';
  const xLabel = p.t || (p.d ? shortDateTick(p.d) : '') || String(p.i + 1);
  const yLabel = signed ? formatSigned(p.v, digits) : formatCompactNumber(p.v, { digits, tight: Math.abs(p.v) >= 1000 });

  const xlabelT = cross.querySelector('.chs-chart-cross-xlabel-t');
  const xlabelBg = cross.querySelector('.chs-chart-cross-xlabel-bg');
  const ylabelT = cross.querySelector('.chs-chart-cross-ylabel-t');
  const ylabelBg = cross.querySelector('.chs-chart-cross-ylabel-bg');
  if (xlabelT) xlabelT.textContent = xLabel;
  if (ylabelT) ylabelT.textContent = yLabel;

  const xBadgeY = Math.min(svgH - 8, padT + plotH + 10);
  let xBadgeX = p.x;
  xBadgeX = Math.min(Math.max(xBadgeX, padL + 16), padL + plotW - 16);
  layoutAxisBadge(xlabelT, xlabelBg, xBadgeX, xBadgeY, { padX: 5, padY: 2, minW: 28, h: 14 });

  let yBadgeX = Math.max(14, padL / 2);
  let yBadgeY = p.y;
  yBadgeY = Math.min(Math.max(yBadgeY, padT + 8), padT + plotH - 8);
  layoutAxisBadge(ylabelT, ylabelBg, yBadgeX, yBadgeY, { padX: 5, padY: 2, minW: 24, h: 14 });

  cross.removeAttribute('hidden');
  if (keepClass) wrap.classList.add('is-scrubbing');

  // Move/update goal-threshold label with the scrubbed day (line stays at y=0).
  const refLabel = svg.querySelector('.chs-chart-refline-label');
  if (refLabel && p.gl) {
    refLabel.textContent = p.gl;
    const enlarged = svg.classList.contains('is-enlarged') || wrap.classList.contains('is-enlarged');
    const lx = Math.min(padL + plotW - 2, p.x + (enlarged ? 8 : 4));
    // Prefer anchoring near the zero/refline when this is a goal-zero chart.
    let ly;
    if (wrap.getAttribute('data-chs-goal-zero') === '1' && Number.isFinite(p.y)) {
      // Series y is the value point; for flat-zero refs, place label on the zero row.
      // Estimate zero from geom when signed series crosses 0: use mid of plot only as fallback.
      const zeroYAttr = svg.querySelector('.chs-chart-refline.is-goal-zero, .chs-chart-zero');
      let zeroY = null;
      if (zeroYAttr) {
        const y1 = Number(zeroYAttr.getAttribute('y1'));
        const cy = Number(zeroYAttr.getAttribute('cy'));
        zeroY = Number.isFinite(y1) ? y1 : Number.isFinite(cy) ? cy : null;
      }
      ly = (zeroY != null ? zeroY : p.y) - (enlarged ? 8 : 6);
    } else {
      ly = p.y - (enlarged ? 8 : 6);
    }
    const yClamp = Math.max(padT + 8, Math.min(padT + plotH - 4, ly));
    refLabel.setAttribute('x', String(Number(lx.toFixed(1))));
    refLabel.setAttribute('y', String(Number(yClamp.toFixed(1))));
  }

  tip.textContent = formatChsTip(wrap, p);
  tip.hidden = false;
  const rect = wrap.getBoundingClientRect();
  const svgRect = svg.getBoundingClientRect();
  const frac = svgRect.width ? (p.x / (svg.viewBox?.baseVal?.width || 1)) : 0.5;
  const tipX = Math.min(
    Math.max((svgRect.left - rect.left) + frac * svgRect.width, 8),
    Math.max(8, rect.width - 8),
  );
  tip.style.left = `${tipX}px`;
  tip.style.top = '0px';
  tip.dataset.side = frac > 0.62 ? 'left' : 'right';
  return true;
}

let chsOverlayEl = null;
let chsOverlayOpen = false;
let chsOverlayPushed = false;
let chsOverlayScrubBound = false;
/** Ignore backdrop/close clicks briefly after open (same-tap synthetic click). */
let chsOverlayIgnoreCloseUntil = 0;

function readSeriesFromWrap(wrap) {
  const series = parseChsJsonAttr(wrap, 'data-chs-series', null);
  if (!series || !Array.isArray(series.values)) return null;
  const hasPoint = series.values.some((v) => v != null && Number.isFinite(v));
  const hasRef =
    Array.isArray(series.referenceValues) &&
    series.referenceValues.some((v) => v != null && Number.isFinite(v));
  if (!hasPoint && !hasRef) return null;
  return series;
}

function chartTitleFromWrap(wrap, series) {
  if (series?.title) return String(series.title);
  const card = wrap.closest?.('.chs-chart-card');
  const fromCard = card?.querySelector?.('h3, .chs-compact-title')?.textContent?.trim();
  return fromCard || 'กราฟ';
}

function closeCalorieChartOverlay({ fromPopstate = false } = {}) {
  if (!chsOverlayOpen) return;
  chsOverlayOpen = false;
  if (chsOverlayEl) {
    chsOverlayEl.remove();
    chsOverlayEl = null;
  }
  document.body.classList.remove('chs-chart-overlay-open');
  if (!fromPopstate && chsOverlayPushed) {
    chsOverlayPushed = false;
    try {
      history.back();
    } catch {
      /* ignore */
    }
  } else {
    chsOverlayPushed = false;
  }
}

function bindOverlayChartScrub(overlay) {
  if (!overlay || overlay.dataset.chsOverlayScrub === '1') return;
  overlay.dataset.chsOverlayScrub = '1';

  let active = null;
  let pointerId = null;

  const onDown = (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    const wrap = event.target?.closest?.('.chs-chart-overlay [data-chs-chart="1"]');
    if (!wrap || !overlay.contains(wrap)) return;
    active = wrap;
    pointerId = event.pointerId;
    wrap.classList.add('is-scrubbing');
    showChsScrub(wrap, event.clientX, event.clientY);
    try {
      wrap.setPointerCapture(pointerId);
    } catch {
      /* ignore */
    }
    if (event.cancelable && event.pointerType !== 'mouse') event.preventDefault();
  };

  const onMove = (event) => {
    if (!active || event.pointerId !== pointerId) return;
    if (event.cancelable) event.preventDefault();
    showChsScrub(active, event.clientX, event.clientY);
  };

  const onUp = (event) => {
    if (pointerId !== null && event.pointerId !== pointerId) return;
    if (active && pointerId !== null) {
      try {
        active.releasePointerCapture(pointerId);
      } catch {
        /* ignore */
      }
    }
    // Keep last crosshair visible (stock-app style).
    if (active) active.classList.add('is-scrubbing');
    active = null;
    pointerId = null;
  };

  overlay.addEventListener('pointerdown', onDown, { passive: false });
  overlay.addEventListener('pointermove', onMove, { passive: false });
  overlay.addEventListener('pointerup', onUp);
  overlay.addEventListener('pointercancel', onUp);
}

export function openCalorieChartOverlay(wrap) {
  if (!wrap) return false;
  const series = readSeriesFromWrap(wrap);
  if (!series) return false;

  closeCalorieChartOverlay({ fromPopstate: true });

  const title = chartTitleFromWrap(wrap, series);
  const bodyW = Math.min(window.innerWidth - 24, 720);
  const chartW = Math.max(280, Math.floor(bodyW - 28));
  // ~55vh, but leave room for overlay header/close + safe-area padding.
  const overlayChrome = 96; // head (~52) + panel pad/safe (~44)
  const chartH = Math.max(
    240,
    Math.min(
      Math.round(window.innerHeight * 0.55),
      window.innerHeight - overlayChrome,
    ),
  );

  const chartHtml = renderSeriesChartSvg(series.values, {
    width: chartW,
    height: chartH,
    signed: Boolean(series.signed),
    className: series.className || 'chs-chart-svg',
    unit: series.unit || '',
    digits: Number(series.digits) || 0,
    labels: series.labels,
    dates: series.dates,
    xLabel: series.xLabel || 'วัน',
    yLabel: series.yLabel || series.unit || '',
    title,
    referenceValues: series.referenceValues,
    referenceLegend: series.referenceLegend || '',
    goalLineKcal: series.goalLineKcal,
    goalLineLabels: series.goalLineLabels,
    compact: false,
    enlarged: true,
    valueLabels: false,
  });

  const overlay = document.createElement('div');
  overlay.className = 'chs-chart-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', title);
  overlay.innerHTML = `
    <div class="chs-chart-overlay-backdrop" data-chs-overlay-close="1"></div>
    <div class="chs-chart-overlay-panel">
      <header class="chs-chart-overlay-head">
        <h2 class="chs-chart-overlay-title">${esc(title)}</h2>
        <button type="button" class="chs-chart-overlay-close" data-chs-overlay-close="1" aria-label="ปิด">✕</button>
      </header>
      <div class="chs-chart-overlay-body">${chartHtml}</div>
    </div>`;

  document.body.appendChild(overlay);
  document.body.classList.add('chs-chart-overlay-open');
  chsOverlayEl = overlay;
  chsOverlayOpen = true;
  chsOverlayIgnoreCloseUntil = Date.now() + 450;
  bindOverlayChartScrub(overlay);

  try {
    history.pushState({ chsChartOverlay: 1 }, '');
    chsOverlayPushed = true;
  } catch {
    chsOverlayPushed = false;
  }

  const closeBtn = overlay.querySelector('.chs-chart-overlay-close');
  if (closeBtn) {
    try {
      closeBtn.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
  }
  return true;
}

function ensureCalorieChartOverlayChrome() {
  if (chsOverlayScrubBound) return;
  chsOverlayScrubBound = true;

  document.addEventListener('click', (event) => {
    if (!chsOverlayOpen || !chsOverlayEl) return;
    if (Date.now() < chsOverlayIgnoreCloseUntil) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const closer = event.target?.closest?.('[data-chs-overlay-close="1"]');
    if (!closer || !chsOverlayEl.contains(closer)) return;
    event.preventDefault();
    closeCalorieChartOverlay();
  }, true);

  document.addEventListener('keydown', (event) => {
    if (!chsOverlayOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeCalorieChartOverlay();
    }
  });

  window.addEventListener('popstate', () => {
    if (!chsOverlayOpen) return;
    closeCalorieChartOverlay({ fromPopstate: true });
  });
}

/**
 * Small-card: tap plot to enlarge; mouse hover may show a light crosshair.
 * Enlarged overlay: immediate scrub with stock-style axis badges (bound inside overlay).
 */
export function bindCalorieChartScrub(root) {
  ensureCalorieChartOverlayChrome();
  if (!root) return;
  if (root.dataset.chsScrubBound === '1') return;
  root.dataset.chsScrubBound = '1';

  const TAP_PX = 10;
  let tapWrap = null;
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let moved = false;
  let hovering = false;

  const isCardChart = (wrap) =>
    Boolean(wrap) &&
    root.contains(wrap) &&
    !wrap.closest('.chs-chart-overlay') &&
    wrap.getAttribute('data-chs-chart') === '1';

  root.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      if (chsOverlayOpen) return;
      const wrap = event.target?.closest?.('[data-chs-chart="1"]');
      if (!isCardChart(wrap)) return;
      if (!readSeriesFromWrap(wrap)) return;
      tapWrap = wrap;
      pointerId = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;
      moved = false;
    },
    { passive: true },
  );

  root.addEventListener(
    'pointermove',
    (event) => {
      if (chsOverlayOpen) return;

      if (event.pointerType === 'mouse' && (!tapWrap || event.pointerId !== pointerId)) {
        const wrap = event.target?.closest?.('[data-chs-chart="1"]');
        if (isCardChart(wrap) && readSeriesFromWrap(wrap)) {
          hovering = true;
          showChsScrub(wrap, event.clientX, event.clientY);
        } else if (hovering) {
          hovering = false;
          const scrubbing = root.querySelector('.chs-chart-wrap.is-scrubbing');
          if (scrubbing && !scrubbing.closest('.chs-chart-overlay')) hideChsScrub(scrubbing);
        }
      }

      if (!tapWrap || event.pointerId !== pointerId) return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      if (Math.abs(dx) > TAP_PX || Math.abs(dy) > TAP_PX) moved = true;
    },
    { passive: true },
  );

  const endPointer = (event) => {
    if (pointerId !== null && event.pointerId !== pointerId) return;
    const wrap = tapWrap;
    const wasTap = Boolean(wrap) && !moved;
    tapWrap = null;
    pointerId = null;
    if (chsOverlayOpen) return;
    if (wasTap && isCardChart(wrap)) {
      hideChsScrub(wrap);
      openCalorieChartOverlay(wrap);
      return;
    }
    if (wrap && event.pointerType !== 'mouse') hideChsScrub(wrap);
  };

  root.addEventListener('pointerup', endPointer);
  root.addEventListener('pointercancel', (event) => {
    if (pointerId !== null && event.pointerId !== pointerId) return;
    tapWrap = null;
    pointerId = null;
    moved = false;
  });

  root.addEventListener('pointerout', (event) => {
    if (event.pointerType !== 'mouse') return;
    if (chsOverlayOpen) return;
    const from = event.target?.closest?.('[data-chs-chart="1"]');
    if (!from || !isCardChart(from)) return;
    const to = event.relatedTarget?.closest?.('[data-chs-chart="1"]');
    if (from === to) return;
    hovering = false;
    if (!tapWrap || tapWrap !== from) hideChsScrub(from);
  });
}

/** Horizontal bar list for exercise poses (count bar + cumulative kcal column). */
export function renderPoseBarsHtml(poses, { maxRows = 0, scrollable = false, scrollHintAfter = 3 } = {}) {
  if (!poses?.length) {
    return `<p class="chs-chart-empty">ยังไม่มีประวัติท่าออกกำลัง — เพิ่มจากปุ่ม ออกกำลัง</p>`;
  }
  const list = maxRows > 0 ? poses.slice(0, maxRows) : poses;
  const extra = maxRows > 0 && poses.length > maxRows ? poses.length - maxRows : 0;
  const max = Math.max(1, ...list.map((p) => p.count || 0));
  const head = `<div class="chs-pose-head" aria-hidden="true"><span class="chs-pose-head-label">ท่า</span><span class="chs-pose-head-bar"></span><span class="chs-pose-head-count">ครั้ง</span><span class="chs-pose-head-burn">kcal</span></div>`;
  const rows = list
    .map((p) => {
      const pct = Math.max(6, Math.round(((p.count || 0) / max) * 100));
      const burnVal = p.burn != null && p.burn > 0 ? String(p.burn) : '—';
      return `<div class="chs-pose-row" title="${esc(p.label)} · ${esc(p.count)} ครั้ง · ${esc(burnVal)} kcal สะสม">
        <span class="chs-pose-label">${esc(p.label)}</span>
        <span class="chs-pose-track"><i style="width:${pct}%"></i></span>
        <span class="chs-pose-count">${esc(p.count)}</span>
        <span class="chs-pose-burn">${esc(burnVal)}</span>
      </div>`;
    })
    .join('');
  const more = extra > 0
    ? `<p class="chs-pose-more">+${extra} ท่า</p>`
    : '';
  const scrollClass = scrollable && list.length > scrollHintAfter ? ' is-scrollable' : '';
  return `<div class="chs-pose-bars${scrollClass}">${head}${rows}</div>${more}`;
}

/** Pinnable widgets from health sheet → home dash (unique ids, 2 per row). */
export const HOME_PIN_IDS = [
  'goal-waist',
  'goal-weight',
  'card-body',
  'card-bodyFatEst',
  'card-bmi',
  'card-whtr',
  'card-waistZone',
  'card-ideal',
  'card-weekKg',
  'chart-waist',
  'chart-weight',
  'chart-cal',
  'chart-prot',
  'chart-balance',
  'chart-blKg',
  'chart-mealTime',
  'ex-poses',
  'ex-mus',
];
const HOME_PIN_LABELS = {
  'goal-waist': 'เป้าสะดือ',
  'goal-weight': 'เป้าน้ำหนัก',
  'card-body': 'ร่างกายล่าสุด',
  'card-bodyFatEst': 'ไขมันประมาณ',
  'card-bmi': 'BMI',
  'card-whtr': 'WHtR สะดือ/สูง',
  'card-waistZone': 'โซนรอบสะดือ',
  'card-ideal': 'ช่วง กก. แนะนำ',
  'card-weekKg': 'แนวโน้มกก.',
  'chart-waist': 'สะดือ',
  'chart-weight': 'น้ำหนัก',
  'chart-cal': 'แคล',
  'chart-prot': 'โปรตีน',
  'chart-balance': 'Balance แคล',
  'chart-blKg': 'น้ำหนักบวกลบ',
  'chart-mealTime': 'รอบเวลากิน',
  'ex-poses': 'ท่าที่เล่น',
  'ex-mus': 'เบิร์นคาดิโอ',
};

export function homePinLabel(id) {
  return HOME_PIN_LABELS[id] || String(id || '');
}

export function normalizeHomePins(raw) {
  const allowed = new Set(HOME_PIN_IDS);
  const seen = new Set();
  const out = [];
  const list = Array.isArray(raw) ? raw : [];
  for (const item of list) {
    const id = String(item || '').trim();
    if (!allowed.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function sumFinite(values) {
  let sum = 0;
  let n = 0;
  (values || []).forEach((v) => {
    if (v != null && Number.isFinite(v)) {
      sum += v;
      n += 1;
    }
  });
  return n ? sum : null;
}

function sumPairedDeltas(values, referenceValues) {
  const vals = values || [];
  const refs = referenceValues || [];
  const n = Math.max(vals.length, refs.length);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < n; i += 1) {
    const v = vals[i];
    const r = refs[i];
    if (v == null || !Number.isFinite(v) || r == null || !Number.isFinite(r)) continue;
    sum += v - r;
    count += 1;
  }
  return count ? sum : null;
}

/**
 * Rolling-average chips (7+30 default; expand to all windows).
 * @param {Array<object>} rows from metricWindowAvgs / nutritionWindowAvgs
 * @param {{ expanded?: boolean, unit?: string, digits?: number }} opts
 */
export function renderAvgChipsHtml(rows, {
  expanded = false,
  unit = '',
  visible = DEFAULT_VISIBLE_AVG_WINDOWS,
  group = '',
  /** When false, omit the expand button (parent supplies one). */
  showExpand = true,
} = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const vis = new Set((visible || DEFAULT_VISIBLE_AVG_WINDOWS).map(Number));
  const show = expanded ? list : list.filter((r) => vis.has(Number(r.days)));
  const chips = show.map((r) => {
    const label = `${r.days} วัน`;
    const body = r.display === '—'
      ? '—'
      : `${esc(r.display)}${unit ? ` ${esc(unit)}` : ''}`;
    const arrow = r.display === '—' || !r.arrow
      ? ''
      : `<span class="chs-avg-arrow ${esc(r.tone || '')}" aria-hidden="true">${esc(r.arrow)}</span>`;
    return `<span class="chs-avg-chip" data-avg-days="${r.days}" title="${esc(label)}">
      <span class="chs-avg-win">${esc(label)}</span>
      <span class="chs-avg-val">${body}${arrow}</span>
    </span>`;
  }).join('');
  const toggle = showExpand
    ? `<button type="button" class="chs-avg-expand" data-avg-expand="${esc(group || '1')}" aria-expanded="${expanded ? 'true' : 'false'}" title="${expanded ? 'ย่อช่วงเฉลี่ย' : 'ดูทุกช่วงเฉลี่ย'}">${expanded ? 'ย่อ' : 'ทุกช่วง'}</button>`
    : '';
  return `<div class="chs-avg-row${expanded ? ' is-expanded' : ''}" data-avg-group="${esc(group || '')}">
    <div class="chs-avg-chips">${chips}</div>
    ${toggle}
  </div>`;
}

function chartCardHtml(
  title,
  values,
  {
    signed = false,
    unit = '',
    digits = 0,
    pinId = '',
    className = '',
    labels = null,
    dates = null,
    referenceValues = null,
    referenceLegend = '',
    goalLineKcal = null,
    goalLineLabels = null,
    compact = false,
    /** Sum the window in the headline (eat / balance / kg). Snapshots like waist stay last-value. */
    cumulative = false,
    dayCount = 1,
    /**
     * Protein: headline = net remaining vs target (+/−).
     * Multi-day = sum of daily (กิน − เป้า) · 1 day = that day only.
     */
    headline = 'value',
    /** Tiny numbers on sparse points — on for all trend line charts. */
    valueLabels = true,
    /** Optional HTML under the chart head (rolling averages). */
    avgHtml = '',
  } = {},
) {
  const pts = (values || []).filter((v) => v != null && Number.isFinite(v));
  const last = pts.length ? pts[pts.length - 1] : null;
  const refPts = (referenceValues || []).filter((v) => v != null && Number.isFinite(v));
  const lastRef = refPts.length ? refPts[refPts.length - 1] : null;
  // Balance/blKg pass refs as flat 0 (threshold at goal) — do not treat as a protein-style target delta.
  const refsAreFlatZero = refPts.length > 0 && refPts.every((v) => v === 0);
  const isRange = Number(dayCount) > 1;
  const rangeSum = Boolean(cumulative) && isRange && headline !== 'delta';
  const display = rangeSum ? sumFinite(values) : last;
  const displayRef = rangeSum ? sumFinite(referenceValues) : lastRef;
  let lastLabel;
  let toneVal = display;
  let deltaRange = false;
  if (headline === 'delta') {
    const net = isRange
      ? sumPairedDeltas(values, referenceValues)
      : last != null && lastRef != null
        ? last - lastRef
        : null;
    if (net == null) {
      lastLabel = last == null ? '—' : formatCompactNumber(last, { digits, tight: Math.abs(last) >= 1000 });
      toneVal = null;
    } else {
      const delta = round(net, digits);
      lastLabel = delta === 0 ? 'พอดีเป้า' : formatSigned(delta, digits);
      toneVal = delta;
      deltaRange = isRange;
    }
  } else {
    lastLabel =
      display == null
        ? '—'
        : signed
          ? formatSigned(display, digits)
          : formatCompactNumber(display, { digits, tight: Math.abs(display) >= 1000 });
    if (display != null && displayRef != null && !refsAreFlatZero) {
      const delta = round(display - displayRef, digits);
      const deltaWord = delta === 0
        ? 'พอดีเป้า'
        : formatCompactSigned(delta, { digits, tight: Math.abs(delta) >= 1000 });
      lastLabel = compact ? `${lastLabel} ${deltaWord}` : `${lastLabel} · ${deltaWord}`;
    }
  }
  const tone =
    toneVal == null || toneVal === 0
      ? ''
      : signed || headline === 'delta'
        ? toneVal > 0
          ? 'is-pos'
          : 'is-neg'
        : '';
  const unitText = (rangeSum || deltaRange) && unit ? `${unit} รวม` : unit;
  const svg = renderSeriesChartSvg(values, {
    signed,
    unit,
    digits,
    labels,
    dates,
    yLabel: unit,
    xLabel: 'วัน',
    title,
    referenceValues,
    referenceLegend: compact ? '' : referenceLegend,
    goalLineKcal,
    goalLineLabels,
    compact,
    valueLabels,
  });
  const pinAttr = pinId ? ` data-pin-id="${esc(pinId)}"` : '';
  const pinClass = pinId ? ' is-pinnable' : '';
  const compactClass = compact ? ' is-compact' : '';
  const unitHtml = unitText ? `<span class="chs-chart-unit">${esc(unitText)}</span>` : '';
  const head = compact
    ? `<div class="chs-chart-top is-compact"><span class="chs-compact-head"><span class="chs-compact-title">${esc(title)}</span><strong class="chs-compact-val">${esc(lastLabel)}${unitHtml}</strong></span></div>`
    : `<div class="chs-chart-top">
      <h3>${esc(title)}</h3>
      <p class="chs-chart-last">${esc(lastLabel)}${unitHtml}</p>
    </div>`;
  return `<article class="chs-chart-card ${tone}${pinClass}${compactClass} ${esc(className)}"${pinAttr}>
    ${head}
    ${avgHtml || ''}
    ${svg}
  </article>`;
}

/**
 * Home-dash card with the same inner details as the health-sheet widget.
 */
export function renderHomePinCardHtml(pinId, snap) {
  const id = String(pinId || '');
  if (!snap || !HOME_PIN_LABELS[id]) return '';
  const t = snap.trends || {};
  const ex = snap.exercise || {};
  const levelClass = (lv) =>
    lv === 'ok' ? 'is-ok' : lv === 'watch' ? 'is-watch' : lv === 'high' ? 'is-high' : '';

  if (id === 'chart-mealTime') {
    return renderMealTimeChartCardHtml(snap.mealTimes, { pinId: id, className: 'cd-pin-card', compact: true });
  }

  if (id.startsWith('chart-')) {
    const dayCount = t.dayCount || snap.trendDays || 1;
    const map = {
      'chart-waist': { title: 'สะดือ', values: t.waist, unit: 'ซม.', digits: 1 },
      'chart-weight': { title: 'น้ำหนัก', values: t.weight, unit: 'กก.', digits: 1 },
      'chart-cal': { title: 'แคล', values: t.cal, unit: 'kcal', digits: 0, cumulative: true },
      'chart-prot': {
        title: 'โปรตีน',
        values: t.prot,
        unit: 'ก.',
        digits: 1,
        referenceValues: t.protTarget,
        referenceLegend: '— — เป้าโปรตีน',
        headline: 'delta',
      },
      'chart-balance': {
        title: 'Balance แคล',
        values: t.balance,
        signed: true,
        unit: 'kcal',
        digits: 0,
        cumulative: true,
        ...balanceGoalRefConfig(t),
      },
      'chart-blKg': {
        title: 'น้ำหนักบวกลบ',
        values: t.blKg,
        signed: true,
        unit: 'กก.',
        digits: 2,
        cumulative: true,
        ...balanceGoalRefConfig(t),
      },
    };
    const cfg = map[id];
    if (!cfg) return '';
    const roll = snap.rolling || {};
    let avgHtml = '';
    if (id === 'chart-cal' && roll.nutrition?.cal) {
      avgHtml = renderAvgChipsHtml(roll.nutrition.cal, {
        expanded: Boolean(snap.avgExpanded),
        group: 'cal',
      });
    } else if (id === 'chart-prot' && roll.nutrition?.prot) {
      avgHtml = renderAvgChipsHtml(roll.nutrition.prot, {
        expanded: Boolean(snap.avgExpanded),
        group: 'prot',
      });
    }
    return chartCardHtml(cfg.title, cfg.values || [], {
      ...cfg,
      labels: t.labels,
      dates: t.dates,
      pinId: id,
      className: 'cd-pin-card',
      compact: true,
      referenceLegend: '',
      dayCount,
      avgHtml,
    });
  }
  if (id === 'ex-poses') {
    const n = ex.poses?.length || 0;
    const scrollHint = n > 3
      ? `<p class="chs-pose-scroll-hint" aria-hidden="true">เลื่อนดูท่าเพิ่ม</p>`
      : '';
    return `<article class="chs-chart-card cd-pin-card is-pinnable is-compact is-editable-ex" data-pin-id="${esc(id)}" title="แตะแก้ออกกำลังวันนี้ · กดค้างจัดเรียง">
      <div class="chs-chart-top is-compact"><span class="chs-compact-head"><span class="chs-compact-title">ท่าที่เล่น</span><strong class="chs-compact-val">${esc(n)}<span class="chs-chart-unit">ท่า</span></strong></span></div>
      ${renderPoseBarsHtml(ex.poses, { scrollable: true, scrollHintAfter: 3 })}
      ${scrollHint}
    </article>`;
  }
  if (id === 'ex-mus') {
    return renderBurnChartCardHtml(ex, t, {
      pinId: id,
      className: 'cd-pin-card is-editable-ex',
      compact: true,
      editTitle: 'แตะแก้ออกกำลังวันนี้ · กดค้างจัดเรียง',
    });
  }
  if (id === 'goal-waist' || id === 'goal-weight') {
    const isWaist = id === 'goal-waist';
    const html = renderGoalCardHtml(
      isWaist ? 'สะดือ' : 'น้ำหนัก',
      isWaist ? 'ซม.' : 'กก.',
      isWaist ? snap.goalWaist : snap.goalWeight,
      { primary: isWaist, hint: isWaist ? 'หัวใจหลัก' : 'กล้ามเนื้อทำให้น้ำหนักขึ้นได้' },
    );
    return html
      .replace('class="chs-card chs-goal-card', `class="chs-card chs-goal-card cd-pin-card is-pinnable is-compact`)
      .replace('<article ', `<article data-pin-id="${esc(id)}" `);
  }

  const waistV = snap.waist == null ? '—' : snap.waist;
  const whtrV = snap.whtr == null ? '—' : snap.whtr;
  const idealV = snap.ideal ? `${snap.ideal.low}–${snap.ideal.high} กก.` : '—';
  const weekKgV =
    snap.weekKg == null
      ? '—'
      : `${snap.weekKg > 0 ? '+' : ''}${snap.weekKg} กก.`;
  const weekKgTone =
    snap.weekKg == null || snap.weekKg === 0 ? '' : snap.weekKg > 0 ? 'is-pos' : 'is-neg';

  if (id === 'card-body') {
    const sexLabel = snap.sex === 'female' ? 'หญิง' : snap.sex === 'male' ? 'ชาย' : '—';
    const ageV = snap.age ?? '—';
    const heightV = snap.heightCm ?? '—';
    const bmiV = snap.bmi == null ? '—' : snap.bmi;
    const fullTitle = `ร่างกายล่าสุด · สูง ${heightV} ซม. · ${sexLabel} · อายุ ${ageV} · ${snap.weight ?? '—'} กก. · สะดือ ${waistV} ซม. · BMI ${bmiV}`;
    return `<article class="chs-card cd-pin-card is-pinnable is-compact" data-pin-id="${esc(id)}" title="${esc(fullTitle)}">
      <p class="cd-compact-line"><strong>ร่างกายล่าสุด</strong></p>
      <p class="cd-compact-line">สูง ${esc(heightV)} ซม. · ${esc(sexLabel)} · อายุ ${esc(ageV)} ป.</p>
      <p class="cd-compact-line">${esc(snap.weight ?? '—')} กก. · สะดือ ${esc(waistV)} ซม. · BMI ${esc(bmiV)}</p>
    </article>`;
  }
  if (id === 'card-bodyFatEst') {
    const bf = snap.bodyFatEstimate || {};
    const rfm = bf.rfmAdj == null ? '—' : `${bf.rfmAdj}%`;
    const navy = bf.hasNavy && bf.navyAdj != null ? `${bf.navyAdj}%` : '—';
    return `<article class="chs-card cd-pin-card is-pinnable is-compact" data-pin-id="${esc(id)}">
      <p class="cd-compact-line"><strong>ไขมันประมาณ</strong></p>
      <p class="cd-compact-line">RFM ${esc(rfm)} · Navy ${esc(navy)}</p>
      <p class="cd-compact-line">${esc(bf.note || 'ค่าประมาณ ±3–4%')}</p>
    </article>`;
  }
  if (id === 'card-bmi') {
    return `<article class="chs-card cd-pin-card is-pinnable is-compact" data-pin-id="${esc(id)}">
      <p class="cd-compact-line"><strong>BMI</strong> · ${esc(snap.bmi == null ? '—' : snap.bmi)}</p>
    </article>`;
  }
  if (id === 'card-whtr') {
    return `<article class="chs-card cd-pin-card is-pinnable is-compact ${levelClass(snap.whtrLevel)}" data-pin-id="${esc(id)}">
      <p class="cd-compact-line"><strong>WHtR</strong> · ${esc(whtrV)}</p>
    </article>`;
  }
  if (id === 'card-waistZone') {
    return `<article class="chs-card cd-pin-card is-pinnable is-compact ${levelClass(snap.waistZone?.level)}" data-pin-id="${esc(id)}">
      <p class="cd-compact-line"><strong>โซนสะดือ</strong> · ${esc(snap.waistZone?.label || '—')}</p>
    </article>`;
  }
  if (id === 'card-ideal') {
    return `<article class="chs-card cd-pin-card is-pinnable is-compact" data-pin-id="${esc(id)}">
      <p class="cd-compact-line"><strong>กก. แนะนำ</strong> · ${esc(idealV)}</p>
    </article>`;
  }
  if (id === 'card-weekKg') {
    return `<article class="chs-card cd-pin-card is-pinnable is-compact ${weekKgTone}" data-pin-id="${esc(id)}">
      <p class="cd-compact-line"><strong>7 วัน</strong> · ${esc(weekKgV)}</p>
    </article>`;
  }
  return '';
}

/**
 * Home dash: range control + pinned cards (2 per row, grows as needed).
 * @param {{ rangeOpen?: boolean }} opts
 */
export function renderHomeDashHtml(snap, pins, opts = {}) {
  const days = normalizeTrendDays(snap?.trendDays, 7);
  const rangeMeta = HEALTH_TREND_RANGES.find((r) => r.days === days) || { days, label: `${days} วัน` };
  const rangeOpen = Boolean(opts.rangeOpen);
  const list = normalizeHomePins(pins);
  const rangeChips = HEALTH_TREND_RANGES.map((r) => {
    const on = r.days === days ? ' is-active' : '';
    return `<button type="button" class="chs-range-btn cd-range-btn${on}" data-cd-range="${r.days}" aria-pressed="${r.days === days ? 'true' : 'false'}">${esc(r.label)}</button>`;
  }).join('');
  const cards = list.map((id) => renderHomePinCardHtml(id, snap)).filter(Boolean).join('');
  const grid = list.length
    ? `<div class="cd-pin-grid">${cards}</div>`
    : `<p class="cd-pin-empty">แตะกล่องในหน้าสรุป → ส่งไปหน้าแรก<br>วางได้เรื่อยๆ · แถวละ 2 กล่อง · sync คลาวด์</p>`;
  const logged = snap?.trends?.logged;
  const rangeLabel = snap?.trends
    ? `${snap.trends.startLabel}–${snap.trends.endLabel}`
    : rangeMeta.label;
  const loggedLabel = Number.isFinite(logged)
    ? ` · ${logged} วันที่มีบันทึก`
    : '';
  return `
    <div class="cd-head">
      <div class="cd-head-text">
        <span class="cd-title">แนวโน้ม</span>
        <span class="cd-sub cd-range-sub">${esc(rangeLabel)}${esc(loggedLabel)}${list.length ? ` · ${list.length} กล่อง` : ''}</span>
      </div>
      <button type="button" class="cd-range-toggle" data-cd-range-toggle="1" aria-expanded="${rangeOpen ? 'true' : 'false'}" title="เปลี่ยนช่วงเวลา">
        ${esc(rangeMeta.label)} <span aria-hidden="true">${rangeOpen ? '▴' : '▾'}</span>
      </button>
    </div>
    <div class="cd-range-panel${rangeOpen ? ' is-open' : ''}" ${rangeOpen ? '' : 'hidden'}>
      <div class="chs-range cd-range" role="toolbar" aria-label="ช่วงเวลากราฟ">${rangeChips}</div>
    </div>
    ${grid}`;
}

/**
 * Health snapshot for a separate sheet (not on the logging home).
 * WHtR, waist zone, ideal kg, week kg from balance + trend/exercise charts.
 */
export function computeHealthSnapshot(calorie, endKey = toDateKey(), trendDays = 7, opts = {}) {
  const sheet = normalizeCalorie(calorie);
  const days = normalizeTrendDays(trendDays, 7);
  const week = computeWeekSummary(sheet, endKey);
  const trends = computeTrendSeries(sheet, days, endKey);
  const exercise = computeExerciseStats(sheet, days, endKey);
  const mealTimes = computeMealTimeStats(sheet, days, endKey);
  const known = lastKnownBody(sheet);
  const weight = known.weight;
  const waist = known.waist;
  const height = sheet.heightCm;
  const bmi = computeBmi(weight, height);
  const whtr =
    Number.isFinite(waist) && Number.isFinite(height) && height > 0
      ? round(waist / height, 2)
      : null;
  const whtrLevel =
    whtr == null ? null : whtr < 0.5 ? 'ok' : whtr < 0.6 ? 'watch' : 'high';
  const waistZone = waistRiskZone(waist, sheet.sex);
  const ideal = idealWeightRange(height);
  const weekKg =
    week.balSum != null && sheet.kcalPerKg
      ? round(week.balSum / sheet.kcalPerKg, 2)
      : null;
  const age = ageFromBirthDate(sheet.birthDate, endKey) ?? sheet.age;
  const rangeMeta = HEALTH_TREND_RANGES.find((r) => r.days === days) || { days, label: `${days} วัน` };
  const goalWaist = computeBodyGoalProgress(waist, sheet.goalWaistCm);
  const goalWeight = computeBodyGoalProgress(weight, sheet.goalWeightKg);
  const rolling = computeRollingBodyStats(sheet.days, endKey, {
    todayKey: opts.todayKey || endKey,
    windows: BODY_AVG_WINDOWS,
  });
  // Last known neck / bodyFat for card display
  let neck = null;
  let bodyFat = null;
  for (const d of sheet.days) {
    if (neck == null && Number.isFinite(d.neck)) neck = d.neck;
    if (bodyFat == null && Number.isFinite(d.bodyFat)) bodyFat = d.bodyFat;
    if (neck != null && bodyFat != null) break;
  }
  const bodyFatEstimate = computeBodyFatEstimate({
    days: sheet.days,
    endKey,
    heightCm: height,
    bodyFatEst: sheet.bodyFatEst,
  });
  return {
    heightCm: height,
    weight,
    waist,
    neck,
    bodyFat,
    sex: sheet.sex,
    age,
    birthDate: sheet.birthDate,
    bmi,
    whtr,
    whtrLevel,
    waistZone,
    ideal,
    week,
    weekKg,
    proteinFactor: sheet.proteinFactor,
    trends,
    exercise,
    mealTimes,
    trendDays: days,
    trendRangeLabel: rangeMeta.label,
    goalWaist,
    goalWeight,
    rolling,
    bodyFatEstimate,
    avgExpanded: Boolean(opts.avgExpanded),
    bodyFatEst: sheet.bodyFatEst,
  };
}

/** Compact pursuit line for section summary (lower-is-better goals). */
function bodyGoalAimLine(label, unit, progress) {
  if (!progress?.set) return `${label}: ยังไม่ตั้งทิศ`;
  if (progress.current == null) return `${label}: มุ่ง ${progress.goal} ${unit}`;
  if (progress.met) return `${label}: ทำได้แล้ว ${progress.goal} ${unit}`;
  const rem = formatSigned(progress.remaining, 1).replace(/^\+/, '');
  return `${label}: มุ่ง ${progress.goal} · อีก ${rem} ${unit}`;
}

function summarizeBodyGoals(goalWaist, goalWeight) {
  const waistSet = Boolean(goalWaist?.set);
  const weightSet = Boolean(goalWeight?.set);
  if (!waistSet && !weightSet) {
    return 'ยังไม่มีทิศที่มุ่ง — ตั้งเป้าในตั้งค่า แล้วกลับมาดูความคืบหน้าที่นี่';
  }
  const aiming = [goalWaist, goalWeight].filter((g) => g?.set && !g.met).length;
  const metCount = [goalWaist, goalWeight].filter((g) => g?.set && g.met).length;
  const head =
    aiming === 0 && metCount > 0
      ? 'ทำตามเป้าได้แล้ว'
      : aiming > 0
        ? `กำลังมุ่งไป ${aiming} ทิศ`
        : 'กำลังมุ่งไป';
  return `${head} · ${bodyGoalAimLine('สะดือ', 'ซม.', goalWaist)} · ${bodyGoalAimLine('น้ำหนัก', 'กก.', goalWeight)}`;
}

/**
 * Goal card framed as a destination you're aiming for (not just a deficit).
 * Shows: เป้าใหญ่ → ตอนนี้ → ระยะที่เหลือ + แถบใกล้เป้า
 */
function renderGoalCardHtml(title, unit, progress, { primary = false, hint = '' } = {}) {
  const role = primary ? 'หลัก' : 'รอง';
  if (!progress?.set) {
    return `<article class="chs-card chs-goal-card chs-goal-aim${primary ? ' is-primary-goal' : ''}">
      <div class="chs-goal-role">${esc(role)}</div>
      <h3>${esc(title)}</h3>
      <p class="chs-goal-dest">ยังไม่มีทิศ</p>
      <p class="chs-hint">ตั้งเป้าที่มุ่งไปในตั้งค่า</p>
      <button type="button" class="chs-goal-set" data-calorie-action="open-settings">ตั้งทิศในตั้งค่า</button>
    </article>`;
  }
  const goal = progress.goal;
  const cur = progress.current;
  const hasCur = cur != null;
  let status;
  let tone = '';
  if (!hasCur) {
    status = `มุ่งไปที่ ${goal} ${unit} · รอค่าปัจจุบัน`;
  } else if (progress.met) {
    status = `ทำได้แล้ว · อยู่ที่ ${cur} ${unit}`;
    tone = 'is-ok';
  } else {
    const rem = formatSigned(progress.remaining, 1).replace(/^\+/, '');
    status = `กำลังมุ่งไป · อีก ${rem} ${unit}`;
    tone = 'is-aiming';
  }
  const barPct = progress.pct == null ? null : progress.pct;
  const barLabel =
    barPct == null ? '' : progress.met ? 'ถึงเป้า' : `ใกล้เป้า ${barPct}%`;
  const bar =
    barPct == null
      ? ''
      : `<div class="chs-goal-bar-wrap">
          <div class="chs-goal-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${barPct}" aria-label="${esc(barLabel)}"><i style="width:${barPct}%"></i></div>
          <span class="chs-goal-bar-label">${esc(barLabel)}</span>
        </div>`;
  const nowLine = hasCur
    ? `<p class="chs-goal-path"><span class="chs-goal-now">ตอนนี้ ${esc(cur)}</span><span class="chs-goal-arrow" aria-hidden="true">→</span><span class="chs-goal-target">เป้า ${esc(goal)}</span> <span class="chs-chart-unit">${esc(unit)}</span></p>`
    : `<p class="chs-goal-path"><span class="chs-goal-target">เป้า ${esc(goal)}</span> <span class="chs-chart-unit">${esc(unit)}</span><span class="chs-goal-now is-muted"> · ยังไม่มีค่าตอนนี้</span></p>`;
  return `<article class="chs-card chs-goal-card chs-goal-aim ${tone}${primary ? ' is-primary-goal' : ''}">
    <div class="chs-goal-role">${esc(role)}</div>
    <h3>${esc(title)}</h3>
    <p class="chs-goal-dest">${esc(goal)} <span class="chs-chart-unit">${esc(unit)}</span></p>
    ${nowLine}
    <p class="chs-hint chs-goal-status">${esc(status)}${hint ? ` · ${esc(hint)}` : ''}</p>
    ${bar}
  </article>`;
}

function renderBodyFatEstCardHtml(est, { expanded = false } = {}) {
  if (!est) return '';
  const rfmLine = est.rfmAdj == null
    ? '—'
    : `${est.rfmAdj}%${est.rfmMult !== 1 ? ` · ×${est.rfmMult}` : ''}`;
  const navyLine = !est.hasNavy
    ? 'ใส่รอบคอเพื่อคำนวณ Navy'
    : est.navyAdj == null
      ? '—'
      : `${est.navyAdj}%${est.navyMult !== 1 ? ` · ×${est.navyMult}` : ''}`;
  const waistHint = est.waist == null
    ? 'ยังไม่มีรอบสะดือ'
    : est.waistSource === 'avg7'
      ? `สะดือเฉลี่ย 7 วัน ${est.waist} ซม. (${est.waistN} ครั้ง)`
      : `สะดือล่าสุด ${est.waist} ซม.`;
  const rfmSiteNote = 'RFM ต้นฉบับวัดที่ขอบบนกระดูกสะโพก (iliac crest / NHANES); แอปใช้รอบสะดือตามที่ผู้ใช้วัด จึงอาจคลาดได้เล็กน้อย — สูตร Navy วัดที่สะดือโดยตรงจึงสอดคล้องกับวิธีวัดนี้มากกว่า';
  const navySiteHint = 'วัดขวางสะดือตามสูตร Navy';
  const chart = renderSeriesChartSvg(est.trendRfm || [], {
    unit: '%',
    digits: 1,
    dates: est.trendDates || [],
    labels: (est.trendDates || []).map((d) => String(d).slice(8)),
    yLabel: '%',
    title: 'ไขมันประมาณ',
    compact: true,
    valueLabels: false,
    height: 72,
  });
  const navyRef = est.hasNavy
    ? renderSeriesChartSvg(est.trendNavy || [], {
      unit: '%',
      digits: 1,
      dates: est.trendDates || [],
      labels: (est.trendDates || []).map((d) => String(d).slice(8)),
      compact: true,
      valueLabels: false,
      height: 56,
      className: 'chs-chart-svg chs-bf-navy-svg',
    })
    : '';
  return `<article class="chs-card chs-bf-card is-pinnable" data-pin-id="card-bodyFatEst">
    <h3>ไขมันประมาณ</h3>
    <p class="chs-bf-line"><span class="chs-bf-tag">RFM</span> <strong>${esc(rfmLine)}</strong>${est.rfmRaw != null ? ` <span class="chs-hint">(ดิบ ${esc(est.rfmRaw)}%)</span>` : ''}</p>
    <p class="chs-hint chs-bf-site" data-bf-rfm-site="1">${esc(rfmSiteNote)}</p>
    <p class="chs-bf-line"><span class="chs-bf-tag">Navy</span> <strong>${esc(navyLine)}</strong>${est.navyRaw != null ? ` <span class="chs-hint">(ดิบ ${esc(est.navyRaw)}%)</span>` : ''}</p>
    <p class="chs-hint chs-bf-site" data-bf-navy-site="1">${esc(navySiteHint)}</p>
    <p class="chs-hint">${esc(waistHint)}${est.neck != null ? ` · คอ ${esc(est.neck)} ซม.` : ''} · สูง ${esc(est.heightCm ?? '—')} ซม.</p>
    <p class="chs-hint chs-bf-note">${esc(est.note || 'ค่าประมาณ ±3–4%')} · ไม่ใช่การวินิจฉัยทางการแพทย์</p>
    <div class="chs-bf-mult" role="group" aria-label="ตัวคูณประมาณการ">
      <label class="chs-bf-mult-field">RFM ×
        <input type="number" inputmode="decimal" step="0.05" min="0.5" max="2" value="${esc(est.rfmMult)}" data-bf-mult="rfm" aria-label="ตัวคูณ RFM">
      </label>
      <label class="chs-bf-mult-field">Navy ×
        <input type="number" inputmode="decimal" step="0.05" min="0.5" max="2" value="${esc(est.navyMult)}" data-bf-mult="navy" aria-label="ตัวคูณ Navy" ${est.hasNavy ? '' : 'disabled'}>
      </label>
    </div>
    <div class="chs-bf-cal" role="group" aria-label="เทียบกับเครื่องชั่ง">
      <span class="chs-bf-cal-label">เทียบเครื่อง</span>
      <input type="number" inputmode="decimal" step="0.1" min="3" max="60" placeholder="%" data-bf-cal-reading aria-label="ค่าจากเครื่อง %">
      <select data-bf-cal-formula aria-label="สูตรที่ใช้เทียบ">
        <option value="rfm">RFM</option>
        <option value="navy" ${est.hasNavy ? '' : 'disabled'}>Navy</option>
      </select>
      <button type="button" class="chs-bf-cal-btn" data-bf-calibrate="1">ตั้ง ×</button>
    </div>
    <div class="chs-bf-chart" data-chs-chart="bf-est">${chart}${navyRef}</div>
  </article>`;
}

export function renderHealthSheetHtml(snap) {
  if (!snap) return '';
  const sexLabel = snap.sex === 'female' ? 'หญิง' : 'ชาย';
  const bmiV = snap.bmi == null ? '—' : snap.bmi;
  const whtrV = snap.whtr == null ? '—' : snap.whtr;
  const whtrHint =
    snap.whtrLevel === 'ok'
      ? 'ต่ำกว่า 0.5 — ช่วงกลางตัวโอเค'
      : snap.whtrLevel === 'watch'
        ? '0.5–0.6 — ควรลดไขมันช่วงกลางตัว'
        : snap.whtrLevel === 'high'
          ? '≥ 0.6 — เสี่ยงสูงขึ้น'
          : 'สะดือ ÷ ส่วนสูง';
  const waistV = snap.waist == null ? '—' : snap.waist;
  const waistHint = snap.waistZone
    ? `${snap.waistZone.label} · เกณฑ์เอเชีย ${snap.sex === 'female' ? 'หญิง ≥80' : 'ชาย ≥90'} ซม. (อ้างอิงรอบเอว)`
    : 'ยังไม่มีรอบสะดือ';
  const idealV = snap.ideal
    ? `${snap.ideal.low}–${snap.ideal.high} กก.`
    : '—';
  const weekKgV =
    snap.weekKg == null
      ? '—'
      : `${snap.weekKg > 0 ? '+' : ''}${snap.weekKg} กก.`;
  const weekKgTone =
    snap.weekKg == null || snap.weekKg === 0
      ? ''
      : snap.weekKg > 0
        ? 'is-pos'
        : 'is-neg';
  const levelClass = (lv) =>
    lv === 'ok' ? 'is-ok' : lv === 'watch' ? 'is-watch' : lv === 'high' ? 'is-high' : '';

  const activeDays = normalizeTrendDays(snap.trendDays, 7);
  const rangeChips = HEALTH_TREND_RANGES.map((r) => {
    const on = r.days === activeDays ? ' is-active' : '';
    return `<button type="button" class="chs-range-btn${on}" data-chs-range="${r.days}" aria-pressed="${r.days === activeDays ? 'true' : 'false'}">${esc(r.label)}</button>`;
  }).join('');

  const expanded = Boolean(snap.avgExpanded);
  const roll = snap.rolling || {};
  const calAvgHtml = renderAvgChipsHtml(roll.nutrition?.cal, { expanded, group: 'cal', unit: '' });
  const protAvgHtml = renderAvgChipsHtml(roll.nutrition?.prot, { expanded, group: 'prot', unit: '' });

  const t = snap.trends;
  const ex = snap.exercise;
  const mt = snap.mealTimes;
  const rangeLabel = t
    ? `${t.startLabel}–${t.endLabel} · ${t.logged || 0} วันที่มีบันทึก`
    : '';
  const trendBlock = t
    ? `<section class="chs-section">
      <header class="chs-section-head">
        <h3 class="chs-section-title">แนวโน้ม</h3>
        <p class="chs-section-sub">${esc(rangeLabel)} · กดค้างกล่องเพื่อส่งไปหน้าแรก</p>
      </header>
      <div class="chs-chart-grid">
        ${chartCardHtml('สะดือ', t.waist, { unit: 'ซม.', digits: 1, pinId: 'chart-waist', labels: t.labels, dates: t.dates, dayCount: t.dayCount })}
        ${chartCardHtml('น้ำหนัก', t.weight, { unit: 'กก.', digits: 1, pinId: 'chart-weight', labels: t.labels, dates: t.dates, dayCount: t.dayCount })}
        ${chartCardHtml('แคล', t.cal, { unit: 'kcal', digits: 0, pinId: 'chart-cal', labels: t.labels, dates: t.dates, cumulative: true, dayCount: t.dayCount, avgHtml: calAvgHtml })}
        ${chartCardHtml('โปรตีน', t.prot, {
          unit: 'ก.',
          digits: 1,
          pinId: 'chart-prot',
          labels: t.labels,
          dates: t.dates,
          referenceValues: t.protTarget,
          referenceLegend: '— — เป้าโปรตีน',
          headline: 'delta',
          dayCount: t.dayCount,
          avgHtml: protAvgHtml,
        })}
        ${chartCardHtml('Balance แคล', t.balance, { signed: true, unit: 'kcal', digits: 0, pinId: 'chart-balance', labels: t.labels, dates: t.dates, cumulative: true, dayCount: t.dayCount, ...balanceGoalRefConfig(t) })}
        ${chartCardHtml('น้ำหนักบวกลบ', t.blKg, { signed: true, unit: 'กก.', digits: 2, pinId: 'chart-blKg', labels: t.labels, dates: t.dates, cumulative: true, dayCount: t.dayCount, ...balanceGoalRefConfig(t) })}
      </div>
    </section>`
    : '';
  const mealTimeBlock = mt
    ? `<section class="chs-section">
      <header class="chs-section-head">
        <h3 class="chs-section-title">รอบเวลากิน</h3>
        <p class="chs-section-sub">จากเวลาที่กดบันทึกมื้อ · ${esc(mt.startLabel)}–${esc(mt.endLabel)} · ไม่นับตอนแก้ไข</p>
      </header>
      ${renderMealTimeChartCardHtml(mt, { pinId: 'chart-mealTime', wide: true })}
    </section>`
    : '';
  const exerciseBlock = ex
    ? `<section class="chs-section">
      <header class="chs-section-head">
        <h3 class="chs-section-title">กลุ่มออกกำลังกาย</h3>
        <p class="chs-section-sub">คาดิโอหักดุลรวม ${esc(ex.musSum || 0)} kcal · ท่ากล้ามนับเป็นครั้ง · ${esc(ex.startLabel)}–${esc(ex.endLabel)}</p>
      </header>
      <article class="chs-chart-card chs-chart-card-wide is-pinnable is-editable-ex" data-pin-id="ex-poses" title="แตะแก้ออกกำลังวันนี้ · กดค้างส่งหน้าแรก">
        <div class="chs-chart-top">
          <h3>ท่าที่เล่น</h3>
          <p class="chs-chart-last">${esc(ex.poses?.length || 0)}<span class="chs-chart-unit">ท่า</span></p>
        </div>
        ${renderPoseBarsHtml(ex.poses)}
      </article>
      ${renderBurnChartCardHtml(ex, t, {
        pinId: 'ex-mus',
        wide: true,
        className: 'is-editable-ex',
        editTitle: 'แตะแก้ออกกำลังวันนี้ · กดค้างส่งหน้าแรก',
      })}
    </section>`
    : '';

  const goalSummary = summarizeBodyGoals(snap.goalWaist, snap.goalWeight);
  const goalWaistHtml = renderGoalCardHtml('สะดือ', 'ซม.', snap.goalWaist, {
    primary: true,
    hint: 'หัวใจหลัก',
  })
    .replace('class="chs-card chs-goal-card', 'class="chs-card chs-goal-card is-pinnable')
    .replace('<article ', '<article data-pin-id="goal-waist" ');
  const goalWeightHtml = renderGoalCardHtml('น้ำหนัก', 'กก.', snap.goalWeight, {
    primary: false,
    hint: 'กล้ามเนื้อทำให้น้ำหนักขึ้นได้',
  })
    .replace('class="chs-card chs-goal-card', 'class="chs-card chs-goal-card is-pinnable')
    .replace('<article ', '<article data-pin-id="goal-weight" ');
  const goalBlock = `<section class="chs-section chs-goals-section" aria-label="เป้าหมายที่มุ่งไป">
      <header class="chs-section-head">
        <h3 class="chs-section-title">กำลังมุ่งไป</h3>
        <p class="chs-section-sub">${esc(goalSummary)}</p>
      </header>
      <p class="chs-goals-lead">ทิศที่ตั้งใจทำให้ได้ · สะดือเป็นหัวใจหลัก · น้ำหนักเป็นเป้าเสริม</p>
      <div class="chs-grid chs-goal-grid">
        ${goalWaistHtml}
        ${goalWeightHtml}
      </div>
    </section>`;

  const headLogged = t && Number.isFinite(t.logged)
    ? ` · ข้อมูล ${t.logged}/${t.dayCount || activeDays} วัน`
    : '';
  const neckV = snap.neck == null ? '—' : snap.neck;
  const fatV = snap.bodyFat == null ? '—' : snap.bodyFat;
  const bfCard = renderBodyFatEstCardHtml(snap.bodyFatEstimate, { expanded });
  return `
    <header class="chs-head">
      <h2 class="chs-title">สรุปสุขภาพ</h2>
      <p class="chs-sub">แตะท่าที่เล่น/เบิร์นเพื่อแก้วันนี้ · กดค้างกล่องเพื่อส่งหน้าแรก${esc(headLogged)}</p>
      <div class="chs-range" role="toolbar" aria-label="ช่วงเวลากราฟ">${rangeChips}</div>
    </header>
    ${goalBlock}
    <div class="chs-grid">
      <article class="chs-card is-pinnable" data-pin-id="card-body">
        <h3>ร่างกายล่าสุด</h3>
        <p>สูง <strong>${esc(snap.heightCm ?? '—')}</strong> ซม. · ${esc(sexLabel)} · อายุ <strong>${esc(snap.age ?? '—')}</strong> ปี</p>
        <p>น้ำหนัก <strong>${esc(snap.weight ?? '—')}</strong> กก. · สะดือ <strong>${esc(waistV)}</strong> ซม.</p>
        <p>ไขมัน <strong>${esc(fatV)}</strong>% · คอ <strong>${esc(neckV)}</strong> ซม.</p>
        <div class="chs-body-avgs">
          <div class="chs-avg-toolbar">
            <span class="chs-avg-label">ค่าเฉลี่ย (วันที่วัด)</span>
            <button type="button" class="chs-avg-expand" data-avg-expand="body" aria-expanded="${expanded ? 'true' : 'false'}">${expanded ? 'ย่อ' : 'ทุกช่วง'}</button>
          </div>
          <p class="chs-avg-label">น้ำหนัก</p>
          ${renderAvgChipsHtml(roll.weight, { expanded, group: 'weight', showExpand: false })}
          <p class="chs-avg-label">สะดือ</p>
          ${renderAvgChipsHtml(roll.waist, { expanded, group: 'waist', showExpand: false })}
          <p class="chs-avg-label">ไขมัน%</p>
          ${renderAvgChipsHtml(roll.bodyFat, { expanded, group: 'bodyFat', showExpand: false })}
          <p class="chs-avg-label">คอ</p>
          ${renderAvgChipsHtml(roll.neck, { expanded, group: 'neck', showExpand: false })}
        </div>
      </article>
      <article class="chs-card is-pinnable" data-pin-id="card-bmi">
        <h3>BMI</h3>
        <p class="chs-big">${esc(bmiV)}</p>
        <p class="chs-hint">น้ำหนัก ÷ ส่วนสูง²</p>
      </article>
      <article class="chs-card is-pinnable ${levelClass(snap.whtrLevel)}" data-pin-id="card-whtr">
        <h3>WHtR สะดือ/สูง</h3>
        <p class="chs-big">${esc(whtrV)}</p>
        <p class="chs-hint">${esc(whtrHint)}</p>
      </article>
      <article class="chs-card is-pinnable ${levelClass(snap.waistZone?.level)}" data-pin-id="card-waistZone">
        <h3>โซนรอบสะดือ</h3>
        <p class="chs-big">${esc(snap.waistZone?.label || '—')}</p>
        <p class="chs-hint">${esc(waistHint)}</p>
      </article>
      <article class="chs-card is-pinnable" data-pin-id="card-ideal">
        <h3>ช่วง กก. แนะนำ</h3>
        <p class="chs-big chs-big-sm">${esc(idealV)}</p>
        <p class="chs-hint">BMI 18.5–24.9 จากส่วนสูง</p>
      </article>
      <article class="chs-card is-pinnable ${weekKgTone}" data-pin-id="card-weekKg">
        <h3>แนวโน้ม 7 วัน</h3>
        <p class="chs-big chs-big-sm">${esc(weekKgV)}</p>
        <p class="chs-hint">จาก bal รวม ÷ 7700 · คร่าวๆ เท่านั้น</p>
      </article>
      ${bfCard}
    </div>
    ${trendBlock}
    ${mealTimeBlock}
    ${exerciseBlock}
    <p class="chs-foot">โปรตีนเป้า ≈ น้ำหนัก × ${esc(snap.proteinFactor)} ก./กก. · กราฟช่วง ${esc(snap.trendRangeLabel || '')} · เฉลี่ยแคล/โปรตีนไม่นับวันนี้</p>`;
}

export function computeTotals(calorie) {
  const sheet = normalizeCalorie(calorie);
  const all = emptyTotals();
  const byMonth = new Map();
  const rows = sheet.days.slice(0, MAX_RENDER_DAYS).map((day) => {
    const metrics = computeDayMetrics(day, sheet);
    const monthKey = monthKeyFromDate(day.date);
    accumulateTotals(all, metrics);
    if (!byMonth.has(monthKey)) byMonth.set(monthKey, emptyTotals());
    accumulateTotals(byMonth.get(monthKey), metrics);
    return {
      ...day,
      monthKey,
      monthLabel: formatMonthLabel(monthKey),
      metrics,
      dayName: thaiDayName(day.date),
      dayDisplay: dayNumberFromKey(day.date),
      dateDisplay: formatDateDisplay(day.date),
    };
  });
  const months = [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, totals]) => ({
      key,
      label: formatMonthLabel(key),
      totals: finalizeTotals(totals, sheet.kcalPerKg, sheet.proteinFactor),
      rows: rows.filter((r) => r.monthKey === key),
    }));
  return {
    sheet,
    rows,
    months,
    totals: finalizeTotals(all, sheet.kcalPerKg, sheet.proteinFactor),
  };
}

export function totalsForMonth(calorie, monthKey) {
  const { months, totals, sheet } = computeTotals(calorie);
  if (!monthKey) {
    const last = months[months.length - 1];
    return {
      monthKey: last?.key || monthKeyFromDate(toDateKey()),
      label: last?.label || formatMonthLabel(monthKeyFromDate(toDateKey())),
      totals: last ? last.totals : { ...emptyTotals(), proteinFactor: sheet.proteinFactor },
      months,
    };
  }
  const hit = months.find((m) => m.key === monthKey);
  return {
    monthKey,
    label: hit?.label || formatMonthLabel(monthKey),
    totals: hit
      ? hit.totals
      : { ...emptyTotals(), proteinFactor: sheet.proteinFactor },
    months,
  };
}

export function upsertDay(calorie, dayPartial, opts = {}) {
  const sheet = normalizeCalorie(calorie);
  const blank = isBlankPlaceholderDay(dayPartial);
  const stampSheet = opts.stamp !== false && !blank;
  const now = stampSheet ? nowIso() : '';
  const next = normalizeDayRow(
    { ...dayPartial, updatedAt: dayPartial.updatedAt || (stampSheet ? now : '') },
    sheet.defaultBase,
  );
  // Stamp per-field edit times for anything with content lacking a stamp.
  if (stampSheet || next.updatedAt) {
    const fb = next.updatedAt || now;
    next.mealsAt = normalizeMealsAt(next.mealsAt, next.meals, fb);
    if (hasValue(next.waist) && !next.waistAt) next.waistAt = fb;
    if (hasValue(next.weight) && !next.weightAt) next.weightAt = fb;
    if (hasValue(next.bodyFat) && !next.bodyFatAt) next.bodyFatAt = fb;
    if (hasValue(next.neck) && !next.neckAt) next.neckAt = fb;
    if (next.mus != null && !next.musAt) next.musAt = fb;
    if (String(next.note || '').trim() && !next.noteAt) next.noteAt = fb;
  }
  // Fill missing freeform exAt stamps from musAt/updatedAt (legacy rows).
  if (next.exercises.length && !normalizeExAt(next.exAt).length) {
    const treeLabels = new Set(treeMoveIndex(sheet.muscleTree).keys());
    next.exAt = stampExAt(
      { exercises: [], exAt: [], musAt: '', updatedAt: '' },
      next.exercises,
      next.musAt || next.updatedAt || now,
      next.musAt || next.updatedAt || now,
      treeLabels,
    );
  }
  const idx = sheet.days.findIndex((d) => d.id === next.id || d.date === next.date);
  const days = [...sheet.days];
  if (idx >= 0) {
    days[idx] = { ...days[idx], ...next, id: days[idx].id };
  } else {
    days.push(next);
  }
  days.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  if (!stampSheet) return { ...sheet, days };
  return { ...sheet, days, updatedAt: now };
}

export function patchDay(calorie, dayId, patch, opts = {}) {
  const sheet = normalizeCalorie(calorie);
  const now = nowIso();
  const treeLabels = new Set(treeMoveIndex(sheet.muscleTree).keys());
  const measuredAt = opts.measuredAt && typeof opts.measuredAt === 'object' ? opts.measuredAt : {};
  const bodyAt = opts.bodyAt && typeof opts.bodyAt === 'object' ? opts.bodyAt : {};
  const days = sheet.days.map((d) => {
    if (d.id !== dayId) return d;
    const meals = normalizeMeals(patch.meals !== undefined ? patch.meals : d.meals);
    const exercises = patch.exercises !== undefined
      ? normalizeExercises(patch.exercises)
      : normalizeExercises(d.exercises);
    const mus = patch.exercises !== undefined
      ? (sumExerciseBurn(exercises) || null)
      : patch.mus;
    const musStamp = patch.exercises !== undefined || patch.mus !== undefined;
    const exAt = patch.exAt !== undefined
      ? normalizeExAt(patch.exAt)
      : patch.exercises !== undefined
        ? stampExAt(d, exercises, now, opts.entryAt || opts.exAt || '', treeLabels)
        : normalizeExAt(d.exAt);
    const exOrder = patch.exOrder !== undefined
      ? normalizeExOrder(patch.exOrder)
      : normalizeExOrder(d.exOrder);
    const exOrderAt = patch.exOrder !== undefined
      ? expandStamp(opts.entryAt || opts.exOrderAt || now)
      : expandStamp(d.exOrderAt || '');
    const bodyStamps = {};
    for (const f of MEASURE_FIELDS) {
      const atKey = `${f}At`;
      const mtKey = `${f}Mt`;
      const inPatch = patch[f] !== undefined;
      const inMt = Object.prototype.hasOwnProperty.call(measuredAt, f);
      if (inPatch) {
        bodyStamps[atKey] = pickMealStamp(bodyAt[f], d[atKey], now);
        const nextVal = patch[f];
        bodyStamps[mtKey] = (nextVal != null && nextVal !== '')
          ? validMt(measuredAt[f])
          : '';
      } else if (inMt) {
        bodyStamps[atKey] = pickMealStamp(bodyAt[f], d[atKey], now);
        bodyStamps[mtKey] = validMt(measuredAt[f]);
      } else {
        bodyStamps[atKey] = d[atKey] || '';
        bodyStamps[mtKey] = d[mtKey] || '';
      }
    }
    return normalizeDayRow(
      {
        ...d,
        ...patch,
        id: d.id,
        meals,
        exercises,
        exAt,
        exOrder,
        exOrderAt,
        mus,
        mealsAt: stampMealsAt(d, meals, now, opts.mealAt),
        mealsPrev: stampMealsPrev(d, meals),
        ...bodyStamps,
        musAt: musStamp ? now : (d.musAt || ''),
        noteAt: patch.note !== undefined ? now : (d.noteAt || ''),
        updatedAt: now,
      },
      sheet.defaultBase,
    );
  });
  return { ...sheet, days, updatedAt: now };
}

/**
 * Stamp `now` for meal slots that changed (added, edited, or cleared).
 * Unchanged non-empty slots keep their prior stamp; never-edited empty slots
 * stay unstamped so a blank auto-today shell can't beat real content.
 */
function stampMealsAt(prev, nextMeals, now, mealAt = '') {
  const prevAt = Array.isArray(prev?.mealsAt) ? prev.mealsAt : [];
  const prevMeals = Array.isArray(prev?.meals) ? prev.meals : [];
  const len = Math.max(nextMeals.length, prevMeals.length, prevAt.length);
  return Array.from({ length: len }, (_, i) => {
    const cur = String(nextMeals[i] || '').trim();
    const prevCell = String(prevMeals[i] || '').trim();
    if (!cur) {
      // Cleared slot → stamp the clear so it can win over older content;
      // an already-empty slot keeps its earlier clear stamp.
      return prevCell ? pickMealStamp(mealAt, prevAt[i], now) : String(prevAt[i] || '').slice(0, 40);
    }
    const prevStamp = prevAt[i] || prev?.updatedAt || '';
    if (prevCell === cur && prevStamp) return String(prevStamp).slice(0, 40);
    return pickMealStamp(mealAt, prevStamp, now);
  });
}

/**
 * Replaying a queued op: keep the time the user actually saw, but never older
 * than the stamp this slot replaces (the replay must still win the merge) and
 * never ahead of now.
 */
function pickMealStamp(mealAt, prevStamp, now) {
  if (!mealAt) return now;
  if (compareStamp(mealAt, prevStamp) <= 0) return now;
  if (compareStamp(mealAt, now) > 0) return now;
  return String(mealAt).slice(0, 40);
}

function stampMealsPrev(prev, nextMeals) {
  const prevAt = Array.isArray(prev?.mealsAt) ? prev.mealsAt : [];
  const prevMeals = Array.isArray(prev?.meals) ? prev.meals : [];
  const prevOrigin = Array.isArray(prev?.mealsPrev) ? prev.mealsPrev : [];
  return nextMeals.map((cell, i) => {
    const cur = String(cell || '').trim();
    const prevCell = String(prevMeals[i] || '').trim();
    if (cur === prevCell) return String(prevOrigin[i] || '').slice(0, 40);
    if (!prevCell) return '+';
    return String(prevAt[i] || '').slice(0, 40);
  });
}

/** @deprecated Days are not deleted — use clearDayValues. Kept for rare data repair. */
export function deleteDay(calorie, dayId) {
  const sheet = normalizeCalorie(calorie);
  return {
    ...sheet,
    days: sheet.days.filter((d) => d.id !== dayId),
    updatedAt: nowIso(),
  };
}

/** Clear meal/mus/note on a day (keep date row + optional body fields). */
export function clearDayValues(calorie, dayId, { clearBody = false } = {}) {
  const sheet = normalizeCalorie(calorie);
  const patch = {
    meals: Array.from({ length: MIN_MEAL_SLOTS }, () => ''),
    exercises: [],
    mus: null,
    note: '',
  };
  if (clearBody) {
    patch.waist = null;
    patch.weight = null;
    patch.bodyFat = null;
  }
  return pruneFrequentMus(patchDay(sheet, dayId, patch));
}

/** Add today (or date) cloning last known waist/weight. Base is auto from BMR. */
export function addDayFromLast(calorie, dateKey = toDateKey()) {
  const sheet = normalizeCalorie(calorie);
  const existing = sheet.days.find((d) => d.date === dateKey);
  if (existing) return { sheet, day: existing, created: false };
  // Carry body from the nearest earlier day only (never from a later day).
  const known = lastKnownBody(sheet, { before: dateKey });
  // Copied body values keep the carry stamp (same-day source *Mt/*At or sentinel).
  // *Mt stays empty so the UI shows "ยกมา" rather than inventing today's clock.
  const inheritedAt = '1970-01-01T00:00:00.001Z';
  const day = createDayRow({
    date: dateKey,
    waist: known.waist,
    weight: known.weight,
    waistAt: known.waist != null ? (known.waistCarryAt || inheritedAt) : '',
    weightAt: known.weight != null ? (known.weightCarryAt || inheritedAt) : '',
    waistMt: '',
    weightMt: '',
    meals: [],
    exercises: [],
    mus: null,
    note: '',
  });
  const next = upsertDay(sheet, day);
  return { sheet: next, day: next.days.find((d) => d.date === dateKey), created: true };
}

/**
 * Home pins use their own stamp (homePinsAt) so logging a meal later cannot
 * wipe pins from the other device — and an intentional clear still wins.
 */
function pinStampMs(raw) {
  const t = new Date(raw || 0).getTime();
  return Number.isFinite(t) ? t : 0;
}

function mergeHomePinsField(local, remote) {
  const lp = normalizeHomePins(local?.homePins);
  const rp = normalizeHomePins(remote?.homePins);
  const lAt = pinStampMs(local?.homePinsAt);
  const rAt = pinStampMs(remote?.homePinsAt);
  if (lAt > rAt) return { homePins: lp, homePinsAt: local.homePinsAt || '' };
  if (rAt > lAt) return { homePins: rp, homePinsAt: remote.homePinsAt || '' };
  // Same stamp / both missing: prefer non-empty, else local.
  if (!lp.length && rp.length) {
    return { homePins: rp, homePinsAt: remote.homePinsAt || local.homePinsAt || '' };
  }
  return { homePins: lp, homePinsAt: local.homePinsAt || remote.homePinsAt || '' };
}

export function mergeCalorieByUpdatedAt(localRaw, remoteRaw) {
  const local = normalizeCalorie(localRaw);
  const remote = normalizeCalorie(remoteRaw);

  // Union days by calendar date, merging each row field-by-field. Meals keep
  // per-slot edit stamps so a same-day edit on one device never wipes the
  // other device's meals/body/note.
  const byDate = new Map();
  [...local.days, ...remote.days].forEach((d) => {
    const key = String(d.date || d.id || '');
    const prev = byDate.get(key);
    byDate.set(key, prev ? mergeDayFields(prev, d) : normalizeDayRow(d));
  });
  const days = [...byDate.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)));

  const meta = pickMeta(local, remote);
  const pinField = mergeHomePinsField(local, remote);
  const muscleField = mergeMuscleTreeField(local, remote);
  const mealsFreq = mergeFreqLists(
    local.freqMeals, remote.freqMeals, local.freqMealsClearedAt, remote.freqMealsClearedAt,
  );
  const musFreq = mergeFreqLists(
    local.freqMus, remote.freqMus, local.freqMusClearedAt, remote.freqMusClearedAt,
  );
  return normalizeCalorie({
    ...meta,
    freqMeals: mealsFreq.list,
    freqMus: musFreq.list,
    freqMealsClearedAt: mealsFreq.clearedAt,
    freqMusClearedAt: musFreq.clearedAt,
    homePins: pinField.homePins,
    homePinsAt: pinField.homePinsAt,
    muscleTree: muscleField.muscleTree,
    muscleTreeAt: muscleField.muscleTreeAt,
    logbook: mergeLogbook(local.logbook, remote.logbook),
    days,
    // After ...meta: pickMeta spreads one profile side and would drop the other ring.
    opLog: mergeOpLogs(local.opLog, remote.opLog),
    // Max of the two stamps only — never Date.now() (avoids watch-echo loops).
    updatedAt: newerStampIso(local.updatedAt, remote.updatedAt),
  });
}

/** True when a scalar/string field carries a meaningful value. */
function hasValue(v) {
  return v != null && v !== '';
}

/**
 * Merge one scalar field. Newer field-stamp wins (including an intentional
 * clear). On a tie, prefer the non-empty side so content is never dropped.
 * A side only falls back to its day stamp when that side actually has content
 * — a blank auto-today shell must never look "newer" than a filled day.
 */
function mergeScalarField(aVal, bVal, aAt, bAt, aDayAt, bDayAt) {
  const aHas = hasValue(aVal);
  const bHas = hasValue(bVal);
  const aStamp = aAt || (aHas ? aDayAt : '');
  const bStamp = bAt || (bHas ? bDayAt : '');
  const cmp = compareStamp(aStamp, bStamp);
  if (cmp > 0) return aVal;
  if (cmp < 0) return bVal;
  if (aHas && bHas) return pickStable(aVal, bVal);
  if (aHas) return aVal;
  if (bHas) return bVal;
  return aVal;
}

/**
 * Side-independent tie-break so merge(local, remote) === merge(remote, local).
 * Without it each device keeps its own copy on equal stamps and never converges.
 */
function pickStable(a, b) {
  const sa = typeof a === 'string' ? a : JSON.stringify(a ?? null);
  const sb = typeof b === 'string' ? b : JSON.stringify(b ?? null);
  return sa >= sb ? a : b;
}

/** Stable content fingerprint of one day row (ids excluded). */
export function calorieDayFingerprint(day) {
  const d = normalizeDayRow(day);
  return JSON.stringify([
    d.date, d.waist, d.weight, normalizeMeals(d.meals), d.exercises, d.mus, d.base, d.note, d.bodyFat,
    normalizeExOrder(d.exOrder),
  ]);
}

/** Merge two meal slot arrays slot-by-slot, keeping per-slot edit times. */
function mergeMealsField(a, b) {
  const aMeals = Array.isArray(a?.meals) ? a.meals : [];
  const bMeals = Array.isArray(b?.meals) ? b.meals : [];
  const aAt = Array.isArray(a?.mealsAt) ? a.mealsAt : [];
  const bAt = Array.isArray(b?.mealsAt) ? b.mealsAt : [];
  const aPrev = Array.isArray(a?.mealsPrev) ? a.mealsPrev : [];
  const bPrev = Array.isArray(b?.mealsPrev) ? b.mealsPrev : [];
  const len = Math.max(aMeals.length, bMeals.length, aAt.length, bAt.length);
  const meals = [];
  const mealsAt = [];
  const mealsPrev = [];
  const displaced = [];
  for (let i = 0; i < len; i += 1) {
    const ac = String(aMeals[i] || '').trim();
    const bc = String(bMeals[i] || '').trim();
    // Only fall back to the day stamp when that side's slot has content.
    const aStamp = aAt[i] || (ac ? (a?.updatedAt || '') : '');
    const bStamp = bAt[i] || (bc ? (b?.updatedAt || '') : '');
    if (!ac && !bc) {
      const aNewer = compareStamp(aStamp, bStamp) >= 0;
      meals.push('');
      mealsAt.push(aNewer ? aStamp : bStamp);
      mealsPrev.push(String((aNewer ? aPrev[i] : bPrev[i]) || ''));
      continue;
    }
    const cmp = compareStamp(aStamp, bStamp);
    // Newer side wins outright — a stamped empty slot is an intentional clear.
    const aWins = cmp > 0 || (cmp === 0 && (ac && bc ? pickStable(ac, bc) === ac : Boolean(ac)));
    const [win, winAt, winPrev] = aWins ? [ac, aStamp, aPrev[i]] : [bc, bStamp, bPrev[i]];
    const [lose, loseAt, losePrev] = aWins ? [bc, bStamp, bPrev[i]] : [ac, aStamp, aPrev[i]];
    meals.push(win);
    mealsAt.push(winAt);
    mealsPrev.push(String(winPrev || ''));
    // Both devices typed into the same empty slot → two real meals, keep both.
    if (win && lose && win !== lose && winPrev === '+' && losePrev === '+') {
      displaced.push({ cell: lose, at: loseAt });
    }
  }
  // A value either side knowingly edited over or cleared must not come back.
  const replaced = new Set([...aPrev, ...bPrev].filter((s) => s && s !== '+'));
  displaced.forEach(({ cell, at }) => {
    if (replaced.has(at)) return;
    if (meals.some((c, j) => c === cell && mealsAt[j] === at)) return;
    let j = meals.findIndex((c, k) => !c && compareStamp(mealsAt[k], at) <= 0);
    if (j < 0) {
      if (meals.length >= MAX_MEAL_SLOTS) return;
      j = meals.length;
    }
    meals[j] = cell;
    mealsAt[j] = at;
    mealsPrev[j] = '+';
  });
  // Safety net: after a bad appendMeal replay, the same "+" meal (identical
  // cell + stamp) can sit in two slots because indexes diverged. Drop the
  // later copy only — a real second meal with the same cal,prot but a
  // different stamp/time is kept.
  const seenPlus = new Set();
  for (let i = 0; i < meals.length; i += 1) {
    const cell = String(meals[i] || '').trim();
    if (!cell || String(mealsPrev[i] || '') !== '+') continue;
    const atKey = expandStamp(mealsAt[i] || '') || String(mealsAt[i] || '');
    if (!atKey) continue;
    const key = `${cell}\0${atKey}`;
    if (seenPlus.has(key)) {
      meals[i] = '';
      mealsAt[i] = '';
      mealsPrev[i] = '';
    } else {
      seenPlus.add(key);
    }
  }
  const normMeals = padMealsToStamps(normalizeMeals(meals), mealsAt);
  return {
    meals: normMeals,
    mealsAt: normalizeMealsAt(mealsAt, normMeals, ''),
    mealsPrev: normalizeMealsPrev(mealsPrev, normMeals),
  };
}

/**
 * Per-entry exercise merge (label#n keys + exAt stamps/tombstones).
 * Falls back to whole-list LWW on musAt when neither side has exAt.
 * Implicit tombstones only when a side has exercises but empty exAt (true
 * 354 client) — tree-only new-client rows keep alive tree markers in exAt.
 * Alive exAt keys are kept as merged (no renumber) so tombstones cannot eat
 * a renumbered survivor. Returns { exercises, exAt }.
 */
function mergeExercisesField(a, b) {
  const aEx = normalizeExercises(a?.exercises);
  const bEx = normalizeExercises(b?.exercises);
  const aAt = normalizeExAt(a?.exAt);
  const bAt = normalizeExAt(b?.exAt);
  // Day stamp only counts for a side that actually has exercises, so a blank
  // auto-created day can't look newer than real logged sets.
  const aFb = a?.musAt || (aEx.length ? a?.updatedAt : '') || '';
  const bFb = b?.musAt || (bEx.length ? b?.updatedAt : '') || '';

  if (!aAt.length && !bAt.length) {
    const cmp = compareStamp(aFb, bFb);
    let exercises;
    if (cmp > 0) exercises = aEx;
    else if (cmp < 0) exercises = bEx;
    else if (aEx.length && bEx.length) exercises = pickStable(aEx, bEx);
    else exercises = aEx.length ? aEx : bEx;
    return { exercises, exAt: [] };
  }

  const aHasExAt = aAt.length > 0;
  const bHasExAt = bAt.length > 0;
  // Old 354 client: has exercises but never wrote exAt.
  const aLegacyNoExAt = aEx.length > 0 && !aHasExAt;
  const bLegacyNoExAt = bEx.length > 0 && !bHasExAt;
  const aMap = buildExerciseEntryMap(aEx, aAt, aFb);
  const bMap = buildExerciseEntryMap(bEx, bAt, bFb);
  const keys = new Set([...aMap.keys(), ...bMap.keys()]);
  const merged = [];

  for (const key of keys) {
    let aEnt = aMap.get(key) || null;
    let bEnt = bMap.get(key) || null;
    // Old client (exercises but empty exAt): missing key ⇒ implicit tombstone at musAt.
    if (!aEnt && aLegacyNoExAt) aEnt = { cell: '', stamp: aFb, dead: true };
    if (!bEnt && bLegacyNoExAt) bEnt = { cell: '', stamp: bFb, dead: true };
    if (!aEnt && bEnt) {
      merged.push({ key, ...bEnt });
      continue;
    }
    if (!bEnt && aEnt) {
      merged.push({ key, ...aEnt });
      continue;
    }
    if (!aEnt && !bEnt) continue;

    const cmp = compareStamp(aEnt.stamp, bEnt.stamp);
    let win;
    if (cmp > 0) win = aEnt;
    else if (cmp < 0) win = bEnt;
    else if (aEnt.dead !== bEnt.dead) win = aEnt.dead ? bEnt : aEnt;
    else if (aEnt.dead) win = compareStamp(aEnt.stamp, bEnt.stamp) >= 0 ? aEnt : bEnt;
    else {
      const cell = pickStable(aEnt.cell, bEnt.cell);
      win = cell === aEnt.cell ? aEnt : { ...bEnt, cell };
    }
    merged.push({ key, cell: win.cell || '', stamp: win.stamp || '', dead: Boolean(win.dead) });
  }

  // Alive freeform (and any tree copies) sorted by stamp — reconcile prepends tree slots.
  // Keep original keys (no renumber) so tombstones cannot collide with survivors.
  const alive = merged
    .filter((e) => !e.dead && e.cell)
    .sort((x, y) => {
      const c = compareStamp(x.stamp, y.stamp);
      if (c !== 0) return c;
      return x.key < y.key ? -1 : x.key > y.key ? 1 : 0;
    });

  const exercises = normalizeExercises(
    alive.slice(0, MAX_EXERCISE_SLOTS).map((e) => e.cell),
  );

  const exAtRaw = [
    ...alive.map((e) => formatExAtEntry({ key: e.key, stamp: e.stamp, dead: false })),
    ...merged
      .filter((e) => e.dead && e.stamp)
      .map((e) => formatExAtEntry({ key: e.key, stamp: e.stamp, dead: true })),
  ];
  return { exercises, exAt: normalizeExAt(exAtRaw) };
}

/**
 * *Mt follows the side whose value won under the same effective stamps as
 * mergeScalarField. On a stamp tie with equal values, prefer non-empty *Mt.
 */
function mergeMeasuredMt(aVal, bVal, aAt, bAt, aDayAt, bDayAt, aMt, bMt) {
  const aHas = hasValue(aVal);
  const bHas = hasValue(bVal);
  const aStamp = aAt || (aHas ? aDayAt : '');
  const bStamp = bAt || (bHas ? bDayAt : '');
  const cmp = compareStamp(aStamp, bStamp);
  if (cmp > 0) return aMt || '';
  if (cmp < 0) return bMt || '';
  if (aHas && bHas) {
    const same = String(aVal ?? '') === String(bVal ?? '');
    if (!same) {
      const winner = pickStable(aVal, bVal);
      return winner === aVal ? (aMt || '') : (bMt || '');
    }
    if (aMt && !bMt) return aMt;
    if (bMt && !aMt) return bMt;
    return pickStable(aMt || '', bMt || '');
  }
  if (aHas) return aMt || '';
  if (bHas) return bMt || '';
  if (aMt && !bMt) return aMt;
  if (bMt && !aMt) return bMt;
  return pickStable(aMt || '', bMt || '');
}

/** Merge two day rows field-by-field (waist/weight/meals/mus/note independently). */
function mergeDayFields(a, b) {
  const waist = mergeScalarField(a.waist, b.waist, a.waistAt, b.waistAt, a.updatedAt, b.updatedAt);
  const weight = mergeScalarField(a.weight, b.weight, a.weightAt, b.weightAt, a.updatedAt, b.updatedAt);
  const bodyFat = mergeScalarField(a.bodyFat, b.bodyFat, a.bodyFatAt, b.bodyFatAt, a.updatedAt, b.updatedAt);
  const neck = mergeScalarField(a.neck, b.neck, a.neckAt, b.neckAt, a.updatedAt, b.updatedAt);
  const waistMt = mergeMeasuredMt(a.waist, b.waist, a.waistAt, b.waistAt, a.updatedAt, b.updatedAt, a.waistMt, b.waistMt);
  const weightMt = mergeMeasuredMt(a.weight, b.weight, a.weightAt, b.weightAt, a.updatedAt, b.updatedAt, a.weightMt, b.weightMt);
  const bodyFatMt = mergeMeasuredMt(a.bodyFat, b.bodyFat, a.bodyFatAt, b.bodyFatAt, a.updatedAt, b.updatedAt, a.bodyFatMt, b.bodyFatMt);
  const neckMt = mergeMeasuredMt(a.neck, b.neck, a.neckAt, b.neckAt, a.updatedAt, b.updatedAt, a.neckMt, b.neckMt);
  const { exercises, exAt } = mergeExercisesField(a, b);
  const musBurn = sumExerciseBurn(exercises);
  const mus = musBurn > 0 ? musBurn : null;
  const note = mergeScalarField(a.note, b.note, a.noteAt, b.noteAt, a.updatedAt, b.updatedAt);
  const base = mergeScalarField(a.base, b.base, a.updatedAt, b.updatedAt, a.updatedAt, b.updatedAt);
  const meals = mergeMealsField(a, b);
  // Whole-list LWW on exOrderAt (display order only; exercises cells stay as merged).
  const aOrd = normalizeExOrder(a.exOrder);
  const bOrd = normalizeExOrder(b.exOrder);
  const aOrdAt = a.exOrderAt || '';
  const bOrdAt = b.exOrderAt || '';
  const ordCmp = compareStamp(aOrdAt, bOrdAt);
  let exOrder;
  let exOrderAt;
  if (ordCmp > 0) {
    exOrder = aOrd;
    exOrderAt = aOrdAt;
  } else if (ordCmp < 0) {
    exOrder = bOrd;
    exOrderAt = bOrdAt;
  } else if (aOrd.length || bOrd.length) {
    exOrder = pickStable(aOrd, bOrd);
    exOrderAt = newerStampIso(aOrdAt, bOrdAt) || aOrdAt || bOrdAt;
  } else {
    exOrder = [];
    exOrderAt = '';
  }
  return normalizeDayRow({
    id: a.id && b.id ? (a.id <= b.id ? a.id : b.id) : (a.id || b.id),
    date: a.date || b.date,
    waist,
    weight,
    bodyFat,
    neck,
    meals: meals.meals,
    mealsAt: meals.mealsAt,
    mealsPrev: meals.mealsPrev,
    exercises,
    exAt,
    exOrder,
    exOrderAt,
    mus,
    base,
    note,
    waistAt: newerStampIso(a.waistAt, b.waistAt),
    weightAt: newerStampIso(a.weightAt, b.weightAt),
    bodyFatAt: newerStampIso(a.bodyFatAt, b.bodyFatAt),
    neckAt: newerStampIso(a.neckAt, b.neckAt),
    waistMt,
    weightMt,
    bodyFatMt,
    neckMt,
    musAt: newerStampIso(a.musAt, b.musAt),
    noteAt: newerStampIso(a.noteAt, b.noteAt),
    updatedAt: newerStampIso(a.updatedAt, b.updatedAt),
  });
}

/**
 * Pick sheet meta (height/sex/goals/factors) by the newer *profile* stamp so
 * meal/day edits on the other device can't clobber these choices.
 *
 * Critical: never fall back to calorie.updatedAt for this comparison — a
 * newer meal push with empty profileAt used to win and reset height to the
 * other side's defaults (felt like "ส่วนสูงหาย").
 */
function pickMeta(local, remote) {
  const lAt = Date.parse(String(local.profileAt || '').trim()) || 0;
  const rAt = Date.parse(String(remote.profileAt || '').trim()) || 0;
  const profile = rAt > lAt ? remote : local;
  const other = profile === local ? remote : local;
  const profileBf = hasMeaningfulBodyFatEst(profile.bodyFatEst)
    ? normalizeBodyFatEst(profile.bodyFatEst)
    : (hasMeaningfulBodyFatEst(other.bodyFatEst) ? normalizeBodyFatEst(other.bodyFatEst) : undefined);
  return {
    ...profile,
    proteinFactor: profile.proteinFactor,
    tdeeProteinFactor: profile.tdeeProteinFactor,
    kcalPerKg: profile.kcalPerKg,
    defaultBase: profile.defaultBase,
    heightCm: profile.heightCm,
    birthDate: profile.birthDate,
    age: profile.age,
    sex: profile.sex,
    goalWaistCm: profile.goalWaistCm,
    goalWeightKg: profile.goalWeightKg,
    goalMode: profile.goalMode,
    bodyFatPct: profile.bodyFatPct,
    activityLevel: profile.activityLevel,
    tdeeBias: profile.tdeeBias,
    fixedKcal: profile.fixedKcal,
    fixedProtG: profile.fixedProtG,
    fixedCarbG: profile.fixedCarbG,
    fixedFatG: profile.fixedFatG,
    bodyFatEst: profileBf,
    profileAt: newerStampIso(local.profileAt, remote.profileAt) || profile.profileAt || '',
  };
}

export function formatSigned(n, digits = 0) {
  if (n == null || !Number.isFinite(n)) return '';
  return formatCompactSigned(n, { digits, tight: true });
}

/** Parentheses for mus / burn column so they read apart from meal-row metrics. */
export function formatBurnMusDisplay(val, { percent = false } = {}) {
  if (val == null || val === '') return '';
  const n = Number(val);
  if (!Number.isFinite(n)) return '';
  const body = percent
    ? `${formatFullNumber(n, { digits: 0 })}%`
    : formatCompactNumber(n, { digits: 0, tight: true });
  return `(${body})`;
}

/** Display-only derived table cell text + full title (never for inputs). */
export function formatDerivedDisplay(n, { digits = 0, signed = false, unit = '' } = {}) {
  if (n == null || n === '' || !Number.isFinite(Number(n))) {
    return { text: '', title: '' };
  }
  const v = Number(n);
  const text = signed
    ? formatCompactSigned(v, { digits, tight: true })
    : formatCompactNumber(v, { digits, tight: true });
  const title = formatTitleNumber(v, { digits, signed, unit: unit ? ` ${unit}` : '' });
  return { text, title };
}

function toneClass(n) {
  if (n == null || !Number.isFinite(n) || n === 0) return 'is-zero';
  return n > 0 ? 'is-pos' : 'is-neg';
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderCalorieTotalsHtml(totals, { monthLabel = '', avg7 = null } = {}) {
  const fmtTot = (n, digits = 0) => {
    if (n == null || n === '' || !Number.isFinite(Number(n))) return { text: '—', title: '' };
    const v = Number(n);
    return {
      text: formatCompactNumber(v, { digits, tight: true }),
      title: formatTitleNumber(v, { digits }),
    };
  };
  const balSigned = totals.balance == null || !Number.isFinite(Number(totals.balance))
    ? { text: '—', title: '' }
    : {
      text: formatCompactSigned(Number(totals.balance), { digits: 0, tight: true }),
      title: formatTitleNumber(Number(totals.balance), { digits: 0, signed: true }),
    };
  const bsum = fmtTot(totals.bsum, 0);
  const days = fmtTot(totals.days, 0);
  const a7 = avg7 == null || !Number.isFinite(Number(avg7))
    ? { text: '—', title: 'ดุลเฉลี่ย/วัน · 7 วันล่าสุด' }
    : {
      text: formatCompactSigned(Number(avg7), { digits: 0, tight: true }),
      title: `ดุลเฉลี่ย/วัน · 7 วันล่าสุด · ${formatTitleNumber(Number(avg7), { digits: 0, signed: true })}`,
    };
  const items = [
    ['บาลานซ์', balSigned.text, toneClass(totals.balance), balSigned.title],
    ['Σ', bsum.text, null, bsum.title],
    ['วัน', days.text, null, days.title],
    ['7วัน', a7.text, toneClass(avg7), a7.title],
  ];
  const month = monthLabel
    ? `<span class="ct-month">${esc(monthLabel)}</span>`
    : '';
  const body = items
    .map(([label, val, cls, title]) => {
      const v = val == null || val === '' ? '—' : val;
      const t = title ? ` title="${esc(title)}"` : '';
      return `<span class="ct-item ${cls || ''}"${t}>${esc(label)} <strong>${esc(v)}</strong></span>`;
    })
    .join('');
  return `${month}${body}`;
}

/** Fixed fit-width grid: 9 columns (no #; date shows day-of-month only). */
const CAL_FIT_COLS = 9;

function colCountForMeals(_mealCols) {
  return CAL_FIT_COLS;
}

export function renderCalorieMealHeaderHtml(mealCols = MIN_MEAL_SLOTS) {
  const n = clampNum(mealCols, MIN_MEAL_SLOTS, MAX_MEAL_SLOTS, MIN_MEAL_SLOTS);
  return `<colgroup>
              <col class="cal-cg-date">
              <col class="cal-cg-mealband">
              <col class="cal-cg-mealband">
              <col class="cal-cg-mealband">
              <col class="cal-cg-mealband">
              <col class="cal-cg-mealband">
              <col class="cal-cg-mealband">
              <col class="cal-cg-tail">
              <col class="cal-cg-tail">
            </colgroup>
            <tr class="cal-head-a">
              <th class="cal-col-date" scope="col">วันที่</th>
              <th class="cal-col-day" scope="col">ว</th>
              <th class="cal-col-body" scope="col" title="รอบสะดือ ซม.">สะดือ<small class="cal-th-unit">ซม</small></th>
              <th class="cal-col-body" scope="col" title="น้ำหนัก กก.">กก</th>
              <th class="cal-col-sum cal-col-add" scope="col" title="แคลอรี่ กิน">แคล</th>
              <th class="cal-col-sum" scope="col" title="โปรตีน กรัม">โปร<small class="cal-th-unit">ก</small></th>
              <th class="cal-col-sum" scope="col" title="โปรตีน ± กรัม">โปร±</th>
              <th class="cal-col-sum" scope="col" title="บาลานซ์ แคล">บาล</th>
              <th class="cal-col-sum" scope="col" title="ดุลเป็นกก.">±กก</th>
            </tr>
            <tr class="cal-head-b">
              <th class="cal-col-burn" scope="col">เบิร์นกาย</th>
              <th class="cal-col-burn" scope="col" title="base · Σ · %">เบิร์น</th>
              <th class="cal-col-meals" colspan="5" scope="col" title="${n > 7 ? 'ปัดซ้ายในแถบมื้อเพื่อดูมื้อที่ซ่อน' : ''}">มื้อ 1–${n}${n > 7 ? ' · ปัด→' : ''}</th>
              <th class="cal-col-note" colspan="2" scope="col">หลัก</th>
            </tr>`;
}

function calBodyCellHtml(row, field, id, cellTitle, pastLock) {
  const info = bodyMeasureInfo(row, field);
  const atLabel = formatMeasureAt(info, { compact: true });
  const atClass = info.kind === 'carried' ? 'cal-body-at is-carried' : 'cal-body-at';
  let title = cellTitle;
  if (info.kind === 'same' && info.hm) {
    title = `วัด ${info.hm} · ${cellTitle}`;
  } else if (info.kind === 'carried') {
    if (info.hm && info.dateKey) {
      const d = Number(info.dateKey.slice(8, 10));
      const m = Number(info.dateKey.slice(5, 7));
      title = `ยกมา ${d}/${m} ${info.hm} · ${cellTitle}`;
    } else {
      title = `ยกมา · ${cellTitle}`;
    }
  }
  const aria = field === 'waist' ? 'รอบสะดือ' : 'น้ำหนัก';
  return `<span class="cal-body-wrap"><input class="cal-cell" data-cal-field="${field}" data-day-id="${id}" value="${row[field] ?? ''}" inputmode="decimal" aria-label="${aria}" title="${esc(title)}"${pastLock}><span class="${atClass}" aria-hidden="true">${esc(atLabel)}</span></span>`;
}

export function renderCalorieRowsHtml(rows, todayKey = toDateKey(), mealCols = MIN_MEAL_SLOTS) {
  if (!rows.length) return '';
  const cols = clampNum(mealCols, MIN_MEAL_SLOTS, MAX_MEAL_SLOTS, MIN_MEAL_SLOTS);
  let prevDate = '';
  return rows
    .map((row) => {
      const m = row.metrics;
      const today = row.date === todayKey ? ' cal-row-today' : '';
      const isPast = Boolean(row.date && row.date < todayKey);
      const past = isPast ? ' cal-row-past' : '';
      const pastLock = isPast ? ' readonly data-past-lock="1"' : '';
      const pastTitle = isPast ? ' title="วันก่อน · แตะเพื่อปลดล็อกแก้"' : '';
      const cellTitle = isPast ? 'วันก่อน · แตะเพื่อปลดล็อกแก้' : 'แตะเพื่อแก้ / เคลียร์แล้วบันทึก';
      const dateLabel = formatDateTableCell(row.date, prevDate);
      prevDate = row.date;
      const rawMeals = expandMealsForEdit(row.meals);
      const mealInputs = [];
      for (let i = 0; i < cols; i += 1) {
        const cell = rawMeals[i] || '';
        const has = cell ? ' has-value' : '';
        const at = mealSlotTimeLabel(row, i);
        const slotTitle = at ? `บันทึก ${at} · ${cellTitle}` : cellTitle;
        mealInputs.push(
          `<span class="cal-input-wrap cal-input-wrap-meal${has}" data-n="${i + 1}"><input class="cal-cell cal-cell-meal" data-cal-field="meal" data-meal-index="${i}" data-day-id="${esc(row.id)}" value="${esc(cell)}" inputmode="numeric" autocomplete="off" spellcheck="false" readonly aria-label="มื้อ ${i + 1}" placeholder="${i + 1}" title="${esc(slotTitle)}"><span class="cal-meal-at" aria-hidden="true">${at}</span></span>`,
        );
      }
      const id = esc(row.id);
      const month = esc(row.monthKey || '');
      const exLine = formatExerciseDisplay(row);
      const musTitle = exLine
        ? `${exLine}${row.mus != null ? ` · เบิร์น −${row.mus} kcal` : ''} · ${cellTitle}`
        : cellTitle;
      return `<tr class="cal-row cal-day-a${today}${past}" data-day-id="${id}" data-month="${month}" data-date="${esc(row.date)}">
        <td class="cal-col-date">
          <button type="button" class="cal-date-btn" data-cal-date-open="${id}" aria-label="วันที่ ${esc(row.dateDisplay)}" title="${esc(row.dateDisplay)}${isPast ? ' · วันก่อน' : ''}">${esc(dateLabel)}</button>
          <input class="cal-date-picker" type="date" data-cal-field="date" data-day-id="${id}" value="${esc(row.date)}" tabindex="-1" aria-hidden="true"${pastLock}>
        </td>
        <td class="cal-col-day">${esc(row.dayName)}</td>
        <td class="cal-col-body">${calBodyCellHtml(row, 'waist', id, cellTitle, pastLock)}</td>
        <td class="cal-col-body">${calBodyCellHtml(row, 'weight', id, cellTitle, pastLock)}</td>
        ${(() => {
          const add = formatDerivedDisplay(m.addCal, { digits: 0, unit: 'แคล' });
          const prot = formatDerivedDisplay(m.prot, { digits: 0, unit: 'ก' });
          const pRm = formatDerivedDisplay(m.pRm, { digits: 1, signed: true, unit: 'ก' });
          const bal = formatDerivedDisplay(m.balance, { digits: 0, signed: true, unit: 'แคล' });
          const blKg = formatDerivedDisplay(m.blKg, { digits: 2, signed: true, unit: 'กก' });
          return `<td class="cal-col-sum cal-col-add cal-derived" data-cal-derived="addCal" title="${esc(add.title)}">${esc(add.text)}</td>
        <td class="cal-col-sum cal-derived" data-cal-derived="prot" title="${esc(prot.title)}">${esc(prot.text)}</td>
        <td class="cal-col-sum cal-derived ${toneClass(m.pRm)}" data-cal-derived="pRm" title="${esc(pRm.title)}">${esc(pRm.text)}</td>
        <td class="cal-col-sum cal-derived ${toneClass(m.balance)}" data-cal-derived="balance" title="${esc(bal.title)}">${esc(bal.text)}</td>
        <td class="cal-col-sum cal-derived ${toneClass(m.blKg)}" data-cal-derived="blKg" title="${esc(blKg.title)}">${esc(blKg.text)}</td>`;
        })()}
      </tr>
      <tr class="cal-row cal-day-b${today}${past}" data-day-id="${id}" data-month="${month}" data-date="${esc(row.date)}">
        <td class="cal-col-burn">${musCellWrapHtml(row, id, musTitle)}</td>
        <td class="cal-col-burn cal-burn-stack" title="BMR · รวมเบิร์น · %bal">
          <span class="cal-derived cal-base-auto" data-cal-derived="base">${formatBurnMusDisplay(m.base)}</span>
          <span class="cal-burn-stack-sub">
            <span class="cal-derived" data-cal-derived="bsum">${formatBurnMusDisplay(m.bsum)}</span>
            <span class="cal-derived ${toneClass(m.pctBl)}" data-cal-derived="pctBl">${formatBurnMusDisplay(m.pctBl, { percent: true })}</span>
          </span>
        </td>
        <td class="cal-col-meals" colspan="5"><div class="cal-meals-fit${cols > 7 ? ' is-scrollable' : ''}" style="--cal-meal-n:${cols}" title="${cols > 7 ? 'ปัดซ้ายเพื่อดูมื้อเพิ่ม' : ''}">${mealInputs.join('')}</div></td>
        <td class="cal-col-note" colspan="2">${renderExerciseTableHtml(row)}<input class="cal-cell cal-cell-note" data-cal-field="note" data-day-id="${id}" value="${esc(row.note)}" autocomplete="off" aria-label="หลัก"${pastLock}${pastTitle}></td>
      </tr>`;
    })
    .join('');
}

/** Shown at the bottom while older months are not loaded yet. */
export function renderCalorieTableLoadHintHtml() {
  return `<tr class="cal-table-more-hint" aria-hidden="true"><td colspan="${CAL_FIT_COLS}"><span>เลื่อนลงโหลดเดือนเก่า…</span></td></tr>`;
}
