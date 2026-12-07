/**
 * Anatomy reference data: same-origin fetch of frontend/data/anatomy/*.json, model, layer lists, search.
 * DOM-free so node tests can import it. Schema: frontend/data/anatomy/README.md.
 */

function moduleBuild() {
  try { return new URL(import.meta.url).searchParams.get('v') || ''; } catch { return ''; }
}

export const PLACED_KINDS = ['muscle', 'fascia', 'bone', 'joint', 'organ', 'tissue'];

export class AnatomyLoadError extends Error {
  constructor(message, detail) {
    super(message);
    this.name = 'AnatomyLoadError';
    this.detail = detail || '';
  }
}

async function fetchJson(fetchImpl, url, label) {
  let res;
  try {
    res = await fetchImpl(url, { credentials: 'same-origin', cache: 'no-cache' });
  } catch (err) {
    throw new AnatomyLoadError('network', `${label}: ${err && err.message ? err.message : 'network error'}`);
  }
  if (!res || !res.ok) throw new AnatomyLoadError('http', `${label}: HTTP ${res ? res.status : '?'}`);
  try {
    return await res.json();
  } catch {
    throw new AnatomyLoadError('parse', `${label}: invalid JSON`);
  }
}

/**
 * @param {{ fetchImpl?: typeof fetch, base?: string, build?: string }} [opts]
 * @returns {Promise<ReturnType<typeof buildModel>>}
 */
export async function loadAnatomyData(opts = {}) {
  const fetchImpl = opts.fetchImpl || globalThis.fetch.bind(globalThis);
  const base = opts.base || new URL('../data/anatomy/', import.meta.url).href;
  const build = opts.build ?? moduleBuild();
  const withV = (file) => {
    const u = new URL(file, base);
    if (build) u.searchParams.set('v', build);
    return u.href;
  };
  const manifest = await fetchJson(fetchImpl, withV('manifest.json'), 'manifest.json');
  if (!manifest || !Array.isArray(manifest.files) || !manifest.files.length) {
    throw new AnatomyLoadError('manifest', 'manifest.json: files[] missing');
  }
  const docs = await Promise.all(manifest.files.map(async (file) => ({ file, doc: await fetchJson(fetchImpl, withV(file), file) })));
  return buildModel(docs);
}

/** @param {{ file: string, doc: { kind: string, region?: string, entries: Record<string, object> } }[]} docs */
export function buildModel(docs) {
  const entries = new Map();
  const byKind = {};
  for (const { file, doc } of docs) {
    if (!doc || typeof doc.entries !== 'object') continue;
    for (const [id, entry] of Object.entries(doc.entries)) {
      const rec = { ...entry, id, kind: entry.kind || doc.kind, file };
      entries.set(id, rec);
      (byKind[rec.kind] ||= []).push(rec);
    }
  }
  const list = (k) => byKind[k] || [];
  const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);
  const layers = [...list('layer')].sort(byOrder);
  const regions = [...list('region')].sort(byOrder);
  const levels = [...list('structure-level')].sort(byOrder);
  const musclesByRegion = new Map(regions.map((r) => [r.id, []]));
  for (const m of list('muscle')) {
    if (musclesByRegion.has(m.region)) musclesByRegion.get(m.region).push(m);
  }
  /** muscle id → [{ exercise, role, part }] generated from exercises.json */
  const exerciseUse = new Map();
  for (const ex of list('exercise')) {
    for (const role of ['primary', 'secondary']) {
      for (const item of ex[role] || []) {
        const mid = typeof item === 'string' ? item : item && item.id;
        const part = typeof item === 'object' && item ? item.part || null : null;
        if (!exerciseUse.has(mid)) exerciseUse.set(mid, []);
        exerciseUse.get(mid).push({ exercise: ex, role, part });
      }
    }
  }
  const meta = entries.get('page') || {};
  return {
    meta,
    entries,
    byKind,
    layers,
    regions,
    levels,
    musclesByRegion,
    exerciseUse,
    get: (id) => entries.get(id) || null,
    list,
  };
}

