/**
 * Muscle log — 10 fixed groups → small muscles × date columns (newest → oldest), plus cardio.
 * Muscle cells store 1 (main) / 2 (secondary); cardio cells store kcal burned.
 * Day.exercises sync is applied by the caller (calorie helpers).
 */

import {
  BEGINNER_GROUPS,
  UNSPECIFIED_MOVE,
  libraryExerciseByName,
  computeRegionRest,
  normalizeRestProfile,
  resolveMoveMuscles,
  sanitizeRegionIds,
  restRemaining,
  regionById,
} from './muscle-map.js?v=398';
import { nowIso, nowMs as clockNowMs } from './clock.js?v=398';

export const MUSCLE_DATE_COLS = 30;
export const MUSCLE_NAME_MAX = 40;

const CARDIO_SEED = { id: 'bg-cardio', name: 'คาร์ดิโอ', moves: ['วิ่ง', 'เดิน', 'ปั่นจักรยาน'] };

/** Muscle rows store 1 = worked as a main muscle, 2 = worked as a secondary muscle. */
export const MARK_MAIN = 1;
export const MARK_SECONDARY = 2;

const REGION_LEAF = 'r-';

export function regionLeafId(regionId) {
  return `${REGION_LEAF}${regionId}`;
}

/** User-added groups (ug-) hold user-added muscle rows (um-, also allowed in fixed groups): ●/• marks like the fixed rows, not on the body map. */
export function isCustomGroupId(id) {
  return String(id || '').startsWith('ug-');
}

export function isCustomMuscleId(id) {
  return String(id || '').startsWith('um-');
}

/** Region id of a muscle row ('' for groups, cardio and old move rows). */
export function regionOfLeaf(nodeId) {
  const s = String(nodeId || '');
  return s.startsWith(REGION_LEAF) && regionById(s.slice(REGION_LEAF.length)) ? s.slice(REGION_LEAF.length) : '';
}

/**
 * Fixed rows: the 10 beginner groups, each with its small muscles. `parentOf(rid)` = the group a
 * muscle row sits in (a moved row goes after that group's own rows unless orderMap says otherwise).
 */
function layoutNodes(parentOf = (rid) => groupOfRegion(rid).id) {
  const out = [];
  BEGINNER_GROUPS.forEach((g, i) => {
    out.push({ id: g.id, name: g.name, parentId: null, order: i });
    g.regions.forEach((rid, j) => {
      const parentId = parentOf(rid) || g.id;
      const order = parentId === g.id ? j : 100 + j;
      out.push({ id: regionLeafId(rid), name: clampName(regionById(rid).name), parentId, order, p: [rid], s: [] });
    });
  });
  return out;
}

/** Seed tree: the fixed muscle rows plus cardio. */
export function defaultMuscleNodes() {
  const out = layoutNodes();
  out.push({ id: CARDIO_SEED.id, name: CARDIO_SEED.name, parentId: null, order: BEGINNER_GROUPS.length });
  CARDIO_SEED.moves.forEach((name, j) => out.push({ id: `${CARDIO_SEED.id}-${j}`, name, parentId: CARDIO_SEED.id, order: j }));
  return out;
}

/** Original seed (sub-muscle rows); still used when a stored tree lost its nodes but kept these cells. */
export function legacyMuscleNodes() {
  const mk = (id, name, parentId, order) => ({ id, name, parentId, order });
  return [
    mk('m-chest', 'อก', null, 0),
    mk('m-chest-up', 'อกบน', 'm-chest', 0),
    mk('m-chest-low', 'อกล่าง', 'm-chest', 1),
    mk('m-chest-mid', 'อกกลาง', 'm-chest', 2),
    mk('m-legs', 'ขา', null, 1),
    mk('m-legs-front', 'หน้าขา', 'm-legs', 0),
    mk('m-legs-back', 'หลังขา', 'm-legs', 1),
    mk('m-shoulders', 'ไหล่', null, 2),
    mk('m-shoulders-main', 'หลัก', 'm-shoulders', 0),
    mk('m-shoulders-side', 'ข้าง', 'm-shoulders', 1),
  ];
}

function newId(prefix = 'm') {
  try {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  } catch {
    return `${prefix}-${Date.now().toString(36)}`;
  }
}

/** Commas would split the "kcal,label" day cell, so they become spaces. */
function clampName(raw) {
  return String(raw || '').replace(/,/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MUSCLE_NAME_MAX);
}

/** Day-cell label key: cut to 40 chars the same way parseExerciseCell does (cut, then trim). */
export function labelKey(raw) {
  return String(raw || '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, MUSCLE_NAME_MAX)
    .trim();
}

function clampKcal(raw) {
  if (raw == null || raw === '') return null;
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(5000, n);
}

function nowIsoLocal() {
  try {
    return nowIso();
  } catch {
    return '';
  }
}

/** Local YYYY-MM-DD (matches calorie.toDateKey style). */
export function muscleToDateKey(d = new Date()) {
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const x = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(x.getTime())) {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  }
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

/** Sample moves kept on a user-added muscle row (um-*): ท่าไกด์ library ids, in pick order. */
export const MUSCLE_EX_MAX = 12;
const EX_ID_MAX = 80;

function sanitizeExIds(raw) {
  const out = [];
  (Array.isArray(raw) ? raw : []).forEach((v) => {
    const id = typeof v === 'string' ? v.trim() : '';
    if (id && id.length <= EX_ID_MAX && !out.includes(id) && out.length < MUSCLE_EX_MAX) out.push(id);
  });
  return out;
}

export function normalizeMuscleNode(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const name = clampName(raw.name);
  if (!id || !name) return null;
  const parentId = raw.parentId == null || raw.parentId === ''
    ? null
    : String(raw.parentId).trim();
  const order = Number.isFinite(Number(raw.order)) ? Number(raw.order) : 0;
  const node = { id, name, parentId, order };
  // p/s present (even empty) = muscles chosen by the user; absent = resolve from library/name.
  if (Array.isArray(raw.p) || Array.isArray(raw.s)) {
    node.p = sanitizeRegionIds(raw.p);
    node.s = sanitizeRegionIds(raw.s).filter((r) => !node.p.includes(r));
  }
  // ex present (even empty) = sample moves edited by the user; absent = never set (or dropped by an older build).
  if (isCustomMuscleId(id) && Array.isArray(raw.ex)) node.ex = sanitizeExIds(raw.ex);
  const at = stampMs(raw.at);
  if (at) node.at = at;
  return node;
}

function stampMs(raw) {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Edit stamps older than this are forgotten (deleted rows/cells can no longer come back after that). */
const TOMBSTONE_KEEP_MS = 180 * 86400000;

function normalizeStampMap(raw, keep = () => true) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.keys(raw).forEach((k) => {
    const at = stampMs(raw[k]);
    if (at && keep(k, at)) out[k] = at;
  });
  return out;
}

/** Flat cells map: `${nodeId}|${dateKey}` → kcal */
export function normalizeMuscleCells(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.keys(raw).forEach((key) => {
    const k = String(key || '');
    if (!k.includes('|')) return;
    const kcal = clampKcal(raw[k]);
    if (kcal != null) out[k] = kcal;
  });
  return out;
}

export function cellKey(nodeId, dateKey) {
  return `${nodeId}|${dateKey}`;
}

/** Trees returned by normalizeMuscleTree; they are never mutated, so re-normalizing is a no-op. */
const NORMALIZED = new WeakSet();

export function normalizeMuscleTree(raw) {
  if (raw && NORMALIZED.has(raw)) return raw;
  const out = normalizeMuscleTreeFresh(raw);
  NORMALIZED.add(out);
  return out;
}

function normalizeMuscleTreeFresh(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let nodes = (Array.isArray(src.nodes) ? src.nodes : [])
    .map(normalizeMuscleNode)
    .filter(Boolean);
  if (!nodes.length) {
    const legacy = Object.keys(src.cells || {}).some((k) => k.startsWith('m-'));
    nodes = legacy ? legacyMuscleNodes() : defaultMuscleNodes();
  }
  const regionNames = normalizeRegionNames(src.regionNames);
  const groupNames = normalizeGroupNames(src.groupNames);
  // Muscle rows show the user's name for the region, else the region table's (which may change between builds).
  nodes = nodes.map((n) => {
    const rid = regionOfLeaf(n.id);
    const fixed = !rid && BEGINNER_GROUPS.find((g) => g.id === n.id);
    const name = rid
      ? clampName(regionNames?.[rid]?.name || regionById(rid).name)
      : fixed ? clampName(groupNames?.[n.id]?.name || fixed.name) : n.name;
    return name && name !== n.name ? { ...n, name } : n;
  });
  const parentMap = normalizeParentMap(src.parentMap);
  const rootIds = new Set(nodes.filter((n) => !n.parentId).map((n) => n.id));
  nodes = nodes.map((n) => {
    if (!n.parentId || !regionOfLeaf(n.id)) return n;
    const parentId = fixedRowParent(parentMap, n.id, rootIds, n.parentId);
    return parentId !== n.parentId ? { ...n, parentId } : n;
  });

  const byId = new Map(nodes.map((n) => [n.id, n]));
  nodes = nodes.filter((n) => {
    if (!n.parentId) return true;
    const p = byId.get(n.parentId);
    return Boolean(p && !p.parentId);
  });

  const orderMap = normalizeOrderMap(src.orderMap);
  const roots = applyOrderMap(
    nodes
      .filter((n) => !n.parentId)
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'th')),
    orderMap?.[ROOT_KEY],
    (n) => isMuscleGroupId(n.id),
  );
  const childrenOf = (pid) => applyOrderMap(
    nodes
      .filter((n) => n.parentId === pid)
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'th')),
    orderMap?.[pid],
  );
  const ordered = [];
  roots.forEach((r, i) => {
    ordered.push({ ...r, order: i });
    childrenOf(r.id).forEach((c, j) => ordered.push({ ...c, order: j }));
  });

  const idSet = new Set(ordered.map((n) => n.id));
  const cells = normalizeMuscleCells(src.cells);
  Object.keys(cells).forEach((k) => {
    const nodeId = k.split('|')[0];
    if (!idSet.has(nodeId)) delete cells[k];
  });

  const cutoff = clockNowMs() - TOMBSTONE_KEEP_MS;
  const out = {
    nodes: ordered,
    cells,
    restScale: normalizeRestScale(src.restScale),
    restProfile: normalizeRestProfile(src.restProfile),
    updatedAt: String(src.updatedAt || '').trim(),
  };
  // Per-cell edit stamps (ms) let two devices merge cell by cell; a stamp without a value = cleared.
  const cellAt = normalizeStampMap(src.cellAt, (k, at) => k.includes('|') && (cells[k] != null || at > cutoff));
  const removed = normalizeStampMap(src.removed, (id, at) => !idSet.has(id) && at > cutoff);
  if (Object.keys(cellAt).length) out.cellAt = cellAt;
  if (Object.keys(removed).length) out.removed = removed;
  const aliases = normalizeAliases(src.aliases, idSet, cutoff);
  if (aliases) out.aliases = aliases;
  const moveLog = normalizeMoveLog(src.moveLog, cutoff);
  if (moveLog) out.moveLog = moveLog;
  const movePlan = normalizeMovePlan(src.movePlan, cutoff);
  if (movePlan) out.movePlan = movePlan;
  const cellNotes = normalizeCellNotes(src.cellNotes, cutoff);
  if (cellNotes) out.cellNotes = cellNotes;
  const sets = normalizeExSets(src.sets, cutoff);
  if (sets) out.sets = sets;
  if (regionNames) out.regionNames = regionNames;
  if (groupNames) out.groupNames = groupNames;
  const hidden = normalizeHidden(src.hidden);
  if (hidden) out.hidden = hidden;
  if (orderMap) out.orderMap = orderMap;
  if (parentMap) out.parentMap = parentMap;
  const suggest = normalizeSuggest(src.suggest);
  if (suggest) out.suggest = suggest;
  const targets = normalizeTargets(src.targets, cutoff);
  if (targets) out.targets = targets;
  return out;
}

/** { off, at } — the one suggestion preference that syncs. `at` is the per-field LWW stamp. */
function normalizeSuggest(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const at = stampMs(raw.at);
  if (!at) return null;
  return { off: raw.off === true, at };
}

/** Optional per-group volume targets. `n: null` is a cleared tombstone. */
export const TARGET_MAX = Object.freeze({ sets: 99, days: 7 });

function normalizeTargets(raw, cutoff) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  Object.keys(raw).sort().forEach((gid) => {
    if (!isMuscleGroupId(gid)) return;
    const at = stampMs(raw[gid]?.at);
    if (!at) return;
    const unit = raw[gid]?.unit === 'days' ? 'days' : 'sets';
    const r = Math.round(Number(raw[gid]?.n));
    const n = Number.isFinite(r) && r >= 1 ? Math.min(r, TARGET_MAX[unit]) : null;
    if (n == null && !(at > cutoff)) return;
    out[gid] = { n, unit, at };
  });
  return Object.keys(out).length ? out : null;
}

export function setMuscleSuggestOff(tree, off, nowMs = clockNowMs()) {
  const t = normalizeMuscleTree(tree);
  return normalizeMuscleTree({ ...t, suggest: { off: Boolean(off), at: nowMs }, updatedAt: nowIsoLocal() });
}

export function muscleSuggestOff(tree) {
  return normalizeMuscleTree(tree).suggest?.off === true;
}

export function setMuscleTarget(tree, gid, n, unit = 'sets', nowMs = clockNowMs()) {
  const t = normalizeMuscleTree(tree);
  if (!isMuscleGroupId(gid)) return t;
  const u = unit === 'days' ? 'days' : 'sets';
  const targets = { ...(t.targets || {}), [gid]: { n: n ?? null, unit: u, at: nowMs } };
  return normalizeMuscleTree({ ...t, targets, updatedAt: nowIsoLocal() });
}

/** Fixed muscle rows moved to another muscle group: { 'r-<regionId>': { parent, at } }. */
function normalizeParentMap(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  Object.keys(raw).sort().forEach((id) => {
    const parent = String(raw[id]?.parent || '').trim();
    const at = stampMs(raw[id]?.at);
    if (!regionOfLeaf(id) || !isMuscleGroupId(parent) || !at) return;
    out[id] = { parent, at };
  });
  return Object.keys(out).length ? out : null;
}

/**
 * Group a fixed muscle row sits in: the moved-to group (or `cur`) while it exists, else its
 * standard group; `cur` when neither is in `rootIds` (a tree not laid out yet).
 */
/** Fixed rows whose standard group changed: their old group stored on a node (without a parentMap move) is not the user's choice. */
const REFILED_FROM = { [regionLeafId('traps-upper')]: 'bg-back' };

function fixedRowParent(parentMap, id, rootIds, cur = null) {
  const want = parentMap?.[id]?.parent || (cur && cur === REFILED_FROM[id] ? null : cur);
  if (want && isMuscleGroupId(want) && rootIds.has(want)) return want;
  const std = groupOfRegion(regionOfLeaf(id))?.id;
  return std && rootIds.has(std) ? std : cur;
}

const ROOT_KEY = '_root';
const ORDER_IDS_MAX = 300;

function isFixedGroupId(id) {
  return BEGINNER_GROUPS.some((g) => g.id === id);
}

/** Fixed or user-added muscle group (not cardio). */
export function isMuscleGroupId(id) {
  return isFixedGroupId(id) || isCustomGroupId(id);
}

/** Row order set with ↑/↓: { parentId | '_root': { ids, at } }. */
function normalizeOrderMap(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  // Sorted keys: both merge directions must serialize the same (treeContentKey).
  Object.keys(raw).sort().forEach((pk) => {
    const at = stampMs(raw[pk]?.at);
    if (!pk || !at || !Array.isArray(raw[pk]?.ids)) return;
    const ids = [...new Set(raw[pk].ids.map((id) => String(id || '').trim()).filter(Boolean))].slice(0, ORDER_IDS_MAX);
    out[pk] = { ids, at };
  });
  return Object.keys(out).length ? out : null;
}

