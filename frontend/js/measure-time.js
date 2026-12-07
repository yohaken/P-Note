/**
 * Display-only measurement times for day-row body fields (weight/waist/bodyFat/neck).
 * *Mt is the user-facing measured time; *At stays the LWW edit stamp.
 */
import { stampMs, clampStampMs, nowMs } from './clock.js?v=393';

export const MEASURE_FIELDS = ['weight', 'waist', 'bodyFat', 'neck'];
export const MEASURE_MIN_MS = Date.UTC(2020, 0, 1);

const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

/** HH:MM (Asia/Bangkok) — h23 so midnight is 00:xx. */
const MEAL_AT_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Bangkok YYYY-MM-DD. */
const BKK_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function bangkokDateKeyFromStamp(stamp) {
  const ms = stampMs(stamp);
  if (!ms) return '';
  try {
    return BKK_DAY.format(new Date(ms));
  } catch {
    return '';
  }
}

/** Accept a measured-time ISO, else ''. */
export function validMt(raw, now = nowMs()) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const ms = stampMs(s);
  if (!Number.isFinite(ms) || ms <= 0) return '';
  if (ms < MEASURE_MIN_MS) return '';
  if (ms > now + FUTURE_TOLERANCE_MS) return '';
  return s.slice(0, 40);
}

/**
 * Prefer a valid *Mt; otherwise the *At edit stamp (may be sentinel / legacy).
 */
export function measureStampOf(day, f) {
  const mt = validMt(day?.[`${f}Mt`]);
  if (mt) return mt;
  return String(day?.[`${f}At`] || '').trim();
}

/**
 * @returns {{ kind: 'none'|'same'|'carried', hm: string, dateKey: string, ms: number }}
 */
export function bodyMeasureInfo(day, f) {
  const empty = { kind: 'none', hm: '', dateKey: '', ms: 0 };
  if (!day || day[f] == null || day[f] === '') return empty;
  const stamp = measureStampOf(day, f);
  if (!stamp) return empty;
  const rawMs = stampMs(stamp);
  if (!Number.isFinite(rawMs) || rawMs <= 0) return empty;

  // Sentinel / pre-2020 → carried with no clock.
  if (rawMs < MEASURE_MIN_MS) {
    return { kind: 'carried', hm: '', dateKey: '', ms: rawMs };
  }

  const ms = clampStampMs(rawMs);
  const dateKey = bangkokDateKeyFromStamp(new Date(ms).toISOString());
  if (!dateKey) return empty;
  const hm = MEAL_AT_FMT.format(new Date(ms));
  const rowDate = String(day.date || '').slice(0, 10);

  if (dateKey === rowDate) {
    return { kind: 'same', hm, dateKey, ms };
  }
  if (rowDate && dateKey < rowDate) {
    return { kind: 'carried', hm, dateKey, ms };
  }
  // Stamp after the row date → entry/back-fill time, not measurement time.
  return empty;
}

/**
 * @param {{ kind: string, hm: string, dateKey: string }} info
 * @param {{ compact?: boolean }} [opts]
 */
export function formatMeasureAt(info, opts = {}) {
  if (!info || info.kind === 'none') return '';
  if (info.kind === 'same') return info.hm || '';
  if (info.kind === 'carried') {
    if (opts.compact) return 'ยกมา';
    if (!info.hm || !info.dateKey) return 'ยกมา';
    const d = Number(info.dateKey.slice(8, 10));
    const m = Number(info.dateKey.slice(5, 7));
    if (!Number.isFinite(d) || !Number.isFinite(m)) return 'ยกมา';
    return `ยกมา · ${d}/${m} ${info.hm}`;
  }
  return '';
}

/**
 * Build ISO measured time as +07:00 from a row date + HH:MM.
 * @param {string} dateKey YYYY-MM-DD
 * @param {string} hm HH:MM
 */
export function measureTimeToIso(dateKey, hm) {
  const d = String(dateKey || '').slice(0, 10);
  const t = String(hm || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return '';
  if (!/^\d{2}:\d{2}$/.test(t)) return '';
  const iso = `${d}T${t}:00+07:00`;
  const ms = stampMs(iso);
  if (!ms) return '';
  return new Date(ms).toISOString();
}

/** Carry stamp for a source day field: valid *Mt, else same-day *At, else sentinel. */
export function carryStampForField(day, f, sentinel = '1970-01-01T00:00:00.001Z') {
  if (!day || day[f] == null || day[f] === '') return '';
  const mt = validMt(day[`${f}Mt`]);
  if (mt) return mt;
  const at = String(day[`${f}At`] || '').trim();
  if (at) {
    const ms = stampMs(at);
    if (ms >= MEASURE_MIN_MS) {
      const atDay = bangkokDateKeyFromStamp(at);
      if (atDay && atDay === String(day.date || '').slice(0, 10)) return at;
    }
  }
  return sentinel;
}

export const MEASURE_FIELD_LABELS = {
  weight: 'น้ำหนัก',
  waist: 'รอบสะดือ',
  bodyFat: 'ไขมัน',
  neck: 'รอบคอ',
};
