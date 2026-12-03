/**
 * Build 369 — hormone calendar grid / marks (Dec 2026).
 *
 *   node scripts/test-hormone-calendar-unit.mjs
 */
globalThis.window = globalThis.window || { location: { hostname: 'localhost' } };
globalThis.localStorage = globalThis.localStorage || {
  _s: Object.create(null),
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._s, k) ? this._s[k] : null; },
  setItem(k, v) { this._s[k] = String(v); },
  removeItem(k) { delete this._s[k]; },
};

const {
  createLabType, createMedType, normalizeLogbook, upsertDoseEntry, upsertLogbookType, upsertPlanEntry,
} = await import('../frontend/js/logbook.js');
const { addDays, troughDate, weekday } = await import('../frontend/js/hormone-schedule.js');
const {
  buildMonthModel,
  daySheetItems,
  formatMonthTitleBE,
  monthCellKeys,
} = await import('../frontend/js/hormone-calendar.js');

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

const keys = monthCellKeys(2026, 12);
assert(keys.length === 42, `6×7 = 42 cells (got ${keys.length})`);
assert(keys[0] === '2026-11-22', `pad previous week at top → 22 Nov (got ${keys[0]})`);
assert(keys.includes('2026-11-27'), 'padded week includes 27 Nov (done)');
assert(keys.includes('2026-11-29'), 'padded week includes 29 Nov (today)');
assert(keys[keys.length - 1] === '2027-01-02', `grid ends 2 Jan (got ${keys[keys.length - 1]})`);
assert(formatMonthTitleBE(2026, 12) === 'ธันวาคม 2569', `Thai BE title (got ${formatMonthTitleBE(2026, 12)})`);

let type = createMedType({
  id: 't_tv',
  name: 'Testoviron',
  doseMg: 250,
  every: 6,
  at: 1,
});
let lb = normalizeLogbook({ types: { t_tv: type }, entries: {} });
lb = upsertDoseEntry(lb, { typeId: 't_tv', dateKey: '2026-11-27', dose: 250, at: 10 });
const lab = createLabType({
  id: 'lab_tt',
  name: 'ตรวจเลือด',
  linkType: 't_tv',
  trough: 'dayBefore',
  at: 2,
});
lb = upsertLogbookType(lb, lab);

const todayKey = '2026-11-29';
// Build 384: no plan → no auto "every 6 days" marks on an injectable.
const empty = buildMonthModel(lb, 2026, 12, { todayKey });
assert(empty.cells.length === 42, 'model has 42 cells');
assert(!empty.cells.some((c) => c.marks.due), 'no plan → no auto due marks');
assert(troughDate(lab, lb, { todayKey }) === null, 'no plan → no trough');
assert(daySheetItems(lb, '2026-12-03', todayKey).length === 0, 'no plan → empty day sheet');

// User plans Tue+Fri for December (9 shots) + one blank row (no med, no dose).
const planned = [];
for (let k = '2026-12-01'; k <= '2026-12-31'; k = addDays(k, 1)) {
  if (weekday(k) === 2 || weekday(k) === 5) planned.push(k);
}
planned.forEach((d, i) => { lb = upsertPlanEntry(lb, { typeId: 't_tv', dateKey: d, dose: 250, at: 20 + i }); });
lb = upsertPlanEntry(lb, { dateKey: '2026-12-06', entryId: 'pl_blank', at: 40 });

const model = buildMonthModel(lb, 2026, 12, { todayKey });
const byDate = Object.fromEntries(model.cells.map((c) => [c.date, c]));
assert(byDate['2026-11-27']?.marks.done, '27 Nov marked done');
assert(byDate['2026-11-29']?.isToday, '29 Nov is today');
assert(byDate['2026-11-29']?.inMonth === false, '29 Nov is out-of-month in Dec view');

assert(planned.length === 9, `9 Tue/Fri shots in Dec (got ${planned.length})`);
for (const d of planned) {
  assert(byDate[d]?.marks.due, `${d} planned`);
  assert(!byDate[d]?.marks.done, `${d} not done`);
}
assert(byDate['2026-12-06']?.marks.due, 'blank plan row marked');
assert(!byDate['2026-12-03']?.marks.due, 'old auto date 3 Dec not marked');

const sheet = daySheetItems(lb, '2026-12-04', todayKey);
const planItem = sheet.find((it) => it.kind === 'plan');
assert(planItem && planItem.typeId === 't_tv' && planItem.doseMg === 250 && planItem.status === 'planned', 'day sheet lists plan row');
const blankItem = daySheetItems(lb, '2026-12-06', todayKey).find((it) => it.kind === 'plan');
assert(blankItem && blankItem.planId === 'pl_blank' && blankItem.doseMg === null, 'blank plan row in day sheet');

const td = troughDate(lab, lb, { todayKey });
assert(td === '2026-11-30', `trough day before 1 Dec plan (got ${td})`);
assert(!byDate['2026-12-02']?.marks.blood, '2 Dec no blood mark');

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall hormone-calendar unit tests passed');
