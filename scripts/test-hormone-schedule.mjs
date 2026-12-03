/**
 * Build 361 — hormone schedule unit tests (Bangkok keys, UTC math).
 * Run under multiple TZ:
 *   TZ=Asia/Bangkok node scripts/test-hormone-schedule.mjs
 *   TZ=UTC node scripts/test-hormone-schedule.mjs
 *   TZ=America/Los_Angeles node scripts/test-hormone-schedule.mjs
 */
globalThis.window = globalThis.window || { location: { hostname: 'localhost' } };
globalThis.localStorage = globalThis.localStorage || {
  _s: Object.create(null),
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._s, k) ? this._s[k] : null; },
  setItem(k, v) { this._s[k] = String(v); },
  removeItem(k) { delete this._s[k]; },
};

const {
  addDays,
  bangkokDateKey,
  daysBetween,
  defaultMinGapFromDays,
  dueItems,
  isDoseEntry,
  isOralMed,
  listDoseEntries,
  nextDoses,
  sameSiteWarning,
  stockStatus,
  suggestSite,
  tickLabel,
  troughDate,
  weekday,
  weeklyMg,
  plannedDoses,
  planStatus,
  upcomingDoses,
} = await import('../frontend/js/hormone-schedule.js');
const {
  createLabType,
  createMedType,
  normalizeLogbook,
  upsertDoseEntry,
  upsertLabEntry,
  upsertStockEntry,
  upsertSymptomEntry,
  upsertPlanEntry,
  tombstoneLogbookEntry,
} = await import('../frontend/js/logbook.js');

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

console.log('TZ=', process.env.TZ || '(unset)', 'bangkokToday=', bangkokDateKey());

// date math
assert(addDays('2026-11-27', 4) === '2026-12-01', 'addDays Fri+4 = Dec 1');
assert(addDays('2026-12-01', 4) === '2026-12-05', 'addDays Dec1+4 = Dec 5');
assert(addDays('2026-12-05', 4) === '2026-12-09', 'addDays Dec5+4 = Dec 9');
assert(weekday('2026-11-27') === 5, 'Fri 27 Nov = weekday 5');
assert(daysBetween('2026-11-27', '2026-12-01') === 4, 'daysBetween 4');

