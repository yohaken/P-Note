/**
 * BUILD 367 — body-stats unit tests (fake data only).
 * Run: node scripts/test-body-stats.mjs
 */
import {
  BODY_AVG_WINDOWS,
  addDays,
  averageInWindow,
  bangkokDateKey,
  calibrateBodyFatMult,
  computeBodyFatEstimate,
  computeRollingBodyStats,
  dayMeansByDate,
  dayNutritionTotals,
  formatAvgDisplay,
  metricWindowAvgs,
  navyMenPct,
  normalizeBodyFatEst,
  nutritionWindowAvgs,
  parseMealCell,
  rfmMenPct,
  windowAvgWithDelta,
} from '../frontend/js/body-stats.js';

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

// ── Formulas (h=184, waist=91.2, neck=40.3) ───────────────────────────────
{
  const rfm = rfmMenPct(184, 91.2);
  const navy = navyMenPct(184, 91.2, 40.3);
  assert(rfm === 23.6, `RFM ≈23.6 (got ${rfm})`);
  assert(navy === 18.5, `Navy ≈18.5 (got ${navy})`);
}

// ── n<2 → — ──────────────────────────────────────────────────────────────
{
  const means = dayMeansByDate([
    { date: '2026-11-26', value: 90 },
  ]);
  const one = averageInWindow(means, '2026-11-28', 7);
  assert(one.n === 1 && one.display === '—', `n=1 → — (n=${one.n} display=${one.display})`);
  assert(formatAvgDisplay(90, 1) === '—', 'formatAvgDisplay n<2');
  assert(formatAvgDisplay(90.84, 4) === '90.8 · 4 ครั้ง', `format display (got ${formatAvgDisplay(90.84, 4)})`);
}

// ── Sparse windows + previous-window delta ────────────────────────────────
{
  const end = '2026-11-28';
  const samples = [];
  // Current 7d: 4 measures
  for (const d of ['2026-11-22', '2026-11-24', '2026-11-26', '2026-11-28']) {
    samples.push({ date: d, value: 90 });
  }
  // Previous 7d: 3 measures at 92
  for (const d of ['2026-11-15', '2026-11-17', '2026-11-19']) {
    samples.push({ date: d, value: 92 });
  }
  const means = dayMeansByDate(samples);
  const row = windowAvgWithDelta(means, end, 7, { better: 'lower', digits: 1 });
  assert(row.n === 4 && row.avg === 90, `cur avg 90 n=4 (got ${row.avg} n=${row.n})`);
  assert(row.prevN === 3 && row.prevAvg === 92, `prev avg 92 (got ${row.prevAvg})`);
  assert(row.arrow === '↓' && row.tone === 'is-avg-good', `down=green (arrow=${row.arrow} tone=${row.tone})`);
  assert(row.display.includes('4 ครั้ง'), `display has n (got ${row.display})`);
}

// ── Hide arrow when previous window n<2 ───────────────────────────────────
{
  const means = dayMeansByDate([
    { date: '2026-11-22', value: 90 },
    { date: '2026-11-24', value: 90 },
    { date: '2026-11-26', value: 90 },
    { date: '2026-11-28', value: 90 },
    // previous 7d has only 1 sample
    { date: '2026-11-18', value: 92 },
  ]);
  const row = windowAvgWithDelta(means, '2026-11-28', 7, { better: 'lower', digits: 1 });
  assert(row.n === 4 && row.prevN === 1, `prev n=1 (got prevN=${row.prevN})`);
  assert(row.arrow === '', `no arrow when prev n<2 (got '${row.arrow}')`);
  assert(row.delta == null, 'delta null when prev n<2');
}

// ── Day mean when several samples same day ────────────────────────────────
{
  const means = dayMeansByDate([
    { date: '2026-11-20', value: 90 },
    { date: '2026-11-20', value: 92 },
  ]);
  assert(means.get('2026-11-20') === 91, `same-day mean 91 (got ${means.get('2026-11-20')})`);
}

