/**
 * Build 372 — measurement time unit tests (fake data only).
 *
 *   node scripts/test-measure-time-unit.mjs
 */
globalThis.window = globalThis.window || { location: { hostname: 'localhost' } };
globalThis.localStorage = globalThis.localStorage || {
  _s: Object.create(null),
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._s, k) ? this._s[k] : null; },
  setItem(k, v) { this._s[k] = String(v); },
  removeItem(k) { delete this._s[k]; },
};

// Use the same ?v= query as frontend modules so setClockOffset hits one instance.
const { setClockOffset, nowMs } = await import('../frontend/js/clock.js?v=388');
const {
  bodyMeasureInfo,
  formatMeasureAt,
  measureTimeToIso,
  MEASURE_MIN_MS,
  validMt,
} = await import('../frontend/js/measure-time.js?v=388');
const {
  addDayFromLast,
  compactDayRowForStorage,
  createDayRow,
  mergeCalorieByUpdatedAt,
  normalizeCalorie,
  normalizeDayRow,
  patchDay,
} = await import('../frontend/js/calorie.js?v=388');
const {
  applyOneOp,
  diffCalorieToPendingOps,
} = await import('../frontend/js/pending-writes.js?v=388');
const { upsertLabEntry, normalizeLogbook } = await import('../frontend/js/logbook.js?v=388');

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

// Pin "now" to 29 Nov 2026 12:00 Bangkok (05:00Z)
const PIN = Date.parse('2026-11-29T05:00:00.000Z');
setClockOffset(PIN, Date.now());

// ── bodyMeasureInfo / formatMeasureAt ─────────────────────────────────────
{
  const same = {
    date: '2026-11-29',
    weight: 80.5,
    weightAt: '2026-11-29T00:12:00.000Z', // 07:12 ICT
  };
  const info = bodyMeasureInfo(same, 'weight');
  assert(info.kind === 'same' && info.hm === '07:12', `same-day 07:12 (got ${info.kind}/${info.hm})`);
  assert(formatMeasureAt(info) === '07:12', `format same → 07:12 (got ${formatMeasureAt(info)})`);

  const mid = {
    date: '2026-11-29',
    weight: 80,
    weightAt: '2026-11-28T17:05:00.000Z', // 00:05 ICT next calendar day? 28th 17:05Z = 29th 00:05
  };
  const midInfo = bodyMeasureInfo(mid, 'weight');
  assert(midInfo.kind === 'same' && midInfo.hm === '00:05', `midnight 00:05 (got ${midInfo.hm})`);
}

{
  const day = {
    date: '2026-11-29',
    weight: 80,
    weightAt: '2026-11-29T01:55:00.000Z', // 08:55
    weightMt: '2026-11-29T00:00:00.000Z', // 07:00
  };
  const info = bodyMeasureInfo(day, 'weight');
  assert(info.kind === 'same' && info.hm === '07:00', `*Mt overrides *At (got ${info.hm})`);
}

{
  assert(bodyMeasureInfo({ date: '2026-11-29', weight: null }, 'weight').kind === 'none', 'null value → none');
  assert(bodyMeasureInfo({ date: '2026-11-29', weight: 80, weightAt: '' }, 'weight').kind === 'none', 'empty stamp → none');
  assert(bodyMeasureInfo({ date: '2026-11-29', weight: 80, weightAt: 'not-a-date' }, 'weight').kind === 'none', 'garbage → none');
}

{
  const sent = {
    date: '2026-11-29',
    weight: 84,
    weightAt: '1970-01-01T00:00:00.001Z',
  };
  const info = bodyMeasureInfo(sent, 'weight');
  assert(info.kind === 'carried' && info.hm === '', 'sentinel → carried no clock');
  assert(formatMeasureAt(info) === 'ยกมา', `sentinel full → ยกมา (got ${formatMeasureAt(info)})`);
  assert(formatMeasureAt(info, { compact: true }) === 'ยกมา', 'sentinel compact → ยกมา');
}

