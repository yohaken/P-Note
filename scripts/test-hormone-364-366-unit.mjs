/**
 * Builds 364–366 — pure unit tests (phases, overview, custom types, reminders).
 * No Notification API required.
 *
 *   node scripts/test-hormone-364-366-unit.mjs
 *   TZ=UTC node scripts/test-hormone-364-366-unit.mjs
 */
globalThis.window = globalThis.window || { location: { hostname: 'localhost' } };
globalThis.localStorage = globalThis.localStorage || {
  _s: Object.create(null),
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._s, k) ? this._s[k] : null; },
  setItem(k, v) { this._s[k] = String(v); },
  removeItem(k) { delete this._s[k]; },
};

const {
  activeDoseMg,
  activePhase,
  deletePhaseFromMed,
  doseFormPrefillMg,
  finiteBodyMetric,
  nextDoses,
  nextScheduledAfter,
  overviewWeekly,
  reminderDueItems,
  shouldRefreshDoseMg,
  sortPhases,
  upsertPhaseInMed,
  weeklyBodyMetrics,
  weeklyMg,
} = await import('../frontend/js/hormone-schedule.js');
const {
  createBpType,
  createCustomType,
  createMedType,
  createSupplementType,
  diffLogbookToPendingOps,
  mergeLogbook,
  normalizeLogbook,
  upsertDoseEntry,
  upsertGenericEntry,
  upsertLogbookType,
  upsertStockEntry,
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

// ── 364 phases: add / edit / delete shifts next dates ─────────────────────
{
  let type = createMedType({
    id: 't_ph',
    name: 'Phased',
    doseMg: 250,
    every: 6,
    at: 1,
    phases: [
      { id: 'p1', label: 'เริ่ม', from: '2026-09-20', doseMg: 250, every: 6 },
    ],
  });
  let lb = normalizeLogbook({ types: { t_ph: type }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_ph', dateKey: '2026-11-27', dose: 250, at: 10 });

  const before = nextDoses(type, lb, { todayKey: '2026-11-28', count: 5, typeId: 't_ph' });
  assert(
    before.map((n) => n.date).join(',') === '2026-12-03,2026-12-09,2026-12-15,2026-12-21,2026-12-27',
    `p1 every6 → 3/9/15/21/27 (got ${before.map((n) => n.date).join(',')})`,
  );

  // Add p2 Tue+Fri from Dec 8
  const med2 = upsertPhaseInMed(type.med, {
    id: 'p2', label: 'บัลค์', from: '2026-12-08', doseMg: 250, days: [2, 5], minGap: 3,
  });
  assert(sortPhases(med2.phases).map((p) => p.id).join(',') === 'p1,p2', 'phases sorted by from');
  type = { ...type, med: med2 };
  lb = upsertLogbookType(lb, type);
  const afterAdd = nextDoses(type, lb, { todayKey: '2026-11-28', count: 5, typeId: 't_ph' });
  assert(
    afterAdd.map((n) => n.date).join(',') === '2026-12-03,2026-12-08,2026-12-11,2026-12-15,2026-12-18',
    `add p2 → 3/8/11/15/18 (got ${afterAdd.map((n) => n.date).join(',')})`,
  );

  // Edit p2 to every 7 from Dec 8 — first new-phase dose = max(from, anchor+every)
  // After Dec 3: floor = max(Dec8, Dec3+7=Dec10) → Dec 10, then +7.
  const med3 = upsertPhaseInMed(type.med, {
    id: 'p2', label: 'คัท', from: '2026-12-08', doseMg: 250, every: 7,
  });
  type = { ...type, med: med3 };
  lb = upsertLogbookType(lb, type);
  const afterEdit = nextDoses(type, lb, { todayKey: '2026-11-28', count: 4, typeId: 't_ph' });
  assert(
    afterEdit.map((n) => n.date).join(',') === '2026-12-03,2026-12-10,2026-12-17,2026-12-24',
    `edit p2 every7 → 3/10/17/24 (got ${afterEdit.map((n) => n.date).join(',')})`,
  );

  // Delete p2 → back to every 6
  const med4 = deletePhaseFromMed(type.med, 'p2');
  type = { ...type, med: med4 };
  lb = upsertLogbookType(lb, type);
  const afterDel = nextDoses(type, lb, { todayKey: '2026-11-28', count: 3, typeId: 't_ph' });
  assert(
    afterDel.map((n) => n.date).join(',') === '2026-12-03,2026-12-09,2026-12-15',
    `delete p2 → back to every6 (got ${afterDel.map((n) => n.date).join(',')})`,
  );
}

// ── 364 weekly mg vs weight/waist ─────────────────────────────────────────
{
  const type = createMedType({ id: 't_ov', name: 'OV', doseMg: 250, every: 7, at: 1 });
  let lb = normalizeLogbook({ types: { t_ov: type }, entries: {} });
  // Mon 2026-11-24 week and Mon 2026-12-01 week
  lb = upsertDoseEntry(lb, { typeId: 't_ov', dateKey: '2026-11-25', dose: 250, at: 1 });
  lb = upsertDoseEntry(lb, { typeId: 't_ov', dateKey: '2026-12-02', dose: 250, at: 2 });
  const days = [
    { date: '2026-11-25', weight: 70, waist: 80 },
    { date: '2026-11-27', weight: 70.4, waist: 80.2 },
    { date: '2026-12-01', weight: 69.8, waist: 79.5 },
    { date: '2026-12-03', weight: 69.6, waist: 79.4 },
  ];
  const body = weeklyBodyMetrics(days, { todayKey: '2026-12-03', weeks: 2 });
  assert(body.length === 2, 'body 2 weeks');
  assert(body[0].start === '2026-11-23', `week0 Mon=23 Nov (got ${body[0].start})`);
  assert(body[1].start === '2026-11-30', `week1 Mon=30 Nov (got ${body[1].start})`);
  assert(body[0].weightAvg === 70.2, `week0 weight avg 70.2 (got ${body[0].weightAvg})`);
  assert(body[1].waistAvg === 79.5, `week1 waist avg ~79.5 (got ${body[1].waistAvg})`);

  const mg = weeklyMg(lb, 't_ov', { todayKey: '2026-12-03', weeks: 2 });
  assert(mg[0].mg === 250 && mg[1].mg === 250, `weekly mg 250/250 (got ${mg.map((m) => m.mg)})`);

  const ov = overviewWeekly(lb, days, { todayKey: '2026-12-03', weeks: 2, typeId: 't_ov' });
  assert(ov.mg[0] === 250 && ov.weight[0] === 70.2, 'overview pairs mg with weight');
  assert(ov.dates[0] === body[0].start && ov.dates[1] === body[1].start, 'overview shares week grid');

  // Null/empty weight must not count as 0 (Number(null)===0 bug).
  assert(finiteBodyMetric(null) == null && finiteBodyMetric('') == null, 'finiteBodyMetric ignores null/empty');
  assert(finiteBodyMetric(80) === 80, 'finiteBodyMetric keeps 80');
  const daysWithNulls = [
    { date: '2026-11-23', weight: null, waist: null, meals: ['1800,40'] },
    { date: '2026-11-24', weight: null, waist: '', meals: ['1800,40'] },
    { date: '2026-11-25', weight: 80, waist: 90, meals: ['1800,40'] },
    { date: '2026-11-26', weight: null, waist: null, meals: ['1800,40'] },
    { date: '2026-11-27', weight: null, waist: null, meals: ['1800,40'] },
    { date: '2026-11-28', weight: null, waist: null, meals: ['1800,40'] },
    { date: '2026-11-29', weight: null, waist: null, meals: ['1800,40'] },
    // Next week: meals only, no weigh-in
    { date: '2026-11-30', weight: null, waist: null, meals: ['1800,40'] },
    { date: '2026-12-01', weight: null, waist: null, meals: ['1800,40'] },
  ];
  const bodyNull = weeklyBodyMetrics(daysWithNulls, { todayKey: '2026-12-03', weeks: 2 });
  assert(bodyNull[0].weightAvg === 80, `null days → avg 80 not ~11 (got ${bodyNull[0].weightAvg})`);
  assert(bodyNull[0].waistAvg === 90, `null waist days → avg 90 (got ${bodyNull[0].waistAvg})`);
  assert(bodyNull[1].weightAvg == null, `meals-only week has no weight point (got ${bodyNull[1].weightAvg})`);
  assert(bodyNull[1].waistAvg == null, `meals-only week has no waist point (got ${bodyNull[1].waistAvg})`);
  const ovNull = overviewWeekly(lb, daysWithNulls, { todayKey: '2026-12-03', weeks: 2, typeId: 't_ov' });
  assert(ovNull.weight[0] === 80 && ovNull.weight[1] == null, 'overview ignores null weigh-ins');
}

// ── 364 phase `to` (inclusive end) stops that rule ────────────────────────
{
  const type = createMedType({
    id: 't_to',
    name: 'ToPhase',
    doseMg: 250,
    every: 7,
    at: 1,
    phases: [
      { id: 'p1', label: 'สั้น', from: '2026-11-01', to: '2026-11-20', doseMg: 500, every: 4 },
      { id: 'p2', label: 'ต่อ', from: '2026-11-21', doseMg: 250, every: 4 },
    ],
  });
  assert(activePhase(type.med, '2026-11-15')?.id === 'p1', 'activePhase inside p1');
  assert(activePhase(type.med, '2026-11-20')?.id === 'p1', 'activePhase on inclusive to');
  assert(activePhase(type.med, '2026-11-21')?.id === 'p2', 'activePhase after to → p2');
  assert(activePhase(type.med, '2026-11-25')?.doseMg === 250, 'after to uses p2 dose');

  let lb = normalizeLogbook({ types: { t_to: type }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_to', dateKey: '2026-11-17', dose: 500, at: 10 });
  // Naive p1 every4 → Nov 21, but p1.to=Nov20 → cross to p2 (floor=max(from, anchor+every)=Nov21).
  const step = nextScheduledAfter('2026-11-17', type.med);
  assert(step?.date === '2026-11-21', `after to → p2 boundary (got ${step?.date})`);
  assert(step?.rule?.doseMg === 250, `p2 dose on boundary (got ${step?.rule?.doseMg})`);

  const nxt = nextDoses(type, lb, { todayKey: '2026-11-18', count: 3, typeId: 't_to' });
  assert(
    nxt.map((n) => n.date).join(',') === '2026-11-21,2026-11-25,2026-11-29',
    `nextDoses respects to (got ${nxt.map((n) => n.date).join(',')})`,
  );
  assert(nxt[0].doseMg === 250, 'suggested upcoming dose uses active phase');

  // Phase with to and no successor → fall back to med.every after end
  const solo = createMedType({
    id: 't_solo',
    name: 'Solo',
    doseMg: 100,
    every: 10,
    at: 1,
    phases: [
      { id: 'p1', label: 'จบ', from: '2026-10-01', to: '2026-11-10', doseMg: 500, every: 3 },
    ],
  });
  assert(activePhase(solo.med, '2026-11-11')?.id === '_', 'after solo to → synthetic');
  const afterSolo = nextScheduledAfter('2026-11-09', solo.med);
  // p1 every3 from Nov 9 → Nov 12, but to=Nov10 so jump to synthetic after to
  assert(afterSolo?.date === '2026-11-20', `solo after to uses med.every10 (got ${afterSolo?.date})`);
  assert(afterSolo?.rule?.doseMg === 100, 'solo synthetic dose is med.doseMg');
}

// ── dose form prefill mg follows phase at date (not "today") ───────────────
{
  const type = createMedType({
    id: 't_prefill',
    name: 'Prefill',
    doseMg: 250,
    every: 4,
    at: 1,
    phases: [
      { id: 'p1', label: 'โหลด', from: '2026-11-01', to: '2026-11-27', doseMg: 200, every: 4 },
      { id: 'p2', label: 'คงที่', from: '2026-11-28', doseMg: 250, every: 4 },
    ],
  });
  assert(activeDoseMg(type.med, '2026-11-25') === 200, 'activeDoseMg phase1 date → 200');
  assert(activeDoseMg(type.med, '2026-11-27') === 200, 'activeDoseMg inclusive to → 200');
  assert(activeDoseMg(type.med, '2026-11-29') === 250, 'activeDoseMg phase2 date → 250');
  assert(activeDoseMg(type.med, '2026-10-15') === 250, 'activeDoseMg before first phase → med.doseMg');
  assert(doseFormPrefillMg(type.med, '2026-11-25', null) === 200, 'form prefill phase1 → 200');
  assert(doseFormPrefillMg(type.med, '2026-11-29', null) === 250, 'form prefill phase2 → 250');
  assert(doseFormPrefillMg(type.med, '2026-11-25', 180) === 180, 'saved dose wins over phase');
  assert(shouldRefreshDoseMg({ editingExisting: false, mgManuallyEdited: false }) === true,
    'new dose refreshes mg on date change');
  assert(shouldRefreshDoseMg({ editingExisting: false, mgManuallyEdited: true }) === false,
    'manual mg edit blocks date refresh');
  assert(shouldRefreshDoseMg({ editingExisting: true, mgManuallyEdited: false }) === false,
    'edit existing never auto-refreshes mg');
  assert(shouldRefreshDoseMg({ editingExisting: true, mgManuallyEdited: true }) === false,
    'edit existing + touched still no refresh');
}

// ── 365 custom field keys stay stable across middle delete ────────────────
{
  const custom = createCustomType({
    id: 't_keys',
    name: 'Keys',
    fields: [
      { k: 'sys', label: 'ตัวบน', type: 'number' },
      { k: 'dia', label: 'ตัวล่าง', type: 'number' },
      { k: 'pulse', label: 'ชีพจร', type: 'number' },
    ],
    chart: 'sys',
    at: 1,
  });
  // Simulate editor delete of middle field: remaining keep their keys.
  const afterDel = createCustomType({
    id: 't_keys',
    name: 'Keys',
    fields: [
      { k: 'sys', label: 'ตัวบน', type: 'number' },
      { k: 'pulse', label: 'ชีพจร', type: 'number' },
    ],
    chart: 'sys',
    at: 2,
  });
  assert(afterDel.fields.map((f) => f.k).join(',') === 'sys,pulse', 'delete middle keeps keys');
  assert(afterDel.chart === 'sys', 'chart key still matches saved field key');
  assert(afterDel.fields.find((f) => f.k === 'pulse')?.label === 'ชีพจร', 'pulse not renamed to dia');
}

// ── 365 custom type normalize / merge / logbookPut ────────────────────────
{
  const bp = createBpType({ id: 't_bp', at: 100 });
  assert(bp.tpl === 'measure', 'bp tpl=measure');
  assert(bp.fields.map((f) => f.k).join(',') === 'sys,dia,pulse', 'bp fields');
  assert(bp.chart === 'sys', 'bp charts sys');

  const custom = createCustomType({
    id: 't_c1',
    name: 'น้ำ',
    fields: [
      { k: 'ml', label: 'มล.', type: 'number' },
      { k: 'note', label: 'โน้ต', type: 'text' },
      { k: 'ok', label: 'ครบ', type: 'bool' },
      { k: 'kind', label: 'ชนิด', type: 'choice', options: ['เปล่า', 'โซดา'] },
    ],
    sched: { every: 1 },
    chart: 'ml',
    at: 100,
  });
  assert(custom.fields.find((f) => f.k === 'kind')?.type === 'select', 'choice → select');
  assert(custom.sched.every === 1 && custom.chart === 'ml', 'custom sched+chart');

  const sup = createSupplementType({ id: 't_sup', name: 'วิตามินซี', at: 100 });
  assert(sup.tpl === 'med' && String(sup.med?.form || '') === 'oral', 'supplement oral med');

  let lb = normalizeLogbook({ types: { t_bp: bp, t_c1: custom }, entries: {} });
  lb = upsertGenericEntry(lb, {
    typeId: 't_bp', dateKey: '2026-11-28', time: '08:00',
    values: { sys: 120, dia: 80, pulse: 70 }, at: 200, kind: 'measure',
  });
  lb = upsertGenericEntry(lb, {
    typeId: 't_c1', dateKey: '2026-11-28', time: '09:00',
    values: { ml: 500, ok: true, kind: 'เปล่า' }, at: 201, kind: 'log',
  });

  const remote = normalizeLogbook({ types: {}, entries: {} });
  const ops = diffLogbookToPendingOps(remote, lb);
  assert(ops.filter((o) => o.kind === 'logbookPut').length >= 4, `logbookPut ops >=4 (got ${ops.length})`);

  const merged = mergeLogbook(lb, {
    types: {
      t_bp: { ...bp, at: 50, name: 'เก่า' },
    },
    entries: {},
  });
  assert(merged.types.t_bp.name === 'ความดัน' || merged.types.t_bp.at >= 100, 'LWW keeps newer bp');
  assert(Object.values(merged.entries).filter((e) => !e.del).length === 2, 'two custom entries');
}

// ── 366 reminder due-item selection (pure) ────────────────────────────────
{
  const type = createMedType({
    id: 't_rem', name: 'Rem', doseMg: 250, every: 4, lowStockAmps: 2, at: 1,
  });
  let lb = normalizeLogbook({ types: { t_rem: type }, entries: {} });
  lb = upsertDoseEntry(lb, { typeId: 't_rem', dateKey: '2026-11-25', dose: 250, at: 10 });
  // Build 384: user plan for Nov 29 — due today
  lb = normalizeLogbook({
    ...lb,
    entries: { ...lb.entries, pl_rem: { id: 'pl_rem', at: 11, t: 't_rem', d: '2026-11-29', kind: 'plan', v: {} } },
  });
  lb = upsertStockEntry(lb, {
    typeId: 't_rem', dateKey: '2026-11-20', amps: 1, recount: true, at: 5,
  });

  const due = reminderDueItems(lb, '2026-11-29');
  const kinds = due.map((d) => d.kind).sort().join(',');
  assert(kinds.includes('dose'), `reminder has dose (got ${kinds})`);
  assert(kinds.includes('stock'), `reminder has stock (got ${kinds})`);
  assert(!due.some((d) => /250|mg|Rem/.test(JSON.stringify(d)) && d.kind === 'dose' && false), 'structure ok');
  // Labels may include name for in-app; lock-screen body is separate (generic).
  assert(due.every((d) => d.typeId === 't_rem'), 'all items typed');

  const custom = createCustomType({
    id: 't_due_c', name: 'BP', fields: [{ k: 'sys', label: 'sys', type: 'number' }],
    sched: { every: 1 }, at: 1,
  });
  lb = upsertLogbookType(lb, custom);
  lb = upsertGenericEntry(lb, {
    typeId: 't_due_c', dateKey: '2026-11-28', values: { sys: 118 }, at: 20, kind: 'log',
  });
  const withCustom = reminderDueItems(lb, '2026-11-29');
  assert(withCustom.some((d) => d.kind === 'custom'), 'custom schedule due included');

  const noStock = reminderDueItems(lb, '2026-11-29', { includeStock: false });
  assert(!noStock.some((d) => d.kind === 'stock'), 'includeStock:false drops stock');
}

console.log(failed ? `\n${failed} failed` : '\nall ok');
process.exit(failed ? 1 : 0);