// ── Meal parser: space / ; / kcal (same as sheet) ─────────────────────────
{
  const space = parseMealCell('130 27');
  assert(space.cal === 130 && space.prot === 27 && !space.empty, `space meal (got ${space.cal}/${space.prot})`);
  const semi = parseMealCell('130;27');
  assert(semi.cal === 130 && semi.prot === 27, `semicolon meal (got ${semi.cal}/${semi.prot})`);
  const kcal = parseMealCell('130kcal');
  assert(kcal.cal === 130 && kcal.prot === 0 && !kcal.empty, `kcal-only (got ${kcal.cal}/${kcal.prot})`);
  const tot = dayNutritionTotals({ date: '2026-11-27', meals: ['130 27', '200;10', '50kcal'] });
  assert(tot && tot.cal === 380 && tot.prot === 37, `day totals via parser (got ${tot?.cal}/${tot?.prot})`);
}

// ── Nutrition: exclude today, logged days only ────────────────────────────
{
  const today = '2026-11-28';
  const days = [
    { date: '2026-11-28', meals: ['3000,100'] }, // today — excluded
    { date: '2026-11-27', meals: ['2000,50'] },
    { date: '2026-11-26', meals: ['2200,60'] },
    { date: '2026-11-25', meals: [] }, // not logged
    { date: '2026-11-24', meals: ['1800,40'] },
    { date: '2026-11-23', weight: 70 }, // body only — not nutrition
  ];
  const nut = nutritionWindowAvgs(days, today, { todayKey: today, windows: [7] });
  const cal7 = nut.cal[0];
  assert(cal7.n === 3, `cal logged n=3 exclude today (got ${cal7.n})`);
  assert(cal7.avg === 2000, `cal avg 2000 (got ${cal7.avg})`);
  const prot7 = nut.prot[0];
  assert(prot7.n === 3 && prot7.avg === 50, `prot avg 50 (got ${prot7.avg})`);
}

// ── Nutrition off-by-one: 7 past logged days → n=7 under "7 วัน" ──────────
{
  const today = '2026-11-28';
  const days = [{ date: today, meals: ['9999,1'] }]; // today excluded
  for (let i = 1; i <= 7; i += 1) {
    days.push({ date: addDays(today, -i), meals: ['2000,50'] });
  }
  // Also one day just outside the window (today-8) — must not inflate n
  days.push({ date: addDays(today, -8), meals: ['1500,40'] });
  const nut = nutritionWindowAvgs(days, today, { todayKey: today, windows: [7] });
  const cal7 = nut.cal[0];
  assert(cal7.n === 7, `7 past logged days → n=7 (got ${cal7.n})`);
  assert(cal7.avg === 2000, `7d avg 2000 (got ${cal7.avg})`);
  // Previous equal window should be the 7 days before that (only today-8 logged → n=1 → —)
  assert(cal7.prevN === 1, `prev window n=1 from today-8 (got ${cal7.prevN})`);
  assert(cal7.arrow === '', `no arrow when prev n<2 (got '${cal7.arrow}')`);
}

// ── Nutrition space-separated meal in window totals ───────────────────────
{
  const today = '2026-11-28';
  const days = [
    { date: '2026-11-27', meals: ['130 27', '870 23'] },
    { date: '2026-11-26', meals: ['2000,50'] },
  ];
  const nut = nutritionWindowAvgs(days, today, { todayKey: today, windows: [7] });
  assert(nut.cal[0].n === 2, `space meals count as logged (n=${nut.cal[0].n})`);
  assert(nut.cal[0].avg === 1500, `space meal cal avg 1500 (got ${nut.cal[0].avg})`);
  assert(nut.prot[0].avg === 50, `space meal prot avg 50 (got ${nut.prot[0].avg})`);
}