{
  const carried = {
    date: '2026-11-29',
    weight: 84.8,
    weightAt: '2026-11-28T00:12:00.000Z', // 07:12 on 28/11
  };
  const info = bodyMeasureInfo(carried, 'weight');
  assert(info.kind === 'carried' && info.hm === '07:12' && info.dateKey === '2026-11-28',
    `carried earlier date (got ${info.kind}/${info.dateKey}/${info.hm})`);
  assert(formatMeasureAt(info) === 'ยกมา · 28/11 07:12',
    `carried full (got ${formatMeasureAt(info)})`);
  assert(formatMeasureAt(info, { compact: true }) === 'ยกมา', 'carried compact → ยกมา');
}

{
  const backfill = {
    date: '2026-11-28',
    weight: 80,
    weightAt: '2026-11-29T05:00:00.000Z', // stamp after row date
  };
  assert(bodyMeasureInfo(backfill, 'weight').kind === 'none', 'later stamp → none (back-fill)');
}

{
  // Future *Mt beyond now+5min is rejected by validMt; display falls back to *At.
  const futureMt = '2026-11-29T10:00:00.000Z'; // 17:00 ICT, past pinned noon
  assert(validMt(futureMt) === '', `validMt rejects future (now=${new Date(nowMs()).toISOString()})`);
  const future = {
    date: '2026-11-29',
    weight: 80,
    weightMt: futureMt,
    weightAt: '2026-11-29T00:12:00.000Z',
  };
  const info = bodyMeasureInfo(future, 'weight');
  assert(info.kind === 'same' && info.hm === '07:12',
    `invalid future *Mt falls back to *At (got ${info.hm})`);
}

// ── patchDay ──────────────────────────────────────────────────────────────
{
  let sheet = normalizeCalorie({
    days: [{ date: '2026-11-29', meals: [] }],
  });
  const id = sheet.days[0].id;
  const beforeAt = sheet.days[0].weightAt || '';
  sheet = patchDay(sheet, id, { weight: 80.5 });
  const d = sheet.days[0];
  assert(d.weight === 80.5, 'patch value sets weight');
  assert(d.weightAt && d.weightAt >= (beforeAt || '1970'), `*At = now (got ${d.weightAt})`);
  assert(!d.weightMt, `entering value clears *Mt (got '${d.weightMt}')`);

  const atBefore = d.weightAt;
  // Advance clock slightly so *At moves forward
  setClockOffset(PIN + 1000, Date.now());
  sheet = patchDay(sheet, id, {}, { measuredAt: { weight: '2026-11-29T00:00:00.000Z' } });
  const d2 = sheet.days[0];
  assert(d2.weight === 80.5, 'time-only keeps value');
  assert(d2.weightMt === '2026-11-29T00:00:00.000Z' || d2.weightMt.startsWith('2026-11-29T00:00'),
    `*Mt set (got ${d2.weightMt})`);
  assert(d2.weightAt >= atBefore, `*At bumped on time edit (${d2.weightAt} vs ${atBefore})`);

  sheet = patchDay(sheet, id, {}, { measuredAt: { weight: '2026-11-29T12:00:00.000Z' } }); // far future ICT
  assert(!sheet.days[0].weightMt, `future *Mt → '' (got '${sheet.days[0].weightMt}')`);

  const waistAtKeep = sheet.days[0].waistAt || '';
  sheet = patchDay(sheet, id, { weight: null });
  assert(!sheet.days[0].weightMt && sheet.days[0].weight == null, 'clear value clears *Mt');
  assert((sheet.days[0].waistAt || '') === waistAtKeep, 'untouched field keeps stamp');
  setClockOffset(PIN, Date.now());
}