/**
 * Listed ids first (in list order), the rest after them in current order. With `classOf`, each
 * class keeps its own slots, so muscle groups and cardio groups never swap places.
 */
function applyOrderMap(list, entry, classOf = () => true) {
  if (!entry?.ids?.length || list.length < 2) return list;
  const rank = new Map(entry.ids.map((id, i) => [id, i]));
  const out = [...list];
  [true, false].forEach((cls) => {
    const slots = [];
    list.forEach((n, i) => { if (Boolean(classOf(n)) === cls) slots.push(i); });
    const members = slots.map((i) => list[i]);
    const listed = members.filter((n) => rank.has(n.id)).sort((a, b) => rank.get(a.id) - rank.get(b.id));
    const rest = members.filter((n) => !rank.has(n.id));
    [...listed, ...rest].forEach((n, j) => { out[slots[j]] = n; });
  });
  return out;
}

/** Fixed rows hidden from the table: { groupId | 'r-<regionId>': { on, at } }. */
function normalizeHidden(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  Object.keys(raw).sort().forEach((id) => {
    if (!isFixedGroupId(id) && !regionOfLeaf(id)) return;
    const at = stampMs(raw[id]?.at);
    if (!at) return;
    out[id] = { on: raw[id]?.on === true, at };
  });
  return Object.keys(out).length ? out : null;
}

const groupOfRegion = (rid) => BEGINNER_GROUPS.find((g) => g.regions.includes(rid)) || null;

/** Hidden fixed row, or any row inside a hidden fixed group (the group it sits in now). */
export function isRowHidden(tree, id) {
  const t = normalizeMuscleTree(tree);
  const on = (k) => t.hidden?.[k]?.on === true;
  if (isFixedGroupId(id)) return on(id);
  const rid = regionOfLeaf(id);
  const node = t.nodes.find((n) => n.id === id);
  const parentId = node ? node.parentId : rid ? groupOfRegion(rid)?.id : null;
  if (rid && on(id)) return true;
  return Boolean(parentId && isFixedGroupId(parentId) && on(parentId));
}

/** Hide / show a fixed group or fixed muscle row (cells and rest are kept). */
export function setRowHidden(tree, id, hidden, nowMs = clockNowMs()) {
  const t = normalizeMuscleTree(tree);
  if (!isFixedGroupId(id) && !regionOfLeaf(id)) return t;
  const next = { ...(t.hidden || {}), [id]: { on: Boolean(hidden), at: nowMs } };
  return normalizeMuscleTree({ ...t, hidden: next, updatedAt: nowIsoLocal() });
}

/** User names for the fixed groups: { groupId: { name, at } }; an empty name = the standard one. */
function normalizeGroupNames(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  Object.keys(raw).forEach((gid) => {
    if (!BEGINNER_GROUPS.some((g) => g.id === gid)) return;
    const at = stampMs(raw[gid]?.at);
    if (!at) return;
    out[gid] = { name: clampName(raw[gid]?.name || ''), at };
  });
  return Object.keys(out).length ? out : null;
}

/** Name shown for a fixed or user-added group. */
export function groupLabel(tree, gid) {
  const t = normalizeMuscleTree(tree);
  const fixed = BEGINNER_GROUPS.find((g) => g.id === gid);
  if (fixed) return t.groupNames?.[gid]?.name || fixed.name;
  return t.nodes.find((n) => n.id === gid)?.name || '';
}

/** Rename a fixed group; '' or the standard name resets it. */
export function setGroupName(tree, gid, name, nowMs = clockNowMs()) {
  const t = normalizeMuscleTree(tree);
  const fixed = BEGINNER_GROUPS.find((g) => g.id === gid);
  if (!fixed) return t;
  const clean = clampName(name || '');
  const groupNames = { ...(t.groupNames || {}), [gid]: { name: clean === fixed.name ? '' : clean, at: nowMs } };
  return normalizeMuscleTree({ ...t, groupNames, updatedAt: nowIsoLocal() });
}

/** User-added groups with their muscle rows, in table order. */
export function customMuscleGroups(tree) {
  const t = normalizeMuscleTree(tree);
  return t.nodes
    .filter((n) => !n.parentId && isCustomGroupId(n.id))
    .map((g) => ({ id: g.id, name: g.name, muscles: t.nodes.filter((n) => n.parentId === g.id && isCustomMuscleId(n.id)) }));
}

/**
 * Every row for the manage sheet in display order (muscle groups with their rows, then cardio
 * groups with their moves), hidden rows included. `ownHidden` = the row's own hide flag
 * (`hidden` is also true inside a hidden group). `movable`: roots reorder, children move (placeMuscleRow).
 * @returns {{ id, name, depth: 0|1, parentId: string|null, kind: 'group'|'muscle'|'cardioGroup'|'cardioMove',
 *   fixed: boolean, hidden: boolean, ownHidden: boolean, stdName: string, canAddChild: boolean, movable: boolean }[]}
 */
export function manageRows(tree) {
  const t = toMuscleLayout(tree).tree;
  const roots = t.nodes.filter((n) => !n.parentId);
  const kidsOf = (id) => t.nodes.filter((n) => n.parentId === id);
  const row = (n, kind, extra = {}) => ({
    id: n.id,
    name: n.name,
    depth: n.parentId ? 1 : 0,
    parentId: n.parentId || null,
    kind,
    fixed: false,
    hidden: isRowHidden(t, n.id),
    ownHidden: t.hidden?.[n.id]?.on === true,
    stdName: '',
    canAddChild: false,
    movable: true,
    ...extra,
  });
  const out = [];
  roots.filter((r) => isMuscleGroupId(r.id)).forEach((r) => {
    const std = BEGINNER_GROUPS.find((g) => g.id === r.id);
    out.push(row(r, 'group', { name: std ? groupLabel(t, r.id) : r.name, fixed: Boolean(std), stdName: std?.name || '', canAddChild: true }));
    kidsOf(r.id).forEach((c) => {
      const rid = regionOfLeaf(c.id);
      out.push(row(c, 'muscle', rid ? { name: regionLabel(t, rid), fixed: true, stdName: regionById(rid).name } : {}));
    });
  });
  roots.filter((r) => !isMuscleGroupId(r.id)).forEach((r) => {
    const kids = kidsOf(r.id);
    out.push(row(r, 'cardioGroup', { canAddChild: kids.length > 0 || !cellsOf(t.cells, r.id).length }));
    kids.forEach((c) => out.push(row(c, 'cardioMove')));
  });
  return out;
}

export function addCustomGroup(tree, name) {
  const t = normalizeMuscleTree(tree);
  const label = clampName(name);
  if (!label) return { tree: t, node: null };
  const roots = t.nodes.filter((n) => !n.parentId);
  if (roots.some((n) => n.name === label)) return { tree: t, node: null, dup: true };
  const node = { id: newId('ug'), name: label, parentId: null, order: roots.length };
  return { tree: normalizeMuscleTree({ ...t, nodes: [...t.nodes, node], updatedAt: nowIsoLocal() }), node };
}

export function addCustomMuscle(tree, groupId, name, ex = null) {
  const t = normalizeMuscleTree(tree);
  const label = clampName(name);
  if (!label || !isMuscleGroupId(groupId) || !t.nodes.some((n) => n.id === groupId && !n.parentId)) return { tree: t, node: null };
  const siblings = t.nodes.filter((n) => n.parentId === groupId);
  if (siblings.some((n) => n.name === label)) return { tree: t, node: null, dup: true };
  const node = { id: newId('um'), name: label, parentId: groupId, order: siblings.length };
  const picks = sanitizeExIds(ex);
  if (picks.length) node.ex = picks;
  return { tree: normalizeMuscleTree({ ...t, nodes: [...t.nodes, node], updatedAt: nowIsoLocal() }), node };
}

/** Replace the sample moves of a user-added muscle row. Same list → same tree, changed: false. */
export function setMuscleNodeEx(tree, nodeId, ids) {
  const t = normalizeMuscleTree(tree);
  const cur = t.nodes.find((n) => n.id === nodeId);
  if (!cur || !isCustomMuscleId(nodeId)) return { tree: t, changed: false };
  const ex = sanitizeExIds(ids);
  if ((cur.ex || []).join(',') === ex.join(',')) return { tree: t, changed: false };
  const nodes = t.nodes.map((n) => (n.id === nodeId ? { ...n, ex } : n));
  return { tree: normalizeMuscleTree({ ...t, nodes, updatedAt: nowIsoLocal() }), changed: true };
}

/** User names for muscle rows: { regionId: { name, at } }; an empty name = back to the standard one. */
function normalizeRegionNames(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  Object.keys(raw).forEach((rid) => {
    if (!regionById(rid)) return;
    const at = stampMs(raw[rid]?.at);
    if (!at) return;
    out[rid] = { name: clampName(raw[rid]?.name || ''), at };
  });
  return Object.keys(out).length ? out : null;
}

/** Name shown for a muscle row (user's name, else standard). */
export function regionLabel(tree, rid) {
  const t = normalizeMuscleTree(tree);
  if (isCustomMuscleId(rid)) return t.nodes.find((n) => n.id === rid)?.name || '';
  return t.regionNames?.[rid]?.name || regionById(rid)?.name || '';
}

/** Rename a muscle row; '' or the standard name resets it. */
export function setRegionName(tree, rid, name, nowMs = clockNowMs()) {
  const t = normalizeMuscleTree(tree);
  if (!regionById(rid)) return t;
  const clean = clampName(name || '');
  const value = clean === regionById(rid).name ? '' : clean;
  const regionNames = { ...(t.regionNames || {}), [rid]: { name: value, at: nowMs } };
  return normalizeMuscleTree({ ...t, regionNames, updatedAt: nowIsoLocal() });
}

const MOVE_LOG_MAX = 30;
export const MOVE_PLAN_MAX = 30;

/**
 * Move names per date (guide only, not counted): { 'YYYY-MM-DD': { names, at } }.
 * An entry with no names is a cleared date, kept until its stamp is old.
 */
function normalizeMoveLog(raw, cutoff) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  Object.keys(raw).forEach((dk) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dk)) return;
    const at = stampMs(raw[dk]?.at);
    if (!at) return;
    const names = [...new Set((Array.isArray(raw[dk]?.names) ? raw[dk].names : []).map(clampName).filter(Boolean))]
      .slice(0, MOVE_LOG_MAX);
    if (!names.length && !(at > cutoff)) return;
    out[dk] = { names, at };
  });
  return Object.keys(out).length ? out : null;
}

/**
 * Today's-plan library exercise ids per date: { 'YYYY-MM-DD': { ids, at } }.
 * Empty ids kept until stamp ages out (same idea as moveLog).
 */
function normalizeMovePlan(raw, cutoff) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  Object.keys(raw).forEach((dk) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dk)) return;
    const at = stampMs(raw[dk]?.at);
    if (!at) return;
    const ids = [...new Set(
      (Array.isArray(raw[dk]?.ids) ? raw[dk].ids : [])
        .map((id) => String(id || '').trim())
        .filter(Boolean),
    )].slice(0, MOVE_PLAN_MAX);
    if (!ids.length && !(at > cutoff)) return;
    out[dk] = { ids, at };
  });
  return Object.keys(out).length ? out : null;
}

export function moveLogNames(tree, dateKey) {
  return normalizeMuscleTree(tree).moveLog?.[dateKey]?.names || [];
}

/** Set a date's move names (empty list clears it). */
export function setMoveLogNames(tree, dateKey, names, nowMs = clockNowMs()) {
  const t = normalizeMuscleTree(tree);
  const moveLog = { ...(t.moveLog || {}), [dateKey]: { names, at: nowMs } };
  return normalizeMuscleTree({ ...t, moveLog, updatedAt: nowIsoLocal() });
}

export function movePlanIds(tree, dateKey) {
  return normalizeMuscleTree(tree).movePlan?.[dateKey]?.ids || [];
}

/** Replace a date's plan ids (empty list clears it). */
export function setMovePlanIds(tree, dateKey, ids, nowMs = clockNowMs()) {
  const t = normalizeMuscleTree(tree);
  const clean = [...new Set(
    (Array.isArray(ids) ? ids : []).map((id) => String(id || '').trim()).filter(Boolean),
  )].slice(0, MOVE_PLAN_MAX);
  const movePlan = { ...(t.movePlan || {}), [dateKey]: { ids: clean, at: nowMs } };
  return normalizeMuscleTree({ ...t, movePlan, updatedAt: nowIsoLocal() });
}

/**
 * Add one library exercise id to today's plan.
 * @returns {{ tree, added: boolean, full: boolean, already: boolean }}
 */
export function addMovePlanId(tree, dateKey, exerciseId, nowMs = clockNowMs()) {
  const id = String(exerciseId || '').trim();
  const t = normalizeMuscleTree(tree);
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return { tree: t, added: false, full: false, already: false };
  }
  const cur = [...(t.movePlan?.[dateKey]?.ids || [])];
  if (cur.includes(id)) return { tree: t, added: false, full: false, already: true };
  if (cur.length >= MOVE_PLAN_MAX) return { tree: t, added: false, full: true, already: false };
  cur.push(id);
  return {
    tree: setMovePlanIds(t, dateKey, cur, nowMs),
    added: true,
    full: false,
    already: false,
  };
}

export const CELL_NOTE_MAX = 500;

/**
 * Free-text note per muscle row and day (sets, reps, how it felt): { 'rowId|YYYY-MM-DD': { text, at } }.
 * An entry with empty text is a cleared note, kept until its stamp is old.
 */
function normalizeCellNotes(raw, cutoff) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  Object.keys(raw).forEach((k) => {
    if (!/^[^|]+\|\d{4}-\d{2}-\d{2}$/.test(k)) return;
    const at = stampMs(raw[k]?.at);
    if (!at) return;
    const text = String(raw[k]?.text || '').replace(/\r\n?/g, '\n').trim().slice(0, CELL_NOTE_MAX);
    if (!text && !(at > cutoff)) return;
    out[k] = { text, at };
  });
  return Object.keys(out).length ? out : null;
}

export function getCellNote(tree, rowId, dateKey) {
  return normalizeMuscleTree(tree).cellNotes?.[cellKey(rowId, dateKey)]?.text || '';
}

/** Set a row/day note (empty text clears it). */
export function setCellNote(tree, rowId, dateKey, text, nowMs = clockNowMs()) {
  const t = normalizeMuscleTree(tree);
  const cellNotes = { ...(t.cellNotes || {}), [cellKey(rowId, dateKey)]: { text: String(text || ''), at: nowMs } };
  return normalizeMuscleTree({ ...t, cellNotes, updatedAt: nowIsoLocal() });
}

/** Structured sets/reps/kg per row|date (or m:<label>|date). Cap 120 chars so 12 typical sets fit. */
export const SETS_MAX_SETS = 12;
export const SETS_MAX_LEN = 120;
export const SETS_MAX_KEYS = 800;
export const SETS_REPS_MAX = 999;
export const SETS_KG_MAX = 999;

/** Library-move sets key prefix: m:<labelKey(name)>. */
export function moveSetsRowKey(name) {
  return `m:${labelKey(name)}`;
}

export function setsKey(rowKey, dateKey) {
  return cellKey(rowKey, dateKey);
}

function clampReps(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v) || v < 0) return 0;
  return Math.min(SETS_REPS_MAX, v);
}

function clampKg(n) {
  if (n == null || n === '') return null;
  const v = Math.round(Number(n) * 2) / 2;
  if (!Number.isFinite(v) || v < 0) return null;
  return Math.min(SETS_KG_MAX, v);
}

function clampSec(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v) || v <= 0) return null;
  return Math.min(SETS_REPS_MAX, v);
}

function clampCount(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v) || v < 1) return 1;
  return Math.min(SETS_MAX_SETS, v);
}

