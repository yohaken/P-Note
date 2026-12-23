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

function partsOf(map, id) {
  const out = [];
  const seen = new Set();
  for (const n of Object.values(map?.nodes || {})) {
    if (n.id !== id || !n.part || seen.has(n.part)) continue;
    seen.add(n.part);
    out.push({ part: n.part, layer: n.layer || 'shell' });
  }
  return out;
}

function item({ key, label, muscleId, part = null, regions, layer = null }) {
  return { key, label, muscleId, part, regions: [...(regions || [])], layer };
}

function partItem(map, appMap, muscleId, partName, label) {
  const found = partsOf(map, muscleId).find((p) => p.part === partName);
  if (!found) return null;
  return item({
    key: `${muscleId}:${partName}`,
    label,
    muscleId,
    part: partName,
    regions: appRegionsFor(appMap, muscleId, partName),
    layer: found.layer === 'deep' ? 'deep' : null,
  });
}

function muscleItem(appMap, data, muscleId, label) {
  const rec = recOf(data, muscleId);
  return item({
    key: `${muscleId}:all`,
    label: label || shortThaiName(rec) || rec?.names?.english || muscleId,
    muscleId,
    part: null,
    regions: appRegionsFor(appMap, muscleId),
    layer: rec?.layer === 'deep-muscles' ? 'deep' : null,
  });
}

function compact(items) {
  return items.filter(Boolean);
}

function pecStrip(map, appMap, data) {
  const id = 'musculus-pectoralis-major';
  const rec = recOf(data, id);
  return compact([
    item({ key: `${id}:all`, label: 'ทั้งอก', muscleId: id, regions: appRegionsFor(appMap, id) }),
    partItem(map, appMap, id, 'Clavicular head of pectoralis major muscle', 'อกบน'),
    partItem(map, appMap, id, 'Sternocostal head of pectoralis major muscle', 'อกกลาง'),
    partItem(map, appMap, id, 'Abdominal part of pectoralis major muscle', 'อกล่าง'),
  ]);
}

function deltStrip(map, appMap) {
  const id = 'musculus-deltoideus';
  return compact([
    item({ key: `${id}:all`, label: 'ไหล่', muscleId: id, regions: appRegionsFor(appMap, id) }),
    partItem(map, appMap, id, 'Clavicular part of deltoid muscle', 'ไหล่หน้า'),
    partItem(map, appMap, id, 'Acromial part of deltoid muscle', 'ไหล่ข้าง'),
    partItem(map, appMap, id, 'Scapular spinal part of deltoid muscle', 'ไหล่หลัง'),
  ]);
}

function trapsStrip(map, appMap) {
  const id = 'musculus-trapezius';
  return compact([
    item({ key: `${id}:all`, label: 'บ่า', muscleId: id, regions: appRegionsFor(appMap, id) }),
    partItem(map, appMap, id, 'Descending part of trapezius muscle', 'ส่วนบน'),
    partItem(map, appMap, id, 'Transverse part of trapezius muscle', 'ส่วนกลาง'),
    partItem(map, appMap, id, 'Ascending part of trapezius muscle', 'ส่วนล่าง'),
  ]);
}

function quadsStrip(map, appMap, data) {
  const id = 'musculus-quadriceps-femoris';
  const rec = recOf(data, id);
  const abbr = rec?.names?.abbreviations || [];
  return compact([
    item({ key: `${id}:all`, label: 'ทั้งมัด', muscleId: id, regions: appRegionsFor(appMap, id) }),
    partItem(map, appMap, id, 'Rectus femoris muscle', abbr.includes('RF') ? 'RF' : 'Rectus femoris'),
    partItem(map, appMap, id, 'Vastus lateralis muscle', abbr.includes('VL') ? 'VL' : 'Vastus lateralis'),
    partItem(map, appMap, id, 'Vastus medialis muscle', abbr.includes('VM') ? 'VM' : 'Vastus medialis'),
    partItem(map, appMap, id, 'Vastus intermedius muscle', abbr.includes('VI') ? 'VI' : 'Vastus intermedius'),
  ]);
}

function bicepsStrip(map, appMap, data) {
  const id = 'musculus-biceps-brachii';
  return compact([
    muscleItem(appMap, data, id, shortThaiName(recOf(data, id)) || 'Biceps brachii'),
    partItem(map, appMap, id, 'Long head of biceps brachii', 'หัวยาว'),
    partItem(map, appMap, id, 'Short head of biceps brachii', 'หัวสั้น'),
  ]);
}