/** Structures that sit in `layerId` for `regionId`, generated from muscle/fascia/bone/joint/organ/tissue data. */
export function layerMembers(model, regionId, layerId) {
  const out = [];
  for (const m of model.list('muscle')) {
    const inRegion = m.region === regionId || (m.alsoIn || []).includes(regionId);
    if (!inRegion) continue;
    if (m.layer === layerId) {
      out.push({ rec: m, status: m.layerStatus || 'certain', note: m.layerNote || '', parts: [] });
      continue;
    }
    const parts = [...(m.heads || []), ...(m.members || [])].filter((p) => p.layer === layerId);
    if (parts.length) {
      out.push({ rec: m, status: 'partial', note: m.layerNote || '', parts: parts.map((p) => p.latin || p.english) });
    }
  }
  for (const kind of PLACED_KINDS) {
    if (kind === 'muscle') continue;
    for (const s of model.list(kind)) {
      if (s.layer === layerId && (s.regions || []).includes(regionId)) {
        out.push({ rec: s, status: s.layerStatus || 'certain', note: s.layerNote || '', parts: [] });
      }
    }
  }
  return out;
}

const THAI_MARKS = /[\u0E47-\u0E4E]/g;
const SEPARATORS = /[\s\-_.,/()·:;'"“”‘’[\]{}]+/g;

/** Lowercase, strip Latin diacritics and Thai tone/length marks, collapse punctuation to single spaces. */
export function normalizeSearch(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(THAI_MARKS, '')
    .toLowerCase()
    .replace(SEPARATORS, ' ')
    .trim();
}

function nameTerms(names) {
  if (!names) return [];
  return [names.latin, names.english, names.thai, ...(names.aliases || []), ...(names.abbreviations || [])];
}

/** Every string a record should be findable by. */
export function searchTerms(rec) {
  const terms = [rec.id, rec.id.replace(/-/g, ' '), ...nameTerms(rec.names), rec.label];
  for (const p of [...(rec.heads || []), ...(rec.members || [])]) terms.push(p.latin, p.english, p.thai);
  for (const x of rec.exercises || []) terms.push(x.name);
  if (rec.kind === 'exercise') terms.push(rec.name, rec.nameTh);
  if (rec.kind === 'claim') terms.push(rec.title);
  return terms.filter((t) => typeof t === 'string' && t.trim());
}

const SEARCH_KINDS = ['muscle', 'fascia', 'bone', 'joint', 'organ', 'tissue', 'layer', 'region',
  'structure-level', 'structure-part', 'exercise', 'claim'];

export function buildSearchIndex(model) {
  const index = [];
  for (const rec of model.entries.values()) {
    if (!SEARCH_KINDS.includes(rec.kind)) continue;
    const hay = searchTerms(rec).map(normalizeSearch).join(' | ');
    index.push({ id: rec.id, kind: rec.kind, hay, tight: hay.replace(/ /g, '') });
  }
  return index;
}

/** @returns {Set<string>|null} ids whose terms contain every query token; null for an empty query. */
export function searchIndex(index, query) {
  const tokens = normalizeSearch(query).split(' ').filter(Boolean);
  if (!tokens.length) return null;
  const hits = new Set();
  for (const row of index) {
    if (tokens.every((t) => row.hay.includes(t) || row.tight.includes(t))) hits.add(row.id);
  }
  return hits;
}

/** Primary display name: Thai when established, else English. */
export function displayName(rec) {
  if (!rec) return '';
  if (rec.kind === 'exercise') return rec.name;
  if (rec.kind === 'claim') return rec.title;
  const n = rec.names || {};
  return n.thai || n.english || rec.id;
}

/** "Trebs et al., 2010" for papers; explicit `short` for books/sites; else the citation head. */
export function shortCite(ref) {
  if (!ref) return '';
  if (ref.short) return ref.short;
  const c = String(ref.citation || '');
  const m = /^(.*?)\((\d{4})\)/.exec(c);
  if (m) {
    const authors = m[1].split(',').map((a) => a.trim()).filter(Boolean);
    const surname = (a) => a.replace(/\s+et al\.?$/, '').replace(/\s+[A-Z]{1,3}$/, '');
    if (/et al/.test(m[1]) || authors.length > 2) return `${surname(authors[0])} et al., ${m[2]}`;
    if (authors.length === 2) return `${surname(authors[0])} & ${surname(authors[1])}, ${m[2]}`;
    return `${surname(authors[0])}, ${m[2]}`;
  }
  return c.split('.')[0].slice(0, 48);
}
