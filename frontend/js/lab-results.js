/**
 * Lab results table / compare / suggestions — pure, Node-importable.
 * Build 371. No DOM. Never suggests dose changes.
 */

import {
  LAB_CAT_LABELS,
  LAB_CATS,
  LAB_MARKERS_MAX,
  listLiveEntriesForType,
  markerCat,
} from './logbook.js?v=388';
import {
  formatThaiDate,
  labColumnContext,
  nextLabDue,
} from './hormone-schedule.js?v=388';
import { bodyMeasureInfo } from './measure-time.js?v=388';
import { formatCompactNumber, formatFullNumber } from './format-num.js?v=388';

export const LAB_DISCLAIMER = 'ข้อมูลส่วนตัว ไม่ใช่คำแนะนำทางการแพทย์ ปรึกษาแพทย์';

/** Lab values keep their entered precision (0.45 ≠ 0.5); only ≥10k compacts. */
const LAB_COMPACT_AT = 10000;

/** Display-only lab cell number (no float residue; compact when very large). */
function formatLabDisplay(raw) {
  if (raw == null || raw === '') return '';
  const n = Number(raw);
  if (!Number.isFinite(n)) return String(raw);
  if (Math.abs(n) >= LAB_COMPACT_AT) return formatCompactNumber(n, { digits: 1, tight: true });
  if (typeof raw === 'string') return raw.trim();
  return formatFullNumber(n, { digits: 6 });
}

export const LAB_BANNED_PHRASES = [
  'ลดยา', 'เพิ่มยา', 'ปรับโดส', 'หยุดยา', 'เปลี่ยนโดส',
  'วินิจฉัย', 'ปกติ', 'ผิดปกติ',
];

/** @returns {{ num: number|null, qual: ''|'<'|'>', raw: string }} */
export function parseLabValue(raw) {
  if (raw == null || raw === '') return { num: null, qual: '', raw: '' };
  const s = String(raw).trim();
  if (!s) return { num: null, qual: '', raw: '' };
  let qual = '';
  let rest = s;
  if (s[0] === '<' || s[0] === '>') {
    qual = s[0];
    rest = s.slice(1).trim();
  }
  const n = Number(String(rest).replace(/,/g, ''));
  if (Number.isFinite(n)) return { num: n, qual, raw: s };
  return { num: null, qual: '', raw: s };
}

/** '' | 'lo' | 'hi' — no color when no range, no numeric, or qualifier. */
export function rangeStatus(value, marker) {
  const parsed = typeof value === 'object' && value && 'num' in value
    ? value
    : parseLabValue(value);
  if (!parsed || parsed.num == null || parsed.qual) return '';
  if (!marker || typeof marker !== 'object') return '';
  const lo = marker.lo == null || marker.lo === '' ? null : Number(marker.lo);
  const hi = marker.hi == null || marker.hi === '' ? null : Number(marker.hi);
  const hasLo = Number.isFinite(lo);
  const hasHi = Number.isFinite(hi);
  if (!hasLo && !hasHi) return '';
  if (hasHi && parsed.num > hi) return 'hi';
  if (hasLo && parsed.num < lo) return 'lo';
  return '';
}

function decimalPlaces(n) {
  if (!Number.isFinite(n)) return 0;
  const s = String(n);
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
}

function roundTo(n, places) {
  const f = 10 ** Math.max(0, places);
  return Math.round(n * f) / f;
}

/**
 * Compare series[idx] to the most recent older non-blank numeric value.
 * series items: { d, raw } or { d, value } or plain raw at index with dates parallel.
 * @returns {{ prev: number|null, prevDate: string, delta: number|null, pct: number|null, dir: 'up'|'down'|'eq'|'' }}
 */
export function compareToPrevious(series, idx) {
  const empty = { prev: null, prevDate: '', delta: null, pct: null, dir: '' };
  if (!Array.isArray(series) || idx < 0 || idx >= series.length) return empty;
  const curItem = series[idx];
  const curRaw = curItem && typeof curItem === 'object'
    ? (curItem.raw != null ? curItem.raw : curItem.value)
    : curItem;
  const cur = parseLabValue(curRaw);
  if (cur.num == null || cur.qual) return empty;

  for (let i = idx - 1; i >= 0; i -= 1) {
    const prevItem = series[i];
    const prevRaw = prevItem && typeof prevItem === 'object'
      ? (prevItem.raw != null ? prevItem.raw : prevItem.value)
      : prevItem;
    const prev = parseLabValue(prevRaw);
    if (prev.num == null || prev.qual) continue;
    const places = Math.max(decimalPlaces(cur.num), decimalPlaces(prev.num));
    const delta = roundTo(cur.num - prev.num, places);
    const curR = roundTo(cur.num, places);
    const prevR = roundTo(prev.num, places);
    let dir = '';
    if (curR > prevR) dir = 'up';
    else if (curR < prevR) dir = 'down';
    else dir = 'eq';
    const pct = prev.num === 0
      ? null
      : roundTo(((cur.num - prev.num) / Math.abs(prev.num)) * 100, 1);
    return {
      prev: prev.num,
      prevDate: String(prevItem?.d || prevItem?.date || ''),
      delta,
      pct,
      dir,
    };
  }
  return empty;
}

