/**
 * Shared log-entry date control (Build 397+).
 * Chips: วันนี้ / เมื่อวาน / 2 วันก่อน + native date picker over the 4th cell.
 * State is in-memory only; callers reset to today on each sheet open.
 */
import { toDateKey, parseDateKey, thaiDayName } from './calorie.js?v=397';
import { nowMs } from './clock.js?v=397';

const THAI_MONTHS_SHORT = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
];

/** Shift YYYY-MM-DD by ±N Bangkok calendar days. */
export function shiftEntryDateKey(key, deltaDays) {
  const d = parseDateKey(key);
  if (!d) return null;
  return toDateKey(new Date(Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate() + deltaDays,
    5, 0, 0,
  )));
}

/** Compact Thai weekday + day + month: `อ. 6 ธ.ค.` */
export function formatEntryDateChip(dateKey) {
  const d = parseDateKey(dateKey);
  if (!d) return String(dateKey || '');
  const wd = thaiDayName(dateKey);
  const day = d.getUTCDate();
  const mon = THAI_MONTHS_SHORT[d.getUTCMonth()] || '';
  return `${wd}${wd ? '.' : ''} ${day} ${mon}`.trim();
}

/**
 * Relative label vs today: วันนี้ / เมื่อวาน / 2 วันก่อน / else chip format.
 * @param {string} dateKey
 * @param {string} [todayKey]
 */
export function entryDateRelativeLabel(dateKey, todayKey = toDateKey()) {
  const key = String(dateKey || '').slice(0, 10);
  const today = String(todayKey || toDateKey()).slice(0, 10);
  if (key === today) return 'วันนี้';
  if (key === shiftEntryDateKey(today, -1)) return 'เมื่อวาน';
  if (key === shiftEntryDateKey(today, -2)) return '2 วันก่อน';
  return formatEntryDateChip(key);
}

/**
 * Mount the 4-cell date control into `host`.
 * @param {HTMLElement} host
 * @param {{
 *   value?: string,
 *   max?: string,
 *   min?: string,
 *   onChange?: (key: string, meta: { source: string }) => void,
 *   readOnly?: boolean,
 *   onInvalid?: (msg: string) => void,
 * }} [opts]
 * @returns {{ get: () => string, set: (key: string, opts?: { silent?: boolean }) => void, destroy: () => void, refreshMax: () => void, setReadOnly: (on: boolean) => void, setDisabled: (on: boolean) => void }}
 */
