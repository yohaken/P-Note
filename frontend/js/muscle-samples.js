/**
 * Sample (template) exercises for user-added muscle rows (um-*): the ท่าไกด์ search plus
 * suggestions from the row's name. Pure — no DOM, storage or clock.
 */
import {
  ALL_EXERCISES,
  EXERCISE_LIBRARY,
  BEGINNER_GROUPS,
  MUSCLE_REGIONS,
  EQUIPMENT_TH,
  regionById,
  exercisesForRegion,
  guessMusclesFromName,
  libraryExerciseByName,
  curatedLibraryId,
  mapRegionsOf,
} from './muscle-map.js?v=392';

export const SAMPLE_SHOWN = 6;
export const SAMPLE_MORE_MAX = 30;
export const SAMPLE_SEARCH_LIMIT = 20;

/**
 * Loose key so common spellings meet: no spaces/dashes, no tone marks or ์,
 * ช/ต/ส/ซ→ท, ค→ก, doubled ล collapsed (สควอช = สควอส = สควอท, ดัมเบลล์ = ดัมเบล).
 */
export const normQ = (s) => String(s || '')
  .toLowerCase()
  .replace(/[\s\-_/().,·]+/g, '')
  .replace(/[\u0E47-\u0E4E]/g, '')
  .replace(/[ชตสซศษ]/g, 'ท')
  .replace(/ค/g, 'ก')
  .replace(/ลล/g, 'ล');

const nameKeys = new Map();
function keysOf(e) {
  if (!nameKeys.has(e.id)) {
    const words = [e.name, e.en, ...(e.aka || [])].map(normQ).filter(Boolean);
    const areas = e.p.flatMap((id) => [regionById(id)?.name, ...(regionById(id)?.aka || []), ...BEGINNER_GROUPS.filter((g) => g.regions.includes(id)).map((g) => g.name)])
      .map(normQ).filter(Boolean);
    nameKeys.set(e.id, { words, areas });
  }
  return nameKeys.get(e.id);
}

/** 0 exact name · 1 name starts with · 2 name contains · 3/4 main muscle or group contains (4 = photo-db move) · -1 no match. */
function rankOf(e, key) {
  const { words, areas } = keysOf(e);
  if (words.some((n) => n === key)) return 0;
  if (words.some((n) => n.startsWith(key))) return 1;
  if (words.some((n) => n.includes(key))) return 2;
  if (areas.some((n) => n.includes(key))) return e.extra ? 4 : 3;
  return -1;
}

/** ท่าไกด์ search: Thai name, English name and aka first, then main-muscle / group names. */
export function searchExercises(q, list = ALL_EXERCISES) {
  const key = normQ(q);
  if (!key) return [];
  return list
    .map((e, i) => ({ e, r: rankOf(e, key), i }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.e);
}

const EX_BY_ID = new Map(ALL_EXERCISES.map((e) => [e.id, e]));

/** Library move for a stored sample id (null when this build doesn't know it). */
export function sampleById(id) {
  const k = String(id || '');
  return EX_BY_ID.get(k) || EX_BY_ID.get(curatedLibraryId(k)) || null;
}

export function sampleMeta(e) {
  return [e?.en, EQUIPMENT_TH[e?.eq] || ''].filter(Boolean).join(' · ');
}

const STARTER_IDS = new Set(BEGINNER_GROUPS.flatMap((g) => g.moves).map((n) => libraryExerciseByName(n)?.id).filter(Boolean));

/**
 * Curated moves that work a region as a main muscle: beginner starters, then moves led by it, then the rest.
 * A shared zone no library move targets (ไหล่หลัง-สะบัก) offers the moves of the regions it is drawn with.
 */
function regionSamples(rid) {
  const tier = (e) => (STARTER_IDS.has(e.id) ? 0 : e.p[0] === rid ? 1 : 2);
  const out = exercisesForRegion(rid)
    .filter((e) => e.role === 'p')
    .map((e, i) => ({ e: EX_BY_ID.get(e.id), i }))
    .filter((x) => x.e)
    .sort((a, b) => tier(a.e) - tier(b.e) || a.i - b.i)
    .map((x) => x.e);
  if (out.length) return out;
  const via = mapRegionsOf(rid).filter((x) => x !== rid);
  return via.length ? interleave(via.map(regionSamples)) : [];
}

/** a1, b1, a2, b2 … without repeats. */
function interleave(lists) {
  const out = [];
  const seen = new Set();
  const n = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < n; i++) {
    lists.forEach((l) => {
      const e = l[i];
      if (e && !seen.has(e.id)) { seen.add(e.id); out.push(e); }
    });
  }
  return out;
}

