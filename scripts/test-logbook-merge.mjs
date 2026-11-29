/**
 * Build 360 — logbook LWW / tombstone / shadow heal / compact (fake data only).
 * Run: node scripts/test-logbook-merge.mjs
 */
globalThis.window = globalThis.window || { location: { hostname: 'localhost' } };
globalThis.localStorage = globalThis.localStorage || {
  _s: Object.create(null),
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._s, k) ? this._s[k] : null; },
  setItem(k, v) { this._s[k] = String(v); },
  removeItem(k) { delete this._s[k]; },
};

const {
  applyLogbookPut,
  compactLogbookForStorage,
  createMedType,
  diffLogbookToPendingOps,
  doseEntryId,
  healCalorieLogbookFromShadow,
  logbookContentKey,
  logbookHasContent,
  logbookNeedsPush,
  mergeLogbook,
  normalizeLogbook,
  pickNewerRecord,
  tombstoneLogbookType,
  upsertLogbookType,
} = await import('../frontend/js/logbook.js');
const { compactCalorieForStorage, mergeCalorieByUpdatedAt, normalizeCalorie } = await import('../frontend/js/calorie.js');
const {
  applyOneOp,
  applyPendingOpsToNotes,
  diffCalorieToPendingOps,
  markPendingOpsApplied,
} = await import('../frontend/js/pending-writes.js');
const { hasCloudContent, localNeedsRemotePush } = await import('../frontend/js/import-data.js');

function assert(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg);
    process.exitCode = 1;
  } else {
    console.log('ok:', msg);
  }
}

function stable(rec) {
  return JSON.stringify(rec);
}

const t0 = 1_700_000_000_000;
const fakeType = (id, at, patch = {}) => createMedType({
  id,
  name: patch.name || `Drug-${id}`,
  doseMg: patch.doseMg || 250,
  every: patch.every ?? 6,
  sites: patch.sites || ['glute-L', 'glute-R'],
  at,
});

// ——— LWW per record ———
{
  const older = fakeType('t_a', t0, { name: 'Old' });
  const newer = fakeType('t_a', t0 + 1000, { name: 'New' });
  assert(pickNewerRecord(older, newer).name === 'New', 'LWW newer at wins');
  const a = fakeType('t_b', t0, { name: 'Alpha' });
  const b = { ...fakeType('t_b', t0, { name: 'Beta' }), at: t0 };
  const pickAb = pickNewerRecord(a, b);
  const pickBa = pickNewerRecord(b, a);
  assert(stable(pickAb) === stable(pickBa), 'tie is stable / commutative');
}

// ——— Tombstone beats older put ———
{
  let lb = normalizeLogbook({ types: { t_x: fakeType('t_x', t0) }, entries: {} });
  lb = tombstoneLogbookType(lb, 't_x', t0 + 500);
  const resurrect = fakeType('t_x', t0 + 100, { name: 'ShouldLose' });
  const merged = mergeLogbook({ types: { t_x: resurrect } }, lb);
  assert(merged.types.t_x.del === 1, 'tombstone beats older put');
  const liveAgain = fakeType('t_x', t0 + 900, { name: 'ReAdd' });
  const remade = mergeLogbook({ types: { t_x: liveAgain } }, lb);
  assert(!remade.types.t_x.del && remade.types.t_x.name === 'ReAdd', 'newer put after tombstone wins');
}

// ——— Idempotent apply / opLog skip ———
{
  const base = normalizeCalorie({
    updatedAt: '2026-11-27T00:00:00.000Z',
    days: [],
    logbook: { types: {}, entries: {} },
  });
  const type = fakeType('t_idem', t0 + 10);
  const op = {
    id: 'pw_test_idem_1',
    kind: 'logbookPut',
    coll: 'types',
    rec: type,
    at: new Date(t0 + 10).toISOString(),
  };
  const once = applyOneOp(base, op);
  const twice = applyOneOp(once, op);
  assert(
    logbookContentKey(once.logbook) === logbookContentKey(twice.logbook),
    'same op applied twice → identical logbook',
  );

  const withLog = markPendingOpsApplied(once, [op]);
  const notes = { version: 9, notes: [], tags: [], notepads: [], calorie: withLog, updatedAt: '' };
  const replayed = applyPendingOpsToNotes(notes, [op]);
  assert(
    logbookContentKey(replayed.calorie.logbook) === logbookContentKey(withLog.logbook),
    'opLog skips replay of already-applied logbookPut',
  );
}

