/**
 * Generic id-keyed health logbook (calorie.logbook).
 * Pure — no DOM. Node-importable for merge tests.
 *
 * Records are keyed by id. LWW per record via numeric `at` (ms).
 * Deletes are tombstones (`del: 1`). Upserts only — never append-to-slot.
 */

import { nowMs } from './clock.js?v=384';
import {
  defaultMinGapFromDays,
  dueItems as dueItemsFromSchedule,
} from './hormone-schedule.js?v=384';

export const LOGBOOK_V = 1;

/** Default lab markers (legacy 13; createLabType({markers:null}) still uses these). */
export const DEFAULT_LAB_MARKERS = [
  { k: 'tt', label: 'Total T', unit: 'ng/dL' },
  { k: 'ft', label: 'Free T', unit: 'pg/mL' },
  { k: 'e2', label: 'E2', unit: 'pg/mL' },
  { k: 'hct', label: 'Hct', unit: '%' },
  { k: 'hb', label: 'Hb', unit: 'g/dL' },
  { k: 'psa', label: 'PSA', unit: 'ng/mL' },
  { k: 'ldl', label: 'LDL', unit: 'mg/dL' },
  { k: 'hdl', label: 'HDL', unit: 'mg/dL' },
  { k: 'tg', label: 'TG', unit: 'mg/dL' },
  { k: 'alt', label: 'ALT', unit: 'U/L' },
  { k: 'ast', label: 'AST', unit: 'U/L' },
  { k: 'cr', label: 'Creatinine', unit: 'mg/dL' },
  { k: 'shbg', label: 'SHBG', unit: 'nmol/L' },
];

/** Fixed category order for lab table / form grouping. */
export const LAB_CATS = ['horm', 'cbc', 'lipid', 'organ', 'glu', 'other', 'body'];

export const LAB_CAT_LABELS = {
  horm: 'ฮอร์โมน',
  cbc: 'เม็ดเลือด',
  lipid: 'ไขมัน',
  organ: 'ตับ/ไต',
  glu: 'น้ำตาล',
  other: 'อื่นๆ',
  body: 'ร่างกาย',
};

/**
 * Full catalog offered via + เพิ่มค่า (never auto-added to existing types).
 * Whitelist grows explicitly — unknown marker fields are still dropped in normalizeLab.
 */
export const LAB_CATALOG = [
  { k: 'tt', label: 'Total T', unit: 'ng/dL', cat: 'horm' },
  { k: 'ft', label: 'Free T', unit: 'pg/mL', cat: 'horm' },
  { k: 'e2', label: 'E2', unit: 'pg/mL', cat: 'horm' },
  { k: 'shbg', label: 'SHBG', unit: 'nmol/L', cat: 'horm' },
  { k: 'lh', label: 'LH', unit: 'mIU/mL', cat: 'horm' },
  { k: 'fsh', label: 'FSH', unit: 'mIU/mL', cat: 'horm' },
  { k: 'prl', label: 'Prolactin', unit: 'ng/mL', cat: 'horm' },
  { k: 'hct', label: 'Hct', unit: '%', cat: 'cbc' },
  { k: 'hb', label: 'Hb', unit: 'g/dL', cat: 'cbc' },
  { k: 'rbc', label: 'RBC', unit: '10^6/uL', cat: 'cbc' },
  { k: 'plt', label: 'PLT', unit: '10^3/uL', cat: 'cbc' },
  { k: 'ldl', label: 'LDL', unit: 'mg/dL', cat: 'lipid' },
  { k: 'hdl', label: 'HDL', unit: 'mg/dL', cat: 'lipid' },
  { k: 'tg', label: 'TG', unit: 'mg/dL', cat: 'lipid' },
  { k: 'tc', label: 'TC', unit: 'mg/dL', cat: 'lipid' },
  { k: 'alt', label: 'ALT', unit: 'U/L', cat: 'organ' },
  { k: 'ast', label: 'AST', unit: 'U/L', cat: 'organ' },
  { k: 'cr', label: 'Creatinine', unit: 'mg/dL', cat: 'organ' },
  { k: 'egfr', label: 'eGFR', unit: 'mL/min/1.73m2', cat: 'organ' },
  { k: 'fbs', label: 'FBS', unit: 'mg/dL', cat: 'glu' },
  { k: 'hba1c', label: 'HbA1c', unit: '%', cat: 'glu' },
  { k: 'psa', label: 'PSA', unit: 'ng/mL', cat: 'other' },
  { k: 'tsh', label: 'TSH', unit: 'mIU/L', cat: 'other' },
  { k: 'bp_sys', label: 'ความดันตัวบน', unit: 'mmHg', cat: 'body' },
  { k: 'bp_dia', label: 'ความดันตัวล่าง', unit: 'mmHg', cat: 'body' },
  { k: 'pulse', label: 'ชีพจร', unit: 'bpm', cat: 'body' },
  { k: 'wt', label: 'น้ำหนัก', unit: 'kg', cat: 'body' },
];

/** Alias used in plan docs. */
export const LAB_MARKER_CATALOG = LAB_CATALOG;

export const LAB_CATALOG_BY_K = Object.fromEntries(LAB_CATALOG.map((m) => [m.k, m]));

/** Live hormone-basics preset (same 6 keys as lab_mx1ufrp9_1gua2y). */
export const LAB_PRESET_HORMONE_BASIC = ['tt', 'ft', 'e2', 'hct', 'psa', 'ldl'];

/** Marker list cap (371). Stale 370 clients still slice to 40. */
export const LAB_MARKERS_MAX = 60;

/** Derive category at read time — catalog markers need no persisted `cat`. */
export function markerCat(m) {
  if (m && typeof m === 'object' && LAB_CATS.includes(m.cat)) return m.cat;
  const k = m && typeof m === 'object' ? String(m.k || '') : '';
  return LAB_CATALOG_BY_K[k]?.cat || 'other';
}

