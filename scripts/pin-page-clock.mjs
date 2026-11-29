/**
 * Pin page wall-clock for Playwright hormone/lab trials.
 *
 * Do NOT use Playwright `page.clock` here: ClockDate pins Date.now() but leaves
 * `new Date()` on the real wall clock, and it overwrites any init-script Date
 * wrap after load. bangkokDateKey / Intl use `new Date()`, so we wrap the
 * constructor in an init script (and optionally re-apply after goto).
 *
 * Node process Date.now (wait loops) is intentionally left alone.
 */

export const PINNED_ISO = '2026-11-29T05:00:00.000Z';
export const DATE_KEY = '2026-11-29';

/**
 * Body for context.addInitScript / page.evaluate — pass `{ pinnedIso }`.
 * Always wraps `new Date()` to read the pinned now.
 */
export function pinDateInit(defaults) {
  const PIN = Date.parse(defaults.pinnedIso);
  if (!Number.isFinite(PIN)) return;
  const NativeDate = Date;
  const underlyingNow = NativeDate.now.bind(NativeDate);
  const origin = underlyingNow();
  const alreadyPinned = Math.abs(origin - PIN) < 12 * 3600 * 1000;
  const base = alreadyPinned ? origin : PIN;
  const pinnedNow = () => base + (underlyingNow() - origin);

  function PinnedDate(...args) {
    if (args.length === 0) return new NativeDate(pinnedNow());
    return new NativeDate(...args);
  }
  PinnedDate.prototype = NativeDate.prototype;
  PinnedDate.now = pinnedNow;
  PinnedDate.parse = NativeDate.parse.bind(NativeDate);
  PinnedDate.UTC = NativeDate.UTC.bind(NativeDate);
  try {
    Object.defineProperty(PinnedDate, 'length', { value: NativeDate.length });
  } catch { /* */ }
  globalThis.Date = PinnedDate;
}

/**
 * Kept for call-site compatibility. Intentionally does NOT call page.clock —
 * see file header. Init-script pinDateInit is the real pin.
 */
export async function installPageClock(_page, _pinnedIso = PINNED_ISO) {
  return false;
}

/** Optional re-apply after goto (safe if init script already pinned). */
export async function repinPageDate(page, pinnedIso = PINNED_ISO) {
  await page.evaluate(pinDateInit, { pinnedIso });
}
