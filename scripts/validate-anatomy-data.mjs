#!/usr/bin/env node
/**
 * Validate frontend/data/anatomy/*.json against the schema in frontend/data/anatomy/README.md.
 * Node only, no dependencies.
 *
 *   node scripts/validate-anatomy-data.mjs          # human report, exit 1 on errors
 *   node scripts/validate-anatomy-data.mjs --json   # machine-readable stats + errors
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'frontend/data/anatomy');
const AS_JSON = process.argv.includes('--json');

export const KINDS = ['meta', 'layer', 'region', 'muscle', 'fascia', 'bone', 'joint', 'organ', 'tissue',
  'structure-level', 'structure-part', 'exercise', 'claim', 'reference'];
export const STRUCTURE_KINDS = ['layer', 'muscle', 'fascia', 'bone', 'joint', 'organ', 'tissue',
  'structure-level', 'structure-part'];
const PLACED_KINDS = ['muscle', 'fascia', 'bone', 'joint', 'organ', 'tissue'];
const EVIDENCE = ['A', 'B', 'C'];
const LATIN_STATUS = ['confirmed', 'uncertain', 'omitted'];
const LATIN_SOURCE = ['TA2', 'TH', 'other'];
const THAI_STATUS = ['established', 'omitted'];
const LAYER_STATUS = ['certain', 'partial', 'uncertain'];
const CONFIDENCE = ['high', 'moderate', 'low'];
const REF_TYPES = ['book', 'website', 'paper', 'standard'];
const DIAGRAMS = ['muscle', 'epimysium', 'fascicle', 'fiber', 'myofibril', 'sarcomere'];
const SWATCHES = ['skin', 'fat', 'fascia', 'muscle', 'muscle-deep', 'bone', 'organ'];
const VIEWS = ['front', 'back'];
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Viewer sidecars: not entry docs, validated by validateSidecars(). */
const SIDECARS = ['model-map.json', 'app-map.json', 'submuscles.json'];
const MODEL_LAYERS = ['shell', 'deep'];
const MODEL_BUDGET_BYTES = 15 * 1024 * 1024;
const THAI_RE = /[\u0E00-\u0E7F]/;

const COMMON_FIELDS = ['kind', 'names', 'notes', 'sources', 'chemIds', 'summary', 'label'];
const ALLOWED = {
  meta: ['kind', 'title', 'subtitle', 'intro', 'disclaimer', 'namingNote', 'schematicLabel', 'evidenceLegend',
    'contestedLabel', 'layersIntro', 'structureIntro', 'referenceIntro', 'principles', 'uncertainties', 'sources'],
  layer: [...COMMON_FIELDS, 'order', 'swatch'],
  region: [...COMMON_FIELDS, 'order', 'stack', 'stackNote', 'hotspots'],
  muscle: [...COMMON_FIELDS, 'region', 'alsoIn', 'layer', 'layerStatus', 'layerNote', 'origin', 'insertion', 'heads',
    'members', 'innervation', 'function', 'jointActions', 'exercises', 'evidence', 'contested', 'contestedNote',
    'claimIds', 'mistakes'],
  fascia: [...COMMON_FIELDS, 'regions', 'layer', 'layerStatus', 'layerNote'],
  bone: [...COMMON_FIELDS, 'regions', 'layer', 'layerStatus', 'layerNote'],
  joint: [...COMMON_FIELDS, 'regions', 'layer', 'layerStatus', 'layerNote'],
  organ: [...COMMON_FIELDS, 'regions', 'layer', 'layerStatus', 'layerNote'],
  tissue: [...COMMON_FIELDS, 'regions', 'layer', 'layerStatus', 'layerNote'],
  'structure-level': [...COMMON_FIELDS, 'order', 'diagram', 'parts', 'whatItIs', 'whatItDoes', 'growth', 'evidence',
    'contested', 'contestedNote', 'claimIds'],
  'structure-part': [...COMMON_FIELDS, 'parent'],
  exercise: ['kind', 'name', 'nameTh', 'primary', 'secondary', 'bias', 'evidence', 'sources', 'notes'],
  claim: ['kind', 'title', 'claim', 'evidenceSays', 'confidence', 'evidence', 'relatedIds', 'sources', 'notes'],
  reference: ['kind', 'type', 'short', 'citation', 'url', 'note'],
};
const PART_FIELDS = ['latin', 'latinStatus', 'english', 'thai', 'origin', 'insertion', 'layer', 'note'];
const EXERCISE_FIELDS = ['name', 'exerciseId', 'angleGrip', 'why', 'evidence', 'contested', 'sources'];