export function mountEntryDate(host, opts = {}) {
  if (!host) {
    return {
      get: () => toDateKey(),
      set: () => {},
      destroy: () => {},
      refreshMax: () => {},
      setReadOnly: () => {},
      setDisabled: () => {},
    };
  }

  const min = String(opts.min || '2020-01-01').slice(0, 10);
  let max = String(opts.max || toDateKey()).slice(0, 10);
  let value = clampKey(opts.value || toDateKey(), min, max);
  let readOnly = Boolean(opts.readOnly);
  let disabled = false;
  const onChange = typeof opts.onChange === 'function' ? opts.onChange : null;
  const onInvalid = typeof opts.onInvalid === 'function' ? opts.onInvalid : null;

  host.classList.add('entry-date-host');
  host.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'entry-date';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'วันบันทึก');

  const status = document.createElement('p');
  status.className = 'entry-date-status';
  status.hidden = true;

  const grid = document.createElement('div');
  grid.className = 'entry-date-grid';
  grid.setAttribute('role', 'radiogroup');
  grid.setAttribute('aria-label', 'เลือกวัน');

  const chips = [
    { offset: 0, label: 'วันนี้' },
    { offset: -1, label: 'เมื่อวาน' },
    { offset: -2, label: '2 วันก่อน' },
  ].map(({ offset, label }) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'entry-date-chip';
    btn.setAttribute('role', 'radio');
    btn.dataset.offset = String(offset);
    btn.textContent = label;
    btn.addEventListener('click', () => {
      if (readOnly || disabled) return;
      refreshMax();
      const today = toDateKey();
      const key = offset === 0 ? today : shiftEntryDateKey(today, offset);
      applyValue(key, 'chip');
    });
    grid.appendChild(btn);
    return btn;
  });

  const pickCell = document.createElement('div');
  pickCell.className = 'entry-date-pick';
  const pickLabel = document.createElement('span');
  pickLabel.className = 'entry-date-pick-label';
  pickLabel.textContent = '📅 เลือกวัน';
  const dateInput = document.createElement('input');
  dateInput.type = 'date';
  dateInput.className = 'entry-date-input';
  dateInput.setAttribute('aria-label', 'เลือกวัน');
  dateInput.min = min;
  dateInput.max = max;
  dateInput.addEventListener('change', () => {
    if (readOnly || disabled) return;
    refreshMax();
    const raw = String(dateInput.value || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return;
    if (raw > max || raw < min) {
      dateInput.value = value;
      if (onInvalid) onInvalid('เลือกได้ถึงวันนี้เท่านั้น');
      applyValue(toDateKey(), 'clamp');
      return;
    }
    applyValue(raw, 'picker');
  });
  // Recompute max when the user opens the picker (midnight rollover).
  dateInput.addEventListener('focus', () => { refreshMax(); });
  dateInput.addEventListener('click', () => { refreshMax(); });
  pickCell.appendChild(pickLabel);
  pickCell.appendChild(dateInput);
  grid.appendChild(pickCell);

  root.appendChild(status);
  root.appendChild(grid);
  host.appendChild(root);

  function refreshMax() {
    max = toDateKey(new Date(nowMs()));
    dateInput.max = max;
    if (value > max) {
      applyValue(max, 'clamp');
      if (onInvalid) onInvalid('เลือกได้ถึงวันนี้เท่านั้น');
    }
  }

  function clampKey(key, lo, hi) {
    const k = String(key || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return hi;
    if (k > hi) return hi;
    if (k < lo) return lo;
    return k;
  }

  function paint() {
    const today = toDateKey();
    const y1 = shiftEntryDateKey(today, -1);
    const y2 = shiftEntryDateKey(today, -2);
    chips[0].setAttribute('aria-checked', value === today ? 'true' : 'false');
    chips[0].classList.toggle('is-active', value === today);
    chips[1].setAttribute('aria-checked', value === y1 ? 'true' : 'false');
    chips[1].classList.toggle('is-active', value === y1);
    chips[2].setAttribute('aria-checked', value === y2 ? 'true' : 'false');
    chips[2].classList.toggle('is-active', value === y2);

    const isPreset = value === today || value === y1 || value === y2;
    pickCell.classList.toggle('is-active', !isPreset && Boolean(value));
    pickLabel.textContent = isPreset ? '📅 เลือกวัน' : formatEntryDateChip(value);
    dateInput.value = value;
    dateInput.max = max;
    dateInput.min = min;
    dateInput.disabled = readOnly || disabled;
    chips.forEach((c) => { c.disabled = readOnly || disabled; });
    root.classList.toggle('is-readonly', readOnly);
    root.classList.toggle('is-disabled', disabled);
    root.classList.toggle('is-past', value !== today);

    if (value !== today) {
      const rel = entryDateRelativeLabel(value, today);
      status.hidden = false;
      status.textContent = `บันทึกลง: ${rel} · ${formatEntryDateChip(value)}`;
    } else {
      status.hidden = true;
      status.textContent = '';
    }
  }

  function applyValue(next, source) {
    refreshMax();
    const clamped = clampKey(next, min, max);
    if (clamped !== String(next || '').slice(0, 10) && source !== 'clamp' && onInvalid) {
      onInvalid('เลือกได้ถึงวันนี้เท่านั้น');
    }
    const prev = value;
    value = clamped;
    paint();
    if (prev !== value && onChange) onChange(value, { source });
  }

  paint();

  return {
    get: () => value,
    set(key, setOpts = {}) {
      const next = clampKey(key || toDateKey(), min, max);
      const prev = value;
      value = next;
      paint();
      if (!setOpts.silent && prev !== value && onChange) {
        onChange(value, { source: 'set' });
      }
    },
    destroy() {
      host.innerHTML = '';
      host.classList.remove('entry-date-host');
    },
    refreshMax,
    setReadOnly(on) {
      readOnly = Boolean(on);
      paint();
    },
    setDisabled(on) {
      disabled = Boolean(on);
      paint();
    },
  };
}
