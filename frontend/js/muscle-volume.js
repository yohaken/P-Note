/** 7-day training volume per muscle group vs optional targets. Read-only; never writes. */
import {
  normalizeMuscleTree,
  toMuscleLayout,
  muscleTableGroups,
  regionMarks,
  parseSetSpec,
  formatMuscleColDate,
  isCustomMuscleId,
  regionLeafId,
  regionOfLeaf,
  daysBetweenKeys,
  MARK_MAIN,
  TARGET_MAX,
} from './muscle-tree.js?v=405';
import {
  libraryExerciseByName,
  resolveMoveMuscles,
  mapRegionsOf,
} from './muscle-map.js?v=405';

export const VOLUME_DAYS = 7;

function dateKeyFromLocal(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateKey(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key || ''))) return null;
  const d = new Date(`${key}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function keyRowId(key) {
  return isCustomMuscleId(key) ? key : regionLeafId(key);
}

function fmtVol(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  return v > 99 ? '99+' : String(v);
}

/**
 * @param {string} todayKey
 * @param {'7d'|'week'} [mode]
 * @returns {{ mode: '7d'|'week', from: string, to: string, label: string } | null}
 */
export function volumeWindow(todayKey, mode = '7d') {
  const d = parseDateKey(todayKey);
  if (!d) return null;
  const to = String(todayKey).slice(0, 10);
  let from;
  const m = mode === 'week' ? 'week' : '7d';
  if (m === 'week') {
    const day = d.getDay(); // 0=Sun … 6=Sat
    const mondayOffset = day === 0 ? -6 : 1 - day;
    const mon = new Date(d);
    mon.setDate(d.getDate() + mondayOffset);
    from = dateKeyFromLocal(mon);
  } else {
    const start = new Date(d);
    start.setDate(d.getDate() - (VOLUME_DAYS - 1));
    from = dateKeyFromLocal(start);
  }
  return {
    mode: m,
    from,
    to,
    label: m === 'week' ? 'สัปดาห์นี้' : '7 วันล่าสุด',
  };
}

function inWindow(dateKey, win, todayKey) {
  if (!dateKey || dateKey > todayKey) return false;
  return dateKey >= win.from && dateKey <= win.to;
}

function liveTarget(entry) {
  if (!entry || entry.n == null) return null;
  const unit = entry.unit === 'days' ? 'days' : 'sets';
  const n = Math.min(Math.round(Number(entry.n)), TARGET_MAX[unit]);
  if (!(n >= 1)) return null;
  return { n, unit };
}

function primaryMoveRegions(name) {
  const lib = libraryExerciseByName(name);
  const resolved = lib
    ? { p: [...(lib.p || [])], s: [...(lib.s || [])] }
    : resolveMoveMuscles({ name }, '');
  return resolved;
}

/** Parse one stored set entry; empty values are cleared sets / deletion tombstones. */
function loggedSet(k, entry) {
  const v = entry?.v;
  if (!v) return null;
  const bar = k.indexOf('|');
  if (bar < 0) return null;
  const rowId = k.slice(0, bar);
  const dateKey = k.slice(bar + 1);
  return { rowId, dateKey, v };
}

function loggedSetCount(v) {
  const parsed = parseSetSpec(v);
  if (!parsed.length) return 0;
  return parsed.reduce((sum, s) => sum + (s.count || 1), 0);
}

function buildMoveGroupMap(groups) {
  /** @type {Map<string, Set<string>>} */
  const byName = new Map();
  const regionToGroups = new Map();
  for (const g of groups) {
    for (const key of g.keys) {
      if (!regionToGroups.has(key)) regionToGroups.set(key, new Set());
      regionToGroups.get(key).add(g.id);
    }
  }
  return {
    regionToGroups,
    /** Resolve move name → set of group ids (main regions only). */
    groupsForMove(name) {
      const cached = byName.get(name);
      if (cached) return cached;
      const resolved = primaryMoveRegions(name);
      const ids = new Set();
      for (const rid of resolved.p || []) {
        const gs = regionToGroups.get(rid);
        if (gs) gs.forEach((id) => ids.add(id));
      }
      byName.set(name, ids);
      return ids;
    },
  };
}

function displayForGroup({ sets: s, days: d, target: T, prefix }) {
  const out = {
    num: null,
    den: null,
    unitLabel: 'เซ็ต',
    ring: null,
    met: false,
    fallback: false,
    row: false,
    text: '',
    aria: '',
    sheetValue: '',
    sheetSub: '',
  };

  const appendMet = (aria) => (out.met ? `${aria} · ถึงเป้าแล้ว` : aria);

  if (!T) {
    if (s > 0) {
      out.num = s;
      out.unitLabel = 'เซ็ต';
      out.row = true;
      out.text = `${fmtVol(s)} เซ็ต`;
      out.sheetValue = out.text;
      out.sheetSub = 'ยังไม่ตั้งเป้า';
      out.aria = appendMet(`${prefix} ${fmtVol(s)} เซ็ต`);
    } else if (d > 0) {
      out.num = d;
      out.unitLabel = 'วัน';
      out.row = false;
      out.sheetValue = `${fmtVol(d)} วัน`;
      out.sheetSub = 'ยังไม่ตั้งเป้า · ยังไม่มีเซ็ต นับวันเล่นหลัก';
      out.aria = appendMet(`${prefix} เล่นหลัก ${fmtVol(d)} วัน`);
    } else {
      out.num = 0;
      out.unitLabel = 'เซ็ต';
      out.sheetValue = '0 เซ็ต';
      out.sheetSub = 'ยังไม่ตั้งเป้า';
      out.aria = appendMet(`${prefix} 0 เซ็ต`);
    }
    return out;
  }

  if (T.unit === 'days') {
    out.num = d;
    out.den = T.n;
    out.unitLabel = 'วัน';
    out.ring = Math.min(100, Math.round((100 * d) / T.n));
    out.met = d >= T.n;
    out.row = true;
    out.text = `${fmtVol(d)}/${T.n} วัน`;
    out.sheetValue = out.text;
    out.sheetSub = `เป้า ${T.n} วัน`;
    out.aria = appendMet(`${prefix} เล่นหลัก ${fmtVol(d)} จาก ${T.n} วัน`);
    return out;
  }

  // sets target
  out.den = T.n;
  out.sheetSub = `เป้า ${T.n} เซ็ต`;
  if (s > 0) {
    out.num = s;
    out.unitLabel = 'เซ็ต';
    out.ring = Math.min(100, Math.round((100 * s) / T.n));
    out.met = s >= T.n;
    out.row = true;
    out.text = `${fmtVol(s)}/${T.n} เซ็ต`;
    out.sheetValue = out.text;
    out.aria = appendMet(`${prefix} ${fmtVol(s)} จาก ${T.n} เซ็ต`);
  } else if (d > 0) {
    out.num = d;
    out.den = null; // days fallback — no ring, no /n in the cue
    out.unitLabel = 'วัน';
    out.fallback = true;
    out.row = true;
    out.text = `${fmtVol(d)} วัน`;
    out.sheetValue = out.text;
    out.sheetSub = `เป้า ${T.n} เซ็ต · ยังไม่มีเซ็ต นับวันเล่นหลัก`;
    out.aria = appendMet(`${prefix} เล่นหลัก ${fmtVol(d)} วัน · ยังไม่มีเซ็ต · เป้า ${T.n} เซ็ต`);
  } else {
    out.num = 0;
    out.unitLabel = 'เซ็ต';
    out.ring = 0;
    out.met = false;
    out.row = true;
    out.text = `0/${T.n} เซ็ต`;
    out.sheetValue = out.text;
    out.aria = appendMet(`${prefix} 0 จาก ${T.n} เซ็ต`);
  }
  return out;
}

/**
 * @param {object} tree
 * @param {string} todayKey
 * @param {{ mode?: '7d'|'week' }} [opts]
 */
export function groupVolumes(tree, todayKey, { mode = '7d' } = {}) {
  const win = volumeWindow(todayKey, mode);
  const t = normalizeMuscleTree(tree);
  const layout = toMuscleLayout(t).tree;
  const groups = muscleTableGroups(layout);
  const prefix = win?.mode === 'week' ? 'สัปดาห์นี้' : '7 วันล่าสุด';

  if (!win) {
    return {
      window: null,
      groups: [],
      totalSets: 0,
      withTarget: 0,
      metCount: 0,
      kpi: 'รวม 0 เซ็ต · ยังไม่ได้ตั้งเป้า',
      tileSub: '0 เซ็ต',
      tileAria: 'ปริมาณ 7 วันล่าสุด · 0 เซ็ต',
      sub: '',
    };
  }

  /** @type {Map<string, { sets: number, days: Set<string> }>} */
  const byId = new Map();
  for (const g of groups) {
    byId.set(g.id, { sets: 0, days: new Set() });
  }

  // Row-id → group ids for leaf/custom keys
  /** @type {Map<string, string[]>} */
  const rowToGroups = new Map();
  for (const g of groups) {
    for (const key of g.keys) {
      const rid = keyRowId(key);
      if (!rowToGroups.has(rid)) rowToGroups.set(rid, []);
      rowToGroups.get(rid).push(g.id);
    }
  }

  const moveMap = buildMoveGroupMap(groups);
  /** Entries counted toward totalSets (deduped). */
  const countedEntries = new Set();

  const sets = t.sets || {};
  for (const [k, entry] of Object.entries(sets)) {
    const logged = loggedSet(k, entry);
    if (!logged) continue;
    const { rowId, dateKey, v } = logged;
    if (!inWindow(dateKey, win, todayKey)) continue;
    const setCount = loggedSetCount(v);
    if (!(setCount > 0)) continue;

    let gids = null;
    if (rowId.startsWith('m:')) {
      const name = rowId.slice(2);
      gids = [...moveMap.groupsForMove(name)];
    } else {
      gids = rowToGroups.get(rowId) || [];
    }
    if (!gids.length) continue;

    let fed = false;
    for (const gid of gids) {
      const bucket = byId.get(gid);
      if (!bucket) continue;
      bucket.sets += setCount;
      fed = true;
    }
    if (fed) countedEntries.add(k);
  }

  const marks = regionMarks(t);
  for (const g of groups) {
    const bucket = byId.get(g.id);
    for (const key of g.keys) {
      const byDate = marks.get(key);
      if (!byDate) continue;
      for (const [dateKey, mark] of byDate) {
        if (mark !== MARK_MAIN) continue;
        if (!inWindow(dateKey, win, todayKey)) continue;
        bucket.days.add(dateKey);
      }
    }
  }

  const targets = t.targets || {};
  let withTarget = 0;
  let metCount = 0;
  const outGroups = groups.map((g) => {
    const bucket = byId.get(g.id);
    const setsN = bucket.sets;
    const daysN = bucket.days.size;
    const target = liveTarget(targets[g.id]);
    const disp = displayForGroup({ sets: setsN, days: daysN, target, prefix });
    if (target) {
      withTarget += 1;
      if (disp.met) metCount += 1;
    }
    return {
      id: g.id,
      name: g.name,
      solo: Boolean(g.solo),
      sets: setsN,
      days: daysN,
      target,
      num: disp.num,
      den: disp.den,
      unitLabel: disp.unitLabel,
      ring: disp.ring,
      met: disp.met,
      fallback: disp.fallback,
      row: disp.row,
      text: disp.text,
      aria: disp.aria,
      sheetValue: disp.sheetValue,
      sheetSub: disp.sheetSub,
    };
  });

  const totalSets = [...countedEntries].reduce((sum, k) => {
    const parsed = parseSetSpec(sets[k]?.v);
    return sum + parsed.reduce((s, p) => s + (p.count || 1), 0);
  }, 0);

  const tileSub = withTarget > 0
    ? `${fmtVol(totalSets)} เซ็ต · ถึงเป้า ${metCount}/${withTarget} กลุ่ม`
    : `${fmtVol(totalSets)} เซ็ต`;
  const kpi = withTarget > 0
    ? `รวม ${fmtVol(totalSets)} เซ็ต · ถึงเป้า ${metCount}/${withTarget} กลุ่ม`
    : `รวม ${fmtVol(totalSets)} เซ็ต · ยังไม่ได้ตั้งเป้า`;
  const range = `${formatMuscleColDate(win.from)} – ${formatMuscleColDate(win.to)}`;
  const sub = win.mode === 'week' ? `${range} · จ–อา` : range;
  const tileAria = `ปริมาณ 7 วันล่าสุด · ${tileSub}`;

  return {
    window: win,
    groups: outGroups,
    totalSets,
    withTarget,
    metCount,
    kpi,
    tileSub,
    tileAria,
    sub,
  };
}

function validDateKey(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key || ''))) return false;
  const d = new Date(`${key}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key;
}