/** Parse compact encoding: sets `/`-joined, `[count*]reps[xkg]` · `10x` bodyweight · `45s` time. */
export function parseSetSpec(raw) {
  const s = String(raw || '').trim();
  if (!s) return [];
  const out = [];
  for (const part of s.split('/')) {
    const p = part.trim();
    if (!p) continue;
    let m = p.match(/^(\d+)\*(\d+)s$/i);
    if (m) {
      const sec = clampSec(m[2]);
      if (!sec) continue;
      out.push({ count: clampCount(m[1]), reps: 0, kg: null, sec, bw: false });
      continue;
    }
    m = p.match(/^(\d+)s$/i);
    if (m) {
      const sec = clampSec(m[1]);
      if (!sec) continue;
      out.push({ count: 1, reps: 0, kg: null, sec, bw: false });
      continue;
    }
    m = p.match(/^(\d+)\*(\d+)x(\d+(?:\.\d+)?)?$/i);
    if (m) {
      const reps = clampReps(m[2]);
      const bw = m[3] == null || m[3] === '' || Number(m[3]) === 0;
      out.push({ count: clampCount(m[1]), reps, kg: bw ? null : clampKg(m[3]), sec: null, bw });
      continue;
    }
    m = p.match(/^(\d+)x(\d+(?:\.\d+)?)?$/i);
    if (!m) continue;
    const reps = clampReps(m[1]);
    const bw = m[2] == null || m[2] === '' || Number(m[2]) === 0;
    out.push({ count: 1, reps, kg: bw ? null : clampKg(m[2]), sec: null, bw });
  }
  return out.slice(0, SETS_MAX_SETS);
}

function isBodyweightKg(kg, bw) {
  if (bw) return true;
  if (kg == null || kg === '') return true;
  const n = Number(kg);
  return Number.isFinite(n) && n === 0;
}

/** Most single sets a stored value can hold (12 groups × count 12). */
const SETS_MAX_EXPANDED = SETS_MAX_SETS * SETS_MAX_SETS;

/**
 * Expand count* groups into one editor row per set (count always 1).
 * Storage stays compact via encodeSetSpec; the draft must be 1 row = 1 set.
 * Older values can total more than SETS_MAX_SETS sets — keep every one.
 */
export function expandSetList(list) {
  const out = [];
  for (const s of Array.isArray(list) ? list : []) {
    if (!s || typeof s !== 'object') continue;
    const c = clampCount(s.count || 1);
    const bw = isBodyweightKg(s.kg, s.bw);
    const row = {
      count: 1,
      reps: clampReps(s.reps),
      kg: bw ? null : clampKg(s.kg),
      sec: s.sec != null ? clampSec(s.sec) : null,
      bw,
    };
    for (let i = 0; i < c && out.length < SETS_MAX_EXPANDED; i++) out.push({ ...row });
  }
  return out;
}

function encodeOneSet(s) {
  if (s.sec != null && s.sec > 0) {
    const body = `${Math.round(s.sec)}s`;
    return s.count > 1 ? `${s.count}*${body}` : body;
  }
  const reps = clampReps(s.reps);
  const bw = isBodyweightKg(s.kg, s.bw);
  const kg = bw ? '' : String(clampKg(s.kg) ?? '');
  const body = `${reps}x${kg}`;
  return s.count > 1 ? `${s.count}*${body}` : body;
}

/**
 * Compact consecutive identical sets into count* form, then join with `/`.
 * Merge before capping groups so an expanded (1 row = 1 set) list keeps all sets.
 */
export function encodeSetSpec(list) {
  const raw = (Array.isArray(list) ? list : []).slice(0, SETS_MAX_EXPANDED).map((s) => {
    const bw = isBodyweightKg(s.kg, s.bw);
    return {
      count: clampCount(s.count || 1),
      reps: clampReps(s.reps),
      kg: bw ? null : clampKg(s.kg),
      sec: s.sec != null ? clampSec(s.sec) : null,
      bw,
    };
  });
  const merged = [];
  raw.forEach((s) => {
    const prev = merged[merged.length - 1];
    const same = prev
      && prev.reps === s.reps
      && prev.kg === s.kg
      && prev.sec === s.sec
      && prev.bw === s.bw
      && (prev.count + s.count) <= SETS_MAX_SETS;
    if (same) prev.count += s.count;
    else merged.push({ ...s });
  });
  // Drop whole trailing sets when over the length cap (never mid-token slice).
  const parts = merged.slice(0, SETS_MAX_SETS).map(encodeOneSet);
  while (parts.length > 1 && parts.join('/').length > SETS_MAX_LEN) parts.pop();
  const out = parts.join('/');
  return out.length > SETS_MAX_LEN ? '' : out;
}

/** Human summary: `3*10x50` → `3×10 @50กก.` · `10x` → `10` (bodyweight). */
export function formatSetSummary(raw) {
  const parts = parseSetSpec(raw).map((s) => {
    if (s.sec != null && s.sec > 0) {
      const body = `${s.sec}วิ`;
      return s.count > 1 ? `${s.count}×${body}` : body;
    }
    const head = s.count > 1 ? `${s.count}×${s.reps}` : `${s.reps}`;
    if (isBodyweightKg(s.kg, s.bw)) return head;
    return `${head} @${s.kg}กก.`;
  });
  return parts.join(' · ');
}

/** Live totals for the editor footer. */
export function summarizeSetsList(list) {
  let sets = 0;
  let reps = 0;
  let kg = 0;
  (Array.isArray(list) ? list : []).forEach((s) => {
    const c = clampCount(s.count || 1);
    sets += c;
    if (s.sec != null && s.sec > 0) return;
    const r = clampReps(s.reps);
    reps += c * r;
    const w = s.bw || s.kg == null ? 0 : (clampKg(s.kg) || 0);
    kg += c * r * w;
  });
  return { sets, reps, kg };
}

/** Most recent non-empty sets string for a row key (any date). */
export function lastSetSpec(tree, rowKey) {
  const t = normalizeMuscleTree(tree);
  const prefix = `${rowKey}|`;
  let best = null;
  Object.entries(t.sets || {}).forEach(([k, e]) => {
    if (!k.startsWith(prefix) || !e?.v) return;
    if (!best || e.at > best.at || (e.at === best.at && k > best.k)) best = { k, at: e.at, v: e.v };
  });
  return best?.v || '';
}

export function getExSets(tree, rowKey, dateKey) {
  return normalizeMuscleTree(tree).sets?.[setsKey(rowKey, dateKey)]?.v || '';
}

/** Set structured sets for a row/day (empty v clears / tombstones). */
export function setExSets(tree, rowKey, dateKey, v, nowMs = clockNowMs()) {
  const t = normalizeMuscleTree(tree);
  const encoded = encodeSetSpec(parseSetSpec(v));
  const sets = { ...(t.sets || {}), [setsKey(rowKey, dateKey)]: { v: encoded, at: nowMs } };
  return normalizeMuscleTree({ ...t, sets, updatedAt: nowIsoLocal() });
}

/** Prefer newer stamp; on equal stamp non-empty wins. */
function preferSetsEntry(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  if (b.at > a.at) return b;
  if (a.at > b.at) return a;
  if (a.v && !b.v) return a;
  if (b.v && !a.v) return b;
  return b;
}

/**
 * Structured sets map: { 'rowKey|YYYY-MM-DD': { v, at } }. Empty v = tombstone.
 * Caps: v ≤ 120, ≤ 12 sets, ≤ 800 keys (drop oldest tombstones, then oldest dates).
 */
function normalizeExSets(raw, cutoff) {
  if (!raw || typeof raw !== 'object') return null;
  const entries = [];
  Object.keys(raw).forEach((k) => {
    if (!/^[^|]+\|\d{4}-\d{2}-\d{2}$/.test(k)) return;
    const at = stampMs(raw[k]?.at);
    if (!at) return;
    const v = encodeSetSpec(parseSetSpec(raw[k]?.v));
    if (!v && !(at > cutoff)) return;
    entries.push({ k, v, at, date: k.slice(k.lastIndexOf('|') + 1) });
  });
  if (entries.length > SETS_MAX_KEYS) {
    const tombs = entries.filter((e) => !e.v).sort((a, b) => a.at - b.at || a.date.localeCompare(b.date));
    const live = entries.filter((e) => e.v).sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at);
    const drop = entries.length - SETS_MAX_KEYS;
    const dropped = new Set();
    for (let i = 0; i < tombs.length && dropped.size < drop; i++) dropped.add(tombs[i].k);
    for (let i = 0; i < live.length && dropped.size < drop; i++) dropped.add(live[i].k);
    for (let i = entries.length - 1; i >= 0; i--) {
      if (dropped.has(entries[i].k)) entries.splice(i, 1);
    }
  }
  if (!entries.length) return null;
  const out = {};
  entries.sort((a, b) => a.k.localeCompare(b.k)).forEach((e) => {
    out[e.k] = { v: e.v, at: e.at };
  });
  return out;
}

function normalizeAliases(raw, idSet, cutoff) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  Object.keys(raw).forEach((k) => {
    const label = labelKey(k);
    const id = String(raw[k]?.id || '');
    const at = stampMs(raw[k]?.at);
    if (!label || !idSet.has(id) || !(at > cutoff)) return;
    if (!out[label] || out[label].at < at) out[label] = { id, at };
  });
  return Object.keys(out).length ? out : null;
}

const nodeSig = (n) => `${n.name}|${n.parentId || ''}|${n.p ? n.p.join(',') : '-'}|${n.s ? n.s.join(',') : '-'}|${n.ex ? n.ex.join(',') : '-'}`;

/**
 * Siblings (kept in both versions) placed before a node. Deleting or moving a neighbour
 * renumbers `order` without changing this, so only rows the user actually moved get stamped.
 */
function siblingsBefore(tree, node, keep) {
  return tree.nodes
    .filter((n) => n.parentId === node.parentId && n.order < node.order && keep.has(n.id))
    .map((n) => n.id)
    .sort()
    .join(',');
}

/**
 * Old day-cell label → leaf id, for leaves whose label changed (rename, move, group rename),
 * so day rows written with the old label can be matched to the leaf later (even from sync).
 */
export function recordMuscleLabelAliases(prevRaw, nextRaw, nowMs = clockNowMs()) {
  const prev = normalizeMuscleTree(prevRaw);
  const next = normalizeMuscleTree(nextRaw);
  if (prev === next) return next;
  const nextIdx = muscleLeafIndex(next);
  const aliases = { ...(next.aliases || {}) };
  let changed = false;
  muscleLeafIndex(prev).leaves.forEach((l) => {
    const now = nextIdx.byId.get(l.id);
    if (!now || now.label === l.label || nextIdx.byLabel.has(l.label)) return;
    if (aliases[l.label]?.id === l.id) return;
    aliases[l.label] = { id: l.id, at: nowMs };
    changed = true;
  });
  return changed ? normalizeMuscleTree({ ...next, aliases }) : next;
}

/**
 * Stamp what changed between two versions of the tree (nodes, cells, removed rows) so
 * mergeMuscleTreeField can keep edits from both devices. Call once per local save.
 * New fixed rows nobody has used yet are left out (dropIdleLazyRows).
 */
export function stampMuscleTreeChanges(prevRaw, nextRaw, nowMs = clockNowMs()) {
  const prev = normalizeMuscleTree(prevRaw);
  const next = dropIdleLazyRows(prevRaw, recordMuscleLabelAliases(prevRaw, nextRaw, nowMs));
  if (prev === next) return next;
  let changed = next !== normalizeMuscleTree(nextRaw);
  const prevById = new Map(prev.nodes.map((n) => [n.id, n]));
  const nextIds = new Set(next.nodes.map((n) => n.id));
  const inBoth = new Set(prev.nodes.filter((n) => nextIds.has(n.id)).map((n) => n.id));
  const removed = { ...(next.removed || {}) };
  const nodes = next.nodes.map((n0) => {
    const p = prevById.get(n0.id);
    // Strip guard: sample moves are cleared by writing [], never by dropping the key.
    const n = p?.ex && !n0.ex ? { ...n0, ex: p.ex } : n0;
    if (n !== n0) changed = true;
    const same = p && nodeSig(p) === nodeSig(n)
      && siblingsBefore(prev, p, inBoth) === siblingsBefore(next, n, inBoth);
    if (same) return n.at || !p.at ? n : { ...n, at: p.at };
    changed = true;
    delete removed[n.id];
    return { ...n, at: nowMs };
  });
  prev.nodes.forEach((n) => {
    if (nextIds.has(n.id)) return;
    removed[n.id] = nowMs;
    changed = true;
  });
  const cellAt = { ...(prev.cellAt || {}), ...(next.cellAt || {}) };
  new Set([...Object.keys(prev.cells), ...Object.keys(next.cells)]).forEach((k) => {
    if (prev.cells[k] === next.cells[k]) return;
    cellAt[k] = nowMs;
    changed = true;
  });
  const targets = { ...(next.targets || {}) };
  Object.entries(next.targets || {}).forEach(([gid, e]) => {
    const p = prev.targets?.[gid];
    if (!p || !e) return;
    if (p.at === e.at && (p.n !== e.n || p.unit !== e.unit)) {
      targets[gid] = { ...e, at: nowMs };
      changed = true;
    }
  });
  // Strip guard: a missing key means a stale module dropped it — keep the previous entry.
  Object.entries(prev.targets || {}).forEach(([gid, e]) => {
    if (targets[gid]) return;
    targets[gid] = e;
    changed = true;
  });
  if (!changed) return next;
  return normalizeMuscleTree({ ...next, nodes, cellAt, removed, targets });
}

/** Rest scale: index = days since last trained (last slot = that many days or more). */
export const REST_SCALE_DAYS = 8;
export const REST_LABEL_MAX = 16;
/** Past the last slot the badge drifts to gray over this many more days. */
export const REST_FADE_DAYS = 7;
export const REST_TONES = ['red', 'orange', 'amber', 'yellow', 'lime', 'green', 'teal', 'sky', 'violet', 'slate'];

export function defaultRestScale() {
  return [
    { label: 'เพิ่งเล่น', tone: 'red' },
    { label: 'ยังล้า', tone: 'orange' },
    { label: 'กำลังฟื้น', tone: 'amber' },
    { label: 'เริ่มพร้อม', tone: 'yellow' },
    { label: 'พร้อม', tone: 'lime' },
    { label: 'พร้อมมาก', tone: 'green' },
    { label: 'พร้อมเต็มที่', tone: 'teal' },
    { label: 'ห่างนาน', tone: 'sky' },
  ];
}

export function normalizeRestScale(raw) {
  const defs = defaultRestScale();
  const src = Array.isArray(raw) ? raw : [];
  return defs.map((def, i) => {
    const s = src[i] && typeof src[i] === 'object' ? src[i] : {};
    const label = String(s.label ?? '').trim().slice(0, REST_LABEL_MAX) || def.label;
    const tone = REST_TONES.includes(s.tone) ? s.tone : def.tone;
    return { label, tone };
  });
}

export function setRestScale(tree, scale) {
  const t = normalizeMuscleTree(tree);
  return normalizeMuscleTree({ ...t, restScale: normalizeRestScale(scale), updatedAt: nowIsoLocal() });
}

export function setRestProfile(tree, profile) {
  const t = normalizeMuscleTree(tree);
  return normalizeMuscleTree({ ...t, restProfile: normalizeRestProfile(profile), updatedAt: nowIsoLocal() });
}

/** muscles = { p, s } to pin, or null to go back to library/name matching. */
export function setNodeMuscles(tree, nodeId, muscles) {
  const t = normalizeMuscleTree(tree);
  if (!t.nodes.some((n) => n.id === nodeId)) return t;
  const nodes = t.nodes.map((n) => {
    if (n.id !== nodeId) return n;
    const { p: _p, s: _s, ...rest } = n;
    return muscles ? { ...rest, p: muscles.p || [], s: muscles.s || [] } : rest;
  });
  return normalizeMuscleTree({ ...t, nodes, updatedAt: nowIsoLocal() });
}

const cellsOf = (cells, id) => Object.keys(cells).filter((k) => k.startsWith(`${id}|`));

