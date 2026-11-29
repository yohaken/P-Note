/**
 * Build 369 — freqMeals union-merge + no fabricated empty-shell stamps.
 * Fake data only. Never touches live Firestore.
 *
 *   node scripts/test-freq-meals-guard.mjs
 */
globalThis.window = globalThis.window || { location: { hostname: 'localhost' } };
globalThis.localStorage = globalThis.localStorage || {
  _s: Object.create(null),
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._s, k) ? this._s[k] : null; },
  setItem(k, v) { this._s[k] = String(v); },
  removeItem(k) { delete this._s[k]; },
};

const {
  addDayFromLast,
  compactCalorieForStorage,
  createEmptyCalorie,
  guardFreqList,
  mergeCalorieByUpdatedAt,
  mergeFreqLists,
  normalizeCalorie,
  upsertDay,
  withLogbook,
} = await import('../frontend/js/calorie.js');
const { defaultWorkspace, normalizeNotesData } = await import('../frontend/js/notes.js');
const { hasCloudContent, localNeedsRemotePush, mergeNotesByUpdatedAt } = await import('../frontend/js/import-data.js');
const { createMedType, normalizeLogbook, upsertDoseEntry } = await import('../frontend/js/logbook.js');
const { applyOneOp } = await import('../frontend/js/pending-writes.js');

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

const nineMeals = Array.from({ length: 9 }, (_, i) => ({
  text: `meal-${i + 1} 200,20`,
  label: `${200 + i},20`,
  count: 9 - i,
  lastAt: `2026-10-0${(i % 9) + 1}T08:00:00.000Z`,
}));

const remoteCal = normalizeCalorie({
  updatedAt: '2026-11-01T00:00:00.000Z',
  freqMeals: nineMeals,
  days: [{
    id: 'day-2026-11-01',
    date: '2026-11-01',
    meals: ['1800,40'],
    weight: 70,
    updatedAt: '2026-11-01T00:00:00.000Z',
  }],
});

// ——— logbook write keeps freqMeals (withLogbook does not bump sheet stamp) ———
{
  const sheet = normalizeCalorie({
    updatedAt: '2026-11-20T00:00:00.000Z',
    freqMeals: nineMeals,
    days: remoteCal.days,
  });
  let lb = normalizeLogbook({ types: {}, entries: {} });
  lb = upsertDoseEntry(lb, {
    typeId: 't_tv',
    dateKey: '2026-11-27',
    dose: 250,
    at: 10,
  });
  const next = withLogbook(sheet, lb);
  assert(next.freqMeals.length === 9, `withLogbook keeps 9 freqMeals (got ${next.freqMeals.length})`);
  assert(next.updatedAt === sheet.updatedAt, 'withLogbook does not bump calorie.updatedAt');
  const guarded = guardFreqList(sheet.freqMeals, [], '');
  assert(guarded.length === 9, 'guardFreqList keeps previous list when incoming is []');
}

// ——— merge prefers non-empty over newer [] ———
{
  const localEmpty = normalizeCalorie({
    updatedAt: '2026-11-29T12:00:00.000Z',
    freqMeals: [],
    days: [],
  });
  const merged = mergeCalorieByUpdatedAt(localEmpty, remoteCal);
  assert(merged.freqMeals.length === 9, `union merge keeps 9 over newer [] (got ${merged.freqMeals.length})`);
  const swapped = mergeCalorieByUpdatedAt(remoteCal, localEmpty);
  assert(swapped.freqMeals.length === 9, 'union merge is commutative on freqMeals');

  const cleared = mergeFreqLists(
    nineMeals,
    [],
    '',
    '2026-11-29T15:00:00.000Z',
  );
  assert(cleared.list.length === 0, 'newer explicit clear stamp drops items');
}

