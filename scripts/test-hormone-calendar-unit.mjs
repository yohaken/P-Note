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

const { createLabType, createMedType, normalizeLogbook, upsertDoseEntry, upsertLogbookType } = await import('../frontend/js/logbook.js');
const { troughDate } = await import('../frontend/js/hormone-schedule.js');
const {
  buildMonthModel,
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
const model = buildMonthModel(lb, 2026, 12, { todayKey });
assert(model.cells.length === 42, 'model has 42 cells');

const byDate = Object.fromEntries(model.cells.map((c) => [c.date, c]));
assert(byDate['2026-11-27']?.marks.done, '27 Nov marked done');
assert(byDate['2026-11-29']?.isToday, '29 Nov is today');
assert(byDate['2026-11-29']?.inMonth === false, '29 Nov is out-of-month in Dec view');

const dues = ['2026-12-03', '2026-12-09', '2026-12-15', '2026-12-21', '2026-12-27'];
for (const d of dues) {
  assert(byDate[d]?.marks.due, `${d} due`);
  assert(!byDate[d]?.marks.done, `${d} not done`);
}

const td = troughDate(lab, lb, { todayKey });
assert(td === '2026-12-02', `trough ~2 Dec (got ${td})`);
assert(byDate['2026-12-02']?.marks.blood, '2 Dec blood diamond');
assert(!byDate['2026-12-08']?.marks.blood, '8 Dec has no blood mark');

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall hormone-calendar unit tests passed');