/** Fixed rows added after trees were already saved: shown right away, stored only once used. */
const LAZY_ROW_IDS = new Set([regionLeafId('delt-scap')]);

function lazyRowUsed(t, id) {
  const pre = `${id}|`;
  const keyed = (m) => Object.keys(m || {}).some((k) => k.startsWith(pre));
  return keyed(t.cells) || keyed(t.cellAt) || keyed(t.cellNotes) || keyed(t.sets)
    || Boolean(t.hidden?.[id] || t.parentMap?.[id])
    || Object.values(t.orderMap || {}).some((e) => e.ids.includes(id));
}

/**
 * `nextRaw` without lazy fixed rows that `prevRaw` never stored and nothing uses yet, so a new
 * build's extra row is never written into a saved tree on its own.
 */
function dropIdleLazyRows(prevRaw, nextRaw) {
  const next = normalizeMuscleTree(nextRaw);
  const prevIds = new Set(normalizeMuscleTree(prevRaw).nodes.map((n) => n.id));
  const idle = new Set(next.nodes
    .filter((n) => LAZY_ROW_IDS.has(n.id) && !prevIds.has(n.id) && !lazyRowUsed(next, n.id))
    .map((n) => n.id));
  if (!idle.size) return next;
  return normalizeMuscleTree({ ...next, nodes: next.nodes.filter((n) => !idle.has(n.id)) });
}

/**
 * Fold the tree into the fixed muscle rows: each strength move's marks become marks on its
 * main muscles (1) and secondary muscles (2, unless already main that day), and its name is
 * kept in that date's move log. Cardio groups and moves stay as they are (stray cardio moves
 * go under a cardio group). Ids are fixed, so two devices converting apart end up the same.
 * @returns {{ tree: object, touchDates: string[], changed: boolean, folded: number }}
 */
export function toMuscleLayout(tree, nowMs = clockNowMs()) {
  const t = normalizeMuscleTree(tree);
  const byId = new Map(t.nodes.map((n) => [n.id, n]));
  const customIds = new Set(t.nodes.filter((n) => !n.parentId && isCustomGroupId(n.id)).map((n) => n.id));
  const groupIds = new Set([...BEGINNER_GROUPS.map((g) => g.id), ...customIds]);
  const want = layoutNodes((rid) => {
    const id = regionLeafId(rid);
    return fixedRowParent(t.parentMap, id, groupIds, byId.get(id)?.parentId || null);
  });
  const wantIds = new Set(want.map((n) => n.id));
  const cells = { ...t.cells };
  const touch = new Set();
  const logged = new Map();
  const hasKids = (id) => t.nodes.some((c) => c.parentId === id);

  const cardioRoots = t.nodes.filter((n) => !n.parentId && !wantIds.has(n.id) && !customIds.has(n.id) && isCardioName(n.name));
  const cardioRootIds = new Set(cardioRoots.map((r) => r.id));
  const customNodes = t.nodes
    .filter((n) => customIds.has(n.id) || (customIds.has(n.parentId) && isCustomMuscleId(n.id)))
    .map((n) => ({ ...n }));
  const groupById = new Map(BEGINNER_GROUPS.map((g) => [g.id, g]));
  const fixedKids = t.nodes
    .filter((n) => isCustomMuscleId(n.id) && groupById.has(n.parentId))
    .map((n) => ({ ...n, order: groupById.get(n.parentId).regions.length + n.order / 1000 }));
  const fixedKidIds = new Set(fixedKids.map((n) => n.id));
  const extraNodes = cardioRoots.map((r) => ({ ...r }));
  let home = cardioRoots.find((r) => hasKids(r.id) || !cellsOf(t.cells, r.id).length) || null;

  const markRegion = (rid, dk, v) => {
    const key = cellKey(regionLeafId(rid), dk);
    const cur = cells[key];
    if (cur > 0 && (cur !== MARK_SECONDARY || v === MARK_SECONDARY)) return;
    cells[key] = v;
    touch.add(dk);
  };

  let folded = 0;
  const fold = (id, m, label) => {
    const keys = cellsOf(t.cells, id).filter((k) => t.cells[k] > 0);
    if (!keys.length) return;
    folded += 1;
    keys.forEach((k) => {
      const dk = k.split('|')[1];
      m.p.forEach((rid) => markRegion(rid, dk, MARK_MAIN));
      m.s.forEach((rid) => markRegion(rid, dk, MARK_SECONDARY));
      if (!logged.has(dk)) logged.set(dk, []);
      logged.get(dk).push(label);
      touch.add(dk);
    });
  };
  t.nodes.forEach((n) => {
    if (fixedKidIds.has(n.id)) return;
    const group = groupById.get(n.id);
    if (group && !t.nodes.some((c) => c.parentId === n.id && !fixedKidIds.has(c.id))) {
      // A fixed group that was itself logged as a move: read it like a "ไม่ระบุท่า" row of that group.
      const r = resolveTreeMove({ ...n, name: UNSPECIFIED_MOVE }, n.name);
      fold(n.id, r.p.length ? r : { p: [...group.regions], s: [] }, n.name);
      cellsOf(t.cells, n.id).forEach((k) => { delete cells[k]; });
      return;
    }
    if (wantIds.has(n.id) || cardioRootIds.has(n.id) || customIds.has(n.id)) return;
    if (customIds.has(n.parentId) && isCustomMuscleId(n.id)) return;
    const parent = n.parentId ? byId.get(n.parentId) : null;
    if (n.parentId && cardioRootIds.has(n.parentId)) {
      extraNodes.push({ ...n });
      return;
    }
    if (!n.parentId && hasKids(n.id)) return;
    if (isCardioMove(n.name, parent?.name || '')) {
      if (!home) {
        home = { id: CARDIO_SEED.id, name: CARDIO_SEED.name, parentId: null, order: 0 };
        extraNodes.unshift(home);
      }
      extraNodes.push({ ...n, parentId: home.id, order: 1000 + n.order });
      return;
    }
    fold(n.id, resolveTreeMove(n, parent?.name || ''), n.name === UNSPECIFIED_MOVE && parent ? parent.name : n.name);
  });
  // A folded cardio-root move (childless root holding its own kcal) keeps its place.
  if (home && !extraNodes.includes(home) && !cardioRootIds.has(home.id)) extraNodes.unshift(home);

  const nodes = [
    ...want.map((w) => {
      const n = byId.get(w.id);
      return n?.at ? { ...w, at: n.at } : w;
    }),
    ...fixedKids,
    ...customNodes.map((n) => (n.parentId ? n : { ...n, order: BEGINNER_GROUPS.length + n.order / 1000 })),
    ...extraNodes.map((n) => (n.parentId ? n : { ...n, order: BEGINNER_GROUPS.length + 0.5 + n.order / 1000 })),
  ];
  const moveLog = { ...(t.moveLog || {}) };
  logged.forEach((names, dk) => {
    moveLog[dk] = { names: [...(moveLog[dk]?.names || []), ...names], at: nowMs };
  });
  const next = normalizeMuscleTree({ ...t, nodes, cells, moveLog });
  const shape = (x) => JSON.stringify(x.nodes.map(({ at: _at, ...n }) => n));
  const stored = dropIdleLazyRows(t, next);
  const changed = folded > 0 || shape(stored) !== shape(t) || JSON.stringify(next.cells) !== JSON.stringify(t.cells);
  if (!changed) return { tree: stored === next ? t : next, touchDates: [], changed: false, folded: 0 };
  Object.keys(t.cells).forEach((k) => {
    if (next.cells[k] == null) touch.add(k.split('|')[1]);
  });
  // Day rows still carry the old labels of moved rows until the converted tree is saved.
  const aliased = recordMuscleLabelAliases(t, next, nowMs);
  return {
    tree: normalizeMuscleTree({ ...aliased, updatedAt: nowIsoLocal() }),
    touchDates: [...touch].sort(),
    changed: true,
    folded,
  };
}

export function nextRestTone(tone) {
  const i = REST_TONES.indexOf(tone);
  return REST_TONES[(i + 1) % REST_TONES.length];
}

export function restDayLabel(i) {
  if (i === 0) return 'วันนี้';
  return i >= REST_SCALE_DAYS - 1 ? `${i}+ วัน` : `${i} วัน`;
}

/** Step for a rest count; past the last slot `fade` (0–1) blends its color toward gray. */
export function restStep(scale, days) {
  if (days == null) return null;
  const s = normalizeRestScale(scale);
  const last = REST_SCALE_DAYS - 1;
  const i = Math.min(Math.max(Math.floor(days), 0), last);
  if (i < last) return { ...s[i], fade: 0 };
  const tone = s[last].tone === 'slate' ? s[last - 1].tone : s[last].tone;
  const fade = Math.min(1, Math.max(0, (days - last) / REST_FADE_DAYS));
  return { ...s[last], tone, fade };
}

function fadeToneOf(s) {
  const last = REST_SCALE_DAYS - 1;
  return s[last].tone === 'slate' ? s[last - 1].tone : s[last].tone;
}

export function renderRestLegendHtml(scale) {
  const s = normalizeRestScale(scale);
  const chips = s
    .map((st, i) => i === REST_SCALE_DAYS - 1
      ? `<span class="mrl-chip rest-tone-${esc(fadeToneOf(s))} is-fade" title="ค่อยๆ จางเป็นเทาภายใน ${REST_SCALE_DAYS - 1 + REST_FADE_DAYS} วัน"><b>${i}+</b> ${esc(st.label)} → เทา</span>`
      : `<span class="mrl-chip rest-tone-${esc(st.tone)}"><b>${i === REST_SCALE_DAYS - 1 ? `${i}+` : i}</b> ${esc(st.label)}</span>`)
    .join('');
  return `<span class="mrl-title">พัก (วัน)</span>${chips}`;
}

export function renderRestScaleEditorHtml(scale) {
  const s = normalizeRestScale(scale);
  return s
    .map((st, i) => `<div class="rest-edit-row">
      <span class="rest-edit-day">${esc(restDayLabel(i))}</span>
      <input class="rest-edit-label" type="text" maxlength="${REST_LABEL_MAX}" value="${esc(st.label)}"
        data-rest-idx="${i}" aria-label="ชื่อระดับ ${esc(restDayLabel(i))}">
      <button type="button" class="rest-edit-tone rest-tone-${esc(i === REST_SCALE_DAYS - 1 ? fadeToneOf(s) : st.tone)}${i === REST_SCALE_DAYS - 1 ? ' is-fade' : ''}" data-rest-tone="${i}"
        title="แตะเพื่อเปลี่ยนสี" aria-label="เปลี่ยนสี ${esc(restDayLabel(i))}">${i === REST_SCALE_DAYS - 1 ? `${i}+` : i}</button>
    </div>`)
    .join('');
}

export function mergeMuscleTreeField(local, remote) {
  const lt = normalizeMuscleTree(local?.muscleTree);
  const rt = normalizeMuscleTree(remote?.muscleTree);
  const lAt = Date.parse(String(local?.muscleTreeAt || lt.updatedAt || '').trim()) || 0;
  const rAt = Date.parse(String(remote?.muscleTreeAt || rt.updatedAt || '').trim()) || 0;
  const lScore = lt.nodes.length + Object.keys(lt.cells).length;
  const rScore = rt.nodes.length + Object.keys(rt.cells).length;
  const rNewer = rAt > lAt || (rAt === lAt && rScore > lScore);
  const [a, b] = rNewer ? [rt, lt] : [lt, rt];
  const at = rNewer
    ? (remote?.muscleTreeAt || rt.updatedAt || local?.muscleTreeAt || '')
    : (local?.muscleTreeAt || lt.updatedAt || remote?.muscleTreeAt || '');
  return { muscleTree: mergeMuscleTrees(a, b, rNewer ? rAt : lAt), muscleTreeAt: at };
}

function treeContentKey(tree) {
  const t = normalizeMuscleTree(tree);
  return JSON.stringify([
    t.nodes.map(({ at: _at, ...n }) => n),
    t.cells,
    t.restScale,
    t.restProfile,
    t.moveLog || null,
    t.movePlan || null,
    t.cellNotes || null,
    t.sets || null,
    t.regionNames || null,
    t.groupNames || null,
    t.hidden || null,
    t.orderMap || null,
    t.parentMap || null,
    t.suggest || null,
    t.targets || null,
  ]);
}

/** True when merging the local tree into the remote one changes it (so it must be pushed). */
export function muscleTreeNeedsPush(localCalorie, remoteCalorie) {
  if (!localCalorie?.muscleTree) return false;
  const merged = mergeMuscleTreeField(localCalorie, remoteCalorie || {}).muscleTree;
  return treeContentKey(merged) !== treeContentKey(remoteCalorie?.muscleTree);
}

const hasStamps = (t) => Boolean(t.cellAt || t.removed || t.aliases || t.moveLog || t.movePlan || t.cellNotes || t.sets || t.regionNames || t.groupNames || t.hidden || t.orderMap || t.parentMap || t.suggest || t.targets || t.nodes.some((n) => n.at));

/**
 * A tree from a build before stamps (it strips them) that was saved last: every row and cell
 * in it, and every row/cell it no longer has, counts as edited when it was saved.
 */
function stampWholeTree(a, b, atMs) {
  const aIds = new Set(a.nodes.map((n) => n.id));
  const removed = {};
  b.nodes.forEach((n) => { if (!aIds.has(n.id)) removed[n.id] = atMs; });
  const cellAt = {};
  [...Object.keys(a.cells), ...Object.keys(b.cells), ...Object.keys(b.cellAt || {})].forEach((k) => { cellAt[k] = atMs; });
  return { ...a, nodes: a.nodes.map((n) => ({ ...n, at: atMs })), cellAt, removed };
}

/**
 * Row by row and cell by cell, the newer stamp wins; unstamped items follow `a` (the tree
 * saved last), so data from builds before stamps merges exactly as before.
 * aAtMs = when `a` was saved; used when `a` comes from a build that drops stamps.
 */