// ——— empty local shell + placeholder today + default workspace lose to remote ———
{
  const emptyCal = createEmptyCalorie();
  assert(!emptyCal.updatedAt, 'createEmptyCalorie has empty updatedAt');
  const { sheet: withToday, created } = addDayFromLast(emptyCal, '2026-11-29');
  assert(created, 'addDayFromLast creates today');
  const today = withToday.days.find((d) => d.date === '2026-11-29');
  assert(today && !today.updatedAt, 'placeholder today is unstamped');
  assert(withToday.updatedAt === emptyCal.updatedAt, 'placeholder today does not bump sheet updatedAt');

  const stamped = upsertDay(emptyCal, {
    date: '2026-11-29',
    meals: [],
    exercises: [],
    note: '',
  });
  const row = stamped.days.find((d) => d.date === '2026-11-29');
  assert(row && !row.updatedAt, 'upsertDay does not stamp blank placeholder');

  const ws = defaultWorkspace();
  assert(!ws.createdAt && !ws.updatedAt, 'defaultWorkspace has empty stamps');

  const localShell = normalizeNotesData({
    version: 9,
    updatedAt: '',
    tags: [],
    notes: [],
    workspaces: [ws],
    notepads: [],
    calorie: withToday,
  });
  assert(!hasCloudContent(localShell), 'blank placeholder today is not cloud content');

  const remoteData = normalizeNotesData({
    version: 9,
    updatedAt: '2026-11-01T00:00:00.000Z',
    tags: [],
    notes: [],
    workspaces: [{
      id: ws.id,
      name: 'งาน',
      order: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }],
    calorie: remoteCal,
  });
  assert(hasCloudContent(remoteData), 'populated remote has cloud content');
  assert(!localNeedsRemotePush(localShell, remoteData), 'empty shell does not need to push over remote');

  const adopted = mergeNotesByUpdatedAt(localShell, remoteData);
  assert(adopted.calorie.freqMeals.length === 9, 'merged shell keeps remote freqMeals');
  const adoptedWs = (adopted.workspaces || []).find((w) => w.id === ws.id);
  assert(adoptedWs?.createdAt === '2026-01-01T00:00:00.000Z', 'remote workspace createdAt wins over empty shell');
}

// ——— compact write does not pad bodyFatEst defaults ———
{
  const empty = createEmptyCalorie();
  const packed = compactCalorieForStorage(empty);
  assert(packed.bodyFatEst == null, 'compact omits default bodyFatEst');
  const withCustom = compactCalorieForStorage(normalizeCalorie({
    bodyFatEst: { rfmMult: 1.1, navyMult: 1, calibrations: [] },
  }));
  assert(withCustom.bodyFatEst?.rfmMult === 1.1, 'custom bodyFatEst is persisted');
}

{
  const type = createMedType({ id: 't_tv', name: 'Testoviron', doseMg: 250, every: 6, at: 1 });
  assert(type.id === 't_tv', 'createMedType smoke');
}

// ——— empty shell must not invent a now stamp (v9) ———
{
  const shell = normalizeNotesData({
    version: 9,
    updatedAt: '',
    tags: [],
    notes: [],
  });
  assert(shell.version === 9, `empty shell stays version 9 (got ${shell.version})`);
  assert(shell.updatedAt === '', `empty shell does not invent updatedAt (got ${shell.updatedAt})`);
}

// ——— logbookPut replay must not bump calorie.updatedAt ———
{
  const stamp = '2026-11-20T00:00:00.000Z';
  const sheet = normalizeCalorie({
    updatedAt: stamp,
    freqMeals: nineMeals,
    days: remoteCal.days,
    logbook: { v: 1, types: {}, entries: {} },
  });
  const type = createMedType({ id: 't_tv', name: 'Testoviron', doseMg: 250, every: 6, at: 1 });
  const next = applyOneOp(sheet, {
    id: 'pw_lb_stamp',
    kind: 'logbookPut',
    coll: 'types',
    rec: type,
    at: '2026-11-29T12:00:00.000Z',
  });
  assert(next.updatedAt === stamp, `logbookPut keeps calorie.updatedAt (got ${next.updatedAt})`);
  assert((next.freqMeals || []).length === 9, 'logbookPut keeps freqMeals');
}

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall freq-meals-guard tests passed');