export function slugify(s) {
  return String(s || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Strict JSON parse that reports duplicate object keys (JSON.parse silently keeps the last one). */
export function parseStrict(text, file) {
  let i = 0;
  const dupes = [];
  const err = (msg) => { throw new Error(`${file}: ${msg} at offset ${i}`); };
  const ws = () => { while (i < text.length && /\s/.test(text[i])) i += 1; };
  function str() {
    if (text[i] !== '"') err('expected string');
    let j = i + 1; let out = '';
    while (j < text.length && text[j] !== '"') {
      if (text[j] === '\\') { out += text.slice(j, j + 2); j += 2; } else { out += text[j]; j += 1; }
    }
    if (j >= text.length) err('unterminated string');
    const raw = text.slice(i, j + 1);
    i = j + 1;
    return JSON.parse(raw);
  }
  function value(pathStr) {
    ws();
    const c = text[i];
    if (c === '{') {
      i += 1; const obj = {}; ws();
      if (text[i] === '}') { i += 1; return obj; }
      for (;;) {
        ws(); const k = str(); ws();
        if (text[i] !== ':') err('expected :');
        i += 1;
        if (Object.prototype.hasOwnProperty.call(obj, k)) dupes.push(`${pathStr}.${k}`);
        obj[k] = value(`${pathStr}.${k}`); ws();
        if (text[i] === ',') { i += 1; continue; }
        if (text[i] === '}') { i += 1; return obj; }
        err('expected , or }');
      }
    }
    if (c === '[') {
      i += 1; const arr = []; ws();
      if (text[i] === ']') { i += 1; return arr; }
      for (;;) {
        arr.push(value(`${pathStr}[${arr.length}]`)); ws();
        if (text[i] === ',') { i += 1; continue; }
        if (text[i] === ']') { i += 1; return arr; }
        err('expected , or ]');
      }
    }
    if (c === '"') return str();
    const m = /^(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(text.slice(i));
    if (!m) err('unexpected token');
    i += m[0].length;
    return JSON.parse(m[0]);
  }
  const v = value('$'); ws();
  if (i !== text.length) err('trailing content');
  return { value: v, dupes };
}

export function validate(dataDir = DATA_DIR) {
  const errors = [];
  const warnings = [];
  const E = (where, msg) => errors.push(`${where}: ${msg}`);
  const W = (where, msg) => warnings.push(`${where}: ${msg}`);

  const manifestPath = path.join(dataDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) return { errors: ['manifest.json missing'], warnings, stats: null };
  let manifest;
  try { manifest = parseStrict(fs.readFileSync(manifestPath, 'utf8'), 'manifest.json').value; } catch (e) {
    return { errors: [String(e.message)], warnings, stats: null };
  }
  if (manifest.schema !== 1) E('manifest.json', `schema must be 1 (got ${manifest.schema})`);
  if (!Array.isArray(manifest.files) || !manifest.files.length) E('manifest.json', 'files[] required');
  const listed = new Set(manifest.files || []);
  if (listed.size !== (manifest.files || []).length) E('manifest.json', 'duplicate file in files[]');
  for (const f of fs.readdirSync(dataDir)) {
    if (f.endsWith('.json') && f !== 'manifest.json' && !SIDECARS.includes(f) && !listed.has(f)) W(f, 'JSON file not listed in manifest.json (ignored by the page)');
  }

  /** id → { kind, file, entry } */
  const all = new Map();
  for (const file of manifest.files || []) {
    if (!/^[a-z0-9-]+\.json$/.test(file)) { E('manifest.json', `bad file name "${file}"`); continue; }
    const fp = path.join(dataDir, file);
    if (!fs.existsSync(fp)) { E(file, 'listed in manifest but missing'); continue; }
    let doc;
    try {
      const parsed = parseStrict(fs.readFileSync(fp, 'utf8'), file);
      doc = parsed.value;
      parsed.dupes.forEach((d) => E(file, `duplicate key ${d}`));
    } catch (e) { E(file, e.message); continue; }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) { E(file, 'top level must be an object'); continue; }
    for (const k of Object.keys(doc)) if (!['kind', 'region', 'entries'].includes(k)) W(file, `unknown top-level field "${k}"`);
    if (!KINDS.includes(doc.kind)) E(file, `kind "${doc.kind}" not in ${KINDS.join('|')}`);
    if (!doc.entries || typeof doc.entries !== 'object' || Array.isArray(doc.entries)) { E(file, 'entries{} required'); continue; }
    for (const [id, entry] of Object.entries(doc.entries)) {
      const where = `${file}#${id}`;
      if (!ID_RE.test(id)) E(where, 'id must be a lowercase slug (a-z, 0-9, -)');
      if (all.has(id)) { E(where, `duplicate id (also in ${all.get(id).file})`); continue; }
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) { E(where, 'entry must be an object'); continue; }
      const kind = entry.kind || doc.kind;
      if (!KINDS.includes(kind)) { E(where, `kind "${kind}" invalid`); continue; }
      all.set(id, { id, kind, file, entry, fileRegion: doc.region || null });
    }
  }

  const ofKind = (k) => [...all.values()].filter((x) => x.kind === k);
  const layerIds = new Set(ofKind('layer').map((x) => x.id));
  const regionIds = new Set(ofKind('region').map((x) => x.id));
  const isKind = (id, kind) => all.has(id) && (Array.isArray(kind) ? kind.includes(all.get(id).kind) : all.get(id).kind === kind);

  const str = (where, v, field, required = true) => {
    if (v == null) { if (required) E(where, `${field} required`); return false; }
    if (typeof v !== 'string' || !v.trim()) { E(where, `${field} must be a non-empty string`); return false; }
    return true;
  };
  const strArr = (where, v, field) => {
    if (v == null) return;
    if (!Array.isArray(v) || v.some((s) => typeof s !== 'string' || !s.trim())) E(where, `${field} must be an array of non-empty strings`);
  };
  const enumv = (where, v, field, allowed, required = true) => {
    if (v == null) { if (required) E(where, `${field} required`); return; }
    if (!allowed.includes(v)) E(where, `${field} "${v}" not in ${allowed.join('|')}`);
  };
  const refs = (where, ids, field, kind) => {
    if (ids == null) return;
    if (!Array.isArray(ids)) { E(where, `${field} must be an array`); return; }
    ids.forEach((r) => {
      if (typeof r !== 'string') { E(where, `${field} items must be ids`); return; }
      if (kind ? !isKind(r, kind) : !all.has(r)) E(where, `${field} → unknown ${kind || 'id'} "${r}"`);
    });
  };
  const usedRefs = new Set();
  const markRefs = (ids) => (Array.isArray(ids) ? ids : []).forEach((r) => usedRefs.add(r));
  const checkLatinPair = (where, latin, status, label) => {
    enumv(where, status, `${label}latinStatus`, LATIN_STATUS);
    if (latin == null && status && status !== 'omitted') E(where, `${label}latin is null so latinStatus must be "omitted"`);
    if (latin != null && status === 'omitted') E(where, `${label}latin present but latinStatus "omitted"`);
    if (latin != null && (typeof latin !== 'string' || !latin.trim())) E(where, `${label}latin must be a string or null`);
  };
  const checkThai = (where, thai, status, label) => {
    if (thai != null) {
      if (typeof thai !== 'string' || !THAI_RE.test(thai)) E(where, `${label}thai must be Thai text or null`);
    }
    if (status !== undefined) {
      enumv(where, status, `${label}thaiStatus`, THAI_STATUS);
      if (thai == null && status === 'established') E(where, `${label}thai is null so thaiStatus must be "omitted"`);
      if (thai != null && status === 'omitted') E(where, `${label}thai present but thaiStatus "omitted"`);
    }
  };
  const checkNames = (where, id, names, kind) => {
    if (!names || typeof names !== 'object') { E(where, 'names{} required'); return; }
    for (const k of Object.keys(names)) {
      if (!['latin', 'latinStatus', 'latinSource', 'english', 'thai', 'thaiStatus', 'aliases', 'abbreviations'].includes(k)) W(where, `unknown names.${k}`);
    }
    str(where, names.english, 'names.english');
    checkLatinPair(where, names.latin, names.latinStatus, 'names.');
    enumv(where, names.latinSource, 'names.latinSource', LATIN_SOURCE, false);
    checkThai(where, names.thai, names.thaiStatus, 'names.');
    if (names.thaiStatus === undefined) E(where, 'names.thaiStatus required');
    if (!Array.isArray(names.aliases)) E(where, 'names.aliases[] required (may be empty)'); else strArr(where, names.aliases, 'names.aliases');
    if (!Array.isArray(names.abbreviations)) E(where, 'names.abbreviations[] required (may be empty)'); else strArr(where, names.abbreviations, 'names.abbreviations');
    if (STRUCTURE_KINDS.includes(kind) && names.latin && slugify(names.latin) !== id) {
      E(where, `id must be the slug of names.latin ("${slugify(names.latin)}")`);
    }
  };
  const checkParts = (where, arr, field) => {
    if (arr == null) return;
    if (!Array.isArray(arr)) { E(where, `${field} must be an array`); return; }
    arr.forEach((p, n) => {
      const w = `${where} ${field}[${n}]`;
      if (!p || typeof p !== 'object') { E(w, 'must be an object'); return; }
      for (const k of Object.keys(p)) if (!PART_FIELDS.includes(k)) W(w, `unknown field "${k}"`);
      str(w, p.english, 'english');
      checkLatinPair(w, p.latin ?? null, p.latinStatus, '');
      checkThai(w, p.thai ?? null, undefined, '');
      ['origin', 'insertion', 'note'].forEach((f) => str(w, p[f], f, false));
      if (p.layer != null && !layerIds.has(p.layer)) E(w, `layer "${p.layer}" unknown`);
    });
  };
  const checkPlacement = (where, e) => {
    if (!layerIds.has(e.layer)) E(where, `layer "${e.layer}" unknown (${[...layerIds].join('|')})`);
    enumv(where, e.layerStatus, 'layerStatus', LAYER_STATUS);
    str(where, e.layerNote, 'layerNote', false);
    if (e.layerStatus && e.layerStatus !== 'certain' && !e.layerNote && e.kind !== 'fascia' && !e.summary) {
      W(where, 'layerStatus is not "certain" — add layerNote to explain');
    }
  };
  const checkMuscleRef = (where, item, field) => {
    const id = typeof item === 'string' ? item : item && item.id;
    if (typeof item === 'object' && item) {
      for (const k of Object.keys(item)) if (!['id', 'part'].includes(k)) W(where, `${field}: unknown field "${k}"`);
      if (item.part != null) str(where, item.part, `${field}.part`);
    }
    if (!isKind(id, 'muscle')) E(where, `${field} → unknown muscle "${id}"`);
  };

  for (const { id, kind, file, entry: e, fileRegion } of all.values()) {
    const where = `${file}#${id}`;
    for (const k of Object.keys(e)) if (!(ALLOWED[kind] || []).includes(k)) W(where, `unknown field "${k}" for kind ${kind}`);
    if (e.chemIds != null) {
      if (!Array.isArray(e.chemIds) || e.chemIds.some((c) => typeof c !== 'string' || !ID_RE.test(c))) E(where, 'chemIds must be an array of slug strings');
    }
    strArr(where, e.notes, 'notes');
    refs(where, e.sources, 'sources', 'reference'); markRefs(e.sources);
    if (e.summary != null) str(where, e.summary, 'summary');

    if (kind === 'meta') {
      str(where, e.title, 'title');
      if (!e.evidenceLegend || !EVIDENCE.every((k) => typeof e.evidenceLegend[k] === 'string')) E(where, 'evidenceLegend.A/B/C required');
      ['disclaimer', 'namingNote', 'schematicLabel'].forEach((f) => str(where, e[f], f));
      continue;
    }
    if (kind === 'reference') {
      enumv(where, e.type, 'type', REF_TYPES);
      str(where, e.citation, 'citation');
      continue;
    }
    if (kind === 'claim') {
      ['title', 'claim', 'evidenceSays'].forEach((f) => str(where, e[f], f));
      enumv(where, e.confidence, 'confidence', CONFIDENCE);
      enumv(where, e.evidence, 'evidence', EVIDENCE);
      refs(where, e.relatedIds, 'relatedIds');
      continue;
    }
    if (kind === 'exercise') {
      str(where, e.name, 'name');
      str(where, e.nameTh, 'nameTh', false);
      if (!Array.isArray(e.primary) || !e.primary.length) E(where, 'primary[] required');
      (e.primary || []).forEach((m) => checkMuscleRef(where, m, 'primary'));
      if (e.secondary != null && !Array.isArray(e.secondary)) E(where, 'secondary must be an array');
      (e.secondary || []).forEach((m) => checkMuscleRef(where, m, 'secondary'));
      if (e.bias != null) str(where, e.bias, 'bias');
      if (e.evidence != null) enumv(where, e.evidence, 'evidence', EVIDENCE);
      continue;
    }

    checkNames(where, id, e.names, kind);

    if (kind === 'region') {
      if (!Number.isInteger(e.order)) E(where, 'order (integer) required');
      if (!Array.isArray(e.stack) || !e.stack.length) E(where, 'stack[] required');
      else {
        if (new Set(e.stack).size !== e.stack.length) E(where, 'stack has duplicate layers');
        e.stack.forEach((l) => { if (!layerIds.has(l)) E(where, `stack layer "${l}" unknown`); });
      }
      str(where, e.stackNote, 'stackNote', false);
      if (!Array.isArray(e.hotspots)) E(where, 'hotspots[] required (may be empty)');
      (e.hotspots || []).forEach((h, n) => {
        enumv(`${where} hotspots[${n}]`, h && h.view, 'view', VIEWS);
        ['x', 'y', 'w', 'h'].forEach((k) => { if (typeof (h && h[k]) !== 'number') E(`${where} hotspots[${n}]`, `${k} must be a number`); });
      });
      continue;
    }
    if (kind === 'layer') {
      if (!Number.isInteger(e.order)) E(where, 'order (integer) required');
      enumv(where, e.swatch, 'swatch', SWATCHES);
      str(where, e.summary, 'summary');
      continue;
    }
    if (kind === 'structure-level') {
      if (!Number.isInteger(e.order)) E(where, 'order (integer) required');
      enumv(where, e.diagram, 'diagram', DIAGRAMS);
      ['whatItIs', 'whatItDoes', 'growth', 'label'].forEach((f) => str(where, e[f], f));
      enumv(where, e.evidence, 'evidence', EVIDENCE);
      if (e.contested != null && typeof e.contested !== 'boolean') E(where, 'contested must be boolean');
      if (e.contested && !e.contestedNote) E(where, 'contestedNote required when contested');
      refs(where, e.claimIds, 'claimIds', 'claim');
      refs(where, e.parts, 'parts', 'structure-part');
      (e.parts || []).forEach((p) => { if (all.get(p)?.entry.parent !== id) E(where, `part "${p}" has parent "${all.get(p)?.entry.parent}"`); });
      continue;
    }
    if (kind === 'structure-part') {
      if (!isKind(e.parent, 'structure-level')) E(where, `parent → unknown structure-level "${e.parent}"`);
      str(where, e.summary, 'summary');
      str(where, e.label, 'label');
      continue;
    }

    // Placed structures: muscle, fascia, bone, joint, organ, tissue
    if (PLACED_KINDS.includes(kind)) checkPlacement(where, e);
    if (kind !== 'muscle') {
      if (!Array.isArray(e.regions) || !e.regions.length) E(where, 'regions[] required');
      (e.regions || []).forEach((r) => { if (!regionIds.has(r)) E(where, `region "${r}" unknown`); });
      str(where, e.summary, 'summary');
      continue;
    }

    // Muscle
    if (!regionIds.has(e.region)) E(where, `region "${e.region}" unknown (${[...regionIds].join('|')})`);
    if (fileRegion && e.region !== fileRegion) W(where, `region "${e.region}" differs from file region "${fileRegion}"`);
    if (e.alsoIn != null) {
      if (!Array.isArray(e.alsoIn)) E(where, 'alsoIn must be an array');
      else e.alsoIn.forEach((r) => {
        if (!regionIds.has(r)) E(where, `alsoIn region "${r}" unknown`);
        if (r === e.region) E(where, 'alsoIn repeats region');
      });
    }
    ['origin', 'insertion', 'function'].forEach((f) => str(where, e[f], f));
    if (e.innervation !== null) str(where, e.innervation, 'innervation');
    checkParts(where, e.heads, 'heads');
    checkParts(where, e.members, 'members');
    if (!Array.isArray(e.jointActions)) E(where, 'jointActions[] required (may be empty)');
    (e.jointActions || []).forEach((j, n) => {
      const w = `${where} jointActions[${n}]`;
      if (!j || typeof j !== 'object') { E(w, 'must be an object'); return; }
      for (const k of Object.keys(j)) if (!['joint', 'label', 'action'].includes(k)) W(w, `unknown field "${k}"`);
      str(w, j.action, 'action');
      if (j.joint == null) str(w, j.label, 'label (required when joint is null)');
      else if (!isKind(j.joint, 'joint')) E(w, `joint → unknown joint "${j.joint}"`);
    });
    if (!Array.isArray(e.exercises)) E(where, 'exercises[] required (may be empty)');
    (e.exercises || []).forEach((x, n) => {
      const w = `${where} exercises[${n}]`;
      if (!x || typeof x !== 'object') { E(w, 'must be an object'); return; }
      for (const k of Object.keys(x)) if (!EXERCISE_FIELDS.includes(k)) W(w, `unknown field "${k}"`);
      str(w, x.name, 'name'); str(w, x.why, 'why'); str(w, x.angleGrip, 'angleGrip', false);
      enumv(w, x.evidence, 'evidence', EVIDENCE);
      if (x.contested != null && typeof x.contested !== 'boolean') E(w, 'contested must be boolean');
      if (x.exerciseId != null && !isKind(x.exerciseId, 'exercise')) E(w, `exerciseId → unknown exercise "${x.exerciseId}"`);
      refs(w, x.sources, 'sources', 'reference'); markRefs(x.sources);
    });
    if (e.evidence != null) enumv(where, e.evidence, 'evidence', EVIDENCE);
    if (e.contested != null && typeof e.contested !== 'boolean') E(where, 'contested must be boolean');
    if (e.contested && !e.contestedNote) E(where, 'contestedNote required when contested');
    refs(where, e.claimIds, 'claimIds', 'claim');
    strArr(where, e.mistakes, 'mistakes');
  }
  ofKind('exercise').forEach((x) => markRefs(x.entry.sources));
  ofKind('claim').forEach((x) => markRefs(x.entry.sources));
  ofKind('reference').forEach((r) => { if (!usedRefs.has(r.id)) W(`${r.file}#${r.id}`, 'reference not cited by any entry'); });
  if (ofKind('meta').length !== 1 || !all.has('page')) E('meta', 'exactly one meta entry "page" required');
  const orders = ofKind('layer').map((l) => l.entry.order);
  if (new Set(orders).size !== orders.length) E('layers', 'layer order values must be unique');

  // Stats
  const structures = [...all.values()].filter((x) => STRUCTURE_KINDS.includes(x.kind));
  const count = (pred) => structures.filter(pred).length;
  const parts = [];
  ofKind('muscle').forEach((m) => [...(m.entry.heads || []), ...(m.entry.members || [])].forEach((p) => parts.push(p)));
  const byKind = {};
  for (const x of all.values()) byKind[x.kind] = (byKind[x.kind] || 0) + 1;
  const stats = {
    files: (manifest.files || []).length,
    entries: all.size,
    byKind,
    structures: structures.length,
    latin: {
      confirmed: count((x) => x.entry.names?.latinStatus === 'confirmed'),
      confirmedTA2: count((x) => x.entry.names?.latinStatus === 'confirmed' && x.entry.names?.latinSource === 'TA2'),
      uncertain: count((x) => x.entry.names?.latinStatus === 'uncertain'),
      omitted: count((x) => x.entry.names?.latinStatus === 'omitted'),
    },
    thai: {
      established: count((x) => x.entry.names?.thaiStatus === 'established'),
      omitted: count((x) => x.entry.names?.thaiStatus === 'omitted'),
    },
    headsAndMembers: {
      total: parts.length,
      latinConfirmed: parts.filter((p) => p.latinStatus === 'confirmed').length,
      latinUncertain: parts.filter((p) => p.latinStatus === 'uncertain').length,
      latinOmitted: parts.filter((p) => p.latinStatus === 'omitted').length,
      thaiPresent: parts.filter((p) => p.thai).length,
    },
  };
  validateSidecars(dataDir, all, E, W, stats);
  return { errors, warnings, stats };
}

/** model-map.json (generated by scripts/anatomy-model-build.mjs) and app-map.json (hand-maintained). */
function validateSidecars(dataDir, all, E, W, stats) {
  const frontend = path.resolve(dataDir, '../..');
  const read = (f) => {
    const fp = path.join(dataDir, f);
    if (!fs.existsSync(fp)) { E(f, 'missing'); return null; }
    try { return parseStrict(fs.readFileSync(fp, 'utf8'), f).value; } catch (e) { E(f, e.message); return null; }
  };
  const isMuscle = (id) => all.get(id)?.kind === 'muscle';
  const regionIds = new Set([...all.values()].filter((x) => x.kind === 'region').map((x) => x.id));

  const mm = read('model-map.json');
  if (mm) {
    if (mm.schema !== 1) E('model-map.json', 'schema must be 1');
    if (!mm.source?.license || !mm.source?.url || !mm.source?.attribution) E('model-map.json', 'source.license/url/attribution required');
    let total = 0;
    for (const key of ['shell', 'skeleton', 'deep']) {
      const f = mm.files?.[key];
      if (!f) { E('model-map.json', `files.${key} missing`); continue; }
      const fp = path.join(frontend, f.url || '');
      if (!f.url || !fs.existsSync(fp)) { E('model-map.json', `files.${key}.url → missing file ${f.url}`); continue; }
      const buf = fs.readFileSync(fp);
      total += buf.length;
      if (buf.length !== f.bytes) E('model-map.json', `files.${key}.bytes ${f.bytes} ≠ actual ${buf.length}`);
      if (f.hash && createHash('sha256').update(buf).digest('hex').slice(0, 12) !== f.hash) E('model-map.json', `files.${key}.hash stale (re-run scripts/anatomy-model-build.mjs)`);
    }
    if (total > MODEL_BUDGET_BYTES) E('model-map.json', `models total ${total} B > budget ${MODEL_BUDGET_BYTES} B`);
    if (!fs.existsSync(path.join(frontend, 'models/anatomy/LICENSE.md'))) E('model-map.json', 'frontend/models/anatomy/LICENSE.md missing');
    const covered = new Set();
    for (const [node, n] of Object.entries(mm.nodes || {})) {
      const w = `model-map.json nodes["${node}"]`;
      if (!MODEL_LAYERS.includes(n.layer)) E(w, `layer must be one of ${MODEL_LAYERS.join('/')}`);
      if (n.id != null) {
        if (!isMuscle(n.id)) E(w, `id → unknown muscle "${n.id}"`);
        else covered.add(n.id);
      }
      if (n.region != null && !regionIds.has(n.region)) E(w, `region → unknown region "${n.region}"`);
      if (n.id && isMuscle(n.id) && n.region !== all.get(n.id).entry.region) E(w, `region "${n.region}" ≠ muscle region "${all.get(n.id).entry.region}"`);
    }
    const muscles = [...all.values()].filter((x) => x.kind === 'muscle').map((x) => x.id);
    const missing = muscles.filter((id) => !covered.has(id));
    if (missing.length) W('model-map.json', `muscles without a 3D mesh: ${missing.join(', ')}`);
    if (stats) stats.model = { bytes: total, nodes: Object.keys(mm.nodes || {}).length, mappedNodes: Object.values(mm.nodes || {}).filter((n) => n.id).length, muscleCoverage: `${covered.size}/${muscles.length}` };
  }

  const am = read('app-map.json');
  if (am) {
    if (am.schema !== 1) E('app-map.json', 'schema must be 1');
    let appRegions = null;
    try {
      const src = fs.readFileSync(path.join(frontend, 'js/muscle-map.js'), 'utf8');
      const block = src.slice(src.indexOf('MUSCLE_REGIONS'));
      appRegions = new Set([...block.matchAll(/\bid:\s*'([a-z-]+)'/g)].map((m) => m[1]));
    } catch { W('app-map.json', 'could not read js/muscle-map.js; region ids unchecked'); }
    for (const r of Object.keys(am.appRegions || {})) if (appRegions && !appRegions.has(r)) E('app-map.json', `appRegions: "${r}" not in MUSCLE_REGIONS`);
    for (const [id, m] of Object.entries(am.muscles || {})) {
      const w = `app-map.json muscles["${id}"]`;
      if (!isMuscle(id)) E(w, 'unknown muscle id');
      const lists = [m.app || [], ...Object.values(m.parts || {})];
      for (const l of lists) for (const r of l) if (!(r in (am.appRegions || {}))) E(w, `region "${r}" not in appRegions`);
      for (const r of Object.values(m.parts || {}).flat()) if (!(m.app || []).includes(r)) E(w, `part region "${r}" missing from app[]`);
      if (mm && m.parts) {
        const names = new Set(Object.keys(mm.nodes || {}).filter((k) => mm.nodes[k].id === id).map((k) => k));
        for (const part of Object.keys(m.parts)) if (!names.size) E(w, `parts["${part}"] but muscle has no mesh`);
      }
    }
    for (const id of [...all.values()].filter((x) => x.kind === 'muscle').map((x) => x.id)) if (!am.muscles?.[id]) W('app-map.json', `muscle "${id}" not listed`);
    const chemDir = path.join(frontend, 'data/chem');
    let chemIds = null;
    try { chemIds = new Set(JSON.parse(fs.readFileSync(path.join(chemDir, 'manifest.json'), 'utf8')).entries.map((e) => (typeof e === 'string' ? e : e.id))); } catch { W('app-map.json', 'chem manifest unreadable; chem ids unchecked'); }
    for (const c of am.chem?.skeletalMuscle || []) {
      const w = `app-map.json chem "${c.id}"`;
      if (chemIds && !chemIds.has(c.id)) { E(w, 'not in data/chem/manifest.json'); continue; }
      try {
        const entry = JSON.parse(fs.readFileSync(path.join(chemDir, 'entries', `${c.id}.json`), 'utf8'));
        const want = entry.names?.th || entry.names?.en;
        if (c.label !== want) E(w, `label "${c.label}" ≠ chem name "${want}"`);
        if (!entry.muscleFatRelevance && !/skeletal muscle/i.test(JSON.stringify(entry.source || {}))) E(w, 'chem entry states no muscle relevance');
      } catch { E(w, 'entry file unreadable'); }
      if (!c.why) E(w, 'why required');
    }
    for (const x of [...all.values()]) for (const c of x.entry?.chemIds || []) if (chemIds && !chemIds.has(c)) E(`${x.file}#${x.id}`, `chemIds → unknown chem entry "${c}"`);
  }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('validate-anatomy-data.mjs')) {
  const { errors, warnings, stats } = validate();
  if (AS_JSON) {
    console.log(JSON.stringify({ ok: errors.length === 0, errors, warnings, stats }, null, 2));
  } else {
    warnings.forEach((w) => console.log(`warn: ${w}`));
    errors.forEach((e) => console.log(`FAIL: ${e}`));
    if (stats) {
      console.log(`files=${stats.files} entries=${stats.entries} structures=${stats.structures}`);
      console.log(`byKind ${JSON.stringify(stats.byKind)}`);
      console.log(`latin confirmed=${stats.latin.confirmed} (TA2 ${stats.latin.confirmedTA2}) uncertain=${stats.latin.uncertain} omitted=${stats.latin.omitted}`);
      console.log(`thai established=${stats.thai.established} omitted=${stats.thai.omitted}`);
      console.log(`heads/members ${JSON.stringify(stats.headsAndMembers)}`);
      if (stats.model) console.log(`model ${JSON.stringify(stats.model)}`);
    }
    console.log(errors.length ? `\n${errors.length} error(s)` : '\nok: anatomy data valid');
  }
  process.exit(errors.length ? 1 : 0);
}