export function mergeMuscleTrees(aRaw, bRaw, aAtMs = 0) {
  let a = normalizeMuscleTree(aRaw);
  const b = normalizeMuscleTree(bRaw);
  if (a === b || (!hasStamps(a) && !hasStamps(b))) return a;
  if (!hasStamps(a) && aAtMs > 0) a = stampWholeTree(a, b, aAtMs);
  const aRemoved = a.removed || {};
  const bRemoved = b.removed || {};
  const aById = new Map(a.nodes.map((n) => [n.id, n]));
  const bById = new Map(b.nodes.map((n) => [n.id, n]));
  const aCellAt = a.cellAt || {};
  const bCellAt = b.cellAt || {};
  const cells = {};
  const cellAt = {};
  const liveAt = new Map();
  new Set([...Object.keys(a.cells), ...Object.keys(b.cells), ...Object.keys(aCellAt), ...Object.keys(bCellAt)]).forEach((k) => {
    const aStamp = aCellAt[k] || 0;
    const bStamp = bCellAt[k] || 0;
    const val = bStamp > aStamp ? b.cells[k] : a.cells[k];
    if (val != null) cells[k] = val;
    if (aStamp || bStamp) cellAt[k] = Math.max(aStamp, bStamp);
    const id = k.split('|')[0];
    if (val != null && cellAt[k] > (liveAt.get(id) || 0)) liveAt.set(id, cellAt[k]);
  });
  const nodes = [];
  const kept = new Set();
  const revived = [];
  new Set([...aById.keys(), ...bById.keys(), ...Object.keys(aRemoved), ...Object.keys(bRemoved)]).forEach((id) => {
    const an = aById.get(id);
    const bn = bById.get(id);
    const aStamp = an ? an.at || 0 : aRemoved[id] || 0;
    const bStamp = bn ? bn.at || 0 : bRemoved[id] || 0;
    let win = bStamp > aStamp ? bn : an;
    // A row removed on one device but marked later on the other stays, so the next layout pass folds that mark.
    if (!win && (an || bn) && (liveAt.get(id) || 0) > Math.max(aStamp, bStamp)) {
      win = an || bn;
      revived.push([win, an ? aById : bById]);
    }
    if (!win) return;
    // Sample moves survive a row saved by a build that drops the key (clearing writes []).
    const lost = win === an ? bn : an;
    if (lost?.ex && !win.ex) win = { ...win, ex: lost.ex };
    nodes.push(win);
    kept.add(id);
  });
  revived.forEach(([n, from]) => {
    const parent = n.parentId && !kept.has(n.parentId) ? from.get(n.parentId) : null;
    if (!parent) return;
    nodes.push(parent);
    kept.add(parent.id);
  });
  const removed = { ...aRemoved };
  Object.keys(bRemoved).forEach((id) => { removed[id] = Math.max(removed[id] || 0, bRemoved[id]); });
  const aliases = { ...(b.aliases || {}) };
  Object.entries(a.aliases || {}).forEach(([k, v]) => { if (!aliases[k] || aliases[k].at <= v.at) aliases[k] = v; });
  const moveLog = { ...(b.moveLog || {}) };
  Object.entries(a.moveLog || {}).forEach(([k, v]) => { if (!moveLog[k] || moveLog[k].at <= v.at) moveLog[k] = v; });
  const movePlan = { ...(b.movePlan || {}) };
  Object.entries(a.movePlan || {}).forEach(([k, v]) => { if (!movePlan[k] || movePlan[k].at <= v.at) movePlan[k] = v; });
  const cellNotes = { ...(b.cellNotes || {}) };
  Object.entries(a.cellNotes || {}).forEach(([k, v]) => { if (!cellNotes[k] || cellNotes[k].at <= v.at) cellNotes[k] = v; });
  const sets = { ...(b.sets || {}) };
  Object.entries(a.sets || {}).forEach(([k, v]) => {
    sets[k] = preferSetsEntry(sets[k], v);
  });
  const regionNames = { ...(b.regionNames || {}) };
  Object.entries(a.regionNames || {}).forEach(([k, v]) => { if (!regionNames[k] || regionNames[k].at <= v.at) regionNames[k] = v; });
  const groupNames = { ...(b.groupNames || {}) };
  Object.entries(a.groupNames || {}).forEach(([k, v]) => { if (!groupNames[k] || groupNames[k].at <= v.at) groupNames[k] = v; });
  const hidden = { ...(b.hidden || {}) };
  Object.entries(a.hidden || {}).forEach(([k, v]) => { if (!hidden[k] || hidden[k].at <= v.at) hidden[k] = v; });
  const orderMap = { ...(b.orderMap || {}) };
  Object.entries(a.orderMap || {}).forEach(([k, v]) => { if (!orderMap[k] || orderMap[k].at <= v.at) orderMap[k] = v; });
  const parentMap = { ...(b.parentMap || {}) };
  Object.entries(a.parentMap || {}).forEach(([k, v]) => { if (!parentMap[k] || parentMap[k].at <= v.at) parentMap[k] = v; });
  const suggest = !b.suggest || (a.suggest && a.suggest.at >= b.suggest.at) ? a.suggest : b.suggest;
  const targets = { ...(b.targets || {}) };
  Object.entries(a.targets || {}).forEach(([k, v]) => { if (!targets[k] || targets[k].at <= v.at) targets[k] = v; });
  return normalizeMuscleTree({ ...a, nodes, cells, cellAt, removed, aliases, moveLog, movePlan, cellNotes, sets, regionNames, groupNames, hidden, orderMap, parentMap, suggest, targets });
}

export function isLeafNode(node, nodes) {
  if (!node) return false;
  if (node.parentId) return true;
  return !(nodes || []).some((n) => n.parentId === node.id);
}

export function flattenMuscleRows(tree) {
  const t = normalizeMuscleTree(tree);
  const roots = t.nodes.filter((n) => !n.parentId);
  const rows = [];
  roots.forEach((root) => {
    const kids = t.nodes.filter((n) => n.parentId === root.id);
    // An emptied muscle group stays a group; only cardio roots can be moves themselves.
    rows.push({ ...root, depth: 0, leaf: kids.length === 0 && !isMuscleGroupId(root.id), childIds: kids.map((k) => k.id) });
    kids.forEach((c) => {
      rows.push({ ...c, depth: 1, leaf: true, childIds: [] });
    });
  });
  return rows;
}

/** Newest → oldest date keys for columns. */
export function muscleDateKeys({ count = MUSCLE_DATE_COLS, today = muscleToDateKey() } = {}) {
  const out = [];
  const base = new Date(`${today}T12:00:00`);
  if (Number.isNaN(base.getTime())) return [muscleToDateKey()];
  for (let i = 0; i < count; i += 1) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    out.push(muscleToDateKey(d));
  }
  return out;
}

/** Oldest date with any stored cell ('' when the table is empty). */
export function oldestMuscleDate(tree) {
  let oldest = '';
  Object.keys(normalizeMuscleTree(tree).cells).forEach((k) => {
    const dk = k.split('|')[1] || '';
    if (dk && (!oldest || dk < oldest)) oldest = dk;
  });
  return oldest;
}

export function getMuscleCell(tree, nodeId, dateKey) {
  const cells = normalizeMuscleTree(tree).cells;
  return cells[cellKey(nodeId, dateKey)] ?? null;
}

export function leafLabelPath(tree, nodeId) {
  const t = normalizeMuscleTree(tree);
  const node = t.nodes.find((n) => n.id === nodeId);
  if (!node) return '';
  if (!node.parentId) return node.name;
  const parent = t.nodes.find((n) => n.id === node.parentId);
  return parent ? `${parent.name} · ${node.name}` : node.name;
}

/**
 * Cardio rows log real kcal burned (feeds the calorie balance).
 * Every other row is a strength mark: counts sessions, burns 0 kcal.
 */
export const CARDIO_NAME_RE = new RegExp([
  'คาดิโอ|คาร์ดิโอ|cardio|วิ่ง|เดิน|ปั่น|จักรยาน|ว่ายน้ำ|กระโดดเชือก|พายเรือ|เครื่องพาย|เอลลิป|ขึ้นบันได|สเต็ปเปอร์',
  'treadmill|elliptical|cross[\\s-]*trainer|rowing|rower|ergometer|\\berg\\b|\\bbike\\b|bicycle|cycling|\\bspin(ning)?\\b',
  'swim|jump[\\s-]*rope|skipping|stair|stepper|\\bjog|\\brun(ning)?\\b|\\bwalk(ing)?\\b|\\bhiit\\b|aerobic|zumba',
].join('|'), 'i');

/**
 * Names build 324 already treated as cardio. Moves saved before 325 under a strength group
 * (e.g. "Treadmill" logged as 1 = a mark) must keep meaning the same thing.
 */
const LEGACY_CARDIO_NAME_RE = /คาดิโอ|คาร์ดิโอ|cardio|วิ่ง|เดิน|ปั่น|จักรยาน|ว่ายน้ำ|กระโดดเชือก/i;

/** Words that make an otherwise cardio-sounding name a lift (walking lunge, farmer walk…). */
const STRENGTH_WORD_RE = /\b(lunges?|carry|farmers?|curls?|press|squats?|raises?|crunch(es)?)\b|ลันจ์/i;

/** Cardio by name, except library strength moves that merely contain เดิน/ปั่น (เดินถือดัมเบล…). */
export function isCardioName(name) {
  return CARDIO_NAME_RE.test(name) && !STRENGTH_WORD_RE.test(name) && !libraryExerciseByName(name);
}

/**
 * Cardio for a leaf name under an optional parent name (a cardio parent makes every child cardio).
 * Outside a cardio group only the pre-325 names count, so older strength rows keep their meaning.
 */
export function isCardioMove(name, parentName = '') {
  if (parentName && isCardioName(parentName)) return true;
  return LEGACY_CARDIO_NAME_RE.test(name) && !libraryExerciseByName(name);
}

export function isCardioNode(tree, nodeId) {
  const t = normalizeMuscleTree(tree);
  const node = t.nodes.find((n) => n.id === nodeId);
  if (!node || isCustomMuscleId(node.id) || isCustomGroupId(node.id)) return false;
  const parent = node.parentId ? t.nodes.find((n) => n.id === node.parentId) : null;
  return isCardioMove(node.name, parent?.name);
}

/** Labels that belong to the current tree (used to rebuild day.exercises). */
export function muscleTreeLabels(tree) {
  return new Set(muscleLeafIndex(tree).byLabel.keys());
}

/**
 * Leaf exercise slots for one date: [{ burn, label, cardio, value }].
 * Strength marks burn 0 kcal; only cardio cells carry burn.
 */
export function muscleSlotsForDate(tree, dateKey) {
  const t = normalizeMuscleTree(tree);
  const out = [];
  muscleLeafIndex(t).leaves.forEach((leaf) => {
    const value = t.cells[cellKey(leaf.id, dateKey)];
    if (!(value > 0)) return;
    out.push({ burn: leaf.cardio ? value : 0, label: leaf.label, cardio: leaf.cardio, value, id: leaf.id });
  });
  return out;
}

const LEAF_INDEX = new WeakMap();

/**
 * Loggable leaves in table order, built once per normalized tree.
 * byLabel: day-cell label (40 chars) → leaves using it (a bare name maps only when unique).
 */
export function muscleLeafIndex(tree) {
  const t = normalizeMuscleTree(tree);
  const hit = LEAF_INDEX.get(t);
  if (hit) return hit;
  const byId = new Map(t.nodes.map((n) => [n.id, n]));
  const leaves = [];
  flattenMuscleRows(t).forEach((r) => {
    if (!r.leaf) return;
    const parent = r.parentId ? byId.get(r.parentId) : null;
    leaves.push({
      id: r.id,
      name: r.name,
      parentId: r.parentId || null,
      parentName: parent?.name || '',
      label: labelKey(parent ? `${parent.name} · ${r.name}` : r.name),
      cardio: !isCustomMuscleId(r.id) && !isCustomGroupId(r.id) && isCardioMove(r.name, parent?.name),
    });
  });
  const byLabel = new Map();
  const add = (key, leaf) => {
    if (!byLabel.has(key)) byLabel.set(key, []);
    if (!byLabel.get(key).includes(leaf)) byLabel.get(key).push(leaf);
  };
  leaves.forEach((leaf) => add(leaf.label, leaf));
  const bare = new Map();
  leaves.forEach((leaf) => {
    const k = labelKey(leaf.name);
    bare.set(k, [...(bare.get(k) || []), leaf]);
  });
  bare.forEach((list, k) => { if (!byLabel.has(k)) list.forEach((leaf) => add(k, leaf)); });
  const out = { leaves, byLabel, byId: new Map(leaves.map((l) => [l.id, l])) };
  LEAF_INDEX.set(t, out);
  return out;
}

/** The leaf a day-cell label stands for on a date: one with a mark that day beats one without. */
export function leafForLabel(tree, label, dateKey, skip = null) {
  const t = normalizeMuscleTree(tree);
  const list = (muscleLeafIndex(t).byLabel.get(labelKey(label)) || [])
    .filter((l) => !skip?.has(l.id));
  if (!list.length) return null;
  return (dateKey && list.find((l) => t.cells[cellKey(l.id, dateKey)] > 0)) || list[0];
}

/** Pure tree update — does not touch day rows. */
export function setMuscleCellInTree(tree, nodeId, dateKey, kcalRaw) {
  const t = normalizeMuscleTree(tree);
  const node = t.nodes.find((n) => n.id === nodeId);
  if (!node || !isLeafNode(node, t.nodes)) {
    return { tree: t, changed: false, dateKey };
  }
  const key = cellKey(nodeId, dateKey);
  const kcal = clampKcal(kcalRaw);
  const prev = t.cells[key] ?? null;
  if (prev === kcal) return { tree: t, changed: false, dateKey };

  const cells = { ...t.cells };
  if (kcal == null) delete cells[key];
  else cells[key] = kcal;

  return {
    tree: { ...t, cells, updatedAt: nowIsoLocal() },
    changed: true,
    dateKey,
  };
}

export function addMuscleCategory(tree, name) {
  const label = clampName(name);
  if (!label) return { tree: normalizeMuscleTree(tree), node: null };
  const t = normalizeMuscleTree(tree);
  const roots = t.nodes.filter((n) => !n.parentId);
  const node = {
    id: newId('cat'),
    name: label,
    parentId: null,
    order: roots.length,
  };
  const next = {
    ...t,
    nodes: [...t.nodes, node],
    updatedAt: nowIsoLocal(),
  };
  return { tree: normalizeMuscleTree(next), node };
}

export function addMuscleChild(tree, parentId, name) {
  const label = clampName(name);
  const t = normalizeMuscleTree(tree);
  const parent = t.nodes.find((n) => n.id === parentId && !n.parentId);
  if (!parent || !label) return { tree: t, node: null };
  const siblings = t.nodes.filter((n) => n.parentId === parent.id);
  if (siblings.some((n) => n.name === label)) return { tree: t, node: null, dup: true };
  const node = {
    id: newId('leaf'),
    name: label,
    parentId: parent.id,
    order: siblings.length,
  };
  // Preserve parent cells on the new child (older builds logged kcal on the root).
  const now = clockNowMs();
  const cells = { ...t.cells };
  const cellAt = { ...(t.cellAt || {}) };
  const cellNotes = { ...(t.cellNotes || {}) };
  const sets = { ...(t.sets || {}) };
  Object.keys(t.cells).forEach((k) => {
    if (!k.startsWith(`${parent.id}|`)) return;
    const date = k.slice(parent.id.length + 1);
    const nk = `${node.id}|${date}`;
    cells[nk] = cells[k];
    delete cells[k];
    cellAt[nk] = now;
    delete cellAt[k];
    if (cellNotes[k]) {
      cellNotes[nk] = { ...cellNotes[k], at: now };
      delete cellNotes[k];
    }
    if (sets[k]) {
      sets[nk] = { ...sets[k], at: now };
      delete sets[k];
    }
  });
  // Rewrite orphan parent sets (no matching cell) onto the new child.
  Object.keys(t.sets || {}).forEach((k) => {
    if (!k.startsWith(`${parent.id}|`)) return;
    const date = k.slice(parent.id.length + 1);
    const nk = `${node.id}|${date}`;
    if (sets[nk]) return;
    sets[nk] = { ...sets[k], at: now };
    delete sets[k];
  });
  const next = {
    ...t,
    nodes: [...t.nodes, node],
    cells,
    cellAt: Object.keys(cellAt).length ? cellAt : null,
    cellNotes: Object.keys(cellNotes).length ? cellNotes : null,
    sets: Object.keys(sets).length ? sets : null,
    updatedAt: nowIsoLocal(),
  };
  return { tree: normalizeMuscleTree(next), node };
}

const nodeIsCardio = (byId, n) => isCardioMove(n.name, n.parentId ? byId.get(n.parentId)?.name : '');

export function renameMuscleNode(tree, nodeId, name) {
  const label = clampName(name);
  const t = normalizeMuscleTree(tree);
  if (!label) return { tree: t, changed: false };
  const cur = t.nodes.find((n) => n.id === nodeId);
  if (!cur) return { tree: t, changed: false };
  const siblings = t.nodes.filter((n) => n.parentId === cur.parentId && n.id !== nodeId);
  if (siblings.some((n) => n.name === label)) return { tree: t, changed: false, dup: true };
  const nodes = t.nodes.map((n) => (n.id === nodeId ? { ...n, name: label } : n));
  return {
    tree: normalizeMuscleTree({ ...t, nodes, updatedAt: nowIsoLocal() }),
    changed: true,
  };
}