// ── Merge ─────────────────────────────────────────────────────────────────
{
  const a = normalizeCalorie({
    days: [{
      date: '2026-11-29',
      weight: 80,
      weightAt: '2026-11-29T01:00:00.000Z',
      waist: 90,
      waistAt: '2026-11-29T01:00:00.000Z',
      meals: ['100,10'],
    }],
  });
  const b = normalizeCalorie({
    days: [{
      date: '2026-11-29',
      weight: 81,
      weightAt: '2026-11-29T02:00:00.000Z',
      waist: 90,
      waistAt: '2026-11-29T01:00:00.000Z',
      meals: ['100,10'],
    }],
  });
  // Build 371-shaped (no *Mt): value/*At match prior behavior
  const m371 = mergeCalorieByUpdatedAt(a, b);
  const day371 = m371.days[0];
  assert(day371.weight === 81 && day371.weightAt.startsWith('2026-11-29T02'),
    `371-compat weight LWW (got ${day371.weight}/${day371.weightAt})`);

  const withMt = normalizeCalorie({
    days: [{
      date: '2026-11-29',
      weight: 81,
      weightAt: '2026-11-29T02:00:00.000Z',
      weightMt: '2026-11-29T00:00:00.000Z',
      meals: ['100,10'],
    }],
  });
  const dropMt = normalizeCalorie({
    days: [{
      date: '2026-11-29',
      weight: 81,
      weightAt: '2026-11-29T02:00:00.000Z',
      meals: ['100,10'],
    }],
  });
  const merged = mergeCalorieByUpdatedAt(withMt, dropMt);
  assert(merged.days[0].weightMt === '2026-11-29T00:00:00.000Z'
    || merged.days[0].weightMt.startsWith('2026-11-29T00:00'),
    `tie: non-empty *Mt survives 371 drop (got ${merged.days[0].weightMt})`);

  const ab = mergeCalorieByUpdatedAt(withMt, dropMt);
  const ba = mergeCalorieByUpdatedAt(dropMt, withMt);
  assert(JSON.stringify(ab.days[0]) === JSON.stringify(ba.days[0]), 'merge(a,b) === merge(b,a)');

  const older = normalizeCalorie({
    days: [{
      date: '2026-11-29',
      weight: 80,
      weightAt: '2026-11-29T01:00:00.000Z',
      weightMt: '2026-11-29T00:30:00.000Z',
      meals: [],
    }],
  });
  const newer = normalizeCalorie({
    days: [{
      date: '2026-11-29',
      weight: 82,
      weightAt: '2026-11-29T03:00:00.000Z',
      weightMt: '2026-11-29T00:00:00.000Z',
      meals: [],
    }],
  });
  const win = mergeCalorieByUpdatedAt(older, newer).days[0];
  assert(win.weight === 82 && (win.weightMt || '').startsWith('2026-11-29T00:00'),
    `*Mt follows winning side (got ${win.weight}/${win.weightMt})`);
}

// ── Storage round-trip ────────────────────────────────────────────────────
{
  const row = createDayRow({
    date: '2026-11-29',
    weight: 80.5,
    weightAt: '2026-11-29T01:00:00.000Z',
    weightMt: '2026-11-29T00:00:00.000Z',
  });
  const compact = compactDayRowForStorage(row);
  assert(compact.weightMt, `compact keeps weightMt (got ${compact.weightMt})`);
  const back = normalizeDayRow(compact);
  assert(back.weightMt.includes('2026-11-29T00:00'), `normalize expands *Mt (got ${back.weightMt})`);
}

// ── addDayFromLast ────────────────────────────────────────────────────────
{
  const sheet = normalizeCalorie({
    days: [{
      date: '2026-11-28',
      weight: 84.8,
      weightAt: '2026-11-28T00:12:00.000Z',
      waist: 91,
      // waistAt missing → sentinel carry
      meals: ['2000,50'],
    }],
  });
  const { day } = addDayFromLast(sheet, '2026-11-29');
  assert(day.weight === 84.8, 'carries weight value');
  assert((day.weightAt || '').includes('2026-11-28T00:12'),
    `carry *At is same-day source stamp (got ${day.weightAt})`);
  assert(!day.weightMt, 'carried *Mt empty');
  assert(day.waist === 91, 'carries waist');
  assert(stampIsSentinel(day.waistAt), `waist without same-day stamp → sentinel (got ${day.waistAt})`);
}

