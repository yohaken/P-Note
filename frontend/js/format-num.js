/**
 * Display-only compact number formatting (Build 374).
 *
 * Never feed output into <input>/<textarea> values, data-* attributes, or
 * anything parsed back — compact strings like `1.2k` are invalid there.
 * Prefer putting the full number in `title` when the visible text is compact.
 */

/** ASCII hyphen-minus for negative compact/full forms (consistent across UI). */
const MINUS = '-';

function isFiniteNumber(n) {
  return typeof n === 'number' && Number.isFinite(n);
}

/**
 * Round to at most `digits` decimal places without float residue.
 * @param {number} n
 * @param {number} digits
 * @returns {number|null}
 */
export function roundDisplay(n, digits = 1) {
  if (!isFiniteNumber(n)) return null;
  const d = Math.max(0, Math.min(8, Math.floor(digits)));
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

/**
 * Full readable form: optional Thai grouping, max `digits` decimals.
 * No trailing float junk (e.g. 91.100000 → 91.1).
 *
 * @param {number} n
 * @param {{ digits?: number, group?: boolean, signed?: boolean }} [opts]
 * @returns {string}
 */
export function formatFullNumber(n, { digits = 1, group = false, signed = false } = {}) {
  if (!isFiniteNumber(n)) return '';
  const d = Math.max(0, Math.min(8, Math.floor(digits)));
  const rounded = roundDisplay(n, d);
  if (rounded == null) return '';
  const neg = rounded < 0;
  const abs = Math.abs(rounded);
  let body;
  if (group && abs >= 1000) {
    body = abs.toLocaleString('th-TH', {
      maximumFractionDigits: d,
      minimumFractionDigits: 0,
    });
  } else if (Number.isInteger(abs) || d === 0) {
    body = String(Math.round(abs));
  } else {
    // Trim trailing zeros after toFixed so 91.10 → 91.1, 2.00 → 2
    body = abs.toFixed(d).replace(/\.?0+$/, '');
  }
  const sign = neg ? MINUS : (signed && rounded > 0 ? '+' : '');
  return `${sign}${body}`;
}

/**
 * Compact display for tight / overflow-prone slots.
 * Rules (plan):
 *   1200 → 1.2k, 2000 → 2k, 11280 → 11.3k, 53006 → 53k, −11280 → −11.3k
 * At most 1 decimal in compact `k` form. ASCII letter k. No grouping separators.
 *
 * Comfortable slots should call with `{ tight: false }` (or use formatFullNumber).
 *
 * @param {number} n
 * @param {{
 *   digits?: number,
 *   tight?: boolean,
 *   unit?: string,
 *   group?: boolean,
 *   signed?: boolean,
 *   threshold?: number,
 * }} [opts]
 * @returns {string}
 */
export function formatCompactNumber(n, {
  digits = 1,
  tight = true,
  unit = '',
  group = false,
  signed = false,
  threshold = 1000,
} = {}) {
  if (!isFiniteNumber(n)) return '';
  const useCompact = tight && Math.abs(n) >= threshold;
  let text;
  if (useCompact) {
    const neg = n < 0;
    const abs = Math.abs(n);
    const k = abs / 1000;
    // At most 1 decimal; drop .0 → 2k not 2.0k
    let kBody;
    if (Math.abs(k - Math.round(k)) < 1e-9) {
      kBody = String(Math.round(k));
    } else {
      kBody = (Math.round(k * 10) / 10).toFixed(1).replace(/\.0$/, '');
    }
    text = `${neg ? MINUS : (signed && n > 0 ? '+' : '')}${kBody}k`;
  } else {
    text = formatFullNumber(n, { digits, group: group && !tight, signed });
  }
  if (!unit) return text;
  return `${text}${unit}`;
}

/**
 * Signed compact helper for balance / Δ cells.
 * @param {number} n
 * @param {{ digits?: number, tight?: boolean }} [opts]
 */
export function formatCompactSigned(n, { digits = 0, tight = true } = {}) {
  if (!isFiniteNumber(n)) return '';
  return formatCompactNumber(n, { digits, tight, signed: true });
}

/**
 * Full (non-compact) string for title / detail affordances.
 * @param {number} n
 * @param {{ digits?: number, signed?: boolean, unit?: string }} [opts]
 */
export function formatTitleNumber(n, { digits = 1, signed = false, unit = '' } = {}) {
  const t = formatFullNumber(n, { digits, group: true, signed });
  if (!t) return '';
  return unit ? `${t}${unit}` : t;
}