/** Move a leaf under another group (cells stay keyed by id, so its history moves along). */
export function canReparentMuscleNode(tree, nodeId, parentId) {
  const t = normalizeMuscleTree(tree);
  const node = t.nodes.find((n) => n.id === nodeId && n.parentId);
  const parent = t.nodes.find((n) => n.id === parentId && !n.parentId);
  if (!node || !parent || node.parentId === parentId) return false;
  // A childless root with its own marks is itself a move and can't take children.
  if (!t.nodes.some((n) => n.parentId === parentId) && Object.keys(t.cells).some((k) => k.startsWith(`${parentId}|`))) {
    return false;
  }
  // Muscle rows (fixed or user-added) go between muscle groups only.
  const muscle = Boolean(regionOfLeaf(nodeId)) || isCustomMuscleId(nodeId);
  if (muscle || isMuscleGroupId(parentId)) return muscle && isMuscleGroupId(parentId);
  // Cardio cells hold kcal and strength cells hold marks, so a move can't cross between them.
  const from = t.nodes.find((n) => n.id === node.parentId);
  return isCardioMove(node.name, from?.name) === isCardioMove(node.name, parent.name);
}

/** Move a leaf to the end of another group. */
export function reparentMuscleNode(tree, nodeId, parentId, nowMs = clockNowMs()) {
  const t = normalizeMuscleTree(tree);
  if (!canReparentMuscleNode(t, nodeId, parentId)) return { tree: t, changed: false };
  return placeMuscleRow(t, nodeId, parentId, null, nowMs);
}

/**
 * Put a row right before `beforeId` (null = at the end): a root among roots of its own kind
 * (`parentId` null; muscle groups vs cardio groups), or a child into `parentId` (same group or
 * one canReparentMuscleNode allows). Order is saved in orderMap for every parent touched, a fixed
 * muscle row's group in parentMap.
 * @returns {{ tree: object, changed: boolean }}
 */
export function placeMuscleRow(tree, nodeId, parentId, beforeId = null, nowMs = clockNowMs()) {
  const t = normalizeMuscleTree(tree);
  const none = { tree: t, changed: false };
  const node = t.nodes.find((n) => n.id === nodeId);
  if (!node || beforeId === nodeId) return none;
  const pid = parentId || null;
  if (!pid) {
    if (node.parentId) return none;
    const roots = t.nodes.filter((n) => !n.parentId);
    const kind = (n) => isMuscleGroupId(n.id);
    const before = beforeId == null ? null : roots.find((n) => n.id === beforeId);
    if (beforeId != null && (!before || kind(before) !== kind(node))) return none;
    const peers = roots.filter((n) => kind(n) === kind(node) && n.id !== nodeId);
    peers.splice(before ? peers.indexOf(before) : peers.length, 0, node);
    const ids = [];
    let k = 0;
    roots.forEach((n) => { ids.push(kind(n) === kind(node) ? peers[k++].id : n.id); });
    if (ids.every((id, i) => id === roots[i].id)) return none;
    const pos = new Map(ids.map((id, i) => [id, i]));
    const nodes = t.nodes.map((n) => (pos.has(n.id) ? { ...n, order: pos.get(n.id) } : n));
    const orderMap = { ...(t.orderMap || {}), [ROOT_KEY]: { ids, at: nowMs } };
    return { tree: normalizeMuscleTree({ ...t, nodes, orderMap, updatedAt: nowIsoLocal() }), changed: true };
  }
  if (!node.parentId || !t.nodes.some((n) => n.id === pid && !n.parentId)) return none;
  const from = node.parentId;
  if (from !== pid && !canReparentMuscleNode(t, nodeId, pid)) return none;
  const kids = t.nodes.filter((n) => n.parentId === pid && n.id !== nodeId);
  const before = beforeId == null ? null : kids.find((n) => n.id === beforeId);
  if (beforeId != null && !before) return none;
  kids.splice(before ? kids.indexOf(before) : kids.length, 0, node);
  const ids = kids.map((n) => n.id);
  const oldIds = t.nodes.filter((n) => n.parentId === from && n.id !== nodeId).map((n) => n.id);
  if (from === pid && ids.every((id, i) => id === t.nodes.filter((n) => n.parentId === pid)[i]?.id)) return none;
  const pos = new Map([...oldIds.map((id, i) => [id, i]), ...ids.map((id, i) => [id, i])]);
  const nodes = t.nodes.map((n) => {
    if (n.id === nodeId) return { ...n, parentId: pid, order: pos.get(n.id), at: nowMs };
    return pos.has(n.id) ? { ...n, order: pos.get(n.id) } : n;
  });
  const orderMap = { ...(t.orderMap || {}), [pid]: { ids, at: nowMs } };
  if (from !== pid) orderMap[from] = { ids: oldIds, at: nowMs };
  let parentMap = t.parentMap;
  if (regionOfLeaf(nodeId) && from !== pid) parentMap = { ...(parentMap || {}), [nodeId]: { parent: pid, at: nowMs } };
  return { tree: normalizeMuscleTree({ ...t, nodes, orderMap, parentMap, updatedAt: nowIsoLocal() }), changed: true };
}

/**
 * Delete a row (a group takes its rows along). Fixed muscle rows and their cells are never
 * deleted: ones moved into a deleted group go back to their standard group.
 */
export function removeMuscleNode(tree, nodeId, nowMs = clockNowMs()) {
  const t = normalizeMuscleTree(tree);
  const target = t.nodes.find((n) => n.id === nodeId);
  if (!target) return { tree: t, changed: false, touchDates: [] };
  const dropIds = new Set([nodeId]);
  const homing = [];
  t.nodes.forEach((n) => {
    if (n.parentId !== nodeId) return;
    if (regionOfLeaf(n.id) && isCustomGroupId(nodeId)) homing.push(n.id);
    else dropIds.add(n.id);
  });
  const touchDates = new Set();
  Object.keys(t.cells).forEach((k) => {
    const [id, date] = k.split('|');
    if (dropIds.has(id) || homing.includes(id)) touchDates.add(date);
  });
  const nodes = t.nodes
    .filter((n) => !dropIds.has(n.id))
    .map((n) => (homing.includes(n.id) ? { ...n, parentId: groupOfRegion(regionOfLeaf(n.id)).id, order: 1000 + n.order } : n));
  const cells = { ...t.cells };
  Object.keys(cells).forEach((k) => {
    const id = k.split('|')[0];
    if (dropIds.has(id)) delete cells[k];
  });
  const sets = { ...(t.sets || {}) };
  Object.keys(sets).forEach((k) => {
    const id = k.split('|')[0];
    if (dropIds.has(id)) delete sets[k];
  });
  let parentMap = t.parentMap;
  if (homing.length) {
    parentMap = { ...(parentMap || {}) };
    homing.forEach((id) => { parentMap[id] = { parent: groupOfRegion(regionOfLeaf(id)).id, at: nowMs }; });
  }
  const next = normalizeMuscleTree({
    ...t,
    nodes: nodes.length ? nodes : defaultMuscleNodes(),
    cells: nodes.length ? cells : {},
    sets: nodes.length ? sets : {},
    parentMap,
    updatedAt: nowIsoLocal(),
  });
  return { tree: next, changed: true, touchDates: [...touchDates] };
}

/**
 * Move any row among its siblings (−1 = up, +1 = down); a root only passes roots of its own
 * kind (muscle groups vs cardio groups). Saved in orderMap (fixed rows are rebuilt by
 * toMuscleLayout) and in node.order for builds that don't know orderMap.
 */
