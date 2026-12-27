/**
 * Related content for a tapped muscle: app exercises (exercise-db.js p/s tags via app-map.json)
 * and chem.html entries. DOM-free and read-only (node tests import it).
 */

const THAI_RE = /[\u0E00-\u0E7F]/;

/**
 * App region ids for a muscle, narrowed to the tapped part when app-map lists one.
 * @param {object} appMap app-map.json
 * @param {string|null} id anatomy JSON muscle id
 * @param {string|null} part English model part name
 */
export function appRegionsFor(appMap, id, part = null) {
  const m = id && appMap?.muscles?.[id];
  if (!m) return [];
  if (part && m.parts && m.parts[part]) return [...m.parts[part]];
  return [...(m.app || [])];
}

/**
 * Exercises whose primary (p) or secondary (s) tags hit `regions`. Curated app moves
 * (LIBRARY_IMAGE_IDS targets) and strength moves rank first; narrower moves before broad ones.
 * @returns {{ primary: object[], secondary: object[] }}
 */
export function exercisesFor(regions, db, libraryIds = {}) {
  const want = new Set(regions || []);
  if (!want.size || !Array.isArray(db)) return { primary: [], secondary: [] };
  const curated = new Set(Object.values(libraryIds || {}));
  const score = (e, tags) => (curated.has(e.id) ? 4 : 0) + (e.cat === 'strength' ? 2 : 0) - tags.length * 0.25 - (e.img?.length ? 0 : 1);
  const primary = [];
  const secondary = [];
  for (const e of db) {
    if ((e.p || []).some((r) => want.has(r))) primary.push(e);
    else if ((e.s || []).some((r) => want.has(r))) secondary.push(e);
  }
  const by = (tags) => (a, b) => score(b, b[tags]) - score(a, a[tags]) || String(a.th || a.en).localeCompare(String(b.th || b.en), 'th');
  primary.sort(by('p'));
  secondary.sort(by('s'));
  return { primary, secondary };
}

/** Display label for an exercise-db row (Thai name when present). */
export function exerciseLabel(e) {
  return e?.th || e?.en || '';
}

/** Short Thai gym label from aliases / established thai, never inventing names.thai. */
export function shortThaiName(rec) {
  if (!rec?.names) return '';
  const alias = (rec.names.aliases || []).find((a) => THAI_RE.test(a));
  return alias || rec.names.thai || rec.names.english || '';
}

function recOf(data, id) {
  return data?.get?.(id) || null;
}

function hasMesh(map, id) {
  return Object.values(map?.nodes || {}).some((n) => n.id === id);
}

function itemPresent(it, map, data) {
  if (it.overview) return true;
  const ids = it.muscleIds || (it.muscleId ? [it.muscleId] : []);
  return ids.some((id) => hasMesh(map, id) || recOf(data, id));
}

function copyItem(it) {
  return {
    ...it,
    muscleIds: it.muscleIds ? [...it.muscleIds] : (it.muscleId ? [it.muscleId] : []),
    regions: [...(it.regions || [])],
  };
}

/**
 * Apply anatomy-only p/s overrides and append curated extras. Does not mutate the shared DB.
 */
export function anatomyExerciseDb(db, sidecar) {
  const over = sidecar?.exerciseOverrides || {};
  const extras = sidecar?.extraExercises || [];
  const out = (db || []).map((e) => {
    const o = over[e.id];
    return o ? { ...e, p: [...(o.p || e.p || [])], s: [...(o.s || e.s || [])] } : e;
  });
  const seen = new Set(out.map((e) => e.id));
  for (const x of extras) {
    if (!x?.id || seen.has(x.id)) continue;
    seen.add(x.id);
    out.push({ ...x, p: [...(x.p || [])], s: [...(x.s || [])], img: [...(x.img || [])] });
  }
  return out;
}

/**
 * Region chip strip. First pill is a region overview; remaining pills are anatomical sub-muscles
 * that map to real meshes / JSON records.
 */
export function regionStrip(region, { map, appMap, data, sidecar } = {}) {
  const spec = sidecar?.regions?.[region];
  if (!spec?.items?.length) return null;
  const items = spec.items.filter((it) => itemPresent(it, map, data)).map((it) => {
    const row = copyItem(it);
    if (row.overview) row.regions = [...(spec.overviewRegions || [])];
    if (!row.regions.length && row.muscleId) row.regions = appRegionsFor(appMap, row.muscleId, row.part);
    return row;
  });
  return items.length ? { group: region, title: spec.title, thai: spec.thai, view: spec.view || 'front', items } : null;
}

function regionOfMuscle(id, { map, data, sidecar }) {
  const rec = recOf(data, id);
  if (rec?.region) return rec.region;
  const node = Object.values(map?.nodes || {}).find((n) => n.id === id);
  if (node?.region) return node.region;
  for (const [region, spec] of Object.entries(sidecar?.regions || {})) {
    if ((spec.items || []).some((it) => it.muscleId === id || (it.muscleIds || []).includes(id))) return region;
  }
  return null;
}

/**
 * Horizontal sub-muscle strip for a tapped muscle: the full region strip, not gym-slang parts.
 */
export function stripFor(id, { map, appMap, data, sidecar } = {}) {
  if (!id) return null;
  const region = regionOfMuscle(id, { map, data, sidecar });
  if (region && sidecar?.regions?.[region]) return regionStrip(region, { map, appMap, data, sidecar });
  return null;
}