function stampIsSentinel(s) {
  const t = new Date(s || 0).getTime();
  return Number.isFinite(t) && t > 0 && t < MEASURE_MIN_MS;
}

// ── Pending writes ────────────────────────────────────────────────────────
{
  const prev = normalizeCalorie({ days: [] });
  const next = normalizeCalorie({
    days: [{
      date: '2026-11-29',
      weight: 84.8,
      weightAt: '2026-11-28T00:12:00.000Z', // carried
      meals: [],
    }],
  });
  const opsNew = diffCalorieToPendingOps(prev, next);
  const bodyOps = opsNew.filter((o) => o.kind === 'patchDayScalars' && ('weight' in (o.patch || {})));
  assert(bodyOps.length === 0, 'brand-new carried day emits no body ops');

  const base = normalizeCalorie({
    days: [{
      date: '2026-11-29',
      weight: 80.5,
      weightAt: '2026-11-29T01:00:00.000Z',
      meals: [],
    }],
  });
  const timed = patchDay(base, base.days[0].id, {}, {
    measuredAt: { weight: '2026-11-29T00:00:00.000Z' },
  });
  const opsMt = diffCalorieToPendingOps(base, timed);
  const mtOp = opsMt.find((o) => o.kind === 'patchDayScalars' && o.mt?.weight);
  assert(mtOp && mtOp.mt.weight.includes('2026-11-29T00:00'),
    `time-only edit emits mt (got ${JSON.stringify(mtOp?.mt)})`);
  assert(mtOp.bodyAt?.weight, 'time-only edit carries bodyAt');

  // Replay keeps bodyAt when newer
  const cloud = normalizeCalorie({
    days: [{
      date: '2026-11-29',
      weight: 80.5,
      weightAt: '2026-11-29T00:30:00.000Z',
      meals: [],
    }],
  });
  const replayed = applyOneOp(cloud, {
    kind: 'patchDayScalars',
    dateKey: '2026-11-29',
    patch: { weight: 80.5 },
    bodyAt: { weight: '2026-11-29T02:00:00.000Z' },
    mt: { weight: '2026-11-29T00:00:00.000Z' },
    at: '2026-11-29T05:00:00.000Z',
  });
  assert((replayed.days[0].weightMt || '').includes('2026-11-29T00:00'),
    `replay applies mt (got ${replayed.days[0].weightMt})`);
  assert(replayed.days[0].weightAt >= '2026-11-29T02:00:00.000Z'
    || compareLoose(replayed.days[0].weightAt, '2026-11-29T02:00:00.000Z') >= 0,
    `replay keeps newer bodyAt path (got ${replayed.days[0].weightAt})`);

  // Same value + older stamp → do not restamp
  const atBefore = cloud.days[0].weightAt;
  const noRestamp = applyOneOp(cloud, {
    kind: 'patchDayScalars',
    dateKey: '2026-11-29',
    patch: { weight: 80.5 },
    bodyAt: { weight: '2026-11-29T00:10:00.000Z' },
    at: '2026-11-29T05:00:00.000Z',
  });
  assert(noRestamp.days[0].weightAt === atBefore,
    `older same-value op does not restamp (got ${noRestamp.days[0].weightAt})`);

  // Build 371 op without bodyAt still applies
  const b371 = applyOneOp(cloud, {
    kind: 'patchDayScalars',
    dateKey: '2026-11-29',
    patch: { weight: 81 },
    at: '2026-11-29T05:00:00.000Z',
  });
  assert(b371.days[0].weight === 81, 'Build 371 op without bodyAt still applies');

  // H1: a real Build 372 op always includes mt (even ''), and must not wipe a newer *Mt
  const cloudH1 = normalizeCalorie({
    days: [{
      date: '2026-11-29',
      weight: 80.5,
      weightAt: '2026-11-29T05:30:00.000Z',
      weightMt: '2026-11-29T00:00:00.000Z',
      meals: [],
    }],
  });
  const h1 = applyOneOp(cloudH1, {
    kind: 'patchDayScalars',
    dateKey: '2026-11-29',
    patch: { weight: 80.5 },
    bodyAt: { weight: '2026-11-29T05:00:00.000Z' },
    mt: { weight: '' },
    at: '2026-11-29T05:00:00.000Z',
  });
  assert(h1.days[0].weight === 80.5, 'H1 keeps value');
  assert((h1.days[0].weightMt || '').includes('2026-11-29T00:00'),
    `H1 keeps newer *Mt (got ${h1.days[0].weightMt})`);
  assert(h1.days[0].weightAt === cloudH1.days[0].weightAt,
    `H1 does not restamp *At (got ${h1.days[0].weightAt})`);

  const offlineBefore = normalizeCalorie({
    days: [{
      date: '2026-11-29',
      weight: 80,
      weightAt: '2026-11-29T04:00:00.000Z',
      meals: [],
    }],
  });
  const offlineAfter = patchDay(offlineBefore, offlineBefore.days[0].id, { weight: 80.5 });
  const built = diffCalorieToPendingOps(offlineBefore, offlineAfter)
    .find((o) => o.kind === 'patchDayScalars' && 'weight' in (o.patch || {}));
  assert(built && built.mt && Object.prototype.hasOwnProperty.call(built.mt, 'weight'),
    'diffCalorieToPendingOps emits mt key on value edit');
  const h1built = applyOneOp(cloudH1, built);
  assert((h1built.days[0].weightMt || '').includes('2026-11-29T00:00'),
    `H1 via built op keeps *Mt (got ${h1built.days[0].weightMt})`);
  assert(h1built.days[0].weightAt === cloudH1.days[0].weightAt,
    `H1 via built op does not restamp *At (got ${h1built.days[0].weightAt})`);

  // H2: stale time-only op must not attach to a newer different value
  const cloudH2 = normalizeCalorie({
    days: [{
      date: '2026-11-29',
      weight: 82,
      weightAt: '2026-11-29T05:30:00.000Z',
      weightMt: '2026-11-29T05:30:00.000Z',
      meals: [],
    }],
  });
  const h2 = applyOneOp(cloudH2, {
    kind: 'patchDayScalars',
    dateKey: '2026-11-29',
    patch: {},
    bodyAt: { weight: '2026-11-29T02:00:00.000Z' },
    mt: { weight: '2026-11-29T00:00:00.000Z' },
    at: '2026-11-29T02:00:00.000Z',
  });
  assert(h2.days[0].weight === 82, 'H2 keeps newer value');
  assert((h2.days[0].weightMt || '').includes('2026-11-29T05:30'),
    `H2 does not attach stale *Mt (got ${h2.days[0].weightMt})`);
  assert(h2.days[0].weightAt === cloudH2.days[0].weightAt,
    `H2 does not bump *At (got ${h2.days[0].weightAt})`);
}