function visibleMarkers(labType) {
  return (labType?.lab?.markers || []).filter((m) => m && m.off !== 1);
}

function labEntriesNewestFirst(lb, typeId, maxCols) {
  return listLiveEntriesForType(lb, typeId)
    .filter((e) => e && !e.del && (!e.kind || e.kind === 'lab'))
    .sort((a, b) => {
      const dd = String(b.d || '').localeCompare(String(a.d || ''));
      if (dd) return dd;
      return (Number(b.at) || 0) - (Number(a.at) || 0);
    })
    .slice(0, Math.max(1, maxCols || 24));
}

function calorieWeightForDate(calorieDays, dateKey) {
  if (!Array.isArray(calorieDays) || !dateKey) return null;
  const day = calorieDays.find((d) => d && String(d.date || d.d || '') === dateKey);
  if (!day) return null;
  const w = Number(day.weight);
  if (!(day.weight != null && day.weight !== '' && Number.isFinite(w))) return null;
  return { w, info: bodyMeasureInfo(day, 'weight') };
}

function formatDelta(delta, dir) {
  if (dir === '') return '';
  if (dir === 'eq') return '＝';
  const arrow = dir === 'up' ? '▲' : '▼';
  if (delta == null || !Number.isFinite(delta)) return arrow;
  const abs = Math.abs(delta);
  return `${arrow} ${abs >= LAB_COMPACT_AT
    ? formatCompactNumber(abs, { digits: 1, tight: true })
    : formatFullNumber(abs, { digits: 6 })}`;
}

/**
 * Build the results table model (newest column first).
 * Cells never invent ranges; color only via rangeStatus when lo/hi set.
 */
