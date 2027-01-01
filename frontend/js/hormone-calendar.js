/**
 * Hormone month calendar — pure, Node-importable.
 * Sunday-first 6-row grid, Bangkok date keys, marks from logbook schedules.
 */
import {
  listLiveEntriesForType,
  listLiveMedTypes,
  listLiveTypesByTpl,
} from './logbook.js?v=407';
import {
  addDays,
  bangkokDateKey,
  daysBetween,
  formatThaiDate,
  isDoseEntry,
  isOralMed,
  latestDoseDate,
  listDoseEntries,
  listPlanEntries,
  nextDoses,
  nextLabDue,
  planOwnerType,
  planStatus,
  stockStatus,
  weekday,
} from './hormone-schedule.js?v=407';

/** Banner when a tracked med has this many items left, or fewer. */
export const STOCK_ALERT_MAX = 2;

export const WEEKDAY_TH_SHORT = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
export const MONTH_TH_LONG = [
  '', 'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

export function parseYearMonth(key) {
  const m = String(key || '').match(/^(\d{4})-(\d{2})/);
  if (!m) {
    const t = bangkokDateKey();
    return { year: Number(t.slice(0, 4)), month: Number(t.slice(5, 7)) };
  }
  return { year: Number(m[1]), month: Number(m[2]) };
}

export function monthKey(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function shiftYearMonth(year, month, delta) {
  const i = year * 12 + (month - 1) + delta;
  const y = Math.floor(i / 12);
  const m = (i % 12) + 1;
  return { year: y, month: m };
}

/** 24 months back / 12 forward from today's month. */
export function canShiftMonth(year, month, delta, todayKey = bangkokDateKey()) {
  const t = parseYearMonth(todayKey);
  const todayIdx = t.year * 12 + (t.month - 1);
  const nextIdx = year * 12 + (month - 1) + delta;
  return nextIdx >= todayIdx - 24 && nextIdx <= todayIdx + 12;
}

export function formatMonthTitleBE(year, month) {
  const name = MONTH_TH_LONG[month] || '';
  return `${name} ${year + 543}`.trim();
}

export function lastDateOfMonth(year, month) {
  const dim = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${monthKey(year, month)}-${String(dim).padStart(2, '0')}`;
}

/**
 * Always 42 cells (6 rows), Sunday first.
 * If the month only needs 5 rows, pad an extra previous week at the top.
 */
export function monthCellKeys(year, month) {
  const first = `${monthKey(year, month)}-01`;
  const last = lastDateOfMonth(year, month);
  const start = addDays(first, -weekday(first));
  const end = addDays(last, 6 - weekday(last));
  const keys = [];
  for (let k = start; k <= end; k = addDays(k, 1)) keys.push(k);
  if (keys.length <= 35) {
    const extraStart = addDays(start, -7);
    const padded = [];
    for (let k = extraStart; padded.length < 42; k = addDays(k, 1)) padded.push(k);
    return padded;
  }
  while (keys.length < 42) keys.push(addDays(keys[keys.length - 1], 1));
  return keys.slice(0, 42);
}

export function relativeDayChip(dateKey, todayKey = bangkokDateKey()) {
  if (dateKey === todayKey) return 'วันนี้';
  const n = daysBetween(todayKey, dateKey);
  if (n === 1) return 'พรุ่งนี้';
  if (n === -1) return 'เมื่อวาน';
  if (n > 1) return `อีก ${n} วัน`;
  return `${-n} วันก่อน`;
}

export function isDailyOral(type) {
  if (!isOralMed(type)) return false;
  const med = type.med || {};
  if (Number(med.every) === 1) return true;
  const days = Array.isArray(med.days) ? med.days : [];
  if (days.length >= 7) return true;
  return false;
}

function dueDatesForMed(type, logbook, todayKey, untilKey) {
  const horizon = Math.max(8, Math.min(60, daysBetween(todayKey, untilKey) + 8));
  return nextDoses(type, logbook, {
    todayKey,
    count: horizon,
    typeId: type.id,
  });
}

function oralScheduledDates(type, logbook, fromKey, untilKey, todayKey) {
  const dues = dueDatesForMed(type, logbook, todayKey, untilKey);
  const out = new Set();
  for (const d of dues) {
    if (d.date >= fromKey && d.date <= untilKey) out.add(d.date);
  }
  return out;
}

/**
 * Per-day marks: { done, due, overdue, blood, oral }
 * due/overdue are injectable schedule; oral is separate `=` mark.
 */
export function marksForRange(logbook, fromKey, untilKey, todayKey = bangkokDateKey()) {
  const byDate = new Map();
  const ensure = (k) => {
    if (!byDate.has(k)) {
      byDate.set(k, { done: false, due: false, overdue: false, blood: false, oral: false, labels: [] });
    }
    return byDate.get(k);
  };

  const meds = listLiveMedTypes(logbook);
  for (const t of meds) {
    const oral = isOralMed(t);
    const doses = listDoseEntries(logbook, t.id);
    const doneDates = new Set(doses.map((e) => e.d).filter(Boolean));
    if (oral) {
      for (const d of doneDates) {
        if (d >= fromKey && d <= untilKey) {
          const cell = ensure(d);
          cell.oral = true;
          cell.labels.push(`${t.name} กินแล้ว`);
        }
      }
      if (!isDailyOral(t)) {
        for (const d of oralScheduledDates(t, logbook, fromKey, untilKey, todayKey)) {
          const cell = ensure(d);
          cell.oral = true;
          if (!cell.labels.some((s) => s.startsWith(t.name))) cell.labels.push(`${t.name} ถึงกำหนด`);
        }
      }
      continue;
    }
    for (const d of doneDates) {
      if (d >= fromKey && d <= untilKey) {
        const cell = ensure(d);
        cell.done = true;
        cell.labels.push(`${t.name} ทำแล้ว`);
      }
    }
  }

  for (const p of listPlanEntries(logbook)) {
    if (p.d < fromKey || p.d > untilKey) continue;
    const owner = planOwnerType(logbook, p);
    if (p.t && !owner) continue;
    const status = planStatus(logbook, p, todayKey);
    if (status === 'done') continue;
    const cell = ensure(p.d);
    cell.due = true;
    if (status === 'overdue') cell.overdue = true;
    const name = owner?.name || 'แผนฉีด';
    cell.labels.push(`${name} ${status === 'overdue' ? 'เลยกำหนด' : 'แผนฉีด'}`);
  }

  const labs = listLiveTypesByTpl(logbook, 'lab');
  for (const lab of labs) {
    const results = listLiveEntriesForType(logbook, lab.id).filter((e) => !e.kind || e.kind === 'lab');
    for (const e of results) {
      if (e.d >= fromKey && e.d <= untilKey) {
        const cell = ensure(e.d);
        cell.blood = true;
        cell.labels.push(`${lab.name} ผลเลือด`);
      }
    }
    const due = nextLabDue(lab, logbook, { todayKey });
    const td = due?.date || null;
    if (td && td >= fromKey && td <= untilKey) {
      const cell = ensure(td);
      cell.blood = true;
      if (!cell.labels.includes(`${lab.name} ตรวจเลือด`)) cell.labels.push(`${lab.name} ตรวจเลือด`);
    }
  }

  return byDate;
}

export function markDots(cell) {
  if (!cell) return [];
  const dots = [];
  if (cell.done) dots.push({ kind: 'done' });
  else if (cell.due) dots.push({ kind: cell.overdue ? 'overdue' : 'due' });
  if (cell.blood) dots.push({ kind: 'blood' });
  if (cell.oral) dots.push({ kind: 'oral' });
  if (dots.length > 3) {
    const extra = dots.length - 2;
    return [...dots.slice(0, 2), { kind: 'more', n: extra }];
  }
  return dots;
}

export function cellAriaLabel(dateKey, cell, inMonth) {
  const base = formatThaiDate(dateKey, { withWeekday: true });
  const bits = cell?.labels?.length ? cell.labels.join(', ') : (inMonth ? 'ไม่มีนัด' : '');
  return bits ? `${base}, ${bits}` : base;
}

export function daySheetItems(logbook, dateKey, todayKey = bangkokDateKey()) {
  const items = [];
  const meds = listLiveMedTypes(logbook);
  for (const t of meds) {
    const oral = isOralMed(t);
    const doses = listDoseEntries(logbook, t.id).filter((e) => e.d === dateKey);
    const dueHit = oral
      ? dueDatesForMed(t, logbook, todayKey, addDays(dateKey, 40)).find((d) => d.date === dateKey)
      : null;
    if (doses.length) {
      for (const e of doses) {
        items.push({
          kind: oral ? 'oral-done' : 'dose-done',
          typeId: t.id,
          name: t.name,
          date: dateKey,
          entryId: e.id,
          doseMg: e.v?.dose,
          note: e.v?.note || '',
          oral,
        });
      }
    } else if (dueHit && !isDailyOral(t)) {
      items.push({
        kind: 'oral-due',
        typeId: t.id,
        name: t.name,
        date: dateKey,
        doseMg: dueHit.doseMg,
        oral: true,
      });
    }
  }
  for (const p of listPlanEntries(logbook)) {
    if (p.d !== dateKey) continue;
    const owner = planOwnerType(logbook, p);
    const status = planStatus(logbook, p, todayKey);
    const dose = Number(p.v?.dose);
    items.push({
      kind: 'plan',
      planId: p.id,
      typeId: owner?.id || '',
      name: owner?.name || (p.t ? 'ยาที่ลบแล้ว' : 'ไม่ระบุยา'),
      date: dateKey,
      doseMg: Number.isFinite(dose) && dose > 0 ? dose : null,
      note: p.v?.note || '',
      status,
      overdue: status === 'overdue',
      oral: false,
    });
  }
  const labs = listLiveTypesByTpl(logbook, 'lab');
  for (const lab of labs) {
    const results = listLiveEntriesForType(logbook, lab.id)
      .filter((e) => e.d === dateKey && (!e.kind || e.kind === 'lab'));
    const dueDate = nextLabDue(lab, logbook, { todayKey })?.date;
    const trough = dueDate === dateKey;
    if (results.length) {
      for (const e of results) {
        items.push({
          kind: 'blood-done',
          typeId: lab.id,
          name: lab.name,
          date: dateKey,
          entryId: e.id,
        });
      }
    } else if (trough) {
      items.push({
        kind: 'blood-due',
        typeId: lab.id,
        name: lab.name,
        date: dateKey,
      });
    }
  }
  return items;
}

export function buildMonthModel(logbook, year, month, opts = {}) {
  const todayKey = opts.todayKey || bangkokDateKey();
  const keys = monthCellKeys(year, month);
  const fromKey = keys[0];
  const untilKey = keys[keys.length - 1];
  const marks = marksForRange(logbook, fromKey, untilKey, todayKey);
  const ym = monthKey(year, month);
  const cells = keys.map((date) => {
    const cell = marks.get(date) || { done: false, due: false, overdue: false, blood: false, oral: false, labels: [] };
    const inMonth = date.startsWith(ym);
    return {
      date,
      day: Number(date.slice(8, 10)),
      inMonth,
      isToday: date === todayKey,
      weekday: weekday(date),
      marks: cell,
      dots: markDots(cell),
      aria: cellAriaLabel(date, cell, inMonth),
    };
  });
  return {
    year,
    month,
    title: formatMonthTitleBE(year, month),
    weekdayLabels: WEEKDAY_TH_SHORT,
    cells,
    todayKey,
    showTodayChip: !todayKey.startsWith(ym),
  };
}

export function emptyDayCopy(dateKey, todayKey) {
  if (dateKey === todayKey) {
    return { title: 'วันนี้ไม่มีนัด', sub: 'แตะปุ่มด้านล่างเพื่อบันทึก' };
  }
  return { title: 'ไม่มีนัดวันนี้', sub: 'แตะปุ่มด้านล่างเพื่อบันทึก' };
}

/** Used by tests that seed a last-dose without importing logbook helpers. */
export function nextDueDatesFromAnchor(type, logbook, opts = {}) {
  return nextDoses(type, logbook, opts).map((d) => d.date);
}

export function latestDoseOn(logbook, typeId) {
  return latestDoseDate(logbook, typeId);
}

/**
 * Low-stock copy. 3+ items → empty. 2 or 1 → ใกล้หมด. 0 or below → หมดสต๊อก.
 * Examples: "⚠️ Testoviron เหลือ 2 ชิ้น — ใกล้หมด", "เหลือ 1 ชิ้น", "หมดสต๊อก".
 */
export function stockAlertMessage(name, ampsLeft) {
  const n = Number(ampsLeft);
  if (!Number.isFinite(n) || n > STOCK_ALERT_MAX) return '';
  const label = String(name || '').trim() || 'ยา';
  if (n <= 0) return `⚠️ ${label} หมดสต๊อก`;
  const shown = Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
  return `⚠️ ${label} เหลือ ${shown} ชิ้น — ใกล้หมด`;
}

export function stockAlertLevel(ampsLeft) {
  const n = Number(ampsLeft);
  if (!Number.isFinite(n) || n > STOCK_ALERT_MAX) return '';
  return n <= 0 ? 'out' : 'low';
}

/** Tracked meds at 2, 1, or 0 items. Uses the existing stock ledger. */
export function listStockAlerts(logbook, opts = {}) {
  const alerts = [];
  for (const t of listLiveMedTypes(logbook)) {
    const st = stockStatus(logbook, t, opts);
    if (!st.qtyTracked) continue;
    const text = stockAlertMessage(t.name, st.ampsLeft);
    if (!text) continue;
    alerts.push({
      typeId: t.id,
      name: t.name,
      ampsLeft: st.ampsLeft,
      level: stockAlertLevel(st.ampsLeft),
      text,
    });
  }
  return alerts;
}

export function hasStockAlert(logbook, opts = {}) {
  return listStockAlerts(logbook, opts).length > 0;
}

export { isDoseEntry, bangkokDateKey };
