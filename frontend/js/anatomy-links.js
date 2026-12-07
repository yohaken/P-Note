/**
 * Related content for a tapped muscle: app exercises (exercise-db.js p/s tags via app-map.json)
 * and chem.html entries. DOM-free and read-only (node tests import it).
 */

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