function compareLoose(a, b) {
  return String(a || '').localeCompare(String(b || ''));
}

// ── upsertLabEntry time ───────────────────────────────────────────────────
{
  let lb = normalizeLogbook({ v: 1, types: {}, entries: {} });
  lb = upsertLabEntry(lb, {
    typeId: 'lab1',
    dateKey: '2026-11-29',
    values: { tt: 500 },
    time: '08:30',
    entryId: 'l1',
  });
  assert(lb.entries.l1?.tm === '08:30', `time sets tm (got ${lb.entries.l1?.tm})`);
  lb = upsertLabEntry(lb, {
    typeId: 'lab1',
    dateKey: '2026-11-29',
    values: { tt: 510 },
    time: '',
    entryId: 'l1',
  });
  assert(!lb.entries.l1?.tm, `blank time removes tm (got ${lb.entries.l1?.tm})`);
}

{
  const iso = measureTimeToIso('2026-11-29', '07:00');
  assert(iso && new Date(iso).toISOString() === iso, `measureTimeToIso → ISO (got ${iso})`);
  assert(measureTimeToIso('bad', '07:00') === '', 'bad date → empty');
}

console.log(failed ? `\n${failed} FAILED` : '\nAll measure-time unit tests passed');
process.exitCode = failed ? 1 : 0;