export function newCustomMarkerId() {
  return `c_${rand6()}`;
}

export const DEFAULT_SYMPTOM_TAGS = [
  { k: 'low_energy', label: 'พลังงานตก' },
  { k: 'acne', label: 'สิว' },
  { k: 'injection_pain', label: 'ปวดที่ฉีด' },
  { k: 'mood', label: 'อารมณ์แปรปรวน' },
  { k: 'insomnia', label: 'นอนไม่หลับ' },
  { k: 'edema', label: 'บวมน้ำ' },
];

/** Thai weekday short labels (UTC day index 0=Sun … 6=Sat). */
export const WEEKDAY_TH = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

/** Built-in injection site labels (friendly Thai). */
export const SITE_LABELS = {
  'glute-L': 'ก้นซ้าย',
  'glute-R': 'ก้นขวา',
  'deltoid-L': 'ไหล่ซ้าย',
  'deltoid-R': 'ไหล่ขวา',
  'thigh-L': 'ขาซ้าย',
  'thigh-R': 'ขาขวา',
};

export const DEFAULT_SITES = ['glute-L', 'glute-R'];

function emptyLogbook() {
  return { v: LOGBOOK_V, types: {}, entries: {} };
}

function rand6() {
  return Math.random().toString(36).slice(2, 8);
}

/** New type/entry id: `<prefix>_<ts36>_<rand6>`. */
export function newLogbookId(prefix = 't') {
  const p = String(prefix || 't').replace(/[^a-z0-9]/gi, '').slice(0, 4) || 't';
  return `${p}_${Date.now().toString(36)}_${rand6()}`;
}

/** Deterministic same-day dose id (build 361+). */
export function doseEntryId(typeId, dateKey, n = 1) {
  const tid = String(typeId || '').trim();
  const d = String(dateKey || '').replace(/-/g, '').slice(0, 8);
  if (!tid || !d) return newLogbookId('d');
  return n > 1 ? `d_${tid}_${d}_${n}` : `d_${tid}_${d}`;
}

export function siteLabel(site) {
  const k = String(site || '');
  return SITE_LABELS[k] || k || '—';
}

export function weekdayLabel(day) {
  const n = Number(day);
  if (!Number.isInteger(n) || n < 0 || n > 6) return '';
  return WEEKDAY_TH[n];
}

function stableJson(rec) {
  try {
    return JSON.stringify(rec ?? null);
  } catch {
    return '';
  }
}