/** Which strip item matches the current selection. */
export function stripSelectionKey(strip, sel) {
  if (!strip?.items?.length || !sel) return strip?.items?.[0]?.key || null;
  if (sel.stripKey && strip.items.some((it) => it.key === sel.stripKey)) return sel.stripKey;
  if (sel.fiber) {
    const hit = strip.items.find((it) => it.fiber === sel.fiber && it.muscleId === sel.recId);
    if (hit) return hit.key;
  }
  if (sel.part) {
    const hit = strip.items.find((it) => it.part === sel.part && (!it.muscleId || it.muscleId === sel.recId));
    if (hit) return hit.key;
    const match = strip.items.find((it) => it.partMatch && String(sel.part).includes(it.partMatch) && it.muscleId === sel.recId);
    if (match) return match.key;
  }
  const whole = strip.items.find((it) => !it.overview && it.muscleId === sel.recId && !it.part && !it.partMatch && !it.fiber);
  if (whole) return whole.key;
  const any = strip.items.find((it) => !it.overview && (it.muscleId === sel.recId || (it.muscleIds || []).includes(sel.recId)));
  if (any) return any.key;
  const overview = strip.items.find((it) => it.overview);
  return overview?.key || strip.items[0].key;
}

function byIds(db, ids) {
  const map = new Map((db || []).map((e) => [e.id, e]));
  const rows = [];
  const seen = new Set();
  for (const id of ids || []) {
    const e = map.get(id);
    if (!e || seen.has(e.id)) continue;
    seen.add(e.id);
    rows.push(e);
  }
  return rows;
}

/**
 * Sub-muscle exercise cards: explicit mapping first, then region tags, then parent-group fallback.
 */
export function exercisesForItem(item, db, sidecar, libraryIds = {}) {
  if (!item) return [];
  const spec = sidecar?.subExercises?.[item.key];
  const primary = byIds(db, spec?.primary);
  const seen = new Set(primary.map((e) => e.id));
  const regions = spec?.fallbackRegions || item.regions || [];
  const { primary: tagP, secondary: tagS } = exercisesFor(regions, db, libraryIds);
  const rows = [...primary];
  for (const e of [...tagP, ...tagS]) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    rows.push(e);
    if (rows.length >= 20) break;
  }
  return rows.slice(0, 20);
}

/**
 * chem.html links: the muscle's own `chemIds` first, then the skeletal-muscle-wide list.
 * Only ids present in the chem manifest are returned.
 * @returns {{ id: string, label: string, why: string, href: string, scope: 'muscle'|'skeletal' }[]}
 */
export function chemLinksFor(rec, appMap, chemIds) {
  const exists = new Set(chemIds || []);
  const general = appMap?.chem?.skeletalMuscle || [];
  const byId = new Map(general.map((c) => [c.id, c]));
  const out = [];
  const seen = new Set();
  for (const id of rec?.chemIds || []) {
    if (!exists.has(id) || seen.has(id)) continue;
    seen.add(id);
    const g = byId.get(id);
    out.push({ id, label: g?.label || id, why: g?.why || '', href: `chem.html#${encodeURIComponent(id)}`, scope: 'muscle' });
  }
  for (const c of general) {
    if (!exists.has(c.id) || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push({ id: c.id, label: c.label, why: c.why, href: `chem.html#${encodeURIComponent(c.id)}`, scope: 'skeletal' });
  }
  return out;
}

/** App regions trained by one model mesh. Bones and unmapped meshes return []. */
export function meshTrainingRegions(name, { map, appMap, sidecar } = {}) {
  const node = map?.nodes?.[name];
  if (!node?.id) return [];
  const base = String(name).replace(/\.(l|r)$/, '');
  const direct = appRegionsFor(appMap, node.id, node.part || null);
  if (direct.length) return direct;
  const out = new Set();
  for (const spec of Object.values(sidecar?.regions || {})) {
    for (const it of spec.items || []) {
      if (it.overview || !it.regions?.length) continue;
      const ids = it.muscleIds || (it.muscleId ? [it.muscleId] : []);
      if (!ids.includes(node.id)) continue;
      if (it.part && it.part !== base && it.part !== node.part) continue;
      if (it.partMatch && !base.includes(it.partMatch) && !String(node.part || '').includes(it.partMatch)) continue;
      for (const r of it.regions) out.add(r);
    }
  }
  return [...out];
}

/** App regions for the muscle, sub-muscle, or region shown in the bottom sheet. */
export function selectionTrainingRegions({ sel, strip, stripKey, rec, map, appMap, sidecar } = {}) {
  if (!sel && !strip) return [];
  if (sel?.unit?.kind === 'bone' || rec?.kind === 'bone') return [];
  const item = strip?.items?.find((it) => it.key === stripKey);
  if (item?.overview) return [...(sidecar?.regions?.[strip.group]?.overviewRegions || item.regions || [])];
  if (item) {
    if (item.regions?.length) return [...item.regions];
    const ids = item.muscleIds || (item.muscleId ? [item.muscleId] : []);
    return [...new Set(ids.flatMap((id) => appRegionsFor(appMap, id, item.part || null)))];
  }
  const id = sel?.recId || rec?.id || sel?.unit?.id;
  if (!id) return [];
  if (sel?.part) {
    const name = [sel.part, `${sel.part}.l`, `${sel.part}.r`].find((n) => map?.nodes?.[n]?.id === id);
    if (name) return meshTrainingRegions(name, { map, appMap, sidecar });
  }
  const direct = appRegionsFor(appMap, id);
  if (direct.length) return direct;
  const out = new Set();
  for (const [name, node] of Object.entries(map?.nodes || {})) {
    if (node.id === id) for (const r of meshTrainingRegions(name, { map, appMap, sidecar })) out.add(r);
  }
  return [...out];
}