// ——— Two devices same-day dose upsert converge ———
{
  const tid = 't_testo';
  const dateKey = '2026-11-27';
  const id = doseEntryId(tid, dateKey);
  const entryA = {
    id, at: t0 + 2000, t: tid, d: dateKey, v: { dose: 250, site: 'glute-R' },
  };
  const entryB = {
    id, at: t0 + 2500, t: tid, d: dateKey, v: { dose: 250, site: 'glute-L' },
  };
  const phone = normalizeLogbook({
    types: { [tid]: fakeType(tid, t0) },
    entries: { [id]: entryA },
  });
  const desktop = normalizeLogbook({
    types: { [tid]: fakeType(tid, t0) },
    entries: { [id]: entryB },
  });
  const m1 = mergeLogbook(phone, desktop);
  const m2 = mergeLogbook(desktop, phone);
  assert(Object.keys(m1.entries).length === 1, 'same-day upsert → one entry');
  assert(logbookContentKey(m1) === logbookContentKey(m2), 'devices converge commutatively');
  assert(m1.entries[id].v.site === 'glute-L', 'newer same-day put wins site');
}

// ——— Simulated 359 strip + shadow heal ———
{
  const full = normalizeCalorie({
    updatedAt: '2026-11-27T01:00:00.000Z',
    days: [{ id: 'day-2026-11-27', date: '2026-11-27', meals: ['100,10'], updatedAt: '2026-11-27T01:00:00.000Z' }],
    logbook: {
      types: {
        t_keep: fakeType('t_keep', t0 + 3000, { name: 'KeepMe' }),
        t_gone: { id: 't_gone', at: t0 + 4000, del: 1 },
      },
      entries: {
        e1: { id: 'e1', at: t0 + 3000, t: 't_keep', d: '2026-11-20', v: { dose: 250 } },
      },
    },
  });
  const shadow = full.logbook;
  const stripped = normalizeCalorie({
    updatedAt: full.updatedAt,
    days: full.days,
  });
  assert(!logbookHasContent(stripped.logbook), '359 strip leaves empty logbook');
  const { calorie: healed, healed: didHeal } = healCalorieLogbookFromShadow(stripped, JSON.stringify(shadow));
  assert(didHeal, 'shadow heal restores stripped logbook');
  assert(healed.logbook.types.t_keep?.name === 'KeepMe', 'shadow restores live type');
  assert(healed.logbook.types.t_gone?.del === 1, 'shadow keeps tombstone deleted');
  assert(healed.logbook.entries.e1?.v?.dose === 250, 'shadow restores entry');

  // After heal, cloud (stripped) still lacks logbook → push ops must be generated.
  assert(logbookNeedsPush(healed, stripped), 'healed local needs cloud push after 359 strip');
  const healPushOps = diffLogbookToPendingOps(stripped.logbook, healed.logbook);
  assert(healPushOps.length >= 1, 'diff emits logbookPut ops to heal cloud');
  assert(
    healPushOps.some((o) => o.kind === 'logbookPut' && o.rec?.id === 't_keep'),
    'heal push includes restored live type',
  );

  // Local already matches shadow → healed:false, but cloud still stripped → still push.
  const alreadyLocal = normalizeCalorie({ ...full });
  const { healed: noLocalHeal } = healCalorieLogbookFromShadow(
    alreadyLocal,
    JSON.stringify(shadow),
  );
  assert(!noLocalHeal, 'no local heal when logbook already present');
  assert(logbookNeedsPush(alreadyLocal, stripped), 'already-local still needs cloud push');
  const alreadyPushOps = diffLogbookToPendingOps(stripped.logbook, alreadyLocal.logbook);
  assert(alreadyPushOps.length >= 1, 'already-local generates cloud heal ops');

  const deletedLocal = normalizeCalorie({
    ...stripped,
    logbook: {
      types: { t_keep: { id: 't_keep', at: t0 + 9000, del: 1 } },
      entries: {},
    },
  });
  const { calorie: noResurrect } = healCalorieLogbookFromShadow(
    deletedLocal,
    JSON.stringify({ types: { t_keep: fakeType('t_keep', t0 + 3000) }, entries: {} }),
  );
  assert(noResurrect.logbook.types.t_keep.del === 1, 'shadow heal does not resurrect newer delete');
}

// ——— Deterministic normalize (missing at / phase id) ———
{
  const raw = {
    types: {
      t_stable: {
        id: 't_stable',
        tpl: 'med',
        name: 'Stable',
        med: {
          doseMg: 250,
          sites: ['glute-L'],
          phases: [{ label: 'blast', from: '2026-01-01', doseMg: 500 }],
        },
      },
    },
    entries: {},
  };
  const a = normalizeLogbook(raw);
  const b = normalizeLogbook(raw);
  assert(a.types.t_stable.at === 0, 'missing at normalizes to 0');
  assert(logbookContentKey(a) === logbookContentKey(b), 'normalize without at is stable');
  assert(
    a.types.t_stable.med.phases[0].id === b.types.t_stable.med.phases[0].id,
    'missing phase id is deterministic',
  );
}

