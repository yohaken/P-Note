/**
 * Hormone schedule / stock / trough / due — pure, Node-importable.
 * All date keys are Bangkok YYYY-MM-DD; day math uses UTC on the key.
 * Next dates always recompute from actual dose entries (never a stored "next").
 */

const BKK_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const TH_WEEKDAY = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const TH_MONTH_SHORT = [
  '', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
];

/** Bangkok YYYY-MM-DD for a Date / ms / ISO (device TZ independent). */
export function bangkokDateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return bangkokDateKey(new Date());
  return BKK_DAY.format(d);
}

/** Parse YYYY-MM-DD as UTC midnight (stable weekday / addDays). */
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

/** 0=Sun … 6=Sat via UTC (matches Bangkok calendar date). */
export function weekday(key) {
  const d = parseKeyUTC(key);
  return d ? d.getUTCDay() : -1;
}

export function daysBetween(a, b) {
  const da = parseKeyUTC(a);
  const db = parseKeyUTC(b);
  if (!da || !db) return 0;
  return Math.round((db.getTime() - da.getTime()) / 86_400_000);
}

export function formatThaiDate(key, { withWeekday = true } = {}) {
  const d = parseKeyUTC(key);
  if (!d) return String(key || '');
  const day = d.getUTCDate();
  const mon = TH_MONTH_SHORT[d.getUTCMonth() + 1];
  const wd = TH_WEEKDAY[d.getUTCDay()];
  return withWeekday ? `${wd} ${day} ${mon}` : `${day} ${mon}`;
}

/** True for dose rows: kind missing (legacy) or kind === 'dose'. Not stock/lab/symptom. */
export function isDoseEntry(e) {
  if (!e || e.del) return false;
  return !e.kind || e.kind === 'dose';
}

/**
 * Default weekday minGap from the smallest interval between picked days (wrapping week).
 * Oral / กิน → 0 so daily vitamins stay daily. Empty days → 0.
 */
