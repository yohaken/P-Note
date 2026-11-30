/**
 * Rolling body / nutrition averages + RFM / US Navy body-fat estimates.
 * Pure, Node-importable — Bangkok date keys, UTC day math (like hormone-schedule).
 */

const BKK_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Calendar windows (days) for rolling averages. */
export const BODY_AVG_WINDOWS = Object.freeze([3, 7, 15, 30, 45, 60]);
/** Default chips shown before expand. */
export const DEFAULT_VISIBLE_AVG_WINDOWS = Object.freeze([7, 30]);

const CM_PER_INCH = 2.54;

/** Bangkok YYYY-MM-DD. */
export function bangkokDateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return bangkokDateKey(new Date());
  return BKK_DAY.format(d);
}

/** Parse YYYY-MM-DD as UTC midnight. */
export function parseKeyUTC(key) {
  const m = String(key || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function addDays(key, n) {
  const d = parseKeyUTC(key);
  if (!d) return '';
  d.setUTCDate(d.getUTCDate() + Math.round(Number(n) || 0));
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}

export function daysBetween(a, b) {
  const da = parseKeyUTC(a);
  const db = parseKeyUTC(b);
  if (!da || !db) return 0;
  return Math.round((db.getTime() - da.getTime()) / 86_400_000);
}

function round(n, digits = 1) {
  if (!Number.isFinite(n)) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function clampNum(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Inclusive window keys ending on endKey (length = days). */
export function windowDateKeys(endKey, days) {
  const n = Math.max(1, Math.round(Number(days) || 1));
  const end = String(endKey || '');
  if (!parseKeyUTC(end)) return [];
  const keys = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    keys.push(addDays(end, -i));
  }
  return keys;
}

/**
 * One value per day: if several samples share a date, use the day's mean.
 * @param {Array<{ date: string, value: number }>} samples
 * @returns {Map<string, number>}
 */
export function dayMeansByDate(samples) {
  const buckets = new Map();
  for (const s of samples || []) {
    const date = String(s?.date || '');
    const v = Number(s?.value);
    if (!parseKeyUTC(date) || !Number.isFinite(v)) continue;
    let b = buckets.get(date);
    if (!b) {
      b = { sum: 0, n: 0 };
      buckets.set(date, b);
    }
    b.sum += v;
    b.n += 1;
  }
  const out = new Map();
  for (const [date, b] of buckets) {
    if (b.n > 0) out.set(date, b.sum / b.n);
  }
  return out;
}

/**
 * Collect measured values for a body field from day rows.
 * @param {Array<object>} days
 * @param {string} field weight | waist | bodyFat | neck
 */
export function collectMetricSamples(days, field) {
  const out = [];
  for (const d of days || []) {
    const date = String(d?.date || '');
    const raw = d?.[field];
    if (raw == null || raw === '') continue;
    const v = Number(raw);
    if (!parseKeyUTC(date) || !Number.isFinite(v)) continue;
    out.push({ date, value: v });
  }
  return out;
}

/**
 * Meal cell parser shared with the calorie sheet (space / `;` / `,` / `130kcal`).
 * Lives here so nutrition totals stay in sync without a calorie ↔ body-stats cycle.
 * @returns {{ cal: number, prot: number, empty: boolean }}
 */
export function parseMealCell(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return { cal: 0, prot: 0, empty: true };
  const parts = s.split(/[,;\s]+/).filter(Boolean);
  const cal = Number(String(parts[0] || '').replace(/[^\d.-]/g, ''));
  const prot = parts.length > 1
    ? Number(String(parts[1] || '').replace(/[^\d.-]/g, ''))
    : 0;
  return {
    cal: Number.isFinite(cal) ? cal : 0,
    prot: Number.isFinite(prot) ? prot : 0,
    empty: false,
  };
}

/**
 * True when a day has logged calorie/protein intake (any non-empty meal cell).
 */
export function dayHasNutritionLog(day) {
  const meals = Array.isArray(day?.meals) ? day.meals : [];
  return meals.some((c) => !parseMealCell(c).empty);
}

/**
 * Sum meal kcal / protein from a day row (same parser as the sheet).
 * @returns {{ cal: number, prot: number } | null}
 */
export function dayNutritionTotals(day) {
  if (!dayHasNutritionLog(day)) return null;
  let cal = 0;
  let prot = 0;
  for (const cell of day.meals || []) {
    const m = parseMealCell(cell);
    if (m.empty) continue;
    cal += m.cal;
    prot += m.prot;
  }
  return { cal, prot };
}

/**
 * Rolling average over measured days in a calendar window.
 * @returns {{ avg: number|null, n: number, display: string, values: number[] }}
 */
export function averageInWindow(dayMeans, endKey, days) {
  const keys = windowDateKeys(endKey, days);
  const values = [];
  for (const k of keys) {
    if (dayMeans.has(k)) values.push(dayMeans.get(k));
  }
  const n = values.length;
  if (n < 2) {
    return { avg: null, n, display: '—', values };
  }
  const avg = values.reduce((a, b) => a + b, 0) / n;
  return { avg, n, display: formatAvgDisplay(avg, n), values };
}

/** `90.8 · 4 ครั้ง` or `—` when n<2. Never emit float residue like 91.100000. */
export function formatAvgDisplay(avg, n, digits = 1) {
  if (!Number.isFinite(avg) || n < 2) return '—';
  const d = Math.max(0, Math.min(4, Math.floor(digits)));
  const r = round(avg, d);
  if (r == null) return '—';
  const body = (d === 0 || Number.isInteger(r))
    ? String(Math.round(r))
    : r.toFixed(d).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return `${body} · ${n} ครั้ง`;
}

/**
 * Compare current window avg vs the immediately preceding equal-length window.
 * @param {Map<string, number>} dayMeans
 * @param {'lower'|'higher'} better — lower-is-better for waist/weight/fat/neck
 */
export function windowAvgWithDelta(dayMeans, endKey, days, { better = 'lower', digits = 1 } = {}) {
  const cur = averageInWindow(dayMeans, endKey, days);
  const prevEnd = addDays(endKey, -days);
  const prev = parseKeyUTC(prevEnd)
    ? averageInWindow(dayMeans, prevEnd, days)
    : { avg: null, n: 0, display: '—' };
  let delta = null;
  if (cur.avg != null && prev.avg != null && prev.n >= 2) delta = cur.avg - prev.avg;
  // Hide → when previous window lacks enough samples (n<2) — not "no change".
  const arrow = delta == null ? { symbol: '', tone: '' } : avgArrow(delta, better);
  return {
    days,
    avg: cur.avg == null ? null : round(cur.avg, digits),
    n: cur.n,
    display: cur.n < 2 ? '—' : formatAvgDisplay(cur.avg, cur.n, digits),
    prevAvg: prev.avg == null ? null : round(prev.avg, digits),
    prevN: prev.n,
    delta: delta == null ? null : round(delta, digits),
    arrow: arrow.symbol,
    tone: arrow.tone,
    better,
  };
}

export function avgArrow(delta, better = 'lower') {
  if (delta == null || !Number.isFinite(delta)) {
    return { symbol: '', tone: '' };
  }
  if (delta === 0) {
    return { symbol: '→', tone: '' };
  }
  const down = delta < 0;
  const symbol = down ? '↓' : '↑';
  const improved = better === 'higher' ? !down : down;
  return { symbol, tone: improved ? 'is-avg-good' : 'is-avg-bad' };
}

/**
 * All window snapshots for a metric.
 * @param {Array<object>} days
 * @param {string} field
 */
export function metricWindowAvgs(days, field, endKey, {
  windows = BODY_AVG_WINDOWS,
  better = 'lower',
  digits = 1,
} = {}) {
  const means = dayMeansByDate(collectMetricSamples(days, field));
  return windows.map((w) => windowAvgWithDelta(means, endKey, w, { better, digits }));
}

/**
 * Nutrition (cal / prot) rolling averages — logged days only, excludes today.
 * When endKey is today, the W-day window is the W calendar days ending yesterday
 * (and the previous window is the W days immediately before that).
 */
export function nutritionWindowAvgs(days, endKey, {
  windows = BODY_AVG_WINDOWS,
  todayKey = null,
} = {}) {
  const today = todayKey || bangkokDateKey();
  const byDate = new Map();
  for (const d of days || []) {
    const date = String(d?.date || '');
    if (!parseKeyUTC(date) || date === today) continue;
    const tot = dayNutritionTotals(d);
    if (!tot) continue;
    byDate.set(date, tot);
  }
  const calMeans = new Map();
  const protMeans = new Map();
  for (const [date, tot] of byDate) {
    calMeans.set(date, tot.cal);
    protMeans.set(date, tot.prot);
  }
  const requestedEnd = String(endKey || today);
  // Exclude today from the calendar window end so "7 วัน" = 7 days ending yesterday.
  const end = requestedEnd === today ? addDays(today, -1) : requestedEnd;
  return {
    cal: windows.map((w) => {
      const row = windowAvgWithDelta(calMeans, end, w, { better: 'lower', digits: 0 });
      return { ...row, unit: 'kcal', label: `${w} วัน` };
    }),
    prot: windows.map((w) => {
      const row = windowAvgWithDelta(protMeans, end, w, { better: 'higher', digits: 1 });
      return { ...row, unit: 'ก.', label: `${w} วัน` };
    }),
  };
}

/** RFM (men): 64 − 20 × height_cm / waist_cm */
export function rfmMenPct(heightCm, waistCm) {
  const h = Number(heightCm);
  const w = Number(waistCm);
  if (!Number.isFinite(h) || h < 100 || !Number.isFinite(w) || w <= 0) return null;
  return round(64 - (20 * h) / w, 1);
}

/** US Navy (men, inches inputs). */
export function navyMenPctInches(heightIn, waistIn, neckIn) {
  const h = Number(heightIn);
  const w = Number(waistIn);
  const n = Number(neckIn);
  if (![h, w, n].every(Number.isFinite) || h <= 0 || w <= n) return null;
  const raw = 86.010 * Math.log10(w - n) - 70.041 * Math.log10(h) + 36.76;
  return Number.isFinite(raw) ? round(raw, 1) : null;
}

/** US Navy (men) from cm measurements. */
export function navyMenPct(heightCm, waistCm, neckCm) {
  const h = Number(heightCm);
  const w = Number(waistCm);
  const n = Number(neckCm);
  if (![h, w, n].every(Number.isFinite) || h < 100 || w <= n) return null;
  return navyMenPctInches(h / CM_PER_INCH, w / CM_PER_INCH, n / CM_PER_INCH);
}

export function normalizeBodyFatEst(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const calibrations = Array.isArray(src.calibrations)
    ? src.calibrations
      .filter((c) => c && typeof c === 'object')
      .map((c) => ({
        date: String(c.date || '').slice(0, 10),
        formula: c.formula === 'navy' ? 'navy' : 'rfm',
        reading: Number.isFinite(Number(c.reading)) ? round(Number(c.reading), 1) : null,
        raw: Number.isFinite(Number(c.raw)) ? round(Number(c.raw), 1) : null,
        mult: clampNum(c.mult, 0.5, 2, 1),
        at: String(c.at || '').slice(0, 40),
      }))
      .filter((c) => c.reading != null && parseKeyUTC(c.date))
      .slice(-20)
    : [];
  return {
    rfmMult: round(clampNum(src.rfmMult, 0.5, 2, 1), 3),
    navyMult: round(clampNum(src.navyMult, 0.5, 2, 1), 3),
    calibrations,
  };
}

/**
 * Multiplier = deviceReading / rawEstimate that day.
 * @returns {{ mult: number, raw: number } | null}
 */
export function calibrateBodyFatMult({ formula, heightCm, waistCm, neckCm, reading }) {
  const r = Number(reading);
  if (!Number.isFinite(r) || r < 3 || r > 60) return null;
  const raw = formula === 'navy'
    ? navyMenPct(heightCm, waistCm, neckCm)
    : rfmMenPct(heightCm, waistCm);
  if (raw == null || raw <= 0) return null;
  const mult = round(clampNum(r / raw, 0.5, 2, 1), 3);
  return { mult, raw: round(raw, 1) };
}

/**
 * Waist for estimate: 7-day measured avg when n≥2, else last measured.
 */
export function resolveEstimateWaist(days, endKey) {
  const means = dayMeansByDate(collectMetricSamples(days, 'waist'));
  const w7 = averageInWindow(means, endKey, 7);
  if (w7.avg != null && w7.n >= 2) {
    return { waist: round(w7.avg, 1), source: 'avg7', n: w7.n };
  }
  // Last measured on or before endKey
  let last = null;
  let lastDate = '';
  for (const [date, v] of means) {
    if (date > endKey) continue;
    if (!lastDate || date > lastDate) {
      lastDate = date;
      last = v;
    }
  }
  if (last == null) return { waist: null, source: '', n: 0 };
  return { waist: round(last, 1), source: 'last', n: 1, date: lastDate };
}

export function resolveEstimateNeck(days, endKey) {
  const means = dayMeansByDate(collectMetricSamples(days, 'neck'));
  let last = null;
  let lastDate = '';
  for (const [date, v] of means) {
    if (date > endKey) continue;
    if (!lastDate || date > lastDate) {
      lastDate = date;
      last = v;
    }
  }
  if (last == null) return { neck: null, date: '' };
  return { neck: round(last, 1), date: lastDate };
}

/**
 * Full body-fat estimate snapshot for the health sheet.
 */
export function computeBodyFatEstimate({
  days = [],
  endKey = bangkokDateKey(),
  heightCm,
  bodyFatEst,
} = {}) {
  const est = normalizeBodyFatEst(bodyFatEst);
  const h = Number(heightCm);
  const heightOk = Number.isFinite(h) && h >= 100 && h <= 250;
  const waistInfo = resolveEstimateWaist(days, endKey);
  const neckInfo = resolveEstimateNeck(days, endKey);
  const waist = waistInfo.waist;
  const neck = neckInfo.neck;

  const rfmRaw = heightOk && waist != null ? rfmMenPct(h, waist) : null;
  const navyRaw = heightOk && waist != null && neck != null
    ? navyMenPct(h, waist, neck)
    : null;

  const rfmAdj = rfmRaw == null ? null : round(rfmRaw * est.rfmMult, 1);
  const navyAdj = navyRaw == null ? null : round(navyRaw * est.navyMult, 1);

  // Cheap trend: adjusted RFM (and Navy when possible) for measured waist days only.
  // Do not coerce null/'' via Number(null)===0.
  const trendDates = [];
  const trendRfm = [];
  const trendNavy = [];
  const sorted = [...(days || [])]
    .filter((d) => {
      if (!d?.date || d.date > endKey) return false;
      if (d.waist == null || d.waist === '') return false;
      return Number.isFinite(Number(d.waist));
    })
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  // Keep last ~60 measured waist days for the sparkline.
  const slice = sorted.slice(-60);
  for (const d of slice) {
    const w = Number(d.waist);
    const neckRaw = d.neck == null || d.neck === '' ? null : Number(d.neck);
    const n = Number.isFinite(neckRaw) ? neckRaw : neck;
    const rawR = heightOk ? rfmMenPct(h, w) : null;
    const rawN = heightOk && Number.isFinite(n) && n > 0 && w > n ? navyMenPct(h, w, n) : null;
    trendDates.push(d.date);
    trendRfm.push(rawR == null ? null : round(rawR * est.rfmMult, 1));
    trendNavy.push(rawN == null ? null : round(rawN * est.navyMult, 1));
  }

  return {
    heightCm: heightOk ? Math.round(h) : null,
    waist,
    waistSource: waistInfo.source,
    waistN: waistInfo.n,
    neck,
    neckDate: neckInfo.date,
    rfmRaw,
    navyRaw,
    rfmAdj,
    navyAdj,
    rfmMult: est.rfmMult,
    navyMult: est.navyMult,
    hasNavy: navyRaw != null,
    calibrations: est.calibrations,
    trendDates,
    trendRfm,
    trendNavy,
    note: 'ค่าประมาณ ±3–4%',
  };
}

/**
 * Bundle rolling avgs used by computeHealthSnapshot.
 */
export function computeRollingBodyStats(days, endKey, {
  todayKey = null,
  windows = BODY_AVG_WINDOWS,
} = {}) {
  const today = todayKey || bangkokDateKey();
  const end = String(endKey || today);
  return {
    weight: metricWindowAvgs(days, 'weight', end, { windows, better: 'lower', digits: 1 }),
    waist: metricWindowAvgs(days, 'waist', end, { windows, better: 'lower', digits: 1 }),
    bodyFat: metricWindowAvgs(days, 'bodyFat', end, { windows, better: 'lower', digits: 1 }),
    neck: metricWindowAvgs(days, 'neck', end, { windows, better: 'lower', digits: 1 }),
    nutrition: nutritionWindowAvgs(days, end, { windows, todayKey: today }),
  };
}