export function buildLabTable(labType, lb, {
  calorieDays = [],
  todayKey = '',
  maxCols = 24,
  deltaMode = 'abs',
} = {}) {
  const entries = labEntriesNewestFirst(lb, labType?.id, maxCols);
  // Chronological oldest→newest for compare indices
  const chrono = [...entries].reverse();
  const cols = entries.map((e) => ({
    entryId: e.id,
    d: e.d,
    tm: e.tm || '',
    ctx: labColumnContext(labType, lb, e.d),
    note: e.v?.note || '',
  }));

  const markers = visibleMarkers(labType);
  const byCat = new Map(LAB_CATS.map((c) => [c, []]));
  for (const m of markers) {
    const cat = markerCat(m);
    if (!byCat.has(cat)) byCat.set(cat, []);
    byCat.get(cat).push(m);
  }

  const groups = [];
  for (const cat of LAB_CATS) {
    const rows = byCat.get(cat) || [];
    if (!rows.length) continue;
    groups.push({
      cat,
      label: LAB_CAT_LABELS[cat] || cat,
      rows: rows.map((marker) => {
        const series = chrono.map((e) => ({
          d: e.d,
          raw: e.v?.[marker.k],
        }));
        const cells = entries.map((e) => {
          const chronoIdx = chrono.findIndex((x) => x.id === e.id);
          const raw = e.v?.[marker.k];
          const blank = raw == null || raw === '';
          const parsed = parseLabValue(raw);
          const cmp = blank ? { prev: null, prevDate: '', delta: null, pct: null, dir: '' }
            : compareToPrevious(series, chronoIdx);
          const status = blank ? '' : rangeStatus(parsed, marker);
          let calFallback = null;
          let calFallbackAt = '';
          if (blank && marker.k === 'wt') {
            const cw = calorieWeightForDate(calorieDays, e.d);
            if (cw) {
              calFallback = cw.w;
              if (cw.info?.kind === 'same' && cw.info.hm) calFallbackAt = cw.info.hm;
              else if (cw.info?.kind === 'carried') calFallbackAt = 'ยกมา';
            }
          }
          const sub = deltaMode === 'pct'
            ? (cmp.pct != null && cmp.dir ? `${cmp.dir === 'up' ? '▲' : cmp.dir === 'down' ? '▼' : '＝'} ${cmp.pct}%` : (cmp.dir === 'eq' ? '＝' : ''))
            : formatDelta(cmp.delta, cmp.dir);
          return {
            entryId: e.id,
            d: e.d,
            raw: blank ? null : raw,
            display: blank
              ? (calFallback != null ? formatLabDisplay(calFallback) : '·')
              : formatLabDisplay(raw),
            blank,
            calFallback: calFallback != null,
            calFallbackAt,
            parsed,
            status,
            cmp,
            sub,
            aria: status === 'hi' ? 'สูงกว่าช่วงที่ตั้ง' : status === 'lo' ? 'ต่ำกว่าช่วงที่ตั้ง' : '',
          };
        });
        return { marker, cells };
      }),
    });
  }

  // Orphan keys in entries not on the type (and not note)
  const known = new Set((labType?.lab?.markers || []).map((m) => m.k));
  known.add('note');
  const orphanKeys = new Set();
  for (const e of entries) {
    for (const k of Object.keys(e.v || {})) {
      if (!known.has(k)) orphanKeys.add(k);
    }
  }
  const orphanRows = [...orphanKeys].sort().map((k) => {
    const series = chrono.map((e) => ({ d: e.d, raw: e.v?.[k] }));
    const fakeMarker = { k, label: k, unit: '', lo: null, hi: null };
    const cells = entries.map((e) => {
      const chronoIdx = chrono.findIndex((x) => x.id === e.id);
      const raw = e.v?.[k];
      const blank = raw == null || raw === '';
      const parsed = parseLabValue(raw);
      const cmp = blank ? { prev: null, prevDate: '', delta: null, pct: null, dir: '' }
        : compareToPrevious(series, chronoIdx);
      return {
        entryId: e.id,
        d: e.d,
        raw: blank ? null : raw,
        display: blank ? '·' : String(raw),
        blank,
        calFallback: false,
        parsed,
        status: '',
        cmp,
        sub: formatDelta(cmp.delta, cmp.dir),
        aria: '',
      };
    });
    return { marker: fakeMarker, cells, orphan: true };
  });

  return {
    cols,
    groups,
    orphanRows,
    markerCount: markers.length,
    maxMarkers: LAB_MARKERS_MAX,
    todayKey,
  };
}

function latestEntry(lb, typeId) {
  const list = listLiveEntriesForType(lb, typeId)
    .filter((e) => e && !e.del && (!e.kind || e.kind === 'lab'));
  return list[0] || null;
}

/**
 * Rule-based tips for the summary card. Never medical advice / dose changes.
 * @returns {Array<{ code: string, text: string }>}
 */