// must-pass every 4 days
{
  const type = createMedType({ id: 't_e4', name: 'Every4', doseMg: 250, every: 4, at: 1 });
  let lb = normalizeLogbook({ types: { t_e4: type }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_e4', dateKey: '2026-11-27', dose: 250, site: 'glute-R', at: 100 });
  const next = nextDoses(type, lb, { todayKey: '2026-11-28', count: 3, typeId: 't_e4' });
  assert(
    next.map((n) => n.date).join(',') === '2026-12-01,2026-12-05,2026-12-09',
    `every-4 → 1/5/9 Dec (got ${next.map((n) => n.date).join(',')})`,
  );
}

// every 6 and 7
{
  const t6 = createMedType({ id: 't6', name: 'E6', doseMg: 250, every: 6, at: 1 });
  let lb = normalizeLogbook({ types: { t6 }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't6', dateKey: '2026-11-27', dose: 250, at: 1 });
  const n6 = nextDoses(t6, lb, { todayKey: '2026-11-28', count: 3, typeId: 't6' });
  assert(
    n6.map((n) => n.date).join(',') === '2026-12-03,2026-12-09,2026-12-15',
    `every-6 → 3/9/15 (got ${n6.map((n) => n.date).join(',')})`,
  );

  const t7 = createMedType({ id: 't7', name: 'E7', doseMg: 250, every: 7, at: 1 });
  lb = normalizeLogbook({ types: { t7 }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't7', dateKey: '2026-11-27', dose: 250, at: 1 });
  const n7 = nextDoses(t7, lb, { todayKey: '2026-11-28', count: 2, typeId: 't7' });
  assert(
    n7.map((n) => n.date).join(',') === '2026-12-04,2026-12-11',
    `every-7 → 4/11 Dec (got ${n7.map((n) => n.date).join(',')})`,
  );
}

// weekday mode Tue+Fri minGap 3
{
  const type = createMedType({
    id: 't_wd', name: 'WD', doseMg: 250, days: [2, 5], minGap: 3, at: 1,
  });
  let lb = normalizeLogbook({ types: { t_wd: type }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_wd', dateKey: '2026-12-01', dose: 250, at: 1 }); // Tue
  const n = nextDoses(type, lb, { todayKey: '2026-12-01', count: 3, typeId: 't_wd' });
  assert(
    n.map((x) => x.date).join(',') === '2026-12-04,2026-12-08,2026-12-11',
    `weekday Tue→Fri/Tue/Fri (got ${n.map((x) => x.date).join(',')})`,
  );
}

// late weekday + minGap: Tue done Wed → next Sat (shifted from Fri)
{
  const type = createMedType({
    id: 't_late', name: 'Late', doseMg: 250, days: [2, 5], minGap: 3, at: 1,
  });
  let lb = normalizeLogbook({ types: { t_late: type }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_late', dateKey: '2026-12-02', dose: 250, at: 1 }); // Wed
  const n = nextDoses(type, lb, { todayKey: '2026-12-02', count: 2, typeId: 't_late' });
  assert(n[0]?.date === '2026-12-05', `late Wed → Sat Dec5 (got ${n[0]?.date})`);
  assert(n[0]?.shiftedFrom === '2026-12-04', `shiftedFrom Fri Dec4 (got ${n[0]?.shiftedFrom})`);
  assert(n[1]?.date === '2026-12-08', `after Sat → Tue Dec8 (got ${n[1]?.date})`);
}

// overdue stays on missed date
{
  const type = createMedType({ id: 't_ov', name: 'OV', doseMg: 250, every: 4, at: 1 });
  let lb = normalizeLogbook({ types: { t_ov: type }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_ov', dateKey: '2026-11-27', dose: 250, at: 1 });
  const n = nextDoses(type, lb, { todayKey: '2026-12-03', count: 2, typeId: 't_ov' });
  assert(n[0]?.date === '2026-12-01', `overdue keeps Dec1 (got ${n[0]?.date})`);
  assert(n[0]?.overdue === true && n[0]?.overdueDays === 2, `overdue 2 days (got ${n[0]?.overdueDays})`);
}

// phase boundary: p1 every6, p2 from Dec8 Tue+Fri minGap3
{
  const type = createMedType({
    id: 't_ph', name: 'Ph', doseMg: 250, every: 6, at: 1,
    phases: [
      { id: 'p1', label: 'เริ่ม', from: '2026-09-20', doseMg: 250, every: 6 },
      { id: 'p2', label: 'บัลค์', from: '2026-12-08', doseMg: 250, days: [2, 5], minGap: 3 },
    ],
  });
  let lb = normalizeLogbook({ types: { t_ph: type }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_ph', dateKey: '2026-11-27', dose: 250, at: 1 });
  // Project as if Dec3 was taken (seed path): first from Nov27 = Dec3, then phase cross
  const n = nextDoses(type, lb, { todayKey: '2026-11-28', count: 5, typeId: 't_ph' });
  // With only Nov27 logged: next Dec3 (p1), then after Dec3 projection crosses p2
  assert(n[0]?.date === '2026-12-03', `phase first next Dec3 (got ${n[0]?.date})`);
  // Simulate taking Dec3 then ask again
  lb = upsertDoseEntry(lb, { typeId: 't_ph', dateKey: '2026-12-03', dose: 250, at: 2 });
  const n2 = nextDoses(type, lb, { todayKey: '2026-12-03', count: 4, typeId: 't_ph' });
  assert(
    n2.map((x) => x.date).join(',') === '2026-12-08,2026-12-11,2026-12-15,2026-12-18',
    `phase p2 after Dec3 → 8/11/15/18 (got ${n2.map((x) => x.date).join(',')})`,
  );
}

// delete latest reverts anchor
{
  const type = createMedType({ id: 't_del', name: 'Del', doseMg: 250, every: 4, at: 1 });
  let lb = normalizeLogbook({ types: { t_del: type }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_del', dateKey: '2026-11-27', dose: 250, at: 1 });
  lb = upsertDoseEntry(lb, { typeId: 't_del', dateKey: '2026-12-01', dose: 250, at: 2 });
  let n = nextDoses(type, lb, { todayKey: '2026-12-01', count: 1, typeId: 't_del' });
  assert(n[0]?.date === '2026-12-05', `after Dec1 dose → Dec5 (got ${n[0]?.date})`);
  const id = Object.keys(lb.entries).find((k) => lb.entries[k].d === '2026-12-01');
  lb = tombstoneLogbookEntry(lb, id, 3);
  n = nextDoses(type, lb, { todayKey: '2026-12-01', count: 1, typeId: 't_del' });
  assert(n[0]?.date === '2026-12-01', `delete latest → back to Dec1 (got ${n[0]?.date})`);
}

// backdate shifts next
{
  const type = createMedType({ id: 't_bd', name: 'BD', doseMg: 250, every: 4, at: 1 });
  let lb = normalizeLogbook({ types: { t_bd: type }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_bd', dateKey: '2026-11-25', dose: 250, at: 1 }); // backdated Wed
  const n = nextDoses(type, lb, { todayKey: '2026-11-28', count: 2, typeId: 't_bd' });
  assert(
    n.map((x) => x.date).join(',') === '2026-11-29,2026-12-03',
    `backdate Nov25 → 29/Dec3 (got ${n.map((x) => x.date).join(',')})`,
  );
}

// site suggest + warn
{
  assert(suggestSite(['glute-L', 'glute-R'], 'glute-L') === 'glute-R', 'suggest opposite R');
  assert(suggestSite(['glute-L', 'glute-R'], 'glute-R') === 'glute-L', 'suggest opposite L');
  assert(sameSiteWarning('glute-L', 'glute-L') === true, 'same site warn');
  assert(sameSiteWarning('glute-L', 'glute-R') === false, 'diff site no warn');
}

// oral tick label
{
  const oral = createMedType({ id: 'tv', name: 'Vit', doseMg: 1000, every: 1, form: 'oral', at: 1 });
  assert(isOralMed(oral) === true, 'oral med');
  assert(tickLabel(oral) === 'กินแล้ว ✓', 'กินแล้ว label');
  const inj = createMedType({ id: 'ti', name: 'Inj', doseMg: 250, every: 6, at: 1 });
  assert(tickLabel(inj) === 'ฉีดแล้ว ✓', 'ฉีดแล้ว label');
}

// stock ledger recompute
{
  const type = createMedType({ id: 't_st', name: 'St', doseMg: 250, ampMg: 250, every: 4, lowStockAmps: 2, at: 1 });
  let lb = normalizeLogbook({ types: { t_st: type }, entries: {} });
  lb = upsertStockEntry(lb, { typeId: 't_st', dateKey: '2026-11-01', amps: 10, recount: true, at: 1 });
  lb = upsertDoseEntry(lb, { typeId: 't_st', dateKey: '2026-11-27', dose: 250, at: 2 });
  let st = stockStatus(lb, type, { todayKey: '2026-11-28' });
  assert(st.qtyTracked && st.ampsLeft === 9, `stock 10-1=9 (got ${st.ampsLeft})`);
  lb = upsertDoseEntry(lb, { typeId: 't_st', dateKey: '2026-12-01', dose: 250, at: 3 });
  st = stockStatus(lb, type, { todayKey: '2026-12-01' });
  assert(st.ampsLeft === 8, `stock after 2 doses = 8 (got ${st.ampsLeft})`);
  const doseId = Object.keys(lb.entries).find((k) => lb.entries[k].d === '2026-12-01' && !lb.entries[k].kind);
  lb = tombstoneLogbookEntry(lb, doseId, 4);
  st = stockStatus(lb, type, { todayKey: '2026-12-01' });
  assert(st.ampsLeft === 9, `delete dose restores stock to 9 (got ${st.ampsLeft})`);
}

// trough = day before next planned dose (build 384: injectables follow the user plan)
{
  const med = createMedType({ id: 't_tm', name: 'T', doseMg: 250, every: 4, at: 1 });
  const lab = createLabType({ id: 't_lab', name: 'Blood', linkType: 't_tm', trough: 'dayBefore', at: 1 });
  let lb = normalizeLogbook({ types: { t_tm: med, t_lab: lab }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_tm', dateKey: '2026-11-27', dose: 250, at: 1 });
  assert(troughDate(lab, lb, { todayKey: '2026-11-28' }) === null, 'no plan → no trough');
  lb = upsertPlanEntry(lb, { typeId: 't_tm', dateKey: '2026-12-01', entryId: 'pl_tm1', at: 2 });
  const td = troughDate(lab, lb, { todayKey: '2026-11-28' });
  assert(td === '2026-11-30', `trough dayBefore Dec1 = Nov30 (got ${td})`);
}

// dueItems
{
  const type = createMedType({ id: 't_due', name: 'Due', doseMg: 250, every: 4, at: 1 });
  let lb = normalizeLogbook({ types: { t_due: type }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_due', dateKey: '2026-11-27', dose: 250, at: 1 });
  assert(!dueItems(lb, '2026-12-01').some((d) => d.kind === 'dose'), 'no plan → no auto due dose');
  lb = upsertPlanEntry(lb, { typeId: 't_due', dateKey: '2026-12-01', entryId: 'pl_due1', at: 2 });
  const due = dueItems(lb, '2026-12-01');
  assert(due.some((d) => d.kind === 'dose' && d.typeId === 't_due'), 'due dose on Dec1');
}

// weekly mg
{
  const type = createMedType({ id: 't_wk', name: 'Wk', doseMg: 250, every: 4, at: 1 });
  let lb = normalizeLogbook({ types: { t_wk: type }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_wk', dateKey: '2026-11-27', dose: 250, at: 1 });
  lb = upsertDoseEntry(lb, { typeId: 't_wk', dateKey: '2026-12-01', dose: 250, at: 2 });
  const w = weeklyMg(lb, 't_wk', { todayKey: '2026-12-01', weeks: 2 });
  assert(w.some((x) => x.mg >= 250), `weekly mg has data (got ${JSON.stringify(w)})`);
}

// symptom must not count as a dose (kind:'symptom')
{
  const type = createMedType({ id: 't_sym', name: 'Sym', doseMg: 250, ampMg: 250, every: 4, at: 1 });
  let lb = normalizeLogbook({ types: { t_sym: type }, entries: {} });
  lb = upsertStockEntry(lb, { typeId: 't_sym', dateKey: '2026-11-01', amps: 5, recount: true, at: 1 });
  lb = upsertDoseEntry(lb, { typeId: 't_sym', dateKey: '2026-11-27', dose: 250, at: 2 });
  const beforeNext = nextDoses(type, lb, { todayKey: '2026-11-28', count: 3, typeId: 't_sym' })
    .map((n) => n.date).join(',');
  const beforeStock = stockStatus(lb, type, { todayKey: '2026-11-28' }).ampsLeft;
  const beforeHist = listDoseEntries(lb, 't_sym').length;
  lb = upsertSymptomEntry(lb, {
    typeId: 't_sym',
    ref: 'd_t_sym_20261127',
    dateKey: '2026-11-27', // backdated with the dose, not "today"
    tags: ['acne'],
    sev: 2,
    at: 3,
  });
  const sym = Object.values(lb.entries).find((e) => e.kind === 'symptom');
  assert(sym && sym.kind === 'symptom' && sym.d === '2026-11-27', `symptom kind+date (got ${sym?.kind}/${sym?.d})`);
  assert(!isDoseEntry(sym), 'symptom is not a dose entry');
  const afterNext = nextDoses(type, lb, { todayKey: '2026-11-28', count: 3, typeId: 't_sym' })
    .map((n) => n.date).join(',');
  const afterStock = stockStatus(lb, type, { todayKey: '2026-11-28' }).ampsLeft;
  const afterHist = listDoseEntries(lb, 't_sym').length;
  assert(afterNext === beforeNext, `symptom does not change next dates (got ${afterNext})`);
  assert(afterStock === beforeStock, `symptom does not decrement stock (got ${afterStock} vs ${beforeStock})`);
  assert(afterHist === beforeHist, `symptom not in dose history (got ${afterHist} vs ${beforeHist})`);
}

// weekday จ+พ+ศ — derive minGap=2, stay on Mon/Wed/Fri (no พฤ/อา)
{
  assert(defaultMinGapFromDays([1, 3, 5]) === 2, `จ+พ+ศ minGap=2 (got ${defaultMinGapFromDays([1, 3, 5])})`);
  const type = createMedType({
    id: 't_mwf', name: 'MWF', doseMg: 250, days: [1, 3, 5], at: 1,
  });
  assert(type.med.minGap === 2, `createMedType derives minGap 2 (got ${type.med.minGap})`);
  let lb = normalizeLogbook({ types: { t_mwf: type }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_mwf', dateKey: '2026-11-30', dose: 250, at: 1 }); // Mon
  const n = nextDoses(type, lb, { todayKey: '2026-11-30', count: 4, typeId: 't_mwf' });
  const dates = n.map((x) => x.date);
  assert(
    dates.join(',') === '2026-12-02,2026-12-04,2026-12-07,2026-12-09',
    `จ+พ+ศ → พ/ศ/จ/พ (got ${dates.join(',')})`,
  );
  assert(
    dates.every((d) => [1, 3, 5].includes(weekday(d))),
    `จ+พ+ศ stays on Mon/Wed/Fri only (got wd ${dates.map(weekday)})`,
  );
}

// all-7-days + oral minGap 0
{
  assert(defaultMinGapFromDays([0, 1, 2, 3, 4, 5, 6]) === 1, 'all-7 inject minGap=1');
  assert(defaultMinGapFromDays([0, 1, 2, 3, 4, 5, 6], { oral: true }) === 0, 'all-7 oral minGap=0');
  const type = createMedType({
    id: 't_d7', name: 'Daily', doseMg: 250, days: [0, 1, 2, 3, 4, 5, 6], at: 1,
  });
  assert(type.med.minGap === 1, `all-7 createMedType minGap 1 (got ${type.med.minGap})`);
  let lb = normalizeLogbook({ types: { t_d7: type }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_d7', dateKey: '2026-11-30', dose: 250, at: 1 });
  const n = nextDoses(type, lb, { todayKey: '2026-11-30', count: 3, typeId: 't_d7' });
  assert(
    n.map((x) => x.date).join(',') === '2026-12-01,2026-12-02,2026-12-03',
    `all-7 → daily Dec1/2/3 (got ${n.map((x) => x.date).join(',')})`,
  );
  const oral = createMedType({
    id: 't_vit', name: 'Vit', doseMg: 1000, days: [0, 1, 2, 3, 4, 5, 6], form: 'oral', at: 1,
  });
  assert(oral.med.minGap === 0, `oral all-7 minGap 0 (got ${oral.med.minGap})`);
}

// first เติมสต็อก is baseline — 10 past doses + เติม 4 → 4 (not −6)
{
  const type = createMedType({ id: 't_base', name: 'Base', doseMg: 250, ampMg: 250, every: 4, at: 1 });
  let lb = normalizeLogbook({ types: { t_base: type }, entries: {} });
  for (let i = 0; i < 10; i += 1) {
    const d = addDays('2026-10-01', i * 4);
    lb = upsertDoseEntry(lb, { typeId: 't_base', dateKey: d, dose: 250, at: i + 1 });
  }
  lb = upsertStockEntry(lb, {
    typeId: 't_base', dateKey: '2026-11-29', amps: 4, recount: false, at: 100,
  });
  const st = stockStatus(lb, type, { todayKey: '2026-11-29' });
  assert(st.qtyTracked && st.ampsLeft === 4, `เติม baseline 4 not −6 (got ${st.ampsLeft})`);
}

// lab trough due: once any result exists, do not re-badge
{
  const med = createMedType({ id: 't_tl', name: 'T', doseMg: 250, every: 4, at: 1 });
  const lab = createLabType({ id: 't_lab2', name: 'Blood', linkType: 't_tl', trough: 'dayBefore', at: 1 });
  let lb = normalizeLogbook({ types: { t_tl: med, t_lab2: lab }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_tl', dateKey: '2026-11-27', dose: 250, at: 1 });
  lb = upsertPlanEntry(lb, { typeId: 't_tl', dateKey: '2026-12-01', entryId: 'pl_tl1', at: 1 });
  // trough for Dec1 planned dose = Nov30; on Dec1 trough is due
  let due = dueItems(lb, '2026-11-30');
  assert(due.some((d) => d.kind === 'lab' && d.typeId === 't_lab2'), 'lab due before any result');
  lb = upsertLabEntry(lb, {
    typeId: 't_lab2', dateKey: '2026-11-30', values: { tt: 500 }, at: 2,
  });
  due = dueItems(lb, '2026-11-30');
  assert(!due.some((d) => d.kind === 'lab' && d.typeId === 't_lab2'), 'lab not due after result');
  // next cycle still should not re-badge once any result exists
  lb = upsertDoseEntry(lb, { typeId: 't_tl', dateKey: '2026-12-01', dose: 250, at: 3 });
  due = dueItems(lb, '2026-12-04');
  assert(!due.some((d) => d.kind === 'lab' && d.typeId === 't_lab2'), 'lab does not re-badge next cycle');
}

// Build 384 — user-managed injection plan (no forced auto table)
{
  const inj = createMedType({ id: 't_pl', name: 'Testoviron', doseMg: 250, ampMg: 250, every: 6, at: 1 });
  const oral = createMedType({ id: 't_or', name: 'Vit D', doseMg: 1, every: 1, form: 'oral', at: 1 });
  let lb = normalizeLogbook({ types: { t_pl: inj, t_or: oral }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_pl', dateKey: '2026-11-27', dose: 250, at: 1 });
  const today = '2026-12-01';
  // Empty plan is valid: injectable has no auto dates; oral still follows its rule.
  assert(plannedDoses(inj, lb, { todayKey: today }).length === 0, 'empty plan → no planned doses');
  assert(upcomingDoses(inj, lb, { todayKey: today }).length === 0, 'injectable never auto-projects');
  assert(upcomingDoses(oral, lb, { todayKey: today, count: 3 }).length === 3, 'oral keeps every-N rule');
  assert(!dueItems(lb, today).some((d) => d.kind === 'dose' && d.typeId === 't_pl'), 'no plan → no badge');

  // Unlimited plans, 2/week Tue+Fri for 4 weeks = 8 rows (more than the old ~4-5/month).
  const tf = [];
  for (let i = 0; i < 28; i += 1) {
    const k = addDays(today, i);
    if (weekday(k) === 2 || weekday(k) === 5) tf.push(k);
  }
  tf.forEach((d, i) => { lb = upsertPlanEntry(lb, { typeId: 't_pl', dateKey: d, dose: 250, at: 10 + i }); });
  const planned = plannedDoses(inj, lb, { todayKey: today, count: 50 });
  assert(planned.length === 8, `8 planned shots in 4 weeks (got ${planned.length})`);
  assert(planned.every((p, i) => p.date === tf[i] && p.doseMg === 250), 'planned dates/dose follow user rows');
  assert(dueItems(lb, today).some((d) => d.kind === 'dose' && d.typeId === 't_pl'), 'Tue Dec1 plan → due today');

  // Blank optional fields: no med, no dose — still valid and shown.
  lb = upsertPlanEntry(lb, { dateKey: '2026-12-02', entryId: 'pl_blank', at: 50 });
  const blank = lb.entries.pl_blank;
  assert(blank && blank.kind === 'plan' && blank.t === '' && !('dose' in blank.v), 'blank plan row stored');
  const withBlank = plannedDoses(inj, lb, { todayKey: today, count: 50 });
  assert(withBlank.some((p) => p.date === '2026-12-02' && p.doseMg === 250), 'blank med → sole injectable, dose falls back');

  // Logging a dose marks the plan done; history untouched.
  const histBefore = listDoseEntries(lb, 't_pl').length;
  lb = upsertDoseEntry(lb, { typeId: 't_pl', dateKey: today, dose: 250, at: 60 });
  const tue = Object.values(lb.entries).find((e) => e.kind === 'plan' && e.d === today);
  assert(planStatus(lb, tue, today) === 'done', 'dose on plan day → done');
  assert(listDoseEntries(lb, 't_pl').length === histBefore + 1, 'dose history only grows');
  assert(!listDoseEntries(lb, 't_pl').some((e) => e.kind === 'plan'), 'plan rows are not doses');

  // Missed plan with no later dose → overdue; later dose → missed (not nagged).
  let lb2 = normalizeLogbook({ types: { t_pl: inj }, entries: {} });
  lb2 = upsertPlanEntry(lb2, { typeId: 't_pl', dateKey: '2026-11-28', entryId: 'pl_m', at: 1 });
  assert(planStatus(lb2, lb2.entries.pl_m, today) === 'overdue', 'past plan, no dose → overdue');
  const od = dueItems(lb2, today).find((d) => d.kind === 'dose');
  assert(od && od.overdue && od.overdueDays === 3, 'overdue plan badges with days');
  lb2 = upsertDoseEntry(lb2, { typeId: 't_pl', dateKey: '2026-11-29', dose: 250, at: 2 });
  assert(planStatus(lb2, lb2.entries.pl_m, today) === 'missed', 'later dose → missed, not overdue');
  assert(!dueItems(lb2, today).some((d) => d.kind === 'dose'), 'missed plan not badged');

  // Delete = tombstone; zero plans is fine again.
  lb2 = tombstoneLogbookEntry(lb2, 'pl_m', 3);
  assert(plannedDoses(inj, lb2, { todayKey: today }).length === 0, 'deleted plan gone');
  assert(listDoseEntries(lb2, 't_pl').length === 1, 'deleting plan keeps dose history');

  // Stock run-out follows the plan (none → null).
  let lb3 = normalizeLogbook({ types: { t_pl: inj }, entries: {} });
  lb3 = upsertStockEntry(lb3, { typeId: 't_pl', dateKey: '2026-11-30', amps: 2, recount: true, at: 1 });
  assert(stockStatus(lb3, inj, { todayKey: today }).runOutDate === null, 'no plan → no run-out date');
  lb3 = upsertPlanEntry(lb3, { typeId: 't_pl', dateKey: '2026-12-04', at: 2 });
  lb3 = upsertPlanEntry(lb3, { typeId: 't_pl', dateKey: '2026-12-08', at: 3 });
  assert(stockStatus(lb3, inj, { todayKey: today }).runOutDate === '2026-12-08', 'run-out on 2nd planned shot');

  // Blank-med plan with 2+ injectables → generic due item.
  const inj2 = createMedType({ id: 't_pl2', name: 'Deca', doseMg: 100, at: 1 });
  let lb4 = normalizeLogbook({ types: { t_pl: inj, t_pl2: inj2 }, entries: {} });
  lb4 = upsertPlanEntry(lb4, { dateKey: today, at: 1 });
  const gen = dueItems(lb4, today).filter((d) => d.kind === 'dose');
  assert(gen.length === 1 && gen[0].typeId === '' && gen[0].name === 'แผนฉีด', 'ambiguous blank plan → one generic due');
  assert(plannedDoses(inj, lb4, { todayKey: today }).length === 0, 'ambiguous blank plan not attached to a med');
}

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall schedule tests passed');