/**
 * Sample moves for a row name inside a group.
 *   region: the name is (or reads as) a muscle → that muscle's main moves
 *   name:   no muscle, but guide moves have a similar name
 *   group:  nothing matched (or no name yet) → the fixed group's starter moves
 *   none:   nothing to offer
 * @returns {{ kind: 'region'|'name'|'group'|'none', regions: string[], head: string, hint: string, list: object[] }}
 */
export function sampleSuggestions(name, { groupId = '', groupName = '' } = {}) {
  const typed = String(name || '').replace(/\s+/g, ' ').trim();
  const key = normQ(typed);
  const group = BEGINNER_GROUPS.find((g) => g.id === groupId) || null;
  const label = String(groupName || group?.name || '').trim();
  if (key) {
    const exact = MUSCLE_REGIONS.filter((r) => [r.name, ...(r.aka || [])].some((n) => normQ(n) === key)).map((r) => r.id);
    // The group only helps a name that already reads as a muscle (หลัง in ไหล่ → ไหล่หลัง).
    const regions = exact.length
      ? exact
      : guessMusclesFromName(typed, '').p.length ? guessMusclesFromName(typed, group?.name || label).p : [];
    if (regions.length) {
      const named = EXERCISE_LIBRARY.filter((e) => rankOf(e, key) === 0);
      const list = interleave([named]).concat(interleave(regions.map(regionSamples)).filter((e) => !named.includes(e)));
      if (list.length) {
        return { kind: 'region', regions, head: `ท่าตัวอย่าง · ตรงกับ「${regions.map((r) => regionById(r).name).join(' · ')}」`, hint: '', list };
      }
    }
    const byName = searchExercises(typed, EXERCISE_LIBRARY);
    if (byName.length) return { kind: 'name', regions: [], head: `ท่าตัวอย่าง · ชื่อใกล้เคียง「${typed}」`, hint: '', list: byName };
  }
  const starters = group ? group.moves.map((n) => libraryExerciseByName(n)).filter(Boolean) : [];
  if (starters.length) return { kind: 'group', regions: [], head: `ท่ายอดนิยมในกลุ่ม「${label}」`, hint: '', list: starters };
  return {
    kind: 'none',
    regions: [],
    head: '',
    hint: key ? `ยังไม่มีท่าตัวอย่างที่ตรงกับ「${typed}」 · ค้นหาท่าอื่นได้ที่ช่องด้านบน` : 'พิมพ์ชื่อกล้าม แล้วท่าตัวอย่างจะขึ้นตรงนี้',
    list: [],
  };
}

/**
 * Everything the sheet lists. Picked moves stay on top in pick order (ids this build doesn't
 * know are kept in `picked` but not shown); the rest is the search result, else the suggestions.
 * @returns {{ kind: string, pinned: object[], head: string, hint: string, rows: object[], more: number, total: number }}
 */
export function sampleListModel({ picked = [], name = '', groupId = '', groupName = '', query = '', showAll = false } = {}) {
  const pinned = [];
  picked.forEach((id) => {
    const e = sampleById(id);
    if (e && !pinned.includes(e)) pinned.push(e);
  });
  const q = String(query || '').replace(/\s+/g, ' ').trim();
  let kind; let head; let hint = ''; let all; let cut;
  if (normQ(q)) {
    all = searchExercises(q, ALL_EXERCISES);
    kind = 'search';
    head = all.length ? `ผลค้นหา「${q}」 · ${all.length} ท่า` : '';
    hint = all.length
      ? (all.length > SAMPLE_SEARCH_LIMIT ? `แสดง ${SAMPLE_SEARCH_LIMIT} จาก ${all.length} ท่า · พิมพ์ให้เจาะจงขึ้น` : '')
      : `ไม่พบท่า「${q}」`;
    cut = SAMPLE_SEARCH_LIMIT;
  } else {
    const s = sampleSuggestions(name, { groupId, groupName });
    ({ kind, head, hint } = s);
    all = s.list;
    cut = showAll ? SAMPLE_MORE_MAX : SAMPLE_SHOWN;
  }
  const rest = all.filter((e) => !pinned.includes(e));
  const rows = rest.slice(0, cut);
  const more = kind === 'search' || showAll ? 0 : Math.min(rest.length, SAMPLE_MORE_MAX) - rows.length;
  return { kind, pinned, head, hint, rows, more, total: all.length };
}
