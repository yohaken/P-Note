/**
 * Vertical drum / reel picker — tap-drag with momentum + snap.
 * Fast flicks get velocity boost so wide ranges stay usable.
 *
 * Only POOL rows exist in the DOM and are relabelled as the wheel turns: one row per value
 * (501 for protein) restyled every frame, on a ~20,000px layer, stutters on iPhone.
 */

const ITEM_H = 40;
/** 5 visible rows + a partly visible row at each edge + one spare. */
const POOL = 8;

/**
 * @param {HTMLElement} root
 * @param {{
 *   min: number,
 *   max: number,
 *   step: number,
 *   value?: number,
 *   unit?: string,
 *   ariaLabel?: string,
 *   flickGain?: number,
 *   items?: { value: number|string, label?: string }[],
 *   onChange?: (value: number|string) => void,
 * }} opts
 */
export function mountDrumPicker(root, opts) {
  const min = Number(opts.min);
  const max = Number(opts.max);
  const step = Number(opts.step) || 1;
  const unit = String(opts.unit || '');
  const flickGain = Number(opts.flickGain) > 0 ? Number(opts.flickGain) : 1.6;
  const onChange = typeof opts.onChange === 'function' ? opts.onChange : null;
  const textItems = Array.isArray(opts.items) && opts.items.some((it) => typeof it.value !== 'number');

  const values = [];
  const labels = [];
  if (Array.isArray(opts.items) && opts.items.length) {
    opts.items.forEach((it) => {
      values.push(it.value);
      labels.push(String(it.label ?? it.value));
    });
  } else {
    for (let v = min; v <= max; v += step) {
      values.push(v);
      labels.push(String(v));
    }
  }
  if (!values.length) {
    values.push(Number.isFinite(min) ? min : 0);
    labels.push(String(values[0]));
  }
  let silent = false;

  let index = nearestIndex(opts.value ?? values[0]);
  let offset = -index * ITEM_H; // list translateY
  let dragging = false;
  let downY = 0;
  let lastY = 0;
  let lastT = 0;
  let velocity = 0; // px/ms
  let raf = 0;
  let moveRaf = 0;
  let pointerId = null;
  const unitHtml = unit ? `<span class="drum-unit">${escapeHtml(unit)}</span>` : '';

  root.classList.add('drum-picker');
  root.classList.toggle('drum-picker--text', textItems);
  root.innerHTML = `
    <div class="drum-window" tabindex="0" role="listbox" aria-label="${escapeAttr(opts.ariaLabel || 'ตัวเลือก')}">
      <div class="drum-fade drum-fade-top" aria-hidden="true"></div>
      <div class="drum-highlight" aria-hidden="true"></div>
      <div class="drum-fade drum-fade-bot" aria-hidden="true"></div>
      <ul class="drum-list">${'<li class="drum-item" role="option"></li>'.repeat(POOL)}</ul>
    </div>
  `;

  const win = root.querySelector('.drum-window');
  const list = root.querySelector('.drum-list');
  /** Pool rows with the value index / opacity / selection they currently show. */
  const rows = [...list.children].map((el) => {
    const text = document.createTextNode('');
    el.append(text);
    if (unitHtml) el.insertAdjacentHTML('beforeend', unitHtml);
    return { el, text, i: NaN, op: '', on: null };
  });

  function nearestIndex(raw) {
    const exact = values.indexOf(raw);
    if (exact >= 0) return exact;
    if (textItems) return 0;
    const n = Number(raw);
    if (!Number.isFinite(n)) return 0;
    let best = 0;
    let bestDist = Infinity;
    values.forEach((v, i) => {
      const d = Math.abs(v - n);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    return best;
  }

  function clampOffset(y) {
    const minO = -(values.length - 1) * ITEM_H;
    return Math.max(minO, Math.min(0, y));
  }

  function indexFromOffset(y) {
    const i = Math.round(-y / ITEM_H);
    return Math.max(0, Math.min(values.length - 1, i));
  }

  function fillRow(row, j) {
    const { el } = row;
    row.i = j;
    if (j < 0 || j >= values.length) {
      row.text.data = '';
      el.classList.add('is-void');
      el.removeAttribute('data-i');
      el.removeAttribute('data-v');
      el.removeAttribute('title');
      el.setAttribute('aria-hidden', 'true');
      return;
    }
    row.text.data = labels[j];
    el.classList.remove('is-void');
    el.dataset.i = String(j);
    el.dataset.v = String(values[j]);
    el.title = labels[j];
    el.removeAttribute('aria-hidden');
  }

  /** Pool row k shows value index base + k; only rows whose label / fade / selection changed are touched. */
  function paint() {
    const base = Math.floor(-offset / ITEM_H) - 3;
    list.style.transform = `translate3d(0, ${base * ITEM_H + offset}px, 0)`;
    const sel = indexFromOffset(offset);
    for (let k = 0; k < POOL; k += 1) {
      const row = rows[k];
      const j = base + k;
      if (row.i !== j) fillRow(row, j);
      const dist = Math.abs(j - sel);
      const op = dist === 0 ? '1' : dist === 1 ? '0.45' : dist === 2 ? '0.22' : '0.1';
      if (row.op !== op) {
        row.op = op;
        row.el.style.opacity = op;
      }
      const on = dist === 0;
      if (row.on !== on) {
        row.on = on;
        row.el.classList.toggle('is-selected', on);
        row.el.setAttribute('aria-selected', on ? 'true' : 'false');
      }
    }
  }

  function paintMove() {
    moveRaf = 0;
    paint();
  }

  function cancelFrames() {
    cancelAnimationFrame(raf);
    cancelAnimationFrame(moveRaf);
    raf = 0;
    moveRaf = 0;
  }

  function emit() {
    const i = indexFromOffset(offset);
    index = i;
    if (onChange && !silent) onChange(values[i]);
  }

  function snapTo(i, animate = true) {
    const target = -i * ITEM_H;
    cancelFrames();
    if (!animate) {
      offset = target;
      index = i;
      paint();
      emit();
      return;
    }
    const start = offset;
    const dist = target - start;
    if (Math.abs(dist) < 0.5) {
      offset = target;
      paint();
      emit();
      return;
    }
    const t0 = performance.now();
    const dur = Math.min(280, 120 + Math.abs(dist) * 0.35);
    const stepAnim = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      const ease = 1 - (1 - t) ** 3;
      offset = start + dist * ease;
      paint();
      if (t < 1) raf = requestAnimationFrame(stepAnim);
      else {
        offset = target;
        index = i;
        paint();
        emit();
      }
    };
    raf = requestAnimationFrame(stepAnim);
  }

  function coast() {
    cancelFrames();
    let v = velocity;
    // Fast flick → amplify so 1–1000 / 1–500 stay reachable quickly.
    if (Math.abs(v) > 0.55) v *= flickGain;
    if (Math.abs(v) > 1.1) v *= 1.25;
    const t0 = performance.now();
    let prev = t0;
    const tick = (now) => {
      const dt = Math.min(32, now - prev);
      prev = now;
      offset = clampOffset(offset + v * dt);
      // friction
      v *= Math.pow(0.965, dt / 16);
      paint();
      if (Math.abs(v) < 0.04 || now - t0 > 1400) {
        snapTo(indexFromOffset(offset), true);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  function onDown(e) {
    if (e.button != null && e.button !== 0) return;
    cancelFrames();
    dragging = true;
    pointerId = e.pointerId;
    downY = e.clientY;
    lastY = e.clientY;
    lastT = performance.now();
    velocity = 0;
    try { win.setPointerCapture(pointerId); } catch { /* ignore */ }
    e.preventDefault();
  }

  function onMove(e) {
    if (!dragging || (pointerId != null && e.pointerId !== pointerId)) return;
    const y = e.clientY;
    const now = performance.now();
    const dy = y - lastY;
    const dt = Math.max(1, now - lastT);
    offset = clampOffset(offset + dy);
    velocity = dy / dt;
    lastY = y;
    lastT = now;
    if (!moveRaf) moveRaf = requestAnimationFrame(paintMove);
    e.preventDefault();
  }

  function onUp(e) {
    if (!dragging || (pointerId != null && e.pointerId !== pointerId)) return;
    dragging = false;
    pointerId = null;
    if (Math.abs(e.clientY - downY) < 6) {
      const item = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.drum-item');
      if (item && list.contains(item) && item.dataset.i != null) {
        snapTo(Number(item.dataset.i), true);
        return;
      }
    }
    coast();
  }

  function onWheel(e) {
    e.preventDefault();
    cancelFrames();
    const dir = e.deltaY > 0 ? 1 : -1;
    const boost = Math.abs(e.deltaY) > 40 ? 3 : 1;
    const next = Math.max(0, Math.min(values.length - 1, indexFromOffset(offset) + dir * boost));
    snapTo(next, true);
  }

  win.addEventListener('pointerdown', onDown);
  win.addEventListener('pointermove', onMove);
  win.addEventListener('pointerup', onUp);
  win.addEventListener('pointercancel', onUp);
  win.addEventListener('wheel', onWheel, { passive: false });

  offset = -index * ITEM_H;
  paint();
  silent = true;
  emit();
  silent = false;

  return {
    getValue() {
      return values[indexFromOffset(offset)];
    },
    setValue(v, { animate = false, quiet = false } = {}) {
      if (quiet) {
        cancelFrames();
        silent = true;
        snapTo(nearestIndex(v), false);
        silent = false;
        return;
      }
      snapTo(nearestIndex(v), animate);
    },
    destroy() {
      cancelFrames();
      win.removeEventListener('pointerdown', onDown);
      win.removeEventListener('pointermove', onMove);
      win.removeEventListener('pointerup', onUp);
      win.removeEventListener('pointercancel', onUp);
      win.removeEventListener('wheel', onWheel);
      root.innerHTML = '';
      root.classList.remove('drum-picker');
    },
  };
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(s) {
  return escapeHtml(s);
}