export function labSuggestions(table, nextDue, {
  labType = null,
  lb = null,
  max = 4,
} = {}) {
  const out = [];
  const push = (code, text) => {
    if (out.length >= max) return;
    if (out.some((x) => x.code === code)) return;
    out.push({ code, text });
  };

  const markers = visibleMarkers(labType);
  const hasResults = (table?.cols || []).length > 0;
  // Number(null)===0 — never coerce; only real finite lo/hi count as a range.
  const hasRanges = markers.some((m) => Number.isFinite(m.lo) || Number.isFinite(m.hi));
  const troughWord = labType?.lab?.trough === 'morningOf' ? 'เช้าวันฉีด' : 'วันก่อนฉีด';

  if (nextDue?.date) {
    const dLabel = formatThaiDate(nextDue.date, { withWeekday: true });
    if (nextDue.overdue) {
      if (nextDue.mode === 'interval') {
        // No linked med — never say "วันก่อนฉีด".
        push('when', `ครบรอบแล้ว · นัดตรวจได้ (~${dLabel})`);
      } else if (nextDue.mode === 'interval+trough') {
        push('when', `ครบรอบแล้ว · นัดตรวจได้${troughWord}ครั้งถัดไป (${dLabel})`);
      } else {
        push('when', `เลยกำหนดตรวจ · ${troughWord} (${dLabel})`);
      }
    } else if (nextDue.mode === 'interval+trough') {
      const weeks = labType?.sched?.every ? Math.round(labType.sched.every / 7) : null;
      const weekBit = weeks
        ? `ครบ ${weeks} สัปดาห์ แล้วตรวจ${troughWord}`
        : `ครบรอบ แล้วตรวจ${troughWord}`;
      push('when', `ครั้งหน้า: ${dLabel} · ${weekBit}`);
    } else if (nextDue.mode === 'interval') {
      const weeks = labType?.sched?.every ? Math.round(labType.sched.every / 7) : null;
      push('when', weeks
        ? `ครั้งหน้า: ~${dLabel} · ครบ ${weeks} สัปดาห์จากครั้งก่อน`
        : `ครั้งหน้า: ~${dLabel}`);
    } else {
      push('when', `ครั้งหน้า: ${dLabel} · ${troughWord} (trough)`);
    }
  }

  if (hasResults && table?.cols?.[0]) {
    const latestCol = table.cols[0];
    const oor = [];
    for (const g of table.groups || []) {
      for (const row of g.rows || []) {
        const cell = row.cells?.[0];
        if (!cell || cell.blank || !cell.status) continue;
        const m = row.marker;
        const bound = cell.status === 'hi' ? m.hi : m.lo;
        const word = cell.status === 'hi' ? 'สูงกว่า' : 'ต่ำกว่า';
        oor.push(`${m.label || m.k} ${cell.display} (${word} ${bound})`);
      }
    }
    if (oor.length) {
      push('oor', `ครั้งล่าสุดนอกช่วงที่คุณตั้งไว้: ${oor.slice(0, 3).join(' · ')} · ลองตรวจซ้ำรอบหน้า และคุยกับแพทย์`);
    }

    const missing = [];
    for (const g of table.groups || []) {
      for (const row of g.rows || []) {
        const cell = row.cells?.[0];
        if (!cell || !cell.blank) continue;
        const hadBefore = row.cells.slice(1).some((c) => c && !c.blank);
        if (hadBefore) missing.push(row.marker.label || row.marker.k);
      }
    }
    if (missing.length) {
      push('missing', `ครั้งล่าสุดไม่ได้ตรวจ: ${missing.slice(0, 4).join(', ')} · ถ้าต้องการติดตาม ใส่ไว้ในรอบหน้า`);
    }

    if (table.cols.length >= 2) {
      const a = table.cols[0]?.ctx?.daysSinceDose;
      const b = table.cols[1]?.ctx?.daysSinceDose;
      if (a != null && b != null && Math.abs(a - b) >= 2) {
        push('timing', `ครั้งนี้ตรวจหลังฉีด ${a} วัน ครั้งก่อน ${b} วัน · ตรวจช่วงเดียวกันของรอบยา จะเทียบกันได้ตรงขึ้น`);
      }
    }

    for (const g of table.groups || []) {
      for (const row of g.rows || []) {
        const cell = row.cells?.[0];
        if (!cell || cell.blank || cell.cmp?.pct == null) continue;
        if (Math.abs(cell.cmp.pct) >= 25) {
          const sign = cell.cmp.pct > 0 ? '+' : '';
          push('swing', `${row.marker.label || row.marker.k} เปลี่ยน ${sign}${cell.cmp.pct}% จากครั้งก่อน · แตะชื่อค่าเพื่อดูแนวโน้ม`);
          break;
        }
      }
      if (out.some((x) => x.code === 'swing')) break;
    }
  }

  if (!hasRanges) {
    push('setup-range', 'ยังไม่ได้ตั้งช่วงค่า · ใส่ได้จากใบผลแล็บ (ไม่บังคับ)');
  }
  if (!hasResults) {
    push('setup-empty', 'ยังไม่มีผลตรวจ · บันทึกผลครั้งแรกได้เลย');
  }

  // Always append disclaimer as last item (card also renders it separately).
  out.push({ code: 'disclaimer', text: LAB_DISCLAIMER });

  // Scrub banned phrases (hard rule).
  return out.filter((item) => {
    if (item.code === 'disclaimer') return true;
    const t = item.text || '';
    return !LAB_BANNED_PHRASES.some((p) => t.includes(p));
  }).slice(0, max + 1);
}

/**
 * Default date for a new lab-result form.
 * Prefill wins; overdue → today (not a weeks-ago last+N); else due date if ≤ today.
 */
export function suggestedLabResultDate(due, todayKey, prefill = '') {
  if (prefill) return prefill;
  if (due?.overdue) return todayKey;
  if (due?.date && due.date <= todayKey) return due.date;
  return todayKey;
}

/** Re-export for convenience. */
export { nextLabDue, labColumnContext, LAB_MARKERS_MAX };