function tricepsStrip(map, appMap, data) {
  const id = 'musculus-triceps-brachii';
  return compact([
    muscleItem(appMap, data, id, shortThaiName(recOf(data, id)) || 'Triceps brachii'),
    partItem(map, appMap, id, 'Long head of triceps brachii', 'หัวยาว'),
    partItem(map, appMap, id, 'Lateral head of triceps brachii', 'หัวข้าง'),
    partItem(map, appMap, id, 'Medial head of triceps brachii', 'หัวใน'),
  ]);
}

function gastrocStrip(map, appMap, data) {
  const id = 'musculus-gastrocnemius';
  return compact([
    muscleItem(appMap, data, id, shortThaiName(recOf(data, id)) || 'Gastrocnemius'),
    partItem(map, appMap, id, 'Medial head of gastrocnemius', 'หัวใน'),
    partItem(map, appMap, id, 'Lateral head of gastrocnemius', 'หัวนอก'),
    hasMesh(map, 'musculus-soleus') ? muscleItem(appMap, data, 'musculus-soleus') : null,
  ]);
}

function bicepsFemorisStrip(map, appMap, data) {
  const id = 'musculus-biceps-femoris';
  return compact([
    muscleItem(appMap, data, id),
    partItem(map, appMap, id, 'Long head of biceps femoris', 'หัวยาว'),
    partItem(map, appMap, id, 'Short head of biceps femoris', 'หัวสั้น'),
  ]);
}

const HAMSTRING_IDS = ['musculus-biceps-femoris', 'musculus-semitendinosus', 'musculus-semimembranosus'];
const GLUTE_IDS = ['musculus-gluteus-maximus', 'musculus-gluteus-medius', 'musculus-gluteus-minimus', 'musculus-tensor-fasciae-latae'];
const BACK_LATS = ['musculus-latissimus-dorsi', 'musculus-teres-major'];
const BACK_MID = ['musculus-trapezius', 'musculus-rhomboideus-major', 'musculus-rhomboideus-minor'];
const BACK_LOW = ['musculus-erector-spinae', 'musculus-quadratus-lumborum'];
const CORE_IDS = ['musculus-rectus-abdominis', 'musculus-obliquus-externus-abdominis', 'musculus-obliquus-internus-abdominis', 'musculus-iliopsoas'];
const CALF_IDS = ['musculus-gastrocnemius', 'musculus-soleus'];

function siblingStrip(map, appMap, data, ids, labels = {}) {
  return compact(ids.filter((id) => hasMesh(map, id) || recOf(data, id)).map((id) => muscleItem(appMap, data, id, labels[id])));
}

function backStrip(map, appMap) {
  const regions = appMap?.appRegions || {};
  return compact([
    item({
      key: 'back:lats',
      label: regions.lats || 'ปีก',
      muscleId: 'musculus-latissimus-dorsi',
      regions: appRegionsFor(appMap, 'musculus-latissimus-dorsi'),
    }),
    item({
      key: 'back:mid',
      label: regions['mid-back'] || 'กลางหลัง',
      muscleId: 'musculus-trapezius',
      regions: ['mid-back'],
    }),
    item({
      key: 'back:low',
      label: regions['lower-back'] || 'หลังล่าง',
      muscleId: 'musculus-erector-spinae',
      regions: appRegionsFor(appMap, 'musculus-erector-spinae'),
      layer: 'deep',
    }),
  ]);
}

function coreStrip(map, appMap) {
  const regions = appMap?.appRegions || {};
  return compact([
    hasMesh(map, 'musculus-rectus-abdominis') ? item({
      key: 'core:abs',
      label: regions.abs || 'หน้าท้อง',
      muscleId: 'musculus-rectus-abdominis',
      regions: appRegionsFor(appMap, 'musculus-rectus-abdominis'),
      layer: 'deep',
    }) : null,
    item({
      key: 'core:obliques',
      label: regions.obliques || 'ท้องข้าง',
      muscleId: 'musculus-obliquus-externus-abdominis',
      regions: appRegionsFor(appMap, 'musculus-obliquus-externus-abdominis'),
    }),
    hasMesh(map, 'musculus-iliopsoas') ? item({
      key: 'core:hip',
      label: regions['hip-flexor'] || 'สะโพกหน้า',
      muscleId: 'musculus-iliopsoas',
      regions: appRegionsFor(appMap, 'musculus-iliopsoas'),
      layer: 'deep',
    }) : null,
  ]);
}