// ── Multiplier calibration ────────────────────────────────────────────────
{
  const cal = calibrateBodyFatMult({
    formula: 'rfm',
    heightCm: 184,
    waistCm: 91.2,
    reading: 26,
  });
  assert(cal && cal.raw === 23.6, `cal raw 23.6 (got ${cal?.raw})`);
  assert(cal.mult === 1.102, `cal mult ≈1.102 (got ${cal.mult})`);
  const navyCal = calibrateBodyFatMult({
    formula: 'navy',
    heightCm: 184,
    waistCm: 91.2,
    neckCm: 40.3,
    reading: 18.5,
  });
  assert(navyCal && navyCal.mult === 1, `navy cal mult 1 (got ${navyCal?.mult})`);
}

// ── Estimate uses 7d waist avg when n≥2; Navy needs neck ──────────────────
{
  const end = '2026-11-28';
  const days = [];
  for (let i = 0; i < 5; i += 1) {
    const d = addDays(end, -i * 1);
    days.push({
      date: d,
      waist: 91 + i * 0.1,
      neck: i === 0 ? 40.3 : null,
      weight: 80,
    });
  }
  const est = computeBodyFatEstimate({
    days,
    endKey: end,
    heightCm: 184,
    bodyFatEst: { rfmMult: 1, navyMult: 1 },
  });
  assert(est.waistSource === 'avg7' && est.waistN >= 2, `waist from avg7 (src=${est.waistSource} n=${est.waistN})`);
  assert(est.hasNavy && est.navyRaw != null, `Navy present with neck`);
  assert(est.rfmRaw != null && est.note.includes('±3–4%'), 'RFM + disclaimer note');
  const noNeck = computeBodyFatEstimate({
    days: days.map((d) => ({ ...d, neck: null })),
    endKey: end,
    heightCm: 184,
  });
  assert(!noNeck.hasNavy, 'Navy hidden without neck');
}

// ── BF sparkline: null waist must not become 0 ────────────────────────────
{
  const end = '2026-11-28';
  const days = [
    { date: '2026-11-26', waist: 91.2, neck: 40.3 },
    { date: '2026-11-27', waist: null, neck: null }, // Number(null)===0 trap
    { date: '2026-11-28', waist: '', weight: 80 },
    { date: '2026-11-25', waist: 90.8 },
  ];
  const est = computeBodyFatEstimate({
    days,
    endKey: end,
    heightCm: 184,
    bodyFatEst: { rfmMult: 1, navyMult: 1 },
  });
  assert(est.trendDates.length === 2, `only measured waist days (got ${est.trendDates.length}: ${est.trendDates.join(',')})`);
  assert(est.trendDates.includes('2026-11-26') && est.trendDates.includes('2026-11-25'), 'measured dates kept');
  assert(!est.trendDates.includes('2026-11-27') && !est.trendDates.includes('2026-11-28'), 'null/empty waist skipped');
  assert(est.trendRfm.every((v) => v != null && v > 5), `RFM not from waist=0 (got ${est.trendRfm.join(',')})`);
}

// ── normalizeBodyFatEst + rolling bundle ──────────────────────────────────
{
  const n = normalizeBodyFatEst({ rfmMult: 1.5, navyMult: 0.8, calibrations: [{ date: '2026-11-01', formula: 'rfm', reading: 22, raw: 20, mult: 1.1 }] });
  assert(n.rfmMult === 1.5 && n.navyMult === 0.8 && n.calibrations.length === 1, 'normalize bodyFatEst');
  const today = bangkokDateKey();
  const days = [];
  for (let i = 1; i <= 10; i += 1) {
    const d = addDays(today, -i);
    days.push({ date: d, weight: 80 + (i % 3) * 0.2, waist: 90, meals: ['2000,50'] });
  }
  const roll = computeRollingBodyStats(days, today, { todayKey: today });
  assert(BODY_AVG_WINDOWS.every((w) => roll.weight.some((r) => r.days === w)), 'all weight windows');
  assert(roll.nutrition.cal[0].n >= 2, 'nutrition has logged days');
  const w7 = metricWindowAvgs(days, 'weight', today).find((r) => r.days === 7);
  assert(w7 && w7.n >= 2, `weight 7d n>=2 (got ${w7?.n})`);
}

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall body-stats tests passed');