export function defaultMinGapFromDays(days, { oral = false } = {}) {
  if (oral) return 0;
  const list = [...new Set((Array.isArray(days) ? days : [])
    .map((d) => Number(d))
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
    .sort((a, b) => a - b);
  if (!list.length) return 0;
  if (list.length === 1) return 7;
  let min = 7;
  for (let i = 0; i < list.length; i += 1) {
    const a = list[i];
    const b = list[(i + 1) % list.length];
    const gap = i < list.length - 1 ? (b - a) : (b + 7 - a);
    if (gap > 0 && gap < min) min = gap;
  }
  return min;
}

/** Live non-deleted dose entries for a med type (excludes stock/lab/symptom kinds). */
export function listDoseEntries(logbook, typeId) {
  const tid = String(typeId || '');
  const entries = logbook?.entries || {};
  return Object.values(entries)
    .filter((e) => e && e.t === tid && isDoseEntry(e))
    .sort((a, b) => {
      const dd = String(a.d || '').localeCompare(String(b.d || ''));
      if (dd) return dd;
      const ta = String(a.tm || '');
      const tb = String(b.tm || '');
      if (ta !== tb) return ta.localeCompare(tb);
      return (Number(a.at) || 0) - (Number(b.at) || 0);
    });
}

export function latestDoseEntry(logbook, typeId) {
  const list = listDoseEntries(logbook, typeId);
  return list.length ? list[list.length - 1] : null;
}

export function latestDoseDate(logbook, typeId) {
  return latestDoseEntry(logbook, typeId)?.d || null;
}

/**
 * Active phase at dateKey: last phase with from <= dateKey <= to (to inclusive).
 * After `to`, that phase no longer applies — fall through to a later phase or
 * a synthetic phase from med.every / med.days.
 */
export function activePhase(med, dateKey) {
  const phases = sortPhases(med?.phases);
  let best = null;
  for (const p of phases) {
    if (String(p.from) > String(dateKey)) break;
    if (p.to && String(dateKey) > String(p.to)) continue;
    best = p;
  }
  if (best) return best;
  return syntheticPhase(med);
}

/** Dose mg for the active phase at dateKey (falls back to med.doseMg). */
export function activeDoseMg(med, dateKey) {
  const phase = activePhase(med, dateKey);
  const pd = Number(phase?.doseMg);
  if (Number.isFinite(pd) && pd > 0) return pd;
  return Number(med?.doseMg) || 0;
}

/**
 * Prefill mg for the dose form: saved entry dose wins; else phase at dateKey.
 * @returns {number|string} number when known, '' when nothing to show
 */
export function doseFormPrefillMg(med, dateKey, existingDose) {
  if (existingDose != null && existingDose !== '') {
    const n = Number(existingDose);
    if (Number.isFinite(n)) return n;
  }
  const phase = activeDoseMg(med, dateKey);
  if (Number.isFinite(phase) && phase > 0) return phase;
  const fallback = Number(med?.doseMg);
  return Number.isFinite(fallback) && fallback > 0 ? fallback : '';
}

/**
 * Whether changing the dose-form date should refresh the mg field.
 * New dose: refresh until the user edits mg. Existing edit: never auto-overwrite.
 */
export function shouldRefreshDoseMg({ editingExisting = false, mgManuallyEdited = false } = {}) {
  return !editingExisting && !mgManuallyEdited;
}

function syntheticPhase(med) {
  if (!med) return { id: '_', label: '', from: '', every: 1, doseMg: 0 };
  const out = { id: '_', label: '', from: '', doseMg: Number(med.doseMg) || 0 };
  if (Array.isArray(med.days) && med.days.length) {
    out.days = [...med.days];
    out.minGap = Number.isFinite(Number(med.minGap)) ? Math.round(Number(med.minGap)) : 0;
  } else if (Number.isFinite(Number(med.every)) && Number(med.every) >= 1) {
    out.every = Math.round(Number(med.every));
  } else {
    out.every = 1;
  }
  return out;
}

/** Rule at a phase: { every } | { days, minGap } + doseMg. */
export function phaseRule(phase, med) {
  const doseMg = Number(phase?.doseMg) > 0
    ? Number(phase.doseMg)
    : (Number(med?.doseMg) || 0);
  if (Array.isArray(phase?.days) && phase.days.length) {
    return {
      mode: 'days',
      days: phase.days.map(Number).filter((d) => d >= 0 && d <= 6),
      minGap: Number.isFinite(Number(phase.minGap)) ? Math.round(Number(phase.minGap)) : 0,
      doseMg,
    };
  }
  const every = Number(phase?.every);
  if (Number.isFinite(every) && every >= 1) {
    return { mode: 'every', every: Math.round(every), doseMg };
  }
  // Fall back to med-level
  if (Array.isArray(med?.days) && med.days.length) {
    return {
      mode: 'days',
      days: med.days.map(Number).filter((d) => d >= 0 && d <= 6),
      minGap: Number.isFinite(Number(med.minGap)) ? Math.round(Number(med.minGap)) : 0,
      doseMg,
    };
  }
  const me = Number(med?.every);
  return {
    mode: 'every',
    every: Number.isFinite(me) && me >= 1 ? Math.round(me) : 1,
    doseMg,
  };
}

/**
 * First scheduled date strictly after `anchor`.
 * Weekday mode: max(first allowed weekday after anchor, anchor + minGap).
 * When minGap pushes past the normal weekday, mark shiftedFrom.
 */
export function nextDateAfter(anchor, rule) {
  if (!anchor || !rule) return null;
  if (rule.mode === 'every') {
    const n = Math.max(1, Number(rule.every) || 1);
    return { date: addDays(anchor, n), shiftedFrom: null, rule };
  }
  const days = Array.isArray(rule.days) ? rule.days : [];
  const minGap = Math.max(0, Number(rule.minGap) || 0);
  let firstAllowed = null;
  for (let i = 1; i <= 21; i += 1) {
    const k = addDays(anchor, i);
    if (days.includes(weekday(k))) {
      firstAllowed = k;
      break;
    }
  }
  const gapDate = addDays(anchor, minGap);
  if (!firstAllowed) {
    return { date: gapDate, shiftedFrom: null, rule };
  }
  if (gapDate > firstAllowed) {
    return { date: gapDate, shiftedFrom: firstAllowed, rule };
  }
  return { date: firstAllowed, shiftedFrom: null, rule };
}

/**
 * First dose on/after a phase boundary: >= max(phase.from, anchor + minGap_new).
 */
function firstDoseAtPhaseBoundary(anchor, phase, med) {
  const newRule = phaseRule(phase, med);
  const minGap = newRule.mode === 'days'
    ? Math.max(0, Number(newRule.minGap) || 0)
    : Math.max(1, Number(newRule.every) || 1);
  const floor = maxKey(phase.from, addDays(anchor, minGap));
  if (newRule.mode === 'every') {
    return { date: floor, shiftedFrom: null, rule: newRule, phase };
  }
  let date = floor;
  let shiftedFrom = null;
  for (let i = 0; i <= 21; i += 1) {
    const k = addDays(floor, i);
    if (newRule.days.includes(weekday(k))) {
      date = k;
      break;
    }
  }
  if (!newRule.days.includes(weekday(floor)) && floor > phase.from) {
    const before = nextDateAfter(anchor, phaseRule(activePhase(med, anchor), med));
    if (before?.date && before.date < phase.from) {
      /* keep searched allowed day */
    }
  }
  return { date, shiftedFrom, rule: newRule, phase };
}

/**
 * Next date after anchor, honouring phase boundary + phase.to at the candidate.
 * First dose of a new phase = first allowed >= max(phase.from, anchor + minGap_new).
 * After a phase `to`, fall through to the next phase or the synthetic med rule.
 */
export function nextScheduledAfter(anchor, med) {
  if (!anchor || !med) return null;
  // Peek with the phase that applies just after the anchor.
  const probe = addDays(anchor, 1);
  let phase = activePhase(med, probe);
  let rule = phaseRule(phase, med);

  // If a later phase.from is between anchor and the naive next, cross the boundary.
  const phases = sortPhases(med.phases);
  const upcomingPhase = phases.find((p) => String(p.from) > String(anchor));

  let step = nextDateAfter(anchor, rule);
  if (!step) return null;

  // Current real phase ended before the naive next → jump to next phase or synthetic.
  if (phase?.id !== '_' && phase?.to && String(step.date) > String(phase.to)) {
    const nextP = phases.find((p) => String(p.from) > String(phase.to));
    if (nextP) {
      return firstDoseAtPhaseBoundary(anchor, nextP, med);
    }
    // No later phase — continue with med-level synthetic rule after `to`.
    const syn = syntheticPhase(med);
    const synRule = phaseRule(syn, med);
    const afterEnd = nextDateAfter(maxKey(anchor, phase.to), synRule);
    if (!afterEnd) return null;
    return { ...afterEnd, rule: synRule, phase: syn };
  }

  if (upcomingPhase && String(step.date) >= String(upcomingPhase.from)) {
    return firstDoseAtPhaseBoundary(anchor, upcomingPhase, med);
  }
  // Re-evaluate phase at the chosen date (still same phase usually).
  phase = activePhase(med, step.date);
  rule = phaseRule(phase, med);
  return { ...step, rule, phase };
}

function maxKey(a, b) {
  return String(a) >= String(b) ? a : b;
}

/**
 * Upcoming dose dates from latest actual dose (or phase.from if none).
 * Overdue stays on the missed date — never auto-skip.
 *
 * @returns {Array<{ date, overdueDays, label, shiftedFrom, doseMg, rule }>}
 */
export function nextDoses(typeOrMed, logbookOrEntries, opts = {}) {
  const count = Math.max(1, Math.min(60, Number(opts.count) || 8));
  const todayKey = opts.todayKey || bangkokDateKey();
  const med = typeOrMed?.med ? typeOrMed.med : typeOrMed;
  const typeId = typeOrMed?.id || opts.typeId || '';

  let anchor = null;
  if (logbookOrEntries && !Array.isArray(logbookOrEntries) && typeId) {
    anchor = latestDoseDate(logbookOrEntries, typeId);
  } else if (Array.isArray(logbookOrEntries)) {
    const live = logbookOrEntries
      .filter((e) => isDoseEntry(e))
      .sort((a, b) => String(a.d).localeCompare(String(b.d)));
    anchor = live.length ? live[live.length - 1].d : null;
  } else if (opts.anchor) {
    anchor = opts.anchor;
  }

  if (!anchor) {
    // No doses yet — start from earliest phase.from or today.
    const phases = Array.isArray(med?.phases) ? med.phases.filter((p) => p?.from) : [];
    anchor = opts.startFrom || phases[0]?.from || todayKey;
    // Treat as if a virtual dose was on the day before start, so first next = start.
    // Simpler: seed cursor as day before first schedule date.
    const firstPhase = activePhase(med, anchor);
    const rule = phaseRule(firstPhase, med);
    if (rule.mode === 'every') {
      anchor = addDays(anchor, -rule.every);
    } else {
      // Walk back one allowed day before startFrom for weekday mode.
      let found = null;
      for (let i = 1; i <= 14; i += 1) {
        const k = addDays(anchor, -i);
        if (rule.days.includes(weekday(k))) {
          found = k;
          break;
        }
      }
      anchor = found || addDays(anchor, -1);
    }
  }

  const out = [];
  let cursor = anchor;
  let guard = 0;
  while (out.length < count && guard < 400) {
    guard += 1;
    const step = nextScheduledAfter(cursor, med);
    if (!step?.date) break;
    const overdueDays = Math.max(0, daysBetween(step.date, todayKey));
    const isOverdue = step.date < todayKey;
    // Overdue: keep the missed date as the first item; do not advance past it
    // until a real dose is logged. Subsequent projected dates assume it was taken.
    out.push({
      date: step.date,
      overdueDays: isOverdue ? overdueDays : 0,
      overdue: isOverdue,
      label: isOverdue
        ? `เลยกำหนด ${overdueDays} วัน`
        : step.date === todayKey
          ? 'วันนี้'
          : `อีก ${daysBetween(todayKey, step.date)} วัน`,
      shiftedFrom: step.shiftedFrom || null,
      doseMg: step.rule?.doseMg || Number(med?.doseMg) || 0,
      rule: step.rule,
      phase: step.phase || null,
    });
    cursor = step.date;
  }
  return out;
}

/**
 * User-planned shots (build 384+): logbook entries with kind 'plan'.
 * `t` may be '' (no med picked); `v.dose` / `v.note` are optional.
 * Injectable meds never auto-project dates — only these rows are "due".
 */
export function isPlanEntry(e) {
  return Boolean(e && !e.del && e.kind === 'plan' && /^\d{4}-\d{2}-\d{2}$/.test(String(e.d || '')));
}

export function listPlanEntries(logbook) {
  return Object.values(logbook?.entries || {})
    .filter(isPlanEntry)
    .sort((a, b) => String(a.d).localeCompare(String(b.d))
      || (Number(a.at) || 0) - (Number(b.at) || 0)
      || String(a.id).localeCompare(String(b.id)));
}

export function liveInjectableMeds(logbook) {
  return Object.values(logbook?.types || {})
    .filter((t) => t && !t.del && t.tpl === 'med' && !isOralMed(t))
    .sort((a, b) => ((Number(a.order) || 0) - (Number(b.order) || 0))
      || String(a.name || '').localeCompare(String(b.name || ''), 'th'));
}

/**
 * Med a plan belongs to: its own `t`, or the only injectable when `t` is blank.
 * Null when the med was deleted or a blank row is ambiguous (2+ injectables).
 */
export function planOwnerType(logbook, plan) {
  const tid = String(plan?.t || '');
  if (tid) {
    const t = logbook?.types?.[tid];
    return t && !t.del && t.tpl === 'med' ? t : null;
  }
  const inj = liveInjectableMeds(logbook);
  return inj.length === 1 ? inj[0] : null;
}

export function plansForMed(logbook, typeId) {
  const tid = String(typeId || '');
  if (!tid) return [];
  return listPlanEntries(logbook).filter((p) => planOwnerType(logbook, p)?.id === tid);
}

/** Planned mg, falling back to the med's dose when the row left it blank. */
export function planDoseMg(plan, med) {
  const n = Number(plan?.v?.dose);
  if (Number.isFinite(n) && n > 0) return n;
  const m = med?.med ? med.med : med;
  return activeDoseMg(m, plan?.d) || Number(m?.doseMg) || 0;
}

/**
 * done: a matching dose on the plan day.
 * overdue: past, and no matching dose on/after it.
 * missed: past, but a later dose exists (moved/skipped — not nagged).
 * due: today. planned: future.
 */
export function planStatus(logbook, plan, todayKey = bangkokDateKey()) {
  const owner = planOwnerType(logbook, plan);
  const ids = owner
    ? [owner.id]
    : (plan?.t ? [] : liveInjectableMeds(logbook).map((t) => t.id));
  let done = false;
  let later = false;
  for (const tid of ids) {
    for (const e of listDoseEntries(logbook, tid)) {
      if (e.d === plan.d) done = true;
      else if (String(e.d) > String(plan.d)) later = true;
    }
  }
  if (done) return 'done';
  if (plan.d === todayKey) return 'due';
  if (plan.d > todayKey) return 'planned';
  return later ? 'missed' : 'overdue';
}

function planDueRow(logbook, plan, med, todayKey) {
  const status = planStatus(logbook, plan, todayKey);
  if (status !== 'overdue' && status !== 'due' && status !== 'planned') return null;
  const overdue = status === 'overdue';
  const overdueDays = overdue ? daysBetween(plan.d, todayKey) : 0;
  return {
    date: plan.d,
    planId: plan.id,
    status,
    overdue,
    overdueDays,
    label: overdue
      ? `เลยกำหนด ${overdueDays} วัน`
      : plan.d === todayKey
        ? 'วันนี้'
        : `อีก ${daysBetween(todayKey, plan.d)} วัน`,
    shiftedFrom: null,
    doseMg: planDoseMg(plan, med),
    rule: null,
    phase: null,
  };
}

/** Open (overdue / today / future) planned shots for one med, same shape as nextDoses. */
export function plannedDoses(type, logbook, opts = {}) {
  const count = Math.max(1, Math.min(200, Number(opts.count) || 8));
  const todayKey = opts.todayKey || bangkokDateKey();
  const tid = type?.id || opts.typeId || '';
  const out = [];
  for (const p of plansForMed(logbook, tid)) {
    const row = planDueRow(logbook, p, type, todayKey);
    if (row) out.push(row);
    if (out.length >= count) break;
  }
  return out;
}

/** Injectables: user plan only. Oral / vitamins keep their every/days rule. */
export function upcomingDoses(type, logbook, opts = {}) {
  if (type && !isOralMed(type)) return plannedDoses(type, logbook, opts);
  return nextDoses(type, logbook, opts);
}

/** Opposite site for L/R pairs; otherwise next in list. */
export function suggestSite(sites, lastSite) {
  const list = Array.isArray(sites) && sites.length ? sites : ['glute-L', 'glute-R'];
  if (!lastSite) return list[0];
  const m = String(lastSite).match(/^(.*-)([LR])$/i);
  if (m) {
    const flip = `${m[1]}${m[2].toUpperCase() === 'L' ? 'R' : 'L'}`;
    if (list.includes(flip)) return flip;
  }
  const idx = list.indexOf(lastSite);
  if (idx >= 0) return list[(idx + 1) % list.length];
  return list[0];
}

export function sameSiteWarning(chosen, lastSite) {
  if (!chosen || !lastSite) return false;
  return String(chosen) === String(lastSite);
}

/** Oral / vitamin vs injectable — drives กินแล้ว vs ฉีดแล้ว. */
export function isOralMed(medOrType) {
  const med = medOrType?.med || medOrType || {};
  const form = String(med.form || med.รูปแบบ || '').toLowerCase();
  if (form === 'oral' || form === 'กิน' || form === 'po') return true;
  const route = String(med.route || '').toLowerCase();
  return route === 'po' || route === 'oral' || route === 'กิน' || route === 'oral-po';
}

export function tickLabel(medOrType) {
  return isOralMed(medOrType) ? 'กินแล้ว ✓' : 'ฉีดแล้ว ✓';
}

/**
 * Stock ledger status.
 * After latest recount (kind=stock + v.recount), sum adjustments − dose units.
 * Dose units = ceil(dose/ampMg) or 1 if ampMg unset.
 * qtyTracked=false when no stock ledger entries exist.
 */
export function stockStatus(logbook, type, opts = {}) {
  const todayKey = opts.todayKey || bangkokDateKey();
  const tid = type?.id || opts.typeId;
  const med = type?.med || {};
  const ampMg = Number(med.ampMg) > 0 ? Number(med.ampMg) : 0;
  const lowAt = Number.isFinite(Number(med.lowStockAmps)) ? Number(med.lowStockAmps) : null;
  const entries = Object.values(logbook?.entries || {})
    .filter((e) => e && !e.del && e.t === tid)
    .sort((a, b) => {
      const dd = String(a.d || '').localeCompare(String(b.d || ''));
      if (dd) return dd;
      return (Number(a.at) || 0) - (Number(b.at) || 0);
    });

  const stockEntries = entries.filter((e) => e.kind === 'stock'
    && (e.v?.amps != null || e.v?.qty != null || e.v?.recount));
  const qtyTracked = stockEntries.length > 0;
  if (!qtyTracked) {
    return {
      qtyTracked: false,
      ampsLeft: null,
      low: false,
      out: false,
      runOutDate: null,
      runOutWithin14: false,
      lowStockAmps: lowAt,
      note: null,
    };
  }

  // Baseline = latest นับใหม่ (recount), else the first ledger row (เติมสต็อก)
  // so older doses before that fill are not subtracted from the starting count.
  let baselineIdx = -1;
  for (let i = stockEntries.length - 1; i >= 0; i -= 1) {
    const v = stockEntries[i].v || {};
    if (v.recount || v.reset || v.นับใหม่) {
      baselineIdx = i;
      break;
    }
  }
  if (baselineIdx < 0) baselineIdx = 0;
  const fromAt = Number(stockEntries[baselineIdx].at) || 0;
  const fromDate = String(stockEntries[baselineIdx].d || '');

  let amps = 0;
  for (const e of stockEntries) {
    const after = (Number(e.at) || 0) > fromAt
      || (String(e.d || '') > fromDate)
      || e.id === stockEntries[baselineIdx].id;
    if (!after && e.id !== stockEntries[baselineIdx].id) continue;
    if (e.id === stockEntries[baselineIdx].id) {
      amps = Number(e.v?.amps ?? e.v?.qty ?? 0) || 0;
      continue;
    }
    const delta = Number(e.v?.amps ?? e.v?.qty ?? 0);
    if (Number.isFinite(delta)) amps += delta;
  }

  for (const e of entries) {
    if (!isDoseEntry(e)) continue;
    // Include doses on/after baseline date only.
    if (String(e.d || '') < fromDate) continue;
    // Stock math uses the dose actually logged (not the base med.doseMg).
    const dose = Number(e.v?.dose);
    const used = Number.isFinite(dose) && dose > 0
      ? dose
      : (activeDoseMg(med, e.d) || Number(med.doseMg) || 0);
    const units = ampMg > 0 ? Math.ceil(used / ampMg) : 1;
    amps -= units;
  }

  const ampsLeft = Math.round(amps * 1000) / 1000;
  const out = ampsLeft <= 0;
  const low = !out && lowAt != null && ampsLeft <= lowAt;

  const phaseDoseNow = activeDoseMg(med, todayKey) || Number(med.doseMg) || ampMg;
  let runOutDate = null;
  if (ampsLeft > 0 && qtyTracked) {
    const upcoming = upcomingDoses(type, logbook, { todayKey, count: 60, typeId: tid });
    let left = ampsLeft;
    for (const u of upcoming) {
      const doseMg = Number(u.doseMg) > 0 ? Number(u.doseMg) : phaseDoseNow;
      const unitsPerDose = ampMg > 0 ? Math.ceil(doseMg / ampMg) : 1;
      left -= unitsPerDose;
      if (left < 0 || (left === 0 && unitsPerDose > 0)) {
        runOutDate = u.date;
        break;
      }
      if (left <= 0) {
        runOutDate = u.date;
        break;
      }
    }
  }

  const runOutWithin14 = Boolean(
    runOutDate && daysBetween(todayKey, runOutDate) <= 14 && runOutDate >= todayKey,
  );

  return {
    qtyTracked: true,
    ampsLeft,
    low: low || runOutWithin14,
    out,
    runOutDate,
    runOutWithin14,
    lowStockAmps: lowAt,
    unitsPerDose: ampMg > 0 ? Math.ceil(phaseDoseNow / ampMg) : 1,
  };
}

/** Sort phases by `from` ascending (stable for schedule recompute). */
export function sortPhases(phases) {
  return [...(Array.isArray(phases) ? phases : [])]
    .filter((p) => p && p.from)
    .sort((a, b) => String(a.from).localeCompare(String(b.from))
      || String(a.id || '').localeCompare(String(b.id || '')));
}

/** Upsert one phase on a med blob; phases always re-sorted by from. */
export function upsertPhaseInMed(med, phase) {
  const base = med && typeof med === 'object' ? { ...med } : {};
  const id = String(phase?.id || '').trim();
  if (!id || !phase?.from) return base;
  const rest = (Array.isArray(base.phases) ? base.phases : []).filter((p) => p && p.id !== id);
  return { ...base, phases: sortPhases([...rest, phase]) };
}

/** Remove a phase; schedule recomputes from remaining phases + entries. */
export function deletePhaseFromMed(med, phaseId) {
  const base = med && typeof med === 'object' ? { ...med } : {};
  const id = String(phaseId || '').trim();
  if (!id) return base;
  return {
    ...base,
    phases: sortPhases((Array.isArray(base.phases) ? base.phases : []).filter((p) => p && p.id !== id)),
  };
}

/** Monday of the Bangkok week containing `dateKey`. */
export function weekMonday(dateKey) {
  const key = dateKey || bangkokDateKey();
  const wd = weekday(key); // 0=Sun
  const mondayOffset = wd === 0 ? -6 : 1 - wd;
  return addDays(key, mondayOffset);
}

/** Sum dose mg per ISO week (Mon–Sun Bangkok keys). */
export function weeklyMg(logbook, typeId, opts = {}) {
  const weeks = Math.max(1, Math.min(52, Number(opts.weeks) || 8));
  const todayKey = opts.todayKey || bangkokDateKey();
  const doses = listDoseEntries(logbook, typeId);
  const thisMonday = weekMonday(todayKey);
  const out = [];
  for (let w = weeks - 1; w >= 0; w -= 1) {
    const start = addDays(thisMonday, -7 * w);
    const end = addDays(start, 6);
    let mg = 0;
    for (const e of doses) {
      if (e.d >= start && e.d <= end) mg += Number(e.v?.dose) || 0;
    }
    out.push({ start, end, mg, label: formatThaiDate(start, { withWeekday: false }) });
  }
  return out;
}

/**
 * Parse weight/waist from a day row. Ignores null / '' / non-numeric.
 * (Number(null)===0 would otherwise pollute weekly averages.)
 */
export function finiteBodyMetric(v) {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Weekly average weight / waist from calorie.days (same week grid as weeklyMg).
 * Null/empty weigh-ins are skipped — a week with meals but no weight has null avg.
 * @returns {Array<{ start, end, weightAvg, waistAvg, label }>}
 */
export function weeklyBodyMetrics(days, opts = {}) {
  const weeks = Math.max(1, Math.min(52, Number(opts.weeks) || 8));
  const todayKey = opts.todayKey || bangkokDateKey();
  const list = Array.isArray(days) ? days : [];
  const thisMonday = weekMonday(todayKey);
  const out = [];
  for (let w = weeks - 1; w >= 0; w -= 1) {
    const start = addDays(thisMonday, -7 * w);
    const end = addDays(start, 6);
    let wSum = 0;
    let wN = 0;
    let waistSum = 0;
    let waistN = 0;
    for (const d of list) {
      const key = String(d?.date || d?.d || '');
      if (!key || key < start || key > end) continue;
      const wt = finiteBodyMetric(d.weight);
      if (wt != null) {
        wSum += wt;
        wN += 1;
      }
      const waist = finiteBodyMetric(d.waist);
      if (waist != null) {
        waistSum += waist;
        waistN += 1;
      }
    }
    out.push({
      start,
      end,
      weightAvg: wN ? Math.round((wSum / wN) * 10) / 10 : null,
      waistAvg: waistN ? Math.round((waistSum / waistN) * 10) / 10 : null,
      label: formatThaiDate(start, { withWeekday: false }),
    });
  }
  return out;
}

/**
 * Overview helper: weekly mg (one type or sum of all meds) vs weight/waist averages.
 */
export function overviewWeekly(logbook, calorieDays, opts = {}) {
  const weeks = Math.max(1, Math.min(52, Number(opts.weeks) || 8));
  const todayKey = opts.todayKey || bangkokDateKey();
  const typeId = opts.typeId || '';
  const body = weeklyBodyMetrics(calorieDays, { weeks, todayKey });
  let mgRows;
  if (typeId) {
    mgRows = weeklyMg(logbook, typeId, { weeks, todayKey });
  } else {
    const meds = Object.values(logbook?.types || {})
      .filter((t) => t && !t.del && t.tpl === 'med');
    const thisMonday = weekMonday(todayKey);
    mgRows = [];
    for (let w = weeks - 1; w >= 0; w -= 1) {
      const start = addDays(thisMonday, -7 * w);
      const end = addDays(start, 6);
      let mg = 0;
      for (const t of meds) {
        for (const e of listDoseEntries(logbook, t.id)) {
          if (e.d >= start && e.d <= end) mg += Number(e.v?.dose) || 0;
        }
      }
      mgRows.push({ start, end, mg, label: formatThaiDate(start, { withWeekday: false }) });
    }
  }
  const phases = typeId && logbook?.types?.[typeId]?.med?.phases
    ? sortPhases(logbook.types[typeId].med.phases)
    : [];
  const bands = phaseBandsForWeeks(phases, mgRows);
  return {
    weeks: body.map((b, i) => ({
      start: b.start,
      end: b.end,
      label: b.label,
      mg: mgRows[i]?.mg ?? 0,
      weightAvg: b.weightAvg,
      waistAvg: b.waistAvg,
    })),
    mg: mgRows.map((r) => r.mg),
    weight: body.map((b) => b.weightAvg),
    waist: body.map((b) => b.waistAvg),
    labels: body.map((b) => b.label),
    dates: body.map((b) => b.start),
    bands,
    phases,
  };
}

/** Cheap phase band index ranges over week starts (for chart legend / tint). */
export function phaseBandsForWeeks(phases, weekRows) {
  const sorted = sortPhases(phases);
  const rows = Array.isArray(weekRows) ? weekRows : [];
  if (!sorted.length || !rows.length) return [];
  const out = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const p = sorted[i];
    const nextFrom = sorted[i + 1]?.from || null;
    // Explicit `to` is inclusive end; nextFrom (fallback) is exclusive → last day = nextFrom-1.
    const endInclusive = p.to
      ? p.to
      : (nextFrom ? addDays(nextFrom, -1) : null);
    let fromIdx = -1;
    let toIdx = -1;
    for (let w = 0; w < rows.length; w += 1) {
      const start = rows[w].start;
      const end = rows[w].end;
      const overlaps = start <= (endInclusive || '9999-12-31') && end >= p.from;
      if (overlaps) {
        if (fromIdx < 0) fromIdx = w;
        toIdx = w;
      }
    }
    if (fromIdx >= 0) {
      out.push({
        id: p.id,
        label: p.label || p.from,
        from: p.from,
        to: endInclusive || null,
        fromIdx,
        toIdx,
      });
    }
  }
  return out;
}

/**
 * Asia/Bangkok wall-clock → epoch ms (Bangkok observes UTC+7 year-round).
 * Used for stable local-reminder fireAt (not Date.now()+skew).
 */
export function bangkokWallClockMs(dateKey, hour = 8, minute = 0) {
  const m = String(dateKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return NaN;
  const h = Math.max(0, Math.min(23, Number(hour) || 0));
  const min = Math.max(0, Math.min(59, Number(minute) || 0));
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), h - 7, min, 0);
}

/** Trough suggestion relative to next scheduled dose of linked med. */
export function troughDate(labType, logbook, opts = {}) {
  const todayKey = opts.todayKey || bangkokDateKey();
  const linkId = labType?.lab?.linkType || opts.linkType;
  if (!linkId || !logbook?.types?.[linkId]) return null;
  const medType = logbook.types[linkId];
  if (medType.del) return null;
  const upcoming = upcomingDoses(medType, logbook, { todayKey, count: 1, typeId: linkId });
  const next = upcoming[0]?.date;
  if (!next) return null;
  const mode = labType?.lab?.trough === 'morningOf' ? 'morningOf' : 'dayBefore';
  return mode === 'morningOf' ? next : addDays(next, -1);
}

/** Trough day for a concrete dose date (not "next" projection). */
function troughForDoseDate(labType, doseDate) {
  if (!doseDate) return null;
  return labType?.lab?.trough === 'morningOf' ? doseDate : addDays(doseDate, -1);
}

/**
 * Computed column header context — never stored.
 * lastDose is strictly before dateKey so morningOf same-day uses previous dose.
 */
export function labColumnContext(labType, logbook, dateKey) {
  const linkId = labType?.lab?.linkType || '';
  if (!linkId || !dateKey) {
    return { lastDose: null, daysSinceDose: null, doseMg: null };
  }
  const med = logbook?.types?.[linkId];
  if (!med || med.del) {
    return { lastDose: null, daysSinceDose: null, doseMg: null };
  }
  const doses = Object.values(logbook?.entries || {})
    .filter((e) => e && !e.del && e.t === linkId && isDoseEntry(e) && String(e.d || '') < dateKey)
    .sort((a, b) => String(b.d || '').localeCompare(String(a.d || ''))
      || (Number(b.at) || 0) - (Number(a.at) || 0));
  const lastDose = doses[0] || null;
  if (!lastDose?.d) {
    return { lastDose: null, daysSinceDose: null, doseMg: null };
  }
  const daysSinceDose = daysBetween(lastDose.d, dateKey);
  const fromV = Number(lastDose.v?.dose);
  const doseMg = Number.isFinite(fromV) && fromV > 0
    ? fromV
    : activeDoseMg(med, lastDose.d);
  return { lastDose, daysSinceDose, doseMg };
}

function latestLabResultDate(labType, logbook) {
  const tid = labType?.id || '';
  if (!tid) return null;
  const entries = Object.values(logbook?.entries || {})
    .filter((e) => e && !e.del && e.t === tid && (!e.kind || e.kind === 'lab') && e.d)
    .sort((a, b) => String(b.d || '').localeCompare(String(a.d || ''))
      || (Number(b.at) || 0) - (Number(a.at) || 0));
  return entries[0]?.d || null;
}

/**
 * Next lab due date.
 * Interval picks the week; trough picks the day (first trough on/after last+N).
 * Trough-only = today's troughDate behavior. Neither = null.
 * @returns {{ date: string, mode: string, target?: string, overdue?: boolean } | null}
 */
export function nextLabDue(labType, logbook, opts = {}) {
  const todayKey = opts.todayKey || bangkokDateKey();
  const everyRaw = Number(labType?.sched?.every);
  const every = Number.isFinite(everyRaw) && everyRaw >= 1 ? Math.round(everyRaw) : null;
  const linkId = labType?.lab?.linkType || '';
  const med = linkId && logbook?.types?.[linkId] && !logbook.types[linkId].del
    ? logbook.types[linkId]
    : null;
  const last = latestLabResultDate(labType, logbook);

  if (!every && !med) return null;

  if (med && !every) {
    const date = troughDate(labType, logbook, { todayKey });
    if (!date) return null;
    return { date, mode: 'trough', overdue: date < todayKey };
  }

  const target = last ? addDays(last, every) : todayKey;

  if (every && !med) {
    return {
      date: target,
      mode: 'interval',
      target,
      overdue: target < todayKey,
    };
  }

  // both: first trough on or after max(target, today)
  const floor = target > todayKey ? target : todayKey;
  const upcoming = upcomingDoses(med, logbook, { todayKey, count: 60, typeId: linkId });
  for (const u of upcoming) {
    const trough = troughForDoseDate(labType, u.date);
    if (trough && trough >= floor) {
      return {
        date: trough,
        mode: 'interval+trough',
        target,
        overdue: target < todayKey,
      };
    }
  }
  return {
    date: target,
    mode: 'interval',
    target,
    overdue: target < todayKey,
  };
}

/** Rule object from a custom/measure `sched` blob. */
export function schedRule(sched) {
  if (!sched || typeof sched !== 'object') return null;
  if (Array.isArray(sched.days) && sched.days.length) {
    return {
      mode: 'days',
      days: sched.days.map(Number).filter((d) => d >= 0 && d <= 6),
      minGap: Number.isFinite(Number(sched.minGap)) ? Math.round(Number(sched.minGap)) : 0,
    };
  }
  const every = Number(sched.every);
  if (Number.isFinite(every) && every >= 1) {
    return { mode: 'every', every: Math.round(every) };
  }
  return null;
}

/** Next due date for a custom/measure type with optional sched. */
export function nextCustomDueDate(type, logbook, opts = {}) {
  const rule = schedRule(type?.sched);
  if (!rule) return null;
  const todayKey = opts.todayKey || bangkokDateKey();
  const tid = type?.id || '';
  const entries = Object.values(logbook?.entries || {})
    .filter((e) => e && !e.del && e.t === tid && (!e.kind || e.kind === 'log' || e.kind === 'measure'))
    .sort((a, b) => String(a.d || '').localeCompare(String(b.d || ''))
      || (Number(a.at) || 0) - (Number(b.at) || 0));
  const last = entries.length ? entries[entries.length - 1] : null;
  if (!last?.d) return todayKey;
  const step = nextDateAfter(last.d, rule);
  return step?.date || null;
}

/**
 * Due items for badge / today chip.
 * @returns {Array<{ kind, typeId, name, date, site?, label }>}
 */
export function dueItems(logbook, todayKey = bangkokDateKey()) {
  const lb = logbook || { types: {}, entries: {} };
  const today = todayKey || bangkokDateKey();
  const out = [];
  for (const p of listPlanEntries(lb)) {
    if (p.t || p.d > today || planOwnerType(lb, p)) continue;
    const row = planDueRow(lb, p, null, today);
    if (!row) continue;
    out.push({
      kind: 'dose',
      typeId: '',
      name: 'แผนฉีด',
      date: row.date,
      overdue: row.overdue,
      overdueDays: row.overdueDays,
      site: '',
      oral: false,
      label: row.overdue ? `แผนฉีด · เลยกำหนด ${row.overdueDays} วัน` : 'วันนี้มีแผนฉีด',
    });
    break;
  }
  for (const t of Object.values(lb.types || {})) {
    if (!t || t.del) continue;
    if (t.tpl === 'med') {
      const upcoming = upcomingDoses(t, lb, { todayKey: today, count: 1, typeId: t.id });
      const first = upcoming[0];
      if (first && (first.date <= today)) {
        const last = latestDoseEntry(lb, t.id);
        const site = suggestSite(t.med?.sites, last?.v?.site);
        out.push({
          kind: 'dose',
          typeId: t.id,
          name: t.name,
          date: first.date,
          overdue: first.overdue,
          overdueDays: first.overdueDays,
          site,
          oral: isOralMed(t),
          label: first.overdue
            ? `${t.name} · เลยกำหนด ${first.overdueDays} วัน`
            : `วันนี้${isOralMed(t) ? 'กิน' : 'ฉีด'} ${t.name}`,
        });
      }
      const st = stockStatus(lb, t, { todayKey: today });
      if (st.qtyTracked && (st.out || st.low)) {
        out.push({
          kind: 'stock',
          typeId: t.id,
          name: t.name,
          date: st.runOutDate || today,
          label: st.out ? `${t.name} · หมดสต็อก` : `${t.name} · สต็อกใกล้หมด`,
        });
      }
    }
    if (t.tpl === 'lab') {
      const due = nextLabDue(t, lb, { todayKey: today });
      if (!due?.date) {
        // no due
      } else if (due.mode === 'trough') {
        // Trough-only: badge only when no result has ever existed (370 behavior).
        if (due.date <= today) {
          const labEntries = Object.values(lb.entries || {}).filter(
            (e) => e && !e.del && e.t === t.id && (!e.kind || e.kind === 'lab'),
          );
          const hasAny = labEntries.length > 0;
          const covered = labEntries.some((e) => String(e.d || '') >= due.date);
          if (!(hasAny || covered)) {
            out.push({
              kind: 'lab',
              typeId: t.id,
              name: t.name,
              date: due.date,
              label: `ตรวจเลือด ${t.name}`,
            });
          }
        }
      } else if (due.date <= today || due.overdue) {
        // Interval modes: badge when date <= today, or interval target already passed
        // (next trough may still be in the future). A new result moves last forward.
        out.push({
          kind: 'lab',
          typeId: t.id,
          name: t.name,
          date: due.date,
          overdue: Boolean(due.overdue || due.date < today),
          label: (due.overdue || due.date < today)
            ? `ตรวจเลือด ${t.name} · ครบรอบแล้ว`
            : `ตรวจเลือด ${t.name}`,
        });
      }
    }
    if ((t.tpl === 'custom' || t.tpl === 'measure') && t.sched) {
      const next = nextCustomDueDate(t, lb, { todayKey: today });
      if (next && next <= today) {
        out.push({
          kind: 'custom',
          typeId: t.id,
          name: t.name,
          date: next,
          overdue: next < today,
          overdueDays: next < today ? daysBetween(next, today) : 0,
          label: next < today
            ? `${t.name} · เลยกำหนด ${daysBetween(next, today)} วัน`
            : `วันนี้บันทึก ${t.name}`,
        });
      }
    }
  }
  return out;
}

/**
 * Pure selection of items suitable for optional local reminders (366).
 * Defaults: due/overdue doses + low/out stock. No Notification API.
 */
export function reminderDueItems(logbook, todayKey = bangkokDateKey(), opts = {}) {
  const includeLab = opts.includeLab === true;
  const includeCustom = opts.includeCustom !== false;
  const includeStock = opts.includeStock !== false;
  return dueItems(logbook, todayKey).filter((d) => {
    if (d.kind === 'dose') return true;
    if (d.kind === 'stock') return includeStock;
    if (d.kind === 'lab') return includeLab;
    if (d.kind === 'custom') return includeCustom;
    return false;
  });
}

/** All meds for stock overview: low / out / no-qty. */
export function stockOverview(logbook, opts = {}) {
  const todayKey = opts.todayKey || bangkokDateKey();
  const meds = Object.values(logbook?.types || {})
    .filter((t) => t && !t.del && t.tpl === 'med')
    .sort((a, b) => (a.order - b.order) || String(a.name).localeCompare(String(b.name), 'th'));
  const low = [];
  const out = [];
  const noQty = [];
  const ok = [];
  for (const t of meds) {
    const st = stockStatus(logbook, t, { todayKey });
    const row = { type: t, stock: st };
    if (!st.qtyTracked) noQty.push(row);
    else if (st.out) out.push(row);
    else if (st.low) low.push(row);
    else ok.push(row);
  }
  return { low, out, noQty, ok };
}
