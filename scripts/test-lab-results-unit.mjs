/**
 * Build 371 — lab results pure helpers + live-fixture migration (no network).
 *
 *   node scripts/test-lab-results-unit.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

globalThis.window = globalThis.window || { location: { hostname: 'localhost' } };
globalThis.localStorage = globalThis.localStorage || {
  _s: Object.create(null),
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._s, k) ? this._s[k] : null; },
  setItem(k, v) { this._s[k] = String(v); },
  removeItem(k) { delete this._s[k]; },
};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const {
  createLabType,
  createMedType,
  LAB_CATALOG,
  LAB_MARKERS_MAX,
  logbookContentKey,
  markerCat,
  normalizeLogbook,
  upsertDoseEntry,
  upsertLabEntry,
  upsertLogbookType,
} = await import('../frontend/js/logbook.js');
const {
  dueItems,
  labColumnContext,
  nextLabDue,
  troughDate,
  addDays,
} = await import('../frontend/js/hormone-schedule.js');
const {
  buildLabTable,
  compareToPrevious,
  LAB_BANNED_PHRASES,
  LAB_DISCLAIMER,
  labSuggestions,
  parseLabValue,
  rangeStatus,
  suggestedLabResultDate,
} = await import('../frontend/js/lab-results.js');

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

// --- normalizeLab / createLabType ---
{
  const liveShape = {
    id: 'lab_live',
    at: 1,
    tpl: 'lab',
    name: 'ตรวจเลือด',
    icon: 'lab',
    order: 0,
    fields: [{ k: 'note', label: 'โน้ต', type: 'text' }],
    lab: {
      trough: 'dayBefore',
      linkType: 't_x',
      markers: [
        { k: 'tt', label: 'Total T', unit: 'ng/dL', lo: null, hi: null },
        { k: 'ft', label: 'Free T', unit: 'pg/mL', lo: null, hi: null },
        { k: 'e2', label: 'E2', unit: 'pg/mL', lo: null, hi: null },
        { k: 'hct', label: 'Hct', unit: '%', lo: null, hi: null },
        { k: 'psa', label: 'PSA', unit: 'ng/mL', lo: null, hi: null },
        { k: 'ldl', label: 'LDL', unit: 'mg/dL', lo: null, hi: null },
      ],
    },
  };
  const a = normalizeLogbook({ types: { lab_live: liveShape }, entries: {} });
  const b = normalizeLogbook(a);
  assert(logbookContentKey(a) === logbookContentKey(b), 'double normalize stable (content key)');
  const marks = a.types.lab_live.lab.markers;
  assert(marks.length === 6, 'live-shaped keeps 6 markers');
  assert(!marks.some((m) => 'cat' in m || 'off' in m), 'no cat/off invented on legacy markers');
  assert(!('sched' in a.types.lab_live), 'no sched invented');

  const withExtra = normalizeLogbook({
    types: {
      lab_x: {
        ...liveShape,
        id: 'lab_x',
        lab: {
          trough: 'dayBefore',
          linkType: '',
          markers: [
            { k: 'tt', label: 'T', unit: '', lo: null, hi: null, cat: 'horm', off: 1 },
            { k: 'tt', label: 'dup', unit: '', lo: 1, hi: 2 },
            { k: 'bad', label: 'Bad', unit: '', lo: 'abc', hi: 10, cat: 'nope' },
            { k: 'loonly', label: 'Lo', unit: '', lo: 5, hi: null },
            { k: 'hionly', label: 'Hi', unit: '', lo: null, hi: 9 },
          ],
        },
      },
    },
    entries: {},
  });
  const mx = withExtra.types.lab_x.lab.markers;
  assert(mx.length === 4, 'dedupe on k (dup dropped)');
  assert(mx[0].cat === 'horm' && mx[0].off === 1, 'valid cat + off:1 kept');
  assert(mx[1].lo === null && mx[1].hi === 10 && !('cat' in mx[1]), 'lo abc→null, invalid cat dropped');
  assert(mx[2].lo === 5 && mx[2].hi === null, 'lo-only preserved');
  assert(mx[3].lo === null && mx[3].hi === 9, 'hi-only preserved');

  const many = Array.from({ length: 65 }, (_, i) => ({
    k: `m${i}`, label: `M${i}`, unit: '', lo: null, hi: null,
  }));
  const capped = normalizeLogbook({
    types: { lab_c: { ...liveShape, id: 'lab_c', lab: { trough: 'dayBefore', linkType: '', markers: many } } },
    entries: {},
  });
  assert(capped.types.lab_c.lab.markers.length === LAB_MARKERS_MAX, `cap ${LAB_MARKERS_MAX}`);

  const empty = createLabType({ id: 'lab_e', markers: [], at: 1 });
  assert(empty.lab.markers.length === 0, 'createLabType markers:[] stays empty');
  const defs = createLabType({ id: 'lab_d', markers: null, at: 1 });
  assert(defs.lab.markers.length === 13, 'createLabType markers:null → legacy defaults');
  assert(LAB_CATALOG.length === 27, 'catalog has 27 markers');
  assert(LAB_CATALOG.some((m) => m.k === 'lh') && LAB_CATALOG.some((m) => m.k === 'fsh'), 'LH and FSH separate');
}

// --- upsertLabEntry merge / clearKeys ---
{
  let lb = normalizeLogbook({ types: {}, entries: {} });
  lb = upsertLabEntry(lb, {
    typeId: 'lab_t', dateKey: '2026-11-01', values: { tt: 600, psa: 1.2 }, note: 'a', at: 10, entryId: 'l_1',
  });
  assert(!('kind' in lb.entries.l_1), 'entry has no kind');
  lb = upsertLabEntry(lb, {
    typeId: 'lab_t', dateKey: '2026-11-01', values: { tt: 650 }, clearKeys: ['psa'], note: '', at: 11, entryId: 'l_1',
  });
  assert(lb.entries.l_1.v.tt === 650, 'value updated');
  assert(!('psa' in lb.entries.l_1.v), 'clearKeys removes');
  assert(!('note' in lb.entries.l_1.v), 'empty note removed on edit');
  assert(lb.entries.l_1.at > 10, 'at bumped above previous');
  lb = upsertLabEntry(lb, {
    typeId: 'lab_t', dateKey: '2026-11-02', values: { e2: '<0.1', skip: '' }, at: 12, entryId: 'l_2',
  });
  assert(lb.entries.l_2.v.e2 === '<0.1', "'<0.1' stored as string");
  assert(!('skip' in lb.entries.l_2.v), "'' skipped");
}

// --- parse / compare / range ---
{
  assert(parseLabValue('<0.1').qual === '<' && parseLabValue('<0.1').num === 0.1, 'parse <0.1');
  assert(parseLabValue('650').num === 650 && parseLabValue('650').qual === '', 'parse number');
  assert(rangeStatus(54, { lo: null, hi: 52 }) === 'hi', 'hi-only over');
  assert(rangeStatus(52, { lo: null, hi: 52 }) === '', 'boundary inclusive hi');
  assert(rangeStatus(4, { lo: 5, hi: null }) === 'lo', 'lo-only under');
  assert(rangeStatus(5, { lo: 5, hi: 10 }) === '', 'both in range');
  assert(rangeStatus(11, { lo: 5, hi: 10 }) === 'hi', 'both over');
  assert(rangeStatus(54, { lo: null, hi: null }) === '', 'no range → no color');
  assert(rangeStatus('<0.1', { lo: 0, hi: 1 }) === '', 'qualifier → no color');
  assert(rangeStatus('neg', { lo: 0, hi: 1 }) === '', 'non-numeric → no color');

  const series = [
    { d: '2026-09-01', raw: null },
    { d: '2026-10-01', raw: 500 },
    { d: '2026-11-01', raw: 650 },
    { d: '2026-11-15', raw: 650.0 },
    { d: '2026-11-20', raw: 400 },
    { d: '2026-11-25', raw: '<0.1' },
  ];
  assert(compareToPrevious(series, 1).dir === '', 'first numeric → no arrow');
  const up = compareToPrevious(series, 2);
  assert(up.dir === 'up' && up.delta === 150 && up.pct === 30, `up Δ/pct (got ${up.delta}/${up.pct})`);
  assert(compareToPrevious(series, 3).dir === 'eq', 'eq after rounding');
  const down = compareToPrevious(series, 4);
  assert(down.dir === 'down' && down.prevDate === '2026-11-15', 'down skips to previous non-blank');
  assert(compareToPrevious(series, 5).dir === '', 'qualifier → no arrow');
  assert(compareToPrevious([{ d: 'a', raw: 1 }, { d: 'b', raw: 2 }], 1).pct != null, 'pct when prev≠0');
  assert(compareToPrevious([{ d: 'a', raw: 0 }, { d: 'b', raw: 1 }], 1).pct === null, 'prev=0 → blank pct');
}

// --- labColumnContext / nextLabDue / dueItems ---
{
  let type = createMedType({ id: 't_tv', name: 'TV', doseMg: 250, every: 6, at: 1 });
  let lb = normalizeLogbook({ types: { t_tv: type }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_tv', dateKey: '2026-11-21', dose: 250, at: 5 });
  lb = upsertDoseEntry(lb, { typeId: 't_tv', dateKey: '2026-11-27', dose: 250, at: 10 });
  const lab = createLabType({
    id: 'lab_tt', name: 'ตรวจเลือด', linkType: 't_tv', trough: 'dayBefore',
    markers: [{ k: 'tt', label: 'Total T', unit: 'ng/dL' }], at: 2,
  });
  lb = upsertLogbookType(lb, lab);
  const today = '2026-11-29';
  // Build 384: injectables follow the user plan — next planned shot 3 Dec.
  assert(nextLabDue(lab, lb, { todayKey: today }) === null, 'trough-only with no plan → null');
  lb = normalizeLogbook({
    ...lb,
    entries: { ...lb.entries, pl1: { id: 'pl1', at: 11, t: 't_tv', d: '2026-12-03', kind: 'plan', v: {} } },
  });

  const ctx = labColumnContext(lab, lb, '2026-11-27');
  assert(ctx.lastDose?.d === '2026-11-21', 'morningOf same-day uses previous dose (strictly before)');
  assert(ctx.daysSinceDose === 6 && ctx.doseMg === 250, 'daysSince + doseMg');
  assert(labColumnContext({ lab: { linkType: '' } }, lb, today).lastDose === null, 'no link → null');

  assert(nextLabDue({ ...lab, lab: { ...lab.lab, linkType: '' }, sched: undefined }, lb, { todayKey: today }) === null,
    'neither → null');
  const troughOnly = nextLabDue(lab, lb, { todayKey: today });
  assert(troughOnly?.mode === 'trough' && troughOnly.date === troughDate(lab, lb, { todayKey: today }),
    'trough-only === troughDate');

  const intervalOnly = { ...lab, lab: { ...lab.lab, linkType: '' }, sched: { every: 56 } };
  assert(nextLabDue(intervalOnly, lb, { todayKey: today })?.date === today, 'interval-only no results → today');
  lb = upsertLabEntry(lb, { typeId: 'lab_tt', dateKey: '2026-10-01', values: { tt: 1 }, at: 20, entryId: 'l_old' });
  const io2 = nextLabDue(intervalOnly, lb, { todayKey: today });
  assert(io2?.date === addDays('2026-10-01', 56) && io2.mode === 'interval', 'interval-only last+N');

  const both = { ...lab, sched: { every: 6 } };
  const bothDue = nextLabDue(both, lb, { todayKey: today });
  assert(bothDue?.mode === 'interval+trough', `both mode (got ${bothDue?.mode})`);
  assert(bothDue.date === '2026-12-02', `both → first trough on/after max(target,today) (got ${bothDue.date})`);

  // trough-only dueItems: badge only when no result ever
  const lbNoResult = normalizeLogbook({
    types: { t_tv: type, lab_tt: lab },
    entries: {
      d1: { id: 'd1', at: 10, t: 't_tv', d: '2026-11-27', kind: 'dose', v: { dose: 250 } },
      pl1: { id: 'pl1', at: 11, t: 't_tv', d: '2026-12-03', kind: 'plan', v: {} },
    },
  });
  // Force trough into the past for badge: use morningOf today as trough by linking and having next dose tomorrow... 
  // Easier: set today to trough date.
  const td = troughDate(lab, lbNoResult, { todayKey: today });
  const duesEmpty = dueItems(lbNoResult, td);
  assert(duesEmpty.some((d) => d.kind === 'lab' && d.typeId === 'lab_tt'), 'trough-only badges when no results');
  let lbWith = upsertLabEntry(lbNoResult, {
    typeId: 'lab_tt', dateKey: '2026-09-01', values: { tt: 1 }, at: 30, entryId: 'l_any',
  });
  const duesHas = dueItems(lbWith, td);
  assert(!duesHas.some((d) => d.kind === 'lab'), 'trough-only no badge after any result');

  // interval mode badges when date <= today
  const labInt = { ...lab, sched: { every: 7 } };
  lbWith = upsertLogbookType(lbWith, labInt);
  // last result 2026-09-01 + 7 = 2026-09-08 < today → overdue badge
  const duesInt = dueItems(lbWith, today);
  assert(duesInt.some((d) => d.kind === 'lab'), 'interval badges when due date <= today');
  lbWith = upsertLabEntry(lbWith, {
    typeId: 'lab_tt', dateKey: today, values: { tt: 2 }, at: 40, entryId: 'l_new',
  });
  const duesCleared = dueItems(lbWith, today);
  assert(!duesCleared.some((d) => d.kind === 'lab'), 'new result clears interval badge');
}

// --- Migration: live pre-restore fixture (COPY only) ---
{
  const fixturePath = path.join(ROOT, '.tmp-artifacts/b369-restore/pre-restore.json');
  const raw = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
  const live = structuredClone(raw.calorie.logbook.types.lab_mx1ufrp9_1gua2y);
  assert(live?.id === 'lab_mx1ufrp9_1gua2y', 'fixture lab id');
  assert(live.lab.markers.length === 6, 'fixture has 6 markers');
  const beforeJson = JSON.stringify(live);
  const lb = normalizeLogbook({ types: { [live.id]: live }, entries: {} });
  const t = lb.types[live.id];
  assert(t.lab.markers.length === 6, 'migration keeps 6 markers');
  assert(t.lab.markers.every((m) => m.lo == null && m.hi == null), 'no ranges invented');
  assert(t.lab.markers.every((m) => !('cat' in m)), 'no cat write-back on markers');
  assert(markerCat(t.lab.markers.find((m) => m.k === 'tt')) === 'horm', 'tt → horm');
  assert(markerCat(t.lab.markers.find((m) => m.k === 'hct')) === 'cbc', 'hct → cbc');
  assert(markerCat(t.lab.markers.find((m) => m.k === 'ldl')) === 'lipid', 'ldl → lipid');
  assert(markerCat(t.lab.markers.find((m) => m.k === 'psa')) === 'other', 'psa → other');
  const table = buildLabTable(t, lb, { todayKey: '2026-11-29' });
  const byCat = Object.fromEntries(table.groups.map((g) => [g.cat, g.rows.map((r) => r.marker.k)]));
  assert(byCat.horm?.join(',') === 'tt,ft,e2', 'groups horm [tt,ft,e2]');
  assert(byCat.cbc?.join(',') === 'hct', 'groups cbc [hct]');
  assert(byCat.lipid?.join(',') === 'ldl', 'groups lipid [ldl]');
  assert(byCat.other?.join(',') === 'psa', 'groups other [psa]');
  assert(table.groups.every((g) => g.rows.every((r) => r.cells.every((c) => !c.status))), 'no colored cells');
  // orphan
  let lb2 = upsertLabEntry(lb, {
    typeId: t.id, dateKey: '2026-11-01', values: { ghost: 1, tt: 2 }, at: 50, entryId: 'l_g',
  });
  const table2 = buildLabTable(t, lb2, { todayKey: '2026-11-29' });
  assert(table2.orphanRows.some((r) => r.marker.k === 'ghost'), 'orphan → ไม่อยู่ในรายการ');
  assert(beforeJson === JSON.stringify(raw.calorie.logbook.types.lab_mx1ufrp9_1gua2y),
    'fixture file unchanged (read-only)');
}

// --- labSuggestions ---
{
  const lab = createLabType({
    id: 'lab_s',
    markers: [
      { k: 'hct', label: 'Hct', unit: '%', lo: null, hi: 52 },
      { k: 'psa', label: 'PSA', unit: 'ng/mL', lo: null, hi: null },
    ],
    at: 1,
  });
  let lb = normalizeLogbook({ types: { lab_s: lab }, entries: {} });
  lb = upsertLabEntry(lb, { typeId: 'lab_s', dateKey: '2026-11-01', values: { hct: 54, psa: 1 }, at: 1, entryId: 'l_a' });
  lb = upsertLabEntry(lb, { typeId: 'lab_s', dateKey: '2026-11-20', values: { hct: 55 }, at: 2, entryId: 'l_b' });
  const table = buildLabTable(lab, lb, { todayKey: '2026-11-29' });
  const tips = labSuggestions(table, null, { labType: lab, lb, max: 4 });
  assert(tips.some((t) => t.code === 'disclaimer' && t.text === LAB_DISCLAIMER), 'includes disclaimer');
  assert(tips.some((t) => t.code === 'oor' && t.text.includes('นอกช่วงที่คุณตั้งไว้')), 'oor only when range set');
  const flat = tips.map((t) => t.text).join(' ');
  assert(!LAB_BANNED_PHRASES.some((p) => p !== 'ปกติ' && p !== 'ผิดปกติ' && flat.includes(p)),
    'no dose-change / diagnose banned phrases');
  assert(!flat.includes('ลดยา') && !flat.includes('ปรับโดส'), 'never suggest dose change');

  // (1) overdue wording by mode + trough
  const overdueInterval = { date: '2026-09-08', mode: 'interval', overdue: true, target: '2026-09-08' };
  const tipsInt = labSuggestions(table, overdueInterval, {
    labType: { ...lab, lab: { ...lab.lab, linkType: '', trough: 'dayBefore' }, sched: { every: 56 } },
    lb, max: 4,
  });
  const whenInt = tipsInt.find((t) => t.code === 'when')?.text || '';
  assert(whenInt.includes('ครบรอบแล้ว') && !whenInt.includes('ฉีด'),
    `interval overdue: no injection wording (got ${whenInt})`);

  const overdueMorning = { date: '2026-12-03', mode: 'interval+trough', overdue: true, target: '2026-09-08' };
  const tipsMo = labSuggestions(table, overdueMorning, {
    labType: { ...lab, lab: { ...lab.lab, linkType: 't_x', trough: 'morningOf' }, sched: { every: 56 } },
    lb, max: 4,
  });
  const whenMo = tipsMo.find((t) => t.code === 'when')?.text || '';
  assert(whenMo.includes('เช้าวันฉีด') && !whenMo.includes('วันก่อนฉีด'),
    `morningOf overdue uses เช้าวันฉีด (got ${whenMo})`);

  const overdueDayBefore = { date: '2026-12-02', mode: 'interval+trough', overdue: true, target: '2026-09-08' };
  const tipsDb = labSuggestions(table, overdueDayBefore, {
    labType: { ...lab, lab: { ...lab.lab, linkType: 't_x', trough: 'dayBefore' }, sched: { every: 56 } },
    lb, max: 4,
  });
  const whenDb = tipsDb.find((t) => t.code === 'when')?.text || '';
  assert(whenDb.includes('วันก่อนฉีดครั้งถัดไป'),
    `dayBefore overdue keeps วันก่อนฉีด (got ${whenDb})`);

  // (4) hasRanges: null lo/hi must NOT count (Number(null)===0 trap)
  const noRangeLab = createLabType({
    id: 'lab_nr',
    markers: [
      { k: 'tt', label: 'Total T', unit: 'ng/dL', lo: null, hi: null },
      { k: 'hct', label: 'Hct', unit: '%', lo: null, hi: null },
    ],
    at: 1,
  });
  let lbNr = normalizeLogbook({ types: { lab_nr: noRangeLab }, entries: {} });
  lbNr = upsertLabEntry(lbNr, { typeId: 'lab_nr', dateKey: '2026-11-01', values: { tt: 600 }, at: 1, entryId: 'l_nr' });
  const tableNr = buildLabTable(noRangeLab, lbNr, { todayKey: '2026-11-29' });
  const tipsNr = labSuggestions(tableNr, null, { labType: noRangeLab, lb: lbNr, max: 4 });
  assert(tipsNr.some((t) => t.code === 'setup-range' && t.text.includes('ยังไม่ได้ตั้งช่วงค่า')),
    'setup-range when all lo/hi null');

  // (2) suggestedLabResultDate: overdue → today, not weeks-ago last+N
  const today = '2026-11-29';
  assert(suggestedLabResultDate({ date: '2026-09-08', mode: 'interval', overdue: true }, today) === today,
    'overdue interval → today');
  assert(suggestedLabResultDate({ date: '2026-11-20', mode: 'trough', overdue: false }, today) === '2026-11-20',
    'due date ≤ today kept when not overdue');
  assert(suggestedLabResultDate({ date: '2026-12-02', mode: 'trough', overdue: false }, today) === today,
    'future due → today');
  assert(suggestedLabResultDate({ date: '2026-09-08', overdue: true }, today, '2026-11-01') === '2026-11-01',
    'prefill wins over overdue');
}

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall lab-results unit tests passed');