/** Today in Asia/Bangkok, independent of the device time zone. */
export function bangkokToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * Per-region logged sets and training history, using the same primary-muscle
 * resolution and visible rows as groupVolumes(). Each entry is kept once.
 */
export function regionVolumes(tree, todayKey, { mode = '7d' } = {}) {
  const win = volumeWindow(todayKey, mode);
  if (!win) return { window: null, today: todayKey, entries: [], marks: [], regions: {} };
  const t = normalizeMuscleTree(tree);
  const layout = toMuscleLayout(t).tree;
  const groups = muscleTableGroups(layout);
  const visible = new Set(groups.flatMap((g) => g.keys));
  const custom = new Map(layout.nodes.filter((n) => isCustomMuscleId(n.id)).map((n) => [n.id, n]));
  const moves = new Map();

  const expand = (ids) => [...new Set(ids.filter((id) => visible.has(id)).flatMap((id) => {
    if (isCustomMuscleId(id)) {
      const n = custom.get(id);
      return n ? [...(n.p || [])].flatMap(mapRegionsOf) : [];
    }
    return mapRegionsOf(id);
  }))];

  const entries = [];
  for (const [k, entry] of Object.entries(t.sets || {})) {
    const logged = loggedSet(k, entry);
    if (!logged) continue;
    const { rowId, dateKey, v } = logged;
    if (!validDateKey(dateKey) || dateKey > todayKey) continue;
    if (entry.deleted || entry.deletedAt) continue;
    const count = loggedSetCount(v);
    if (!(count > 0)) continue;
    let primary;
    if (rowId.startsWith('m:')) {
      const name = rowId.slice(2);
      if (!moves.has(name)) moves.set(name, expand(primaryMoveRegions(name).p || []));
      primary = moves.get(name);
    } else {
      const rid = regionOfLeaf(rowId) || (isCustomMuscleId(rowId) ? rowId : '');
      primary = rid ? expand([rid]) : [];
    }
    if (!primary.length) continue;
    entries.push({ key: k, date: dateKey, count, regions: [...primary], recent: inWindow(dateKey, win, todayKey) });
  }

  const marks = [];
  for (const [rid, byDate] of regionMarks(layout)) {
    if (!visible.has(rid)) continue;
    const regions = expand([rid]);
    if (!regions.length) continue;
    for (const [date, mark] of byDate) {
      if (mark !== MARK_MAIN || !validDateKey(date) || date > todayKey) continue;
      marks.push({ date, regions });
    }
  }

  const result = { window: win, today: todayKey, entries, marks, regions: {} };
  const all = new Set([...entries, ...marks].flatMap((e) => e.regions));
  for (const rid of all) result.regions[rid] = summarizeRegions(result, [rid]);
  return result;
}

/** Aggregate several app regions, counting a compound exercise's sets only once. */
export function summarizeRegions(volume, regions) {
  const want = new Set(regions || []);
  let sets = 0;
  let last = '';
  for (const e of volume?.entries || []) {
    if (!e.regions.some((r) => want.has(r))) continue;
    if (e.recent) sets += e.count;
    if (e.date > last) last = e.date;
  }
  for (const m of volume?.marks || []) {
    if (m.date > last && m.regions.some((r) => want.has(r))) last = m.date;
  }
  return {
    sets,
    last: last || null,
    daysSince: last ? daysBetweenKeys(last, volume.today) : null,
  };
}