export function moveMuscleNode(tree, nodeId, direction, nowMs = clockNowMs()) {
  const dir = direction < 0 ? -1 : 1;
  const t = normalizeMuscleTree(tree);
  const node = t.nodes.find((n) => n.id === nodeId);
  if (!node) return { tree: t, changed: false };
  const parentKey = node.parentId || null;
  const siblings = t.nodes.filter((n) => (n.parentId || null) === parentKey);
  const kind = (n) => parentKey || isMuscleGroupId(n.id);
  const peers = siblings.filter((n) => kind(n) === kind(node));
  const idx = peers.findIndex((n) => n.id === nodeId);
  const swap = peers[idx + dir];
  if (idx < 0 || !swap) return { tree: t, changed: false };
  const ids = siblings.map((n) => n.id);
  const i = ids.indexOf(nodeId);
  const j = ids.indexOf(swap.id);
  [ids[i], ids[j]] = [ids[j], ids[i]];
  const pos = new Map(ids.map((id, k) => [id, k]));
  const nodes = t.nodes.map((n) => (pos.has(n.id) ? { ...n, order: pos.get(n.id) } : n));
  const orderMap = { ...(t.orderMap || {}), [parentKey || ROOT_KEY]: { ids, at: nowMs } };
  return {
    tree: normalizeMuscleTree({ ...t, nodes, orderMap, updatedAt: nowIsoLocal() }),
    changed: true,
  };
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Compact date header: D/M */
export function formatMuscleColDate(dateKey) {
  const m = String(dateKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey || '';
  return `${Number(m[3])}/${Number(m[2])}`;
}

export function weekdayShortTh(dateKey) {
  const d = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'][d.getDay()] || '';
}

/**
 * Session count = number of days with kcal > 0 for that leaf (all stored cells).
 * Parent = sum of children’s session counts.
 */
export function countMuscleSessions(tree, nodeId) {
  const t = normalizeMuscleTree(tree);
  const node = t.nodes.find((n) => n.id === nodeId);
  if (!node) return 0;
  const kids = t.nodes.filter((n) => n.parentId === nodeId);
  if (kids.length) {
    return kids.reduce((sum, k) => sum + countMuscleSessions(t, k.id), 0);
  }
  let n = 0;
  Object.keys(t.cells).forEach((k) => {
    if (!k.startsWith(`${nodeId}|`)) return;
    if (t.cells[k] > 0) n += 1;
  });
  return n;
}

/** Latest date (≤ today) with a mark for the leaf, or for any child of a group. */
export function lastTrainedDate(tree, nodeId, todayKey = muscleToDateKey()) {
  const t = normalizeMuscleTree(tree);
  const kids = t.nodes.filter((n) => n.parentId === nodeId);
  const ids = kids.length ? kids.map((k) => k.id) : [nodeId];
  let last = '';
  Object.keys(t.cells).forEach((k) => {
    const [id, dk] = k.split('|');
    if (!ids.includes(id) || !(t.cells[k] > 0) || !dk || dk > todayKey) return;
    if (dk > last) last = dk;
  });
  return last;
}

/** Whole days between two YYYY-MM-DD keys (local calendar). */
export function daysBetweenKeys(fromKey, toKey) {
  const a = new Date(`${fromKey}T12:00:00`);
  const b = new Date(`${toKey}T12:00:00`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.round((b - a) / 86400000);
}

/**
 * Muscle-part rows logged before moves had exercises: the lift each most likely stood for.
 * Keyed by parent+name or name, spaces removed. Shown with "?" until the user confirms.
 */
const LEGACY_MOVE_MUSCLES = {
  อกบน: [['chest-upper'], ['delt-front', 'triceps', 'chest-lower']],
  อกกลาง: [['chest-lower'], ['chest-upper', 'delt-front', 'triceps']],
  อกล่าง: [['chest-lower'], ['triceps', 'delt-front']],
  ฟลาย: [['chest-lower'], ['chest-upper', 'delt-front']],
  ไหล่หลัก: [['delt-front'], ['delt-side', 'triceps', 'chest-upper', 'traps-upper']],
  ไหล่ข้าง: [['delt-side'], ['delt-front', 'traps-upper']],
  ไหล่หน้า: [['delt-front'], ['chest-upper', 'delt-side', 'serratus']],
  หน้าแขน: [['biceps'], ['forearms']],
  หลังแขน: [['triceps'], []],
  ปีกกว้าง: [['lats'], ['mid-back', 'delt-rear', 'biceps', 'forearms']],
  ปีกกลาง: [['lats'], ['biceps', 'mid-back', 'delt-rear', 'forearms']],
  ปีกแคบ: [['lats'], ['biceps', 'mid-back', 'forearms']],
  หลังล่างแคบ: [['lats', 'mid-back'], ['biceps', 'delt-rear', 'forearms']],
  หลังล่างกว้าง: [['mid-back', 'lats'], ['delt-rear', 'biceps']],
  หลังกลางแคบ: [['mid-back', 'lats'], ['biceps', 'delt-rear']],
  หลังกลางกว้าง: [['mid-back'], ['delt-rear', 'lats', 'biceps', 'traps-upper']],
  หลังshrugs: [['traps-upper'], ['forearms']],
  หน้าขา: [['quads'], []],
  หลังขา: [['hamstrings'], ['calves']],
  ขารวม: [['quads', 'glutes'], ['adductors']],
  น่องขา: [['calves'], []],
  ข้างขา: [['glute-med'], ['glutes']],
  ท้องกลาง: [['abs'], ['obliques']],
  ท้องข้าง: [['obliques'], ['abs']],
};

const legacyKeyOf = (x) => String(x || '').replace(/\s+/g, '').toLowerCase();

function legacyKey(name, parentName, table) {
  const both = legacyKeyOf(parentName + name);
  if (table[both]) return both;
  const own = legacyKeyOf(name);
  return table[own] ? own : '';
}

function legacyMoveMuscles(name, parentName) {
  const hit = LEGACY_MOVE_MUSCLES[legacyKey(name, parentName, LEGACY_MOVE_MUSCLES)];
  return hit ? { p: [...hit[0]], s: [...hit[1]], source: 'legacy' } : null;
}

/** Library/explicit muscles, then the legacy row map, then a guess from the name. */
export function resolveTreeMove(node, parentName = '') {
  const m = resolveMoveMuscles(node, parentName);
  if (m.source === 'set' || m.source === 'library') return m;
  return legacyMoveMuscles(node?.name, parentName) || m;
}

/**
 * Strength moves (leaves, cardio excluded) with resolved muscles and days since last trained.
 * @returns {{ id, name, parentId, parentName, p: string[], s: string[], source, days: number|null, last: string }[]}
 */
export function muscleMoveStates(tree, todayKey = muscleToDateKey()) {
  const t = normalizeMuscleTree(tree);
  const byId = new Map(t.nodes.map((n) => [n.id, n]));
  const lastById = new Map();
  Object.keys(t.cells).forEach((k) => {
    if (!(t.cells[k] > 0)) return;
    const [id, dk] = k.split('|');
    if (dk && dk <= todayKey && dk > (lastById.get(id) || '')) lastById.set(id, dk);
  });
  return flattenMuscleRows(t)
    .filter((r) => r.leaf && !regionOfLeaf(r.id) && !isCustomMuscleId(r.id) && !isCustomGroupId(r.id) && !nodeIsCardio(byId, byId.get(r.id)))
    .map((r) => {
      const parent = r.parentId ? byId.get(r.parentId) : null;
      const node = byId.get(r.id);
      const m = resolveTreeMove(node, parent?.name || '');
      const last = lastById.get(r.id) || '';
      return {
        id: r.id,
        name: r.name,
        parentId: r.parentId || null,
        parentName: parent?.name || '',
        p: m.p,
        s: m.s,
        source: m.source,
        days: last ? daysBetweenKeys(last, todayKey) : null,
        last,
      };
    });
}

/** Region id → 'YYYY-MM-DD' → MARK_MAIN | MARK_SECONDARY, from the muscle rows. */
export function regionMarks(tree) {
  const t = normalizeMuscleTree(tree);
  const out = new Map();
  Object.keys(t.cells).forEach((k) => {
    const [id, dk] = k.split('|');
    const rid = regionOfLeaf(id) || (isCustomMuscleId(id) ? id : '');
    if (!rid || !dk || !(t.cells[k] > 0)) return;
    if (!out.has(rid)) out.set(rid, new Map());
    out.get(rid).set(dk, t.cells[k] === MARK_SECONDARY ? MARK_SECONDARY : MARK_MAIN);
  });
  return out;
}

/** Last main / secondary mark per muscle row, shaped like moves for computeRegionRest. */
function regionHitStates(t, todayKey) {
  const out = [];
  regionMarks(t).forEach((byDate, rid) => {
    const last = { [MARK_MAIN]: '', [MARK_SECONDARY]: '' };
    byDate.forEach((v, dk) => { if (dk <= todayKey && dk > last[v]) last[v] = dk; });
    [MARK_MAIN, MARK_SECONDARY].forEach((v) => {
      if (!last[v]) return;
      out.push({
        id: isCustomMuscleId(rid) ? rid : regionLeafId(rid),
        p: v === MARK_MAIN ? [rid] : [],
        s: v === MARK_SECONDARY ? [rid] : [],
        days: daysBetweenKeys(last[v], todayKey),
        last: last[v],
      });
    });
  });
  return out;
}

/** Everything that sets rest: muscle-row marks plus any move rows not folded yet. */
function restStates(t, todayKey) {
  return [...muscleMoveStates(t, todayKey), ...regionHitStates(t, todayKey)];
}

/** Region id → recovery info. */
export function regionRestMap(tree, todayKey = muscleToDateKey()) {
  const t = normalizeMuscleTree(tree);
  return computeRegionRest(restStates(t, todayKey), t.restProfile);
}

/** Main-only rest (what the pills use) and any-hit rest, from the same states the table renders. */
export function regionRestMaps(tree, todayKey = muscleToDateKey()) {
  const t = normalizeMuscleTree(tree);
  const states = restStates(t, todayKey);
  return { main: primaryRestMap(states, t.restProfile), any: computeRegionRest(states, t.restProfile) };
}

export { leastRecovered as leastRecoveredRegion, tableGroups as muscleTableGroups };

/** Regions hit as a main muscle only (secondary hits don't set the rest colour). */
function primaryRestMap(states, profile) {
  return computeRegionRest(states.map((m) => ({ ...m, s: [] })), profile);
}

/** Least-recovered region of a set: most rest still to go, then most recent. */
function leastRecovered(regionIds, restMap) {
  let best = null;
  regionIds.forEach((rid) => {
    const info = restMap.get(rid);
    if (!info) return;
    const left = info.rest - info.days;
    if (!best || left > best.left || (left === best.left && info.days < best.info.days)) best = { rid, info, left };
  });
  return best;
}

let graphemeSeg;
function graphemeCount(s) {
  const str = String(s || '');
  if (graphemeSeg === undefined) {
    graphemeSeg = typeof Intl !== 'undefined' && Intl.Segmenter
      ? new Intl.Segmenter('th', { granularity: 'grapheme' })
      : null;
  }
  if (graphemeSeg) return [...graphemeSeg.segment(str)].length;
  return [...str].length;
}

function cutGraphemes(s, max) {
  const str = String(s || '');
  if (graphemeSeg === undefined) {
    graphemeSeg = typeof Intl !== 'undefined' && Intl.Segmenter
      ? new Intl.Segmenter('th', { granularity: 'grapheme' })
      : null;
  }
  if (!graphemeSeg) return [...str].slice(0, max).join('');
  return [...graphemeSeg.segment(str)].slice(0, max).map((p) => p.segment).join('');
}

/** Short group label for 44px day cells and card chips: never clipped, full name goes in aria/title. */
export function shortGroupLabel(t, gid, { max = 6 } = {}) {
  const name = groupLabel(t, gid);
  const short = DAY_GROUP_SHORT[name] || name;
  if (graphemeCount(short) <= max) return short;
  const fixed = BEGINNER_GROUPS.find((g) => g.id === gid);
  if (fixed) {
    const defShort = DAY_GROUP_SHORT[fixed.name] || fixed.name;
    if (graphemeCount(defShort) <= max) return defShort;
    return cutGraphemes(defShort, max);
  }
  let wordSeg;
  try {
    wordSeg = typeof Intl !== 'undefined' && Intl.Segmenter
      ? new Intl.Segmenter('th', { granularity: 'word' })
      : null;
  } catch { wordSeg = null; }
  const first = wordSeg
    ? ([...wordSeg.segment(name)].find((p) => p.isWordLike)?.segment || name)
    : name.split(/\s+/)[0] || name;
  return cutGraphemes(first, max);
}

/** Rest days as a main-hit equivalent, so a ½-rest secondary hit is toned by what's left. */
export function regionRestEquivDays(info) {
  if (!info) return null;
  if (info.via !== 's' || !(info.rest > 0) || !(info.full > 0)) return info.days;
  return Math.floor((info.days * info.full) / info.rest);
}

function fmtRest(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** Narrow date columns: shorter labels for the longer group names. */
const DAY_GROUP_SHORT = { 'ต้นขาหน้า': 'ขาหน้า', 'ต้นขาหลัง': 'ขาหลัง', 'หน้าท้อง': 'ท้อง' };

function cardioLeafIds(t) {
  return muscleLeafIndex(t).leaves.filter((l) => l.cardio).map((l) => l.id);
}

function cardioKcalOn(t, ids, dk) {
  return ids.reduce((s, id) => s + (t.cells[cellKey(id, dk)] || 0), 0);
}

/**
 * One day in words: main muscles, secondary muscles, cardio kcal, move names, and set summaries.
 * @returns {{ main: string[], secondary: string[], cardio: { name: string, kcal: number }[], moves: string[], sets: string[] }}
 */
export function muscleDaySummary(tree, dateKey) {
  const t = normalizeMuscleTree(tree);
  const main = [];
  const secondary = [];
  tableGroups(t).forEach((g) => g.keys.forEach((rid) => {
    const v = t.cells[cellKey(keyRowId(rid), dateKey)];
    if (!(v > 0)) return;
    (v === MARK_SECONDARY ? secondary : main).push(regionLabel(t, rid));
  }));
  const cardio = muscleLeafIndex(t).leaves
    .filter((l) => l.cardio && t.cells[cellKey(l.id, dateKey)] > 0)
    .map((l) => ({ name: l.name, kcal: t.cells[cellKey(l.id, dateKey)] }));
  const sets = [];
  Object.entries(t.sets || {}).forEach(([k, e]) => {
    if (!k.endsWith(`|${dateKey}`) || !e?.v) return;
    const sum = formatSetSummary(e.v);
    if (sum) sets.push(sum);
  });
  return { main, secondary, cardio, moves: t.moveLog?.[dateKey]?.names || [], sets };
}

/** Table key → row id: region ids stand for their fixed row, user muscles are their own id. */
const keyRowId = (key) => (isCustomMuscleId(key) ? key : regionLeafId(key));

/**
 * Visible table groups in row order (hidden rows left out). Keys: region ids for fixed
 * muscle rows, row ids for user muscles. `solo` = a fixed group shown as its one muscle row.
 */
function tableGroups(t) {
  const rootIdx = new Map(t.nodes.filter((n) => !n.parentId).map((n, i) => [n.id, i]));
  const custom = new Map(t.nodes.filter((n) => !n.parentId && isCustomGroupId(n.id)).map((n) => [n.id, n]));
  const at = (id) => (rootIdx.has(id) ? rootIdx.get(id) : -1000 + BEGINNER_GROUPS.findIndex((g) => g.id === id));
  const kidKeys = (id) => t.nodes
    .filter((n) => n.parentId === id)
    .map((n) => (isCustomMuscleId(n.id) ? n.id : regionOfLeaf(n.id)))
    .filter(Boolean);
  const placed = new Set(t.nodes.filter((n) => n.parentId && regionOfLeaf(n.id)).map((n) => regionOfLeaf(n.id)));
  const out = [];
  [...BEGINNER_GROUPS.map((g) => g.id), ...custom.keys()]
    .sort((a, b) => at(a) - at(b))
    .forEach((id) => {
      if (custom.has(id)) {
        const keys = kidKeys(id).filter((k) => !isRowHidden(t, keyRowId(k)));
        out.push({ id, name: custom.get(id).name, keys, fixed: false, solo: false });
        return;
      }
      if (isRowHidden(t, id)) return;
      const group = BEGINNER_GROUPS.find((g) => g.id === id);
      const kids = kidKeys(id);
      // Rows of a tree not laid out yet still show under their standard group.
      const keys = [...kids, ...group.regions.filter((rid) => !kids.includes(rid) && !placed.has(rid))]
        .filter((k) => !isRowHidden(t, keyRowId(k)));
      if (!keys.length) return;
      out.push({ id, name: groupLabel(t, id), keys, fixed: true, solo: keys.length === 1 && !isCustomMuscleId(keys[0]) });
    });
  return out;
}

const MT_FLAME_SVG = '<svg class="mt-day-flame" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" focusable="false"><path d="M12 3c1.5 3 1 5.5-.5 7.5 2 .5 4.5 2.5 4.5 6a5 5 0 0 1-10 0c0-2.5 1.5-4.5 3-6-.5 2 1 3 2 3 0-2.5 0-5.5 1-10.5z" fill="currentColor"/></svg>';

/** Top "เล่นหลัก" row: the groups each day was mainly about (tap = that day in words). */
function daySummaryRowHtml(t, dates, todayKey, marks, cardioIds) {
  const groupsAll = tableGroups(t);
  const cells = dates.map((dk) => {
    const groups = groupsAll
      .map((g) => ({
        id: g.id,
        name: g.name,
        short: shortGroupLabel(t, g.id),
        n: g.keys.filter((rid) => marks.get(rid)?.get(dk) === MARK_MAIN).length,
      }))
      .filter((g) => g.n)
      .sort((a, b) => b.n - a.n);
    const cut = cardioKcalOn(t, cardioIds, dk);
    const flame = cut > 0 ? MT_FLAME_SVG : '';
    let chips = '';
    if (groups.length === 0 && cut > 0) {
      chips = `<span class="mt-day-g is-cardio-only" aria-hidden="true">${flame}</span>`;
    } else if (groups.length === 1) {
      chips = `<span class="mt-day-g">${esc(groups[0].short)}${flame}</span>`;
    } else if (groups.length === 2) {
      chips = `<span class="mt-day-g">${esc(groups[0].short)}</span>`
        + `<span class="mt-day-g">${esc(groups[1].short)}${flame}</span>`;
    } else if (groups.length > 2) {
      chips = `<span class="mt-day-g">${esc(groups[0].short)}</span>`
        + `<span class="mt-day-g mt-day-more">+${groups.length - 1}${flame}</span>`;
    }
    const fullParts = groups.map((g) => g.name);
    if (cut > 0) fullParts.push(`คาร์ดิโอ ${cut} kcal`);
    const full = fullParts.join(', ');
    const daySets = Object.entries(t.sets || {}).some(([k, e]) => k.endsWith(`|${dk}`) && e?.v);
    const any = groups.length || cut > 0 || t.moveLog?.[dk]?.names?.length || daySets;
    const aria = any && full ? ` aria-label="${esc(full)}" title="${esc(full)}"` : (any ? ' title="แตะเพื่อดูวันนั้น"' : '');
    return `<td class="mt-cell mt-day-cell${dk === todayKey ? ' is-today' : ''}" data-date="${esc(dk)}"${any ? ' data-day-sum="1"' : ''}${aria}>${chips}</td>`;
  }).join('');
  return `<tr class="mt-row mt-day-row">
    <th class="mt-row-name is-parent mt-day-name" scope="row"><span class="mt-day-label">เล่นหลัก</span><span class="mt-day-hint">แตะวันเพื่อดูสรุป</span></th>
    ${cells}
  </tr>`;
}

let thSeg;
/** Name as word spans with break points between Thai words only; one span when the name must not wrap. */
function nameWordsHtml(name, { nowrap = false } = {}) {
  const s = String(name || '');
  if (nowrap) return `<span class="mt-w">${esc(s)}</span>`;
  if (thSeg === undefined) {
    thSeg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
  }
  const parts = thSeg ? [...thSeg.segment(s)].map((p) => p.segment) : s.split(/(\s+)/);
  return parts.filter(Boolean).map((p) => (/^\s+$/.test(p) ? ' ' : `<span class="mt-w">${esc(p)}</span>`)).join('<wbr>');
}

const MT_CHEV_SVG = '<svg class="mt-chev" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** Rest pill for the merged name block. Returns { html, text } for markup + aria-label. */
function regionRestPillHtml(t, regionIds, restMap, anyRestMap, { sm = false } = {}) {
  const smCls = sm ? ' is-sm' : '';
  const best = leastRecovered(regionIds, restMap);
  if (!best) {
    const sec = leastRecovered(regionIds, anyRestMap);
    if (!sec) {
      return {
        html: `<span class="mt-rest-pill${smCls} is-none" title="ยังไม่เคยโดน"><b class="mt-rest-n">–</b><span class="mt-rest-lb">ยังไม่เคยโดน</span></span>`,
        text: 'ยังไม่เคยโดน',
      };
    }
    const tip = `ยังไม่เคยเป็นกล้ามหลัก · โดนเป็นกล้ามรอง${sec.info.days === 0 ? 'วันนี้' : `เมื่อ ${sec.info.days} วันก่อน`}`;
    return {
      html: `<span class="mt-rest-pill${smCls} is-secondary" title="${esc(tip)}"><b class="mt-rest-n">${sec.info.days}</b><span class="mt-rest-lb">โดนรอง</span></span>`,
      text: `โดนรอง ${sec.info.days} วันก่อน`,
    };
  }
  const { info } = best;
  const step = restStep(t.restScale, info.days);
  const left = restRemaining(info.days, info.rest);
  const who = regionIds.length > 1 ? `${regionLabel(t, best.rid)} · ` : '';
  const tip = `${who}${info.days === 0 ? 'เป็นกล้ามหลักวันนี้' : `พักมา ${info.days} วัน (ล่าสุด ${formatMuscleColDate(info.last)})`}`
    + `${left == null ? '' : ` · ${left > 0 ? `อีก ${fmtRest(left)} วัน` : 'พักครบแล้ว'}`} · ${step.label}`;
  const fadeCls = step.fade > 0 ? ' is-fading' : '';
  const fadeStyle = step.fade > 0 ? ` style="--rest-fade:${Math.round(step.fade * 100)}%"` : '';
  const text = info.days === 0
    ? `พักมา 0 วัน เพิ่งเล่น`
    : `พักมา ${info.days} วัน ${step.label}`;
  return {
    html: `<span class="mt-rest-pill${smCls} rest-tone-${esc(step.tone)}${fadeCls}"${fadeStyle} title="${esc(tip)}"><b class="mt-rest-n">${info.days}</b><span class="mt-rest-lb">${esc(step.label)}</span></span>`,
    text,
  };
}

/**
 * Merged sticky name block (Build 376).
 * kind 'group': whole-block toggle button with chevron + rest/cardio side.
 * kind 'leaf': name button + optional sibling photo button (unchanged photo markup).
 */
function nameCellHtml(opts) {
  const {
    id, name, cls = '', attrs = '', kind = 'leaf',
    open = false, controls = [], count = 0, countUnit = 'วัน',
    restPill = null, sideHtml = '',
    photo = false, photoFilled = false, nowrap = false, last = false,
    vol = null,
  } = opts;
  const words = nameWordsHtml(name, { nowrap });
  const countLabel = countUnit === 'ครั้ง' || kind === 'group'
    ? `รวม ${count} ${countUnit}`
    : `${count} ${countUnit}`;
  const metaCount = count > 0
    ? (kind === 'group'
      ? `<span class="mt-row-meta">${countLabel}</span>`
      : `<span class="mt-row-count">${countLabel}</span>`)
    : '';

  if (kind === 'group') {
    const canToggle = Boolean(opts.toggle);
    const expanded = open ? 'true' : 'false';
    const ariaControls = open && controls.length
      ? ` aria-controls="${controls.map((c) => esc(`mtr-${c}`)).join(' ')}"`
      : '';
    const chevron = canToggle ? MT_CHEV_SVG : '';
    const ariaExpanded = canToggle ? ` aria-expanded="${expanded}"` : '';
    const side = (sideHtml || restPill?.html || '') + (vol ? vol.html : '');
    const ariaBits = [name];
    if (restPill?.text) ariaBits.push(restPill.text);
    if (count > 0) ariaBits.push(countLabel);
    if (vol?.text) ariaBits.push(vol.text);
    const toggleCls = canToggle ? ' is-group-toggle' : '';
    return `<th class="mt-row-name${cls}" scope="row" data-node-id="${esc(id)}">
  <button type="button" class="mt-name-btn${toggleCls}" data-node-id="${esc(id)}"${attrs}${ariaExpanded}${ariaControls}
    aria-label="${esc(ariaBits.join(' · '))}">
    ${chevron}<span class="mt-row-main"><span class="mt-name-text">${words}</span>${metaCount}</span>
    <span class="mt-row-side${vol ? ' has-vol' : ''}">${side}</span>
  </button>
</th>`;
  }

  // Muscle leaves always pass photo=true; photoFilled (GCS / notes / sets) only styles the button.
  const emptyCls = photo && !photoFilled ? ' is-empty' : '';
  const aria = photoFilled
    ? `ดูรูปและโน้ตของ ${name}`
    : `ถ่ายรูปหรือดูโน้ตของ ${name}`;
  const photoBtn = photo
    ? `<button type="button" class="mt-photo-btn${emptyCls}" data-photo-row="${esc(id)}" aria-label="${esc(aria)}" title="${esc(aria)}">📷</button>`
    : '';
  const leafMeta = `<span class="mt-row-meta">${restPill ? restPill.html : ''}${metaCount}</span>`;
  const ariaBits = [name];
  if (restPill?.text) ariaBits.push(restPill.text);
  if (count > 0) ariaBits.push(countLabel);
  const lastCls = last ? ' is-last' : '';
  return `<th class="mt-row-name${cls}${lastCls}" scope="row" data-node-id="${esc(id)}">
  <div class="mt-name-row">
    <button type="button" class="mt-name-btn" data-node-id="${esc(id)}"${attrs} aria-label="${esc(ariaBits.join(' · '))}">
      <span class="mt-row-main"><span class="mt-name-text">${words}</span>${leafMeta}</span>
    </button>${photoBtn}
  </div>
</th>`;
}

/** Cardio groups and moves: kcal burned per day (feeds the calorie balance). */
function cardioRowsHtml(t, dates, todayKey, { expandAll, expanded, selectedId }) {
  const rows = flattenMuscleRows(t);
  const cardioIds = new Set(cardioLeafIds(t));
  const sessions = (id) => Object.keys(t.cells).filter((k) => k.startsWith(`${id}|`) && t.cells[k] > 0).length;
  const cardioLeaves = rows.filter((r) => r.leaf && cardioIds.has(r.id));
  return rows.map((r) => {
    if (regionOfLeaf(r.id) || isCustomGroupId(r.id) || isCustomMuscleId(r.id) || BEGINNER_GROUPS.some((g) => g.id === r.id)) return '';
    const isGroup = !r.leaf;
    if (!isGroup && !cardioIds.has(r.id)) return '';
    if (r.depth && !(expandAll || expanded.has(r.parentId))) return '';
    const open = isGroup && (expandAll || expanded.has(r.id));
    const depthCls = r.depth ? ' is-child' : ' is-parent';
    const leafCls = r.leaf ? ' is-leaf' : ' is-group';
    const sel = r.id === selectedId ? ' is-selected' : '';
    const cls = `${depthCls}${leafCls}${sel} is-cardio${open ? ' is-open' : ''}`;
    const toggle = isGroup && !expandAll;
    const attrs = toggle
      ? ` data-group-toggle="1" title="${open ? 'แตะเพื่อหุบ' : 'แตะเพื่อขยาย'}"`
      : ' title="คาดิโอ · ใส่ kcal ที่เบิร์นจริง · หักออกจากดุลแคลวันนั้น"';
    const n = isGroup
      ? (r.childIds || []).reduce((sum, id) => sum + sessions(id), 0)
      : sessions(r.id);
    const siblings = isGroup ? [] : cardioLeaves.filter((c) => c.parentId === r.parentId);
    const last = !isGroup && siblings.length > 0 && siblings[siblings.length - 1].id === r.id;
    const cells = dates.map((dk) => {
      if (isGroup) {
        const cut = cardioKcalOn(t, r.childIds || [], dk);
        const cutHtml = cut > 0 ? `<span class="mt-cardio-cut" title="คาดิโอวันนี้ −${cut} kcal จากดุลแคล">−${cut}</span>` : '';
        return `<td class="mt-cell is-sum is-cardio${dk === todayKey ? ' is-today' : ''}" data-date="${esc(dk)}">${cutHtml}</td>`;
      }
      const val = t.cells[cellKey(r.id, dk)];
      const tip = val > 0 ? `เบิร์น ${val} kcal · หักออกจากดุลแคลวันนั้น` : 'ใส่ kcal ที่เบิร์นจริง';
      return `<td class="mt-cell is-input${val > 0 ? ' is-filled' : ''} is-cardio${dk === todayKey ? ' is-today' : ''}" data-node-id="${esc(r.id)}" data-date="${esc(dk)}" title="${esc(tip)}">
        <input class="mt-kcal" type="number" inputmode="numeric" min="0" max="5000" step="1"
          value="${val > 0 ? val : ''}" placeholder="" aria-label="${esc(`${r.name} ${dk} kcal ที่เบิร์น`)}"
          data-node-id="${esc(r.id)}" data-date="${esc(dk)}">
      </td>`;
    }).join('');
    const nameHtml = isGroup
      ? nameCellHtml({
        id: r.id, name: r.name, cls, attrs, kind: 'group', toggle, open, nowrap: true,
        controls: (r.childIds || []).map((id) => id),
        count: n, countUnit: 'ครั้ง',
        sideHtml: '<span class="mt-cardio-tag">kcal · หักดุล</span>',
      })
      : nameCellHtml({
        id: r.id, name: r.name, cls, attrs, kind: 'leaf',
        count: n, countUnit: 'ครั้ง', last,
      });
    const trId = isGroup ? '' : ` id="mtr-${esc(r.id)}"`;
    return `<tr class="mt-row${cls}"${trId} data-node-id="${esc(r.id)}"${r.parentId ? ` data-parent-id="${esc(r.parentId)}"` : ''}>
      ${nameHtml}
      ${cells}
    </tr>`;
  }).join('');
}

/**
 * The muscle log: 10 groups → small muscles × dates (newest → oldest), then cardio.
 * Muscle cell: ● main / • secondary (tap cycles). Group cell: main muscles worked that day.
 * Old move rows are shown folded in (toMuscleLayout) until the tree is saved that way.
 * @param {{ dates?: string[], todayKey?: string, selectedId?: string, expandAll?: boolean, expandedIds?: string[]|Set<string>,
 *   photoRows?: Set<string>, photoCells?: Set<string> }} opts  photoCells keys are "rowId|date"
 */
export function renderMuscleLogTableHtml(tree, opts = {}) {
  const t = toMuscleLayout(tree).tree;
  const todayKey = opts.todayKey || muscleToDateKey();
  const dates = opts.dates || muscleDateKeys({ today: todayKey });
  const expandAll = Boolean(opts.expandAll);
  const expanded = opts.expandedIds instanceof Set
    ? opts.expandedIds
    : new Set(Array.isArray(opts.expandedIds) ? opts.expandedIds : []);
  const selectedId = opts.selectedId || '';
  const photoRows = opts.photoRows instanceof Set ? opts.photoRows : new Set();
  const photoCells = opts.photoCells instanceof Set ? opts.photoCells : new Set();
  const noteRows = new Set(Object.keys(t.cellNotes || {}).filter((k) => t.cellNotes[k].text).map((k) => k.split('|')[0]));
  const setsRows = new Set(Object.keys(t.sets || {}).filter((k) => t.sets[k].v).map((k) => k.split('|')[0]));
  const states = restStates(t, todayKey);
  const restMap = primaryRestMap(states, t.restProfile);
  const anyRestMap = computeRegionRest(states, t.restProfile);
  const marks = regionMarks(t);
  const mainDays = (rids) => {
    const days = new Set();
    rids.forEach((rid) => marks.get(rid)?.forEach((v, dk) => { if (v === MARK_MAIN) days.add(dk); }));
    return days.size;
  };

  const headDates = dates
    .map((dk) => `<th class="mt-col-date${dk === todayKey ? ' is-today' : ''}" data-date="${esc(dk)}"${dk === todayKey ? ' aria-current="date"' : ''}>
        <span class="mt-col-wd">${esc(weekdayShortTh(dk))}</span>
        <span class="mt-col-dm">${esc(formatMuscleColDate(dk))}</span>
      </th>`)
    .join('');

  const groupRow = (g, open) => {
    const toggle = !expandAll && g.keys.length > 0;
    const sel = g.id === selectedId ? ' is-selected' : '';
    const cls = ` is-parent is-group${sel}${open ? ' is-open' : ''}`;
    const attrs = toggle ? ` data-group-toggle="1" title="${open ? 'แตะเพื่อหุบ' : 'แตะเพื่อขยายเป็นกล้ามย่อย'}"` : '';
    const count = mainDays(g.keys);
    const restPill = regionRestPillHtml(t, g.keys, restMap, anyRestMap);
    const controls = g.keys.map((rid) => keyRowId(rid));
    const vol = opts.volumeByGroup?.get(g.id) || null;
    const cells = dates.map((dk) => {
      const n = g.keys.filter((rid) => marks.get(rid)?.get(dk) === MARK_MAIN).length;
      const sec = !n && g.keys.some((rid) => marks.get(rid)?.get(dk) === MARK_SECONDARY);
      const html = n
        ? `<span class="mt-dose">${n}</span>`
        : sec
          ? '<span class="mt-dose is-sec" role="img" aria-label="โดนเป็นกล้ามรอง"></span>'
          : '';
      return `<td class="mt-cell is-sum${dk === todayKey ? ' is-today' : ''}${n || sec ? ' is-hit' : ''}" data-date="${esc(dk)}"${n || sec ? ` data-mv-group="${esc(g.id)}"` : ''}>${html}</td>`;
    }).join('');
    return `<tr class="mt-row${cls}" data-node-id="${esc(g.id)}">
      ${nameCellHtml({
        id: g.id, name: g.name, cls, attrs, kind: 'group', toggle, open, controls,
        count, restPill, vol,
      })}
      ${cells}
    </tr>`;
  };

  const muscleRow = (g, rid, solo = false, last = false) => {
    const id = keyRowId(rid);
    const region = !isCustomMuscleId(rid);
    const name = regionLabel(t, rid);
    const sel = id === selectedId ? ' is-selected' : '';
    const pos = solo ? ' is-parent is-solo' : ' is-child';
    const cls = `${pos} is-leaf${sel}`;
    const count = mainDays([rid]);
    const restPill = regionRestPillHtml(t, [rid], restMap, anyRestMap, { sm: true });
    const cells = dates.map((dk) => {
      const v = marks.get(rid)?.get(dk) || 0;
      const state = v === MARK_MAIN ? ' is-main' : v === MARK_SECONDARY ? ' is-sec' : '';
      const label = v === MARK_MAIN ? 'หลัก' : v === MARK_SECONDARY ? 'รอง' : 'ว่าง';
      const hasPic = photoCells.has(`${id}|${dk}`);
      const hasNote = Boolean(t.cellNotes?.[cellKey(id, dk)]?.text);
      const hasSets = Boolean(t.sets?.[cellKey(id, dk)]?.v);
      const marked = v > 0;
      const showDot = hasPic || hasNote || hasSets || marked;
      const pic = showDot ? ' has-photo' : '';
      const setsSum = hasSets ? formatSetSummary(t.sets[cellKey(id, dk)].v) : '';
      const whatBits = [];
      if (hasPic) whatBits.push('รูป');
      if (hasNote) whatBits.push('โน้ต');
      if (hasSets) whatBits.push('เซ็ต');
      const what = !whatBits.length
        ? 'เซ็ต'
        : whatBits.length === 1
          ? whatBits[0]
          : whatBits.length === 2
            ? `${whatBits[0]}และ${whatBits[1]}`
            : `${whatBits[0]} ${whatBits[1]} และ${whatBits[2]}`;
      const dotCls = hasPic ? '' : hasSets ? ' is-sets' : hasNote ? ' is-note' : ' is-sets';
      const dot = showDot
        ? `<button type="button" class="mt-photo-dot${dotCls}" data-photo-row="${esc(id)}" data-photo-date="${esc(dk)}" aria-label="${esc(`ดู${what} ${name} ${dk}`)}" title="${esc(setsSum || `ดู${what}วันนี้`)}"></button>`
        : '';
      return `<td class="mt-cell is-mark${state}${pic}${dk === todayKey ? ' is-today' : ''}" data-date="${esc(dk)}">
        <button type="button" class="mt-mark-btn" data-mark-node="${esc(id)}" data-date="${esc(dk)}" aria-label="${esc(`${name} ${dk} ${label} · แตะเพื่อเปลี่ยน`)}">${v === MARK_MAIN ? '●' : v === MARK_SECONDARY ? '•' : ''}</button>${dot}
      </td>`;
    }).join('');
    // Always show 📷 on muscle leaves (fixed r-* and custom um-*); style only depends on content.
    const photoFilled = photoRows.has(id) || noteRows.has(id) || setsRows.has(id);
    const trId = solo ? '' : ` id="mtr-${esc(id)}"`;
    return `<tr class="mt-row${cls}"${trId} data-node-id="${esc(id)}"${solo ? '' : ` data-parent-id="${esc(g.id)}"`}>
      ${nameCellHtml({
        id, name, cls, kind: 'leaf', photo: true, photoFilled, count, restPill, last: !solo && last,
        attrs: region ? ` data-muscle-region="${esc(rid)}" title="แตะเพื่อดูท่าไกด์และตั้งวันพัก"` : ' title="กล้ามที่เพิ่มเอง · แตะเพื่อดูหรือเพิ่มท่าตัวอย่าง"',
      })}
      ${cells}
    </tr>`;
  };

  const body = tableGroups(t).map((g) => {
    if (g.solo) return muscleRow(g, g.keys[0], true);
    const open = expandAll || expanded.has(g.id);
    return groupRow(g, open) + (open
      ? g.keys.map((rid, i) => muscleRow(g, rid, false, i === g.keys.length - 1)).join('')
      : '');
  }).join('');
  const cardio = cardioRowsHtml(t, dates, todayKey, { expandAll, expanded, selectedId });

  return `<table class="muscle-table is-muscle-view" id="muscle-table" aria-label="ตารางกล้ามเนื้อรายวัน">
    <thead>
      <tr>
        <th class="mt-corner" scope="col"><b>กล้ามเนื้อ <span>· รวมวัน</span></b><span>พัก · 7 วัน</span></th>
        ${headDates}
      </tr>
    </thead>
    <tbody>${daySummaryRowHtml(t, dates, todayKey, marks, cardioLeafIds(t))}${body}${cardio}</tbody>
  </table>`;
}

/** Next value when a muscle cell is tapped: empty → main → secondary → empty. */
export function nextMark(value) {
  if (!(value > 0)) return MARK_MAIN;
  return value === MARK_SECONDARY ? null : MARK_SECONDARY;
}

/**
 * Mark a library move's muscles on a date (main 1, secondary 2 unless already main)
 * and note its name. Returns the tree unchanged when there is nothing new.
 * @returns {{ tree: object, changed: boolean }}
 */
export function markMoveMuscles(tree, move, dateKey, nowMs = clockNowMs()) {
  let t = toMuscleLayout(tree, nowMs).tree;
  const cells = { ...t.cells };
  let changed = false;
  const put = (rid, v) => {
    const key = cellKey(regionLeafId(rid), dateKey);
    const cur = cells[key];
    if (cur > 0 && (cur !== MARK_SECONDARY || v === MARK_SECONDARY)) return;
    cells[key] = v;
    changed = true;
  };
  (move?.p || []).forEach((rid) => put(rid, MARK_MAIN));
  (move?.s || []).forEach((rid) => put(rid, MARK_SECONDARY));
  if (changed) t = normalizeMuscleTree({ ...t, cells, updatedAt: nowIsoLocal() });
  const name = clampName(move?.name);
  const names = t.moveLog?.[dateKey]?.names || [];
  if (name && !names.includes(name)) {
    t = setMoveLogNames(t, dateKey, [...names, name], nowMs);
    changed = true;
  }
  return { tree: t, changed };
}