function calvesGroupStrip(map, appMap, data) {
  return compact([
    hasMesh(map, 'musculus-gastrocnemius') ? muscleItem(appMap, data, 'musculus-gastrocnemius') : null,
    partItem(map, appMap, 'musculus-gastrocnemius', 'Medial head of gastrocnemius', 'หัวใน'),
    partItem(map, appMap, 'musculus-gastrocnemius', 'Lateral head of gastrocnemius', 'หัวนอก'),
    hasMesh(map, 'musculus-soleus') ? muscleItem(appMap, data, 'musculus-soleus') : null,
  ]);
}

/**
 * Horizontal sub-muscle strip for a tapped muscle. Labels come from existing aliases,
 * app-map region names, JSON abbreviations, and Thai words already in the records.
 * @returns {{ group: string, items: object[] } | null}
 */
export function stripFor(id, { map, appMap, data } = {}) {
  if (!id) return null;
  const PART_STRIPS = {
    'musculus-pectoralis-major': () => pecStrip(map, appMap, data),
    'musculus-deltoideus': () => deltStrip(map, appMap),
    'musculus-trapezius': () => trapsStrip(map, appMap),
    'musculus-quadriceps-femoris': () => quadsStrip(map, appMap, data),
    'musculus-biceps-brachii': () => bicepsStrip(map, appMap, data),
    'musculus-triceps-brachii': () => tricepsStrip(map, appMap, data),
    'musculus-gastrocnemius': () => gastrocStrip(map, appMap, data),
    'musculus-biceps-femoris': () => bicepsFemorisStrip(map, appMap, data),
  };
  if (PART_STRIPS[id]) {
    const items = PART_STRIPS[id]();
    return items.length >= 2 ? { group: id, items } : null;
  }
  if (HAMSTRING_IDS.includes(id)) {
    const items = siblingStrip(map, appMap, data, HAMSTRING_IDS);
    return items.length >= 2 ? { group: 'hamstrings', items } : null;
  }
  if (GLUTE_IDS.includes(id)) {
    const items = siblingStrip(map, appMap, data, GLUTE_IDS);
    return items.length >= 2 ? { group: 'glutes', items } : null;
  }
  if ([...BACK_LATS, ...BACK_MID, ...BACK_LOW].includes(id) && id !== 'musculus-trapezius') {
    const items = backStrip(map, appMap);
    return items.length >= 2 ? { group: 'back', items } : null;
  }
  if (CORE_IDS.includes(id)) {
    const items = coreStrip(map, appMap);
    return items.length >= 2 ? { group: 'core', items } : null;
  }
  if (CALF_IDS.includes(id)) {
    const items = calvesGroupStrip(map, appMap, data);
    return items.length >= 2 ? { group: 'calves', items } : null;
  }
  const parts = partsOf(map, id);
  if (parts.length >= 2) {
    const rec = recOf(data, id);
    const items = [
      item({
        key: `${id}:all`,
        label: shortThaiName(rec) || rec?.names?.english || id,
        muscleId: id,
        regions: appRegionsFor(appMap, id),
      }),
      ...parts.map((p) => item({
        key: `${id}:${p.part}`,
        label: p.part.replace(/\s+of\s+.*$/i, '').replace(/\s+(muscle|head|part)$/i, ''),
        muscleId: id,
        part: p.part,
        regions: appRegionsFor(appMap, id, p.part),
        layer: p.layer === 'deep' ? 'deep' : null,
      })),
    ];
    return { group: id, items };
  }
  return null;
}

/** Which strip item matches the current selection. */
export function stripSelectionKey(strip, sel) {
  if (!strip?.items?.length || !sel) return strip?.items?.[0]?.key || null;
  if (sel.part) {
    const hit = strip.items.find((it) => it.part === sel.part && (!it.muscleId || it.muscleId === sel.recId));
    if (hit) return hit.key;
  }
  const whole = strip.items.find((it) => it.muscleId === sel.recId && !it.part);
  if (whole) return whole.key;
  const any = strip.items.find((it) => it.muscleId === sel.recId);
  return any?.key || strip.items[0].key;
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