/** Numeric `at` in ms (accepts ISO string for legacy). */
export function recordAt(rec) {
  if (!rec || typeof rec !== 'object') return 0;
  const n = Number(rec.at);
  if (Number.isFinite(n) && n > 0) return n;
  const parsed = Date.parse(String(rec.at || ''));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * LWW pick: newer `at` wins; equal → stable JSON (larger string wins)
 * so merge(a,b) === merge(b,a).
 */
export function pickNewerRecord(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  const aAt = recordAt(a);
  const bAt = recordAt(b);
  if (aAt > bAt) return a;
  if (bAt > aAt) return b;
  const sa = stableJson(a);
  const sb = stableJson(b);
  return sa >= sb ? a : b;
}

function normalizeField(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const k = String(raw.k || '').trim().slice(0, 40);
  if (!k) return null;
  let typeRaw = String(raw.type || 'text');
  if (typeRaw === 'choice' || typeRaw === 'select') typeRaw = 'select';
  if (typeRaw === 'yesno' || typeRaw === 'yn') typeRaw = 'bool';
  const type = ['number', 'text', 'select', 'multi', 'bool', 'scale', 'time'].includes(typeRaw)
    ? typeRaw
    : 'text';
  const out = {
    k,
    label: String(raw.label || k).slice(0, 40),
    type,
  };
  if (raw.unit != null) out.unit = String(raw.unit).slice(0, 16);
  if (raw.step != null && Number.isFinite(Number(raw.step))) out.step = Number(raw.step);
  if (Array.isArray(raw.options)) {
    out.options = raw.options.map((o) => String(o).slice(0, 40)).filter(Boolean).slice(0, 24);
  }
  return out;
}

function normalizeMed(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const doseMg = Number(raw.doseMg);
  const ampMg = Number(raw.ampMg);
  const sites = Array.isArray(raw.sites)
    ? raw.sites.map((s) => String(s).slice(0, 24)).filter(Boolean).slice(0, 12)
    : [];
  const formHint = String(raw.form || raw.รูปแบบ || '').toLowerCase();
  const routeHint = String(raw.route || 'IM').toLowerCase();
  const oralHint = formHint === 'oral' || formHint === 'กิน' || formHint === 'po'
    || routeHint === 'po' || routeHint === 'oral';
  const out = {
    doseMg: Number.isFinite(doseMg) && doseMg > 0 ? doseMg : 0,
    ampMg: Number.isFinite(ampMg) && ampMg > 0 ? ampMg : (Number.isFinite(doseMg) && doseMg > 0 ? doseMg : 0),
    route: String(raw.route || (oralHint ? 'PO' : 'IM')).slice(0, 16),
    sites: sites.length ? sites : (oralHint ? [] : [...DEFAULT_SITES]),
    rotate: raw.rotate === 'none' || oralHint ? 'none' : 'alternate',
  };
  const every = Number(raw.every);
  if (Number.isFinite(every) && every >= 1) out.every = Math.round(every);
  if (Array.isArray(raw.days) && raw.days.length) {
    out.days = [...new Set(raw.days.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
      .sort((a, b) => a - b)
      .slice(0, 7);
    const minGap = Number(raw.minGap);
    if (Number.isFinite(minGap) && minGap >= 0) out.minGap = Math.round(minGap);
  }
  if (Number.isFinite(Number(raw.lowStockAmps))) out.lowStockAmps = Math.max(0, Math.round(Number(raw.lowStockAmps)));
  if (Number.isFinite(Number(raw.priceThb))) out.priceThb = Math.max(0, Number(raw.priceThb));
  if (raw.legDayHint) out.legDayHint = true;
  // form: inject | oral (รูปแบบ) — drives ฉีดแล้ว / กินแล้ว
  const formRaw = String(raw.form || raw.รูปแบบ || '').toLowerCase();
  if (formRaw === 'oral' || formRaw === 'กิน' || formRaw === 'po') out.form = 'oral';
  else if (formRaw === 'inject' || formRaw === 'ฉีด' || formRaw === 'im' || formRaw === 'sc') out.form = 'inject';
  else if (String(out.route || '').toLowerCase() === 'po' || String(out.route || '').toLowerCase() === 'oral') {
    out.form = 'oral';
  }
  if (raw.note != null) out.note = String(raw.note).slice(0, 200);
  // Quantity optional — absence means "not tracked" until ledger starts
  if (raw.qtyOptional === false) out.qtyOptional = false;
  else out.qtyOptional = true;
  if (Array.isArray(raw.phases)) {
    out.phases = raw.phases
      .filter((p) => p && typeof p === 'object')
      .map((p, i) => {
        // Deterministic id when missing — random ids make every normalize look dirty.
        const fallbackId = `p${i}_${String(p.label || '').slice(0, 12)}_${String(p.from || '')}`;
        const phase = {
          id: String(p.id || fallbackId).slice(0, 40),
          label: String(p.label || '').slice(0, 40),
          from: String(p.from || '').slice(0, 10),
        };
        if (p.to || p.end) phase.to = String(p.to || p.end).slice(0, 10);
        const pd = Number(p.doseMg);
        if (Number.isFinite(pd) && pd > 0) phase.doseMg = pd;
        const pe = Number(p.every);
        if (Number.isFinite(pe) && pe >= 1) phase.every = Math.round(pe);
        if (Array.isArray(p.days) && p.days.length) {
          phase.days = [...new Set(p.days.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
            .sort((a, b) => a - b);
          const mg = Number(p.minGap);
          if (Number.isFinite(mg) && mg >= 0) {
            phase.minGap = Math.round(mg);
          } else {
            phase.minGap = defaultMinGapFromDays(phase.days, {
              oral: out.form === 'oral' || String(out.route || '').toLowerCase() === 'po',
            });
          }
        }
        return phase;
      })
      .filter((p) => p.from)
      .sort((a, b) => String(a.from).localeCompare(String(b.from))
        || String(a.id).localeCompare(String(b.id)))
      .slice(0, 24);
  }
  return out;
}

function finiteOrNull(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Lab type blob. Legacy 5-key markers stay byte-identical when cat/off absent.
 * Whitelist grows explicitly (cat, off) — arbitrary keys are still dropped.
 */
function normalizeLab(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const seen = new Set();
  const markers = [];
  if (Array.isArray(raw.markers)) {
    for (const m of raw.markers) {
      if (!m || typeof m !== 'object') continue;
      const k = String(m.k || '').trim().slice(0, 24);
      if (!k || k === 'note' || k.startsWith('_') || seen.has(k)) continue;
      seen.add(k);
      const out = {
        k,
        label: String(m.label || m.k).slice(0, 40),
        unit: String(m.unit || '').slice(0, 16),
        lo: finiteOrNull(m.lo),
        hi: finiteOrNull(m.hi),
      };
      if (LAB_CATS.includes(m.cat)) out.cat = m.cat;
      if (m.off === 1 || m.off === true) out.off = 1;
      markers.push(out);
      if (markers.length >= LAB_MARKERS_MAX) break;
    }
  }
  return {
    trough: raw.trough === 'morningOf' ? 'morningOf' : 'dayBefore',
    linkType: String(raw.linkType || '').slice(0, 40),
    markers,
  };
}

function normalizeTypeRecord(raw, idHint = '') {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || idHint || '').trim().slice(0, 64);
  if (!id) return null;
  // Missing `at` → 0 (stable). Do not stamp nowMs() on every normalize pass.
  const at = recordAt(raw);
  if (raw.del === 1 || raw.del === true) {
    return { id, at, del: 1 };
  }
  const tpl = ['med', 'lab', 'symptom', 'measure', 'custom'].includes(raw.tpl) ? raw.tpl : 'med';
  const fields = Array.isArray(raw.fields)
    ? raw.fields.map(normalizeField).filter(Boolean).slice(0, 24)
    : defaultFieldsForTpl(tpl);
  const out = {
    id,
    at,
    tpl,
    name: String(raw.name || '').trim().slice(0, 80) || 'ไม่มีชื่อ',
    icon: String(raw.icon || (tpl === 'med' ? 'syringe' : 'log')).slice(0, 24),
    order: Number.isFinite(Number(raw.order)) ? Number(raw.order) : 0,
    fields,
  };
  if (tpl === 'med' || raw.med) {
    out.med = normalizeMed(raw.med) || normalizeMed({ doseMg: 0, sites: DEFAULT_SITES });
  }
  if (tpl === 'lab' || raw.lab) {
    out.lab = normalizeLab(raw.lab) || normalizeLab({});
  }
  if (raw.sched && typeof raw.sched === 'object') {
    const sched = {};
    const every = Number(raw.sched.every);
    if (Number.isFinite(every) && every >= 1) sched.every = Math.round(every);
    if (Array.isArray(raw.sched.days)) {
      sched.days = [...new Set(raw.sched.days.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
        .sort((a, b) => a - b);
      const mg = Number(raw.sched.minGap);
      if (Number.isFinite(mg) && mg >= 0) sched.minGap = Math.round(mg);
      else if (sched.days.length) sched.minGap = defaultMinGapFromDays(sched.days);
    }
    if (Object.keys(sched).length) out.sched = sched;
  }
  // Optional chart of a number field (custom / measure).
  const chartKey = String(raw.chart || raw.chartField || '').trim().slice(0, 40);
  if (chartKey) out.chart = chartKey;
  return out;
}

function defaultFieldsForTpl(tpl) {
  if (tpl === 'med') {
    return [
      { k: 'dose', label: 'โดส', type: 'number', unit: 'mg', step: 25 },
      { k: 'site', label: 'ที่ฉีด', type: 'select', options: [...DEFAULT_SITES] },
      { k: 'note', label: 'โน้ต', type: 'text' },
    ];
  }
  if (tpl === 'lab') {
    return [{ k: 'note', label: 'โน้ต', type: 'text' }];
  }
  if (tpl === 'symptom') {
    return [
      { k: 'tags', label: 'อาการ', type: 'multi' },
      { k: 'sev', label: 'ระดับ', type: 'scale' },
    ];
  }
  if (tpl === 'measure') {
    return [
      { k: 'sys', label: 'ตัวบน', type: 'number', unit: 'mmHg' },
      { k: 'dia', label: 'ตัวล่าง', type: 'number', unit: 'mmHg' },
      { k: 'pulse', label: 'ชีพจร', type: 'number', unit: 'bpm' },
    ];
  }
  return [{ k: 'note', label: 'โน้ต', type: 'text' }];
}

function normalizeEntryRecord(raw, idHint = '') {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || idHint || '').trim().slice(0, 80);
  if (!id) return null;
  // Missing `at` → 0 (stable). Do not stamp nowMs() on every normalize pass.
  const at = recordAt(raw);
  if (raw.del === 1 || raw.del === true) {
    return { id, at, del: 1 };
  }
  const out = {
    id,
    at,
    t: String(raw.t || '').slice(0, 64),
    d: String(raw.d || '').slice(0, 10),
    v: raw.v && typeof raw.v === 'object' ? { ...raw.v } : {},
  };
  if (raw.tm != null) out.tm = String(raw.tm).slice(0, 8);
  if (raw.kind) out.kind = String(raw.kind).slice(0, 24);
  if (raw.ref) out.ref = String(raw.ref).slice(0, 80);
  if (raw.src) out.src = String(raw.src).slice(0, 24);
  return out;
}

function normalizeColl(raw, normalizeOne) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, val] of Object.entries(raw)) {
    const rec = normalizeOne(val, key);
    if (rec) out[rec.id] = rec;
  }
  return out;
}

export function normalizeLogbook(raw) {
  if (!raw || typeof raw !== 'object') return emptyLogbook();
  return {
    v: LOGBOOK_V,
    types: normalizeColl(raw.types, normalizeTypeRecord),
    entries: normalizeColl(raw.entries, normalizeEntryRecord),
  };
}

function mergeColl(a, b) {
  const out = {};
  const ids = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const id of ids) {
    const picked = pickNewerRecord(a?.[id], b?.[id]);
    if (picked) out[id] = picked;
  }
  return out;
}

/** Record-union merge with per-record LWW. */
export function mergeLogbook(localRaw, remoteRaw) {
  const local = normalizeLogbook(localRaw);
  const remote = normalizeLogbook(remoteRaw);
  return normalizeLogbook({
    v: LOGBOOK_V,
    types: mergeColl(local.types, remote.types),
    entries: mergeColl(local.entries, remote.entries),
  });
}

export function logbookContentKey(logbook) {
  const lb = normalizeLogbook(logbook);
  const typePart = Object.keys(lb.types).sort()
    .map((id) => `${id}:${recordAt(lb.types[id])}:${lb.types[id].del || 0}:${stableJson(lb.types[id])}`)
    .join(',');
  const entryPart = Object.keys(lb.entries).sort()
    .map((id) => `${id}:${recordAt(lb.entries[id])}:${lb.entries[id].del || 0}:${stableJson(lb.entries[id])}`)
    .join(',');
  return `${typePart}|${entryPart}`;
}

/** Live (non-tombstone) type/entry counts. */
export function logbookLiveCounts(logbook) {
  const lb = normalizeLogbook(logbook);
  let types = 0;
  let entries = 0;
  for (const rec of Object.values(lb.types)) if (!rec.del) types += 1;
  for (const rec of Object.values(lb.entries)) if (!rec.del) entries += 1;
  return { types, entries };
}

export function logbookHasContent(logbook) {
  const c = logbookLiveCounts(logbook);
  return c.types > 0 || c.entries > 0;
}

/** True when merging local into remote would change the remote logbook. */
export function logbookNeedsPush(localCalorie, remoteCalorie) {
  if (!localCalorie?.logbook) return false;
  const merged = mergeLogbook(localCalorie.logbook, remoteCalorie?.logbook);
  return logbookContentKey(merged) !== logbookContentKey(remoteCalorie?.logbook);
}

function collFingerprint(coll) {
  return Object.keys(coll || {}).sort()
    .map((id) => `${id}:${stableJson(coll[id])}`)
    .join('\n');
}

/**
 * Emit one logbookPut per changed record id (types or entries).
 * Upsert-only — never append-to-next-slot.
 */
export function diffLogbookToPendingOps(prevRaw, nextRaw, atIso = '') {
  const prev = normalizeLogbook(prevRaw);
  const next = normalizeLogbook(nextRaw);
  const ops = [];
  const at = atIso || new Date(nowMs()).toISOString();

  for (const coll of ['types', 'entries']) {
    const ids = new Set([...Object.keys(prev[coll]), ...Object.keys(next[coll])]);
    for (const id of ids) {
      const a = prev[coll][id];
      const b = next[coll][id];
      if (!b) continue;
      if (a && stableJson(a) === stableJson(b)) continue;
      ops.push({
        id: `pw_${Date.now().toString(36)}_${rand6()}`,
        kind: 'logbookPut',
        coll,
        rec: { ...b },
        at: new Date(recordAt(b) || nowMs()).toISOString(),
        opAt: at,
      });
    }
  }
  return ops;
}

/**
 * Apply one logbookPut onto calorie.logbook (LWW). Idempotent for same rec.
 */
export function applyLogbookPut(calorie, op) {
  if (!op || op.kind !== 'logbookPut') return calorie;
  const coll = op.coll === 'entries' ? 'entries' : 'types';
  const incoming = coll === 'types'
    ? normalizeTypeRecord(op.rec, op.rec?.id)
    : normalizeEntryRecord(op.rec, op.rec?.id);
  if (!incoming) return calorie;
  const sheet = calorie && typeof calorie === 'object' ? calorie : {};
  const lb = normalizeLogbook(sheet.logbook);
  const cur = lb[coll][incoming.id];
  const winner = pickNewerRecord(incoming, cur);
  if (cur && stableJson(cur) === stableJson(winner)) return calorie;
  return {
    ...sheet,
    logbook: normalizeLogbook({
      ...lb,
      [coll]: { ...lb[coll], [incoming.id]: winner },
    }),
  };
}

/** Drop empty optional blobs; keep tombstones. */
export function compactLogbookForStorage(logbook) {
  const lb = normalizeLogbook(logbook);
  if (!Object.keys(lb.types).length && !Object.keys(lb.entries).length) return null;
  return lb;
}

/** Built-in med template skeleton (user-editable instance). */
export function createMedType({
  name = '',
  doseMg = 250,
  ampMg = null,
  every = null,
  days = null,
  minGap = null,
  sites = DEFAULT_SITES,
  form = 'inject',
  route = null,
  lowStockAmps = null,
  note = '',
  order = 0,
  at = nowMs(),
  id = null,
  phases = null,
} = {}) {
  const tid = id || newLogbookId('t');
  const oral = form === 'oral' || form === 'กิน' || route === 'PO' || route === 'oral';
  const dayList = Array.isArray(days) && days.length ? days : null;
  const gapExplicit = minGap != null && Number.isFinite(Number(minGap)) && Number(minGap) >= 0;
  const gap = dayList
    ? (gapExplicit ? Math.round(Number(minGap)) : defaultMinGapFromDays(dayList, { oral }))
    : null;
  const med = normalizeMed({
    doseMg,
    ampMg: ampMg != null ? ampMg : doseMg,
    route: route || (oral ? 'PO' : 'IM'),
    form: oral ? 'oral' : 'inject',
    sites: oral ? [] : sites,
    rotate: oral ? 'none' : 'alternate',
    ...(Number.isFinite(Number(every)) && Number(every) >= 1
      ? { every: Math.round(Number(every)) }
      : {}),
    ...(dayList ? { days: dayList, minGap: gap } : {}),
    ...(lowStockAmps != null ? { lowStockAmps } : {}),
    ...(note ? { note } : {}),
    ...(Array.isArray(phases) ? { phases } : {}),
  });
  const fields = defaultFieldsForTpl('med').map((f) => (
    f.k === 'site' ? { ...f, options: [...(med.sites || DEFAULT_SITES)] } : f
  )).filter((f) => !(oral && f.k === 'site'));
  return normalizeTypeRecord({
    id: tid,
    at,
    tpl: 'med',
    name: String(name || '').trim() || 'ยาใหม่',
    icon: oral ? 'pill' : 'syringe',
    order,
    fields,
    med,
  });
}

export function createLabType({
  name = 'ตรวจเลือด',
  linkType = '',
  trough = 'dayBefore',
  markers = null,
  order = 0,
  at = nowMs(),
  id = null,
  sched = null,
} = {}) {
  const tid = id || newLogbookId('lab');
  // Explicit [] stays empty; null/undefined → legacy defaults. Never expand [].
  const marks = Array.isArray(markers)
    ? markers
    : DEFAULT_LAB_MARKERS.map((m) => ({ ...m }));
  return normalizeTypeRecord({
    id: tid,
    at,
    tpl: 'lab',
    name: String(name || '').trim() || 'ตรวจเลือด',
    icon: 'lab',
    order,
    fields: defaultFieldsForTpl('lab'),
    lab: { trough, linkType, markers: marks },
    ...(sched ? { sched } : {}),
  });
}

/** Append a marker to a lab type (catalog chip or custom). */
export function addLabMarker(logbook, typeId, marker, at = nowMs()) {
  const lb = normalizeLogbook(logbook);
  const tid = String(typeId || '').trim();
  const prev = lb.types[tid];
  if (!prev || prev.del || prev.tpl !== 'lab') return lb;
  const lab = prev.lab || normalizeLab({});
  const marks = [...(lab.markers || [])];
  if (marks.length >= LAB_MARKERS_MAX) return lb;
  const raw = marker && typeof marker === 'object' ? marker : {};
  let k = String(raw.k || '').trim().slice(0, 24);
  if (!k) k = newCustomMarkerId();
  if (k === 'note' || k.startsWith('_')) return lb;
  if (marks.some((m) => m.k === k)) return lb;
  const label = String(raw.label || '').trim().slice(0, 40);
  if (!label) return lb;
  const nextMark = {
    k,
    label,
    unit: String(raw.unit || '').slice(0, 16),
    lo: finiteOrNull(raw.lo),
    hi: finiteOrNull(raw.hi),
  };
  if (LAB_CATS.includes(raw.cat)) nextMark.cat = raw.cat;
  else if (!LAB_CATALOG_BY_K[k]) nextMark.cat = 'other';
  if (raw.off === 1) nextMark.off = 1;
  marks.push(nextMark);
  const stamp = Math.max(at, recordAt(prev) + 1);
  return upsertLogbookType(lb, {
    ...prev,
    at: stamp,
    lab: { ...lab, markers: marks },
  });
}

/** Patch one marker by k (unit/range/label/cat/off). */
export function updateLabMarker(logbook, typeId, markerK, patch = {}, at = nowMs()) {
  const lb = normalizeLogbook(logbook);
  const tid = String(typeId || '').trim();
  const key = String(markerK || '').trim();
  const prev = lb.types[tid];
  if (!prev || prev.del || prev.tpl !== 'lab' || !key) return lb;
  const lab = prev.lab || normalizeLab({});
  const marks = (lab.markers || []).map((m) => {
    if (m.k !== key) return m;
    const next = { ...m };
    if (patch.label != null) next.label = String(patch.label).trim().slice(0, 40) || next.label;
    if (patch.unit != null) next.unit = String(patch.unit).slice(0, 16);
    if ('lo' in patch) next.lo = finiteOrNull(patch.lo);
    if ('hi' in patch) next.hi = finiteOrNull(patch.hi);
    if ('cat' in patch) {
      if (LAB_CATS.includes(patch.cat)) next.cat = patch.cat;
      else delete next.cat;
    }
    if ('off' in patch) {
      if (patch.off === 1 || patch.off === true) next.off = 1;
      else delete next.off;
    }
    return next;
  });
  const stamp = Math.max(at, recordAt(prev) + 1);
  return upsertLogbookType(lb, {
    ...prev,
    at: stamp,
    lab: { ...lab, markers: marks },
  });
}

/** Remove marker definition only — entry values are kept. */
export function removeLabMarker(logbook, typeId, markerK, at = nowMs()) {
  const lb = normalizeLogbook(logbook);
  const tid = String(typeId || '').trim();
  const key = String(markerK || '').trim();
  const prev = lb.types[tid];
  if (!prev || prev.del || prev.tpl !== 'lab' || !key) return lb;
  const lab = prev.lab || normalizeLab({});
  const marks = (lab.markers || []).filter((m) => m.k !== key);
  if (marks.length === (lab.markers || []).length) return lb;
  const stamp = Math.max(at, recordAt(prev) + 1);
  return upsertLogbookType(lb, {
    ...prev,
    at: stamp,
    lab: { ...lab, markers: marks },
  });
}

export function createSymptomType({
  name = 'อาการ',
  order = 0,
  at = nowMs(),
  id = null,
} = {}) {
  const tid = id || newLogbookId('sym');
  return normalizeTypeRecord({
    id: tid,
    at,
    tpl: 'symptom',
    name: String(name || '').trim() || 'อาการ',
    icon: 'symptom',
    order,
    fields: defaultFieldsForTpl('symptom'),
  });
}

/** Built-in BP template (measure) — user-editable after create. */
export function createBpType({
  name = 'ความดัน',
  order = 0,
  at = nowMs(),
  id = null,
  sched = null,
} = {}) {
  return createCustomType({
    id: id || newLogbookId('bp'),
    name,
    tpl: 'measure',
    icon: 'bp',
    order,
    at,
    fields: defaultFieldsForTpl('measure'),
    chart: 'sys',
    sched,
  });
}

/** Built-in supplement template (oral med without sites/stock pressure). */
export function createSupplementType({
  name = 'อาหารเสริม',
  doseMg = 0,
  every = 1,
  order = 0,
  at = nowMs(),
  id = null,
} = {}) {
  return createMedType({
    id: id || newLogbookId('sup'),
    name: String(name || '').trim() || 'อาหารเสริม',
    doseMg: doseMg > 0 ? doseMg : 1,
    every: every >= 1 ? every : 1,
    form: 'oral',
    route: 'PO',
    order,
    at,
  });
}

/**
 * User-built custom / measure type.
 * Field types: number | text | select (choice) | bool (yes/no) | …
 */
export function createCustomType({
  name = '',
  tpl = 'custom',
  fields = null,
  sched = null,
  chart = '',
  icon = 'log',
  order = 0,
  at = nowMs(),
  id = null,
} = {}) {
  const tid = id || newLogbookId('c');
  const kind = tpl === 'measure' ? 'measure' : 'custom';
  const fieldList = Array.isArray(fields) && fields.length
    ? fields
    : [{ k: 'note', label: 'โน้ต', type: 'text' }];
  return normalizeTypeRecord({
    id: tid,
    at,
    tpl: kind,
    name: String(name || '').trim() || 'ประเภทใหม่',
    icon: String(icon || 'log').slice(0, 24),
    order,
    fields: fieldList,
    ...(sched ? { sched } : {}),
    ...(chart ? { chart } : {}),
  });
}

/** Generic entry upsert for custom / measure types (logbookPut path). */
export function upsertGenericEntry(logbook, {
  typeId,
  dateKey,
  time = '',
  values = {},
  note = '',
  at = nowMs(),
  entryId = null,
  kind = '',
} = {}) {
  const lb = normalizeLogbook(logbook);
  const tid = String(typeId || '').trim();
  const d = String(dateKey || '').slice(0, 10);
  if (!tid || !d) return lb;
  const id = entryId || newLogbookId('e');
  const prev = lb.entries[id];
  const stamp = prev && !prev.del ? Math.max(at, recordAt(prev) + 1) : at;
  const v = { ...(prev && !prev.del ? prev.v : {}), ...values };
  if (note) v.note = String(note).slice(0, 200);
  const rec = {
    id,
    at: stamp,
    t: tid,
    d,
    tm: String(time || '').slice(0, 8),
    v,
  };
  if (kind) rec.kind = String(kind).slice(0, 24);
  return upsertLogbookEntry(lb, rec);
}

/** Plain template descriptors for the อื่นๆ picker (not yet persisted). */
export const BUILTIN_CUSTOM_TEMPLATES = [
  {
    id: 'tpl_bp',
    name: 'ความดัน',
    blurb: 'ตัวบน · ตัวล่าง · ชีพจร',
    build: () => createBpType({}),
  },
  {
    id: 'tpl_supplement',
    name: 'อาหารเสริม',
    blurb: 'กิน · ตารางรายวัน',
    build: () => createSupplementType({}),
  },
];

export function upsertLogbookEntry(logbook, entryRec) {
  const lb = normalizeLogbook(logbook);
  const rec = normalizeEntryRecord(entryRec, entryRec?.id);
  if (!rec) return lb;
  return normalizeLogbook({
    ...lb,
    entries: { ...lb.entries, [rec.id]: rec },
  });
}

export function tombstoneLogbookEntry(logbook, entryId, at = nowMs()) {
  const lb = normalizeLogbook(logbook);
  const id = String(entryId || '').trim();
  if (!id) return lb;
  const prev = lb.entries[id];
  const prevAt = recordAt(prev);
  const stamp = Math.max(at, prevAt + 1);
  return normalizeLogbook({
    ...lb,
    entries: { ...lb.entries, [id]: { id, at: stamp, del: 1 } },
  });
}

/** Build / update a dose entry (deterministic same-day id). */
export function upsertDoseEntry(logbook, {
  typeId,
  dateKey,
  time = '',
  dose,
  site = '',
  note = '',
  at = nowMs(),
  entryId = null,
  src = '',
} = {}) {
  const lb = normalizeLogbook(logbook);
  const tid = String(typeId || '').trim();
  const d = String(dateKey || '').slice(0, 10);
  if (!tid || !d) return lb;
  let id = entryId;
  if (!id) {
    id = doseEntryId(tid, d, 1);
    if (lb.entries[id] && !lb.entries[id].del) {
      // Same-day second dose — bump suffix after caller confirm.
      let n = 2;
      while (lb.entries[doseEntryId(tid, d, n)] && !lb.entries[doseEntryId(tid, d, n)].del && n < 20) n += 1;
      id = doseEntryId(tid, d, n);
    }
  }
  const prev = lb.entries[id];
  const stamp = prev && !prev.del ? Math.max(at, recordAt(prev) + 1) : at;
  const v = { ...(prev && !prev.del ? prev.v : {}), dose: Number(dose) || 0 };
  if (site) v.site = String(site).slice(0, 24);
  else delete v.site;
  if (note) v.note = String(note).slice(0, 200);
  const rec = {
    id,
    at: stamp,
    t: tid,
    d,
    tm: String(time || '').slice(0, 8),
    v,
  };
  if (src) rec.src = String(src).slice(0, 24);
  return upsertLogbookEntry(lb, rec);
}

/** Stock ledger row: adjust (+N), or recount (นับใหม่). */
export function upsertStockEntry(logbook, {
  typeId,
  dateKey,
  amps,
  recount = false,
  priceThb = null,
  note = '',
  at = nowMs(),
  entryId = null,
} = {}) {
  const lb = normalizeLogbook(logbook);
  const tid = String(typeId || '').trim();
  const d = String(dateKey || '').slice(0, 10);
  if (!tid || !d) return lb;
  const id = entryId || newLogbookId('k');
  const v = {};
  if (amps != null && amps !== '' && Number.isFinite(Number(amps))) v.amps = Number(amps);
  if (recount) v.recount = true;
  if (priceThb != null && Number.isFinite(Number(priceThb))) v.priceThb = Number(priceThb);
  if (note) v.note = String(note).slice(0, 200);
  if (!Object.keys(v).length) return lb;
  return upsertLogbookEntry(lb, {
    id,
    at,
    t: tid,
    d,
    kind: 'stock',
    v,
  });
}

/**
 * Upsert a lab result. Merges into previous `v`; `clearKeys` removes blanks
 * the user explicitly cleared. Keys not on the form survive edits.
 * Values: finite Number, or trimmed string (max 16) for qualifiers like `<0.1`.
 * Entries stay kind-less for back-compat with 370 readers.
 */
export function upsertLabEntry(logbook, {
  typeId,
  dateKey,
  values = {},
  clearKeys = [],
  note = '',
  time,
  at = nowMs(),
  entryId = null,
} = {}) {
  const lb = normalizeLogbook(logbook);
  const tid = String(typeId || '').trim();
  const d = String(dateKey || '').slice(0, 10);
  if (!tid || !d) return lb;
  const id = entryId || newLogbookId('l');
  const prev = lb.entries[id];
  const stamp = prev && !prev.del ? Math.max(at, recordAt(prev) + 1) : at;
  const base = prev && !prev.del && prev.v && typeof prev.v === 'object' ? { ...prev.v } : {};
  for (const ck of clearKeys || []) {
    const key = String(ck || '').trim();
    if (key) delete base[key];
  }
  const v = { ...base };
  for (const [rawK, rawVal] of Object.entries(values || {})) {
    const k = String(rawK || '').trim().slice(0, 24);
    if (!k || k === 'note') continue;
    if (rawVal == null || rawVal === '') continue;
    if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
      v[k] = rawVal;
      continue;
    }
    const s = String(rawVal).trim().slice(0, 16);
    if (!s) continue;
    if (Number.isFinite(Number(s)) && !/^<|>/.test(s)) v[k] = Number(s);
    else v[k] = s;
  }
  if (note) v.note = String(note).slice(0, 200);
  else delete v.note;
  const rec = {
    id,
    at: stamp,
    t: tid,
    d,
    v,
  };
  if (time !== undefined) {
    const tm = String(time || '').trim();
    if (/^\d{2}:\d{2}$/.test(tm)) rec.tm = tm;
    // blank time → leave tm off (clears prior tm on replace)
  } else if (prev && !prev.del && prev.tm) {
    rec.tm = String(prev.tm).slice(0, 8);
  }
  return upsertLogbookEntry(lb, rec);
}

export function upsertSymptomEntry(logbook, {
  typeId = '',
  ref = '',
  dateKey,
  tags = [],
  sev = null,
  note = '',
  at = nowMs(),
  entryId = null,
} = {}) {
  const lb = normalizeLogbook(logbook);
  const d = String(dateKey || '').slice(0, 10);
  if (!d) return lb;
  const id = entryId || newLogbookId('s');
  const prev = lb.entries[id];
  const stamp = prev && !prev.del ? Math.max(at, recordAt(prev) + 1) : at;
  const v = {
    tags: (Array.isArray(tags) ? tags : []).map((t) => String(t).slice(0, 40)).slice(0, 12),
  };
  if (sev != null && Number.isFinite(Number(sev))) v.sev = Math.max(1, Math.min(5, Math.round(Number(sev))));
  if (note) v.note = String(note).slice(0, 200);
  const rec = {
    id,
    at: stamp,
    t: String(typeId || '').slice(0, 64),
    d,
    kind: 'symptom',
    v,
  };
  if (ref) rec.ref = String(ref).slice(0, 80);
  return upsertLogbookEntry(lb, rec);
}

/** User-planned shot (kind 'plan'). Only the date is required; med / dose / note may be blank. */
export function upsertPlanEntry(logbook, {
  typeId = '',
  dateKey,
  dose = null,
  note = '',
  at = nowMs(),
  entryId = null,
} = {}) {
  const lb = normalizeLogbook(logbook);
  const d = String(dateKey || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return lb;
  const id = entryId || newLogbookId('pl');
  const prev = lb.entries[id];
  const stamp = prev && !prev.del ? Math.max(at, recordAt(prev) + 1) : at;
  const v = {};
  const n = dose === '' || dose == null ? NaN : Number(dose);
  if (Number.isFinite(n) && n > 0) v.dose = n;
  const nt = String(note || '').trim().slice(0, 200);
  if (nt) v.note = nt;
  return upsertLogbookEntry(lb, {
    id,
    at: stamp,
    t: String(typeId || '').slice(0, 64),
    d,
    kind: 'plan',
    v,
  });
}

export function listLiveTypesByTpl(logbook, tpl) {
  const lb = normalizeLogbook(logbook);
  return Object.values(lb.types)
    .filter((t) => !t.del && t.tpl === tpl)
    .sort((a, b) => (a.order - b.order) || String(a.name).localeCompare(String(b.name), 'th') || a.id.localeCompare(b.id));
}

export function listLiveEntriesForType(logbook, typeId) {
  const lb = normalizeLogbook(logbook);
  const tid = String(typeId || '');
  return Object.values(lb.entries)
    .filter((e) => e && !e.del && e.t === tid)
    .sort((a, b) => {
      const dd = String(b.d || '').localeCompare(String(a.d || ''));
      if (dd) return dd;
      return (Number(b.at) || 0) - (Number(a.at) || 0);
    });
}

/** Bangkok HH:MM for default log time. */
export function bangkokTimeHM(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Bangkok',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(date instanceof Date ? date : new Date(date));
  } catch {
    const d = date instanceof Date ? date : new Date(date);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
}

export function upsertLogbookType(logbook, typeRec) {
  const lb = normalizeLogbook(logbook);
  const rec = normalizeTypeRecord(typeRec, typeRec?.id);
  if (!rec) return lb;
  return normalizeLogbook({
    ...lb,
    types: { ...lb.types, [rec.id]: rec },
  });
}

export function tombstoneLogbookType(logbook, typeId, at = nowMs()) {
  const lb = normalizeLogbook(logbook);
  const id = String(typeId || '').trim();
  if (!id) return lb;
  const prev = lb.types[id];
  const prevAt = recordAt(prev);
  const stamp = Math.max(at, prevAt + 1);
  return normalizeLogbook({
    ...lb,
    types: { ...lb.types, [id]: { id, at: stamp, del: 1 } },
  });
}

export function listLiveMedTypes(logbook) {
  const lb = normalizeLogbook(logbook);
  return Object.values(lb.types)
    .filter((t) => !t.del && t.tpl === 'med')
    .sort((a, b) => (a.order - b.order) || String(a.name).localeCompare(String(b.name), 'th') || a.id.localeCompare(b.id));
}

/** Describe interval for list UI. */
export function formatMedSchedule(med) {
  if (!med) return '';
  if (Array.isArray(med.days) && med.days.length) {
    const days = med.days.map(weekdayLabel).filter(Boolean).join('·');
    return days ? `วัน${days}` : '';
  }
  if (Number.isFinite(Number(med.every)) && Number(med.every) >= 1) {
    return `ทุก ${Math.round(Number(med.every))} วัน`;
  }
  return '';
}

/** Shadow helpers — device-local heal against stale 359 strip. */
export function logbookFromShadowRaw(raw) {
  if (!raw) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const lb = normalizeLogbook(parsed);
    if (!Object.keys(lb.types).length && !Object.keys(lb.entries).length) return null;
    return lb;
  } catch {
    return null;
  }
}

/**
 * If shadow has records missing/older on `calorie.logbook`, merge them back.
 * @returns {{ calorie, healed: boolean }}
 */
export function healCalorieLogbookFromShadow(calorie, shadowRaw) {
  const shadow = logbookFromShadowRaw(shadowRaw);
  if (!shadow) return { calorie, healed: false };
  const sheet = calorie && typeof calorie === 'object' ? calorie : {};
  const current = normalizeLogbook(sheet.logbook);
  const merged = mergeLogbook(shadow, current);
  if (logbookContentKey(merged) === logbookContentKey(current)) {
    return { calorie, healed: false };
  }
  // Only heal when shadow actually restores something the current side lost
  // (or has newer). mergeLogbook already keeps tombstones.
  const shadowOnly = logbookNeedsPush({ logbook: shadow }, { logbook: current });
  if (!shadowOnly) return { calorie, healed: false };
  return {
    calorie: { ...sheet, logbook: merged },
    healed: true,
  };
}

/** Due doses / labs / low stock (delegates to hormone-schedule). */
export function dueItems(logbook, todayKey) {
  return dueItemsFromSchedule(normalizeLogbook(logbook), todayKey);
}
