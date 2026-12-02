/**
 * Today's training suggestion from rest data only. Never writes.
 */
import {
  BEGINNER_GROUPS,
  EXERCISE_LIBRARY,
  libraryExerciseByName,
  restRemaining,
} from './muscle-map.js?v=377';
import {
  toMuscleLayout,
  regionRestMaps,
  leastRecoveredRegion,
  muscleTableGroups,
  shortGroupLabel,
  restStep,
  formatMuscleColDate,
  REST_SCALE_DAYS,
} from './muscle-tree.js?v=377';

function fmtRest(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function addDays(dateKey, n) {
  const [y, m, d] = String(dateKey).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

function pickMove(t, g, todayKey) {
  const regionSet = new Set(g.keys.filter((k) => !String(k).startsWith('um-')));
  const cutoff = addDays(todayKey, -60);
  const logged = [];
  Object.entries(t.moveLog || {}).forEach(([dk, entry]) => {
    if (dk < cutoff || dk > todayKey) return;
    (entry?.names || []).forEach((name) => {
      const lib = libraryExerciseByName(name);
      if (!lib || !lib.p?.[0] || !regionSet.has(lib.p[0])) return;
      logged.push({ dk, lib });
    });
  });
  logged.sort((a, b) => (a.dk < b.dk ? 1 : a.dk > b.dk ? -1 : 0));
  if (logged[0]) {
    const lib = logged[0].lib;
    return { id: lib.id, name: lib.name, eq: lib.eq || '', p: [...(lib.p || [])] };
  }
  const seed = BEGINNER_GROUPS.find((x) => x.id === g.id);
  if (seed) {
    for (const name of seed.moves) {
      const lib = libraryExerciseByName(name);
      if (lib) return { id: lib.id, name: lib.name, eq: lib.eq || '', p: [...(lib.p || [])] };
    }
  }
  const libHit = EXERCISE_LIBRARY.find((e) => e.p?.[0] && regionSet.has(e.p[0]));
  if (libHit) return { id: libHit.id, name: libHit.name, eq: libHit.eq || '', p: [...(libHit.p || [])] };
  return null;
}

function demotionReason(days) {
  if (days === 0) return 'วันนี้โดนรอง';
  return `โดนรองเมื่อ ${days} วันก่อน`;
}

/**
 * @param {object} tree  raw or normalized calorie.muscleTree
 * @param {string} todayKey  YYYY-MM-DD
 * @param {{ max?: number, planIds?: string[] }} [opts]
 */
export function suggestToday(tree, todayKey, { max = 3, planIds = [] } = {}) {
  const t = toMuscleLayout(tree).tree;
  const { main, any } = regionRestMaps(t, todayKey);
  const beginnerIds = new Set(BEGINNER_GROUPS.map((g) => g.id));
  const groups = muscleTableGroups(t).filter((g) => beginnerIds.has(g.id));
  const tableOrder = new Map(groups.map((g, i) => [g.id, i]));

  const ready = [];
  const waits = [];

  groups.forEach((g) => {
    const best = leastRecoveredRegion(g.keys, main);
    if (!best) return;
    const left = restRemaining(best.info.days, best.info.rest);
    if (left == null) return;
    const step = restStep(t.restScale, best.info.days);
    const stepOut = step
      ? { label: step.label, tone: step.tone, fade: step.fade || 0 }
      : { label: '', tone: 'slate', fade: 0 };

    if (left > 0) {
      const daysLeft = Math.ceil(left);
      waits.push({
        groupId: g.id,
        name: g.name,
        short: shortGroupLabel(t, g.id, { max: 6 }),
        daysLeft,
        readyOn: addDays(todayKey, daysLeft),
        step: stepOut,
      });
      return;
    }

    let demoted = false;
    let demoteDays = null;
    g.keys.forEach((rid) => {
      const info = any.get(rid);
      if (!info || info.via !== 's') return;
      const rem = restRemaining(info.days, info.rest);
      if (rem != null && rem > 0) {
        demoted = true;
        if (demoteDays == null || info.days < demoteDays) demoteDays = info.days;
      }
    });

    const days = best.info.days;
    const rest = best.info.rest;
    const last = best.info.last;
    const reasons = [
      `พัก ${days} วัน · ต้องพัก ${fmtRest(rest)}`,
      `ล่าสุด ${formatMuscleColDate(last)}`,
    ];
    if (demoted) reasons.push(demotionReason(demoteDays ?? 0));

    const move = pickMove(t, g, todayKey);
    ready.push({
      groupId: g.id,
      name: g.name,
      short: shortGroupLabel(t, g.id, { max: 10 }),
      days,
      rest,
      last,
      step: stepOut,
      demoted,
      reasons,
      move,
      inPlan: Boolean(move && planIds.includes(move.id)),
      _capDays: Math.min(days, REST_SCALE_DAYS - 1),
      _order: tableOrder.get(g.id) ?? 999,
    });
  });

  waits.sort((a, b) => a.daysLeft - b.daysLeft || (tableOrder.get(a.groupId) ?? 999) - (tableOrder.get(b.groupId) ?? 999));
  ready.sort((a, b) => {
    if (a.demoted !== b.demoted) return a.demoted ? 1 : -1;
    if (b._capDays !== a._capDays) return b._capDays - a._capDays;
    return a._order - b._order;
  });

  const picks = ready.slice(0, max).map(({ _capDays, _order, ...rest }) => rest);
  return {
    picks,
    waits,
    empty: !picks.length && !waits.length,
  };
}