// ——— compact round-trip + size budget ———
{
  const types = {};
  const entries = {};
  for (let i = 0; i < 520; i += 1) {
    const d = new Date(Date.UTC(2022, 0, 1 + i * 3));
    const dk = d.toISOString().slice(0, 10);
    const id = doseEntryId('t_testo', dk);
    entries[id] = {
      id,
      at: t0 + i,
      t: 't_testo',
      d: dk,
      v: { dose: 250, site: i % 2 ? 'glute-L' : 'glute-R' },
    };
  }
  types.t_testo = fakeType('t_testo', t0);
  const sheet = normalizeCalorie({
    updatedAt: '2026-11-27T00:00:00.000Z',
    days: [],
    logbook: { types, entries },
  });
  const compact = compactCalorieForStorage(sheet);
  assert(compact.logbook && Object.keys(compact.logbook.entries).length === 520, 'compact keeps 5y doses');
  const size = JSON.stringify(compact.logbook).length;
  assert(size < 200_000, `5y logbook under 200KB (got ${size})`);
  const round = normalizeCalorie(compact);
  assert(logbookContentKey(round.logbook) === logbookContentKey(sheet.logbook), 'compact round-trip');
  assert(compactLogbookForStorage({ types: {}, entries: {} }) == null, 'empty logbook omitted');
}

// ——— diff + calorie merge + needsPush ———
{
  const prev = normalizeCalorie({ logbook: { types: {}, entries: {} }, days: [] });
  const type = fakeType('t_diff', t0 + 50, { name: 'DiffDrug' });
  const next = normalizeCalorie({
    ...prev,
    logbook: upsertLogbookType(prev.logbook, type),
    updatedAt: '2026-11-27T02:00:00.000Z',
  });
  const ops = diffCalorieToPendingOps(prev, next);
  assert(ops.some((o) => o.kind === 'logbookPut' && o.coll === 'types'), 'diff emits logbookPut');
  const onlyLb = diffLogbookToPendingOps(prev.logbook, next.logbook);
  assert(onlyLb.length === 1, 'one put per changed type');

  const mergedCal = mergeCalorieByUpdatedAt(prev, next);
  assert(mergedCal.logbook.types.t_diff?.name === 'DiffDrug', 'mergeCalorie keeps logbook');

  assert(logbookNeedsPush(next, prev), 'logbookNeedsPush when local has type');
  assert(hasCloudContent({ calorie: next }), 'hasCloudContent counts logbook');
  assert(
    localNeedsRemotePush(
      { version: 9, notes: [], tags: [], notepads: [], calorie: next, updatedAt: next.updatedAt },
      { version: 9, notes: [], tags: [], notepads: [], calorie: prev, updatedAt: prev.updatedAt },
    ),
    'localNeedsRemotePush true for logbook-only edit',
  );

  // applyLogbookPut direct
  const applied = applyLogbookPut(prev, onlyLb[0]);
  assert(applied.logbook.types.t_diff?.name === 'DiffDrug', 'applyLogbookPut upserts type');
}

// ——— stock / lab / symptom entries via logbookPut ———
{
  const {
    upsertDoseEntry,
    upsertStockEntry,
    upsertLabEntry,
    upsertSymptomEntry,
    createLabType,
  } = await import('../frontend/js/logbook.js');
  let lb = normalizeLogbook({ types: { t_a: fakeType('t_a', t0) }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_a', dateKey: '2026-11-27', dose: 250, site: 'glute-L', at: t0 + 1 });
  lb = upsertStockEntry(lb, { typeId: 't_a', dateKey: '2026-11-20', amps: 5, recount: true, at: t0 + 2 });
  const lab = createLabType({ id: 't_lab', linkType: 't_a', at: t0 + 3 });
  lb = upsertLogbookType(lb, lab);
  lb = upsertLabEntry(lb, { typeId: 't_lab', dateKey: '2026-11-26', values: { tt: 700 }, at: t0 + 4 });
  lb = upsertSymptomEntry(lb, {
    typeId: 't_a', ref: 'd_t_a_20261127', dateKey: '2026-11-27', tags: ['acne'], sev: 2, at: t0 + 5,
  });
  const prev = normalizeCalorie({ logbook: { types: {}, entries: {} }, days: [] });
  const next = normalizeCalorie({ logbook: lb, days: [], updatedAt: '2026-11-27T03:00:00.000Z' });
  const ops = diffLogbookToPendingOps(prev.logbook, next.logbook);
  assert(ops.some((o) => o.coll === 'entries' && o.rec?.kind === 'stock'), 'diff stock entry');
  assert(ops.some((o) => o.coll === 'entries' && o.rec?.v?.tt === 700), 'diff lab entry');
  assert(ops.some((o) => o.coll === 'entries' && Array.isArray(o.rec?.v?.tags)), 'diff symptom entry');
  let applied = prev;
  for (const op of ops) applied = applyLogbookPut(applied, op);
  assert(applied.logbook.entries && Object.keys(applied.logbook.entries).length >= 3, 'apply stock/lab/sym entries');
  const twice = ops.reduce((c, op) => applyLogbookPut(c, op), applied);
  assert(
    logbookContentKey(twice.logbook) === logbookContentKey(applied.logbook),
    'replay stock/lab/sym ops idempotent',
  );
}

if (!process.exitCode) console.log('all logbook merge tests passed');
