/**
 * Chem reference data: same-origin fetch of frontend/data/chem/*.json, model + search.
 * DOM-free so node tests can import it.
 */

function moduleBuild() {
  try { return new URL(import.meta.url).searchParams.get('v') || ''; } catch { return ''; }
}

export class ChemLoadError extends Error {
  constructor(message, detail) {
    super(message);
    this.name = 'ChemLoadError';
    this.detail = detail || '';
  }
}

async function fetchJson(fetchImpl, url, label) {
  let res;
  try {
    res = await fetchImpl(url, { credentials: 'same-origin', cache: 'no-cache' });
  } catch (err) {
    throw new ChemLoadError('network', `${label}: ${err && err.message ? err.message : 'network error'}`);
  }
  if (!res || !res.ok) throw new ChemLoadError('http', `${label}: HTTP ${res ? res.status : '?'}`);
  try {
    return await res.json();
  } catch {
    throw new ChemLoadError('parse', `${label}: invalid JSON`);
  }
}

/**
 * @param {{ fetchImpl?: typeof fetch, base?: string, build?: string }} [opts]
 */
export async function loadChemData(opts = {}) {
  const fetchImpl = opts.fetchImpl || globalThis.fetch.bind(globalThis);
  const base = opts.base || new URL('../data/chem/', import.meta.url).href;
  const build = opts.build ?? moduleBuild();
  const withV = (file) => {
    const u = new URL(file, base);
    if (build) u.searchParams.set('v', build);
    return u.href;
  };
  const manifest = await fetchJson(fetchImpl, withV('manifest.json'), 'manifest.json');
  if (!manifest || !Array.isArray(manifest.entries) || !manifest.entries.length) {
    throw new ChemLoadError('manifest', 'manifest.json: entries[] missing');
  }
  const edgePath = manifest.edges || 'edges/edges.json';
  const catPath = manifest.categories || 'categories.json';
  const [edgeDoc, catDoc, ...entryDocs] = await Promise.all([
    fetchJson(fetchImpl, withV(edgePath), edgePath),
    fetchJson(fetchImpl, withV(catPath), catPath).catch(() => ({ categories: [] })),
    ...manifest.entries.map((id) => fetchJson(fetchImpl, withV(`entries/${id}.json`), `entries/${id}.json`)),
  ]);
  return buildModel({ manifest, edgeDoc, catDoc, entryDocs });
}

export function buildModel({ manifest, edgeDoc, catDoc, entryDocs }) {
  const entries = new Map();
  for (const doc of entryDocs) {
    if (!doc || typeof doc.id !== 'string') continue;
    entries.set(doc.id, doc);
  }
  const edges = Array.isArray(edgeDoc?.edges) ? edgeDoc.edges.slice() : [];
  const categories = Array.isArray(catDoc?.categories)
    ? [...catDoc.categories].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    : [];
  const byCategory = {};
  for (const e of entries.values()) {
    (byCategory[e.category] ||= []).push(e);
  }
  for (const list of Object.values(byCategory)) {
    list.sort((a, b) => {
      if (!!a.secondary !== !!b.secondary) return a.secondary ? 1 : -1;
      const an = (a.names?.th || a.names?.en || a.id).toLowerCase();
      const bn = (b.names?.th || b.names?.en || b.id).toLowerCase();
      return an.localeCompare(bn, 'th');
    });
  }
  return {
    manifest,
    entries,
    edges,
    categories,
    byCategory,
    get: (id) => entries.get(id) || null,
    neighbors(id) {
      const out = [];
      for (const edge of edges) {
        if (edge.from === id) out.push({ ...edge, dir: 'out', other: edge.to });
        else if (edge.to === id) out.push({ ...edge, dir: 'in', other: edge.from });
      }
      return out;
    },
  };
}

const THAI_MARKS = /[\u0E47-\u0E4E]/g;
const SEPARATORS = /[\s\-_.,/()·:;'"“”‘’[\]{}]+/g;

export function normalizeSearch(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(THAI_MARKS, '')
    .toLowerCase()
    .replace(SEPARATORS, ' ')
    .trim();
}

export function displayName(rec) {
  if (!rec) return '';
  const n = rec.names || {};
  return n.th || n.en || rec.id;
}

export function searchTerms(rec) {
  const n = rec.names || {};
  const ids = rec.identifiers || {};
  const terms = [
    rec.id,
    rec.id.replace(/-/g, ' '),
    n.th, n.en, n.latin, n.iupac, n.inn,
    ...(n.aliases || []),
    ...(n.aliasesTh || []),
    ...(n.aliasesLatin || []),
    rec.className,
    rec.subcategory,
  ];
  if (ids.verified) {
    if (ids.pubchemCid != null) terms.push(String(ids.pubchemCid), `cid ${ids.pubchemCid}`);
    if (ids.uniprot) terms.push(ids.uniprot);
    if (ids.hgnc) terms.push(ids.hgnc);
    if (ids.chebi) terms.push(String(ids.chebi));
    if (ids.casRn) terms.push(ids.casRn);
  }
  return terms.filter((t) => (typeof t === 'string' && t.trim()) || typeof t === 'number');
}

export function buildSearchIndex(model) {
  const index = [];
  for (const rec of model.entries.values()) {
    const hay = searchTerms(rec).map((t) => normalizeSearch(String(t))).join(' | ');
    index.push({ id: rec.id, category: rec.category, hay, tight: hay.replace(/ /g, '') });
  }
  return index;
}

export function searchIndex(index, query) {
  const tokens = normalizeSearch(query).split(' ').filter(Boolean);
  if (!tokens.length) return null;
  const hits = new Set();
  for (const row of index) {
    if (tokens.every((t) => row.hay.includes(t) || row.tight.includes(t))) hits.add(row.id);
  }
  return hits;
}

export const EVIDENCE_LABELS = {
  'textbook-consensus': 'ตำรา/ฉันทามติ',
  rct: 'RCT',
  observational: 'เชิงสังเกต',
  mechanistic: 'กลไก',
  uncertain: 'ไม่แน่นอน',
};

export const EDGE_LABELS = {
  stimulates: 'กระตุ้น',
  inhibits: 'ยับยั้ง',
  'converts-to': 'แปลงเป็น',
  binds: 'จับ',
  feedback: 'ป้อนกลับ',
  cofactor: 'ปัจจัยร่วม',
  regulates: 'ควบคุม',
};

export const CATEGORY_FALLBACK = [
  { id: 'hormone', order: 1, labelTh: 'ฮอร์โมน', labelEn: 'Hormones', letter: 'A' },
  { id: 'signaling', order: 2, labelTh: 'วิถีสัญญาณ', labelEn: 'Signaling', letter: 'B' },
  { id: 'neurotransmitter', order: 3, labelTh: 'สารสื่อประสาท', labelEn: 'Neurotransmitters', letter: 'C' },
  { id: 'nutrient', order: 4, labelTh: 'สารอาหาร', labelEn: 'Nutrients', letter: 'D' },
  { id: 'supplement', order: 5, labelTh: 'อาหารเสริม', labelEn: 'Supplements', letter: 'E' },
  { id: 'pharmacology', order: 6, labelTh: 'เภสัชวิทยา', labelEn: 'Pharmacology', letter: 'F' },
];
