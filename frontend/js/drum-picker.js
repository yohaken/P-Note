/**
 * Vertical drum / reel picker — flat band, drag with momentum, snap, tap-to-select.
 *
 * Rendering: one moving `.drum-list` container (translate3d only) with 7 static
 * rows. When the centred index changes, all 7 rows are relabelled; fractional
 * scroll is applied as a single list transform. No per-row transform, opacity,
 * or scale (avoids iOS text-layer re-rasterize while spinning).
 *
 * iOS Safari notes (why input is built this way):
 * - Touch input uses non-passive touchstart/touchmove with preventDefault on the wheel only, so
 *   UIKit never claims the gesture for the sheet scroller. Pointer events are only used for
 *   mouse / pen (or touch where touch events do not exist); a pointer stream on iOS can be
 *   cancelled mid-drag.
 * - Cancelled gestures settle on the nearest row; they never launch a fling.
 * - Release velocity comes from a ~100ms window of event timestamps: events that arrive together
 *   after a busy frame, or a still finger before lift, must not fling the wheel.
 * - A fling is one eased move straight to the row it will land on (no coast-then-snap hitch).
 * - Interaction gate holds while dragging / animating so Firestore apply + calorie re-renders
 *   wait until the wheel settles.
 */

import {
  holdInteraction,
  releaseInteraction,
  wheelMounted,
} from './interaction-gate.js?v=393';

const ITEM_H = 40;
const ROWS = 7;
const HALF = 3;
/** Finger still this long before lift → no fling. */
const STILL_MS = 80;
const VELOCITY_WINDOW_MS = 100;
/** Fastest believable finger speed (px/ms) before flick gain. */
const MAX_PX_PER_MS = 5;
/** Fling reach: distance ≈ velocity × FLING_TAU (same reach as the old 0.965/16ms friction). */
const FLING_TAU = 450;
const TAP_SLOP = 6;
/** Refresh the interaction hold at most this often during a long drag (watchdog is 5s). */
const HOLD_REFRESH_MS = 1000;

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
  const last = values.length - 1;
  const useTouch = typeof window !== 'undefined' && 'ontouchstart' in window;

  /** Fractional index at the centre line. */
  let pos = nearestIndex(opts.value ?? values[0]);
  let committed = Math.round(pos);
  let frame = 0;
  let anim = null; // { from, to, t0, dur }
  /** Active drag: touch identifier or pointer id, start pos / y, samples [t, y]. */
  let drag = null;
  let lastBase = NaN;
  let lastListTf = '';
  let holdRefreshAt = 0;
  let destroyed = false;
  const token = {};

  const unitHtml = unit ? `<span class="drum-unit">${escapeHtml(unit)}</span>` : '';
  root.classList.add('drum-picker');
  root.classList.toggle('drum-picker--text', textItems);
  root.innerHTML = `
    <div class="drum-window" tabindex="0" role="listbox" aria-label="${escapeHtml(opts.ariaLabel || 'ตัวเลือก')}">
      <div class="drum-highlight" aria-hidden="true"></div>
      <div class="drum-clip"><ul class="drum-list">${'<li class="drum-item" role="option"></li>'.repeat(ROWS)}</ul></div>
    </div>
  `;
  const win = root.querySelector('.drum-window');
  const list = root.querySelector('.drum-list');
  const rows = [...list.children].map((el, k) => {
    const text = document.createTextNode('');
    el.append(text);
    if (unitHtml) el.insertAdjacentHTML('beforeend', unitHtml);
    // Middle row permanently selected; set once at mount, never toggled.
    if (k === HALF) {
      el.classList.add('is-selected');
      el.setAttribute('aria-selected', 'true');
    } else {
      el.setAttribute('aria-selected', 'false');
    }
    return { el, text };
  });

  wheelMounted(+1);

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

  const clampIndex = (i) => Math.max(0, Math.min(last, i));

  function relabelAll(base) {
    for (let k = 0; k < ROWS; k += 1) {
      const row = rows[k];
      const j = base + k;
      const { el } = row;
      if (j < 0 || j > last) {
        row.text.data = '';
        el.classList.add('is-void');
        el.removeAttribute('data-i');
        el.removeAttribute('data-v');
        el.setAttribute('aria-hidden', 'true');
      } else {
        row.text.data = labels[j];
        el.classList.remove('is-void');
        el.dataset.i = String(j);
        el.dataset.v = String(values[j]);
        el.removeAttribute('aria-hidden');
      }
    }
    lastBase = base;
  }

  function render() {
    frame = 0;
    const ci = Math.round(pos);
    const base = ci - HALF;
    if (base !== lastBase) relabelAll(base);
    const tf = `translate3d(0, ${(-(pos - ci) * ITEM_H).toFixed(2)}px, 0)`;
    if (tf !== lastListTf) {
      lastListTf = tf;
      list.style.transform = tf;
    }
  }

  function requestRender() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  function stopMotion() {
    if (anim) {
      cancelAnimationFrame(anim.raf);
      anim = null;
    }
  }

  function commit(quiet = false) {
    const i = clampIndex(Math.round(pos));
    if (i === committed) return;
    committed = i;
    if (onChange && !quiet) onChange(values[i]);
  }

  /** Ease-out-cubic from pos to row `to`; `speed` (rows/ms) sets the start speed so a fling has no seam. */
  function animateTo(to, speed = 0) {
    stopMotion();
    holdInteraction(token);
    holdRefreshAt = performance.now();
    const target = clampIndex(to);
    const from = pos;
    const distPx = Math.abs(target - from) * ITEM_H;
    if (distPx < 0.5) {
      pos = target;
      render();
      commit();
      releaseInteraction(token);
      return;
    }
    const dur = speed > 0
      ? Math.max(180, Math.min(1800, (3 * distPx) / (speed * ITEM_H)))
      : Math.min(280, 120 + distPx * 0.35);
    const a = { from, to: target, t0: performance.now(), dur, raf: 0 };
    const tick = (now) => {
      if (anim !== a) return;
      const t = Math.min(1, (now - a.t0) / a.dur);
      pos = a.from + (a.to - a.from) * (1 - (1 - t) ** 3);
      if (t < 1) {
        render();
        a.raf = requestAnimationFrame(tick);
        return;
      }
      anim = null;
      pos = a.to;
      render();
      commit();
      releaseInteraction(token);
    };
    anim = a;
    a.raf = requestAnimationFrame(tick);
  }

  function eventTime(e) {
    const now = performance.now();
    const t = Number(e?.timeStamp);
    return t > 0 && t <= now + 50 && t > now - 10000 ? t : now;
  }

  function beginDrag(id, y, t) {
    const caught = Boolean(anim) && Math.abs(anim.to - pos) > 0.5;
    stopMotion();
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    holdInteraction(token);
    holdRefreshAt = performance.now();
    const r = win.getBoundingClientRect();
    drag = { id, startY: y, startPos: pos, y, moved: false, caught, centreY: r.top + r.height / 2, samples: [[t, y]] };
  }

  function moveDrag(y, t) {
    if (!drag || y === drag.y) return;
    drag.y = y;
    if (Math.abs(y - drag.startY) > TAP_SLOP) drag.moved = true;
    // Samples only when the finger moved, so a still finger ages them out (see releaseVelocity).
    const s = drag.samples;
    s.push([t, y]);
    while (s.length > 2 && t - s[0][0] > VELOCITY_WINDOW_MS) s.shift();
    let p = drag.startPos - (y - drag.startY) / ITEM_H;
    // Rubber band past either end (at most ~0.8 row).
    if (p < 0) p = -Math.min(0.8, -p * 0.35);
    else if (p > last) p = last + Math.min(0.8, (p - last) * 0.35);
    pos = p;
    if (t - holdRefreshAt >= HOLD_REFRESH_MS) {
      holdInteraction(token);
      holdRefreshAt = t;
    }
    requestRender();
  }

  /** Release velocity in rows/ms (positive = towards higher index). */
  function releaseVelocity(tUp) {
    const s = drag.samples;
    const [tl, yl] = s[s.length - 1];
    if (tUp - tl > STILL_MS || s.length < 2) return 0;
    let k = 0;
    while (k < s.length - 2 && tl - s[k][0] > VELOCITY_WINDOW_MS) k += 1;
    const [t0, y0] = s[k];
    // Events delivered together share a timestamp; a 16ms floor and a cap keep them from launching.
    const v = (yl - y0) / Math.max(16, tl - t0);
    return -Math.max(-MAX_PX_PER_MS, Math.min(MAX_PX_PER_MS, v)) / ITEM_H;
  }

  function endDrag(y, t, cancelled) {
    if (!drag) return;
    const d = drag;
    if (y != null) moveDrag(y, t);
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    render();
    if (cancelled) {
      drag = null;
      animateTo(Math.round(pos));
      return;
    }
    if (!d.moved) {
      drag = null;
      // Tap: a row above / below the centre selects it; a tap that stopped a fling just settles.
      const off = d.caught ? 0 : Math.round((d.startY - d.centreY) / ITEM_H);
      animateTo(Math.round(pos) + off);
      return;
    }
    let v = releaseVelocity(t) * ITEM_H; // px/ms
    drag = null;
    const fast = Math.abs(v);
    if (fast < 0.05) {
      animateTo(Math.round(pos));
      return;
    }
    // Fast flicks reach further (wide ranges stay usable); ramped so a slightly faster swipe
    // never suddenly doubles the distance.
    v *= 1 + (flickGain - 1) * smoothstep(0.35, 0.9, fast);
    v *= 1 + 0.25 * smoothstep(0.9, 1.5, fast);
    const to = clampIndex(Math.round(pos + (v * FLING_TAU) / ITEM_H));
    animateTo(to, Math.abs(v) / ITEM_H);
  }

  const findTouch = (list, id) => {
    for (let i = 0; i < list.length; i += 1) if (list[i].identifier === id) return list[i];
    return null;
  };

  function onTouchStart(e) {
    if (e.cancelable) e.preventDefault();
    if (drag && drag.touch && !findTouch(e.touches, drag.id)) drag = null; // lost touchend
    if (drag) return; // extra finger: keep following the first one
    const t = e.changedTouches[0];
    if (!t) return;
    beginDrag(t.identifier, t.clientY, eventTime(e));
    drag.touch = true;
  }

  function onTouchMove(e) {
    if (e.cancelable) e.preventDefault();
    if (!drag || !drag.touch) return;
    const t = findTouch(e.changedTouches, drag.id);
    if (t) moveDrag(t.clientY, eventTime(e));
  }

  function onTouchEnd(e) {
    if (!drag || !drag.touch) return;
    const t = findTouch(e.changedTouches, drag.id);
    if (!t) return;
    if (e.cancelable && e.type === 'touchend') e.preventDefault();
    endDrag(t.clientY, eventTime(e), e.type === 'touchcancel');
  }

  const pointerIsTouch = (e) => useTouch && e.pointerType === 'touch';

  function onPointerDown(e) {
    if (pointerIsTouch(e) || drag) return;
    if (e.button != null && e.button !== 0) return;
    beginDrag(e.pointerId, e.clientY, eventTime(e));
    try { win.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (!drag || drag.touch || e.pointerId !== drag.id) return;
    moveDrag(e.clientY, eventTime(e));
    e.preventDefault();
  }

  function onPointerUp(e) {
    if (!drag || drag.touch || e.pointerId !== drag.id) return;
    endDrag(e.type === 'pointerup' ? e.clientY : null, eventTime(e), e.type !== 'pointerup');
  }

  function onWheel(e) {
    e.preventDefault();
    if (drag) return;
    const dir = e.deltaY > 0 ? 1 : -1;
    const boost = Math.abs(e.deltaY) > 40 ? 3 : 1;
    const from = anim ? anim.to : Math.round(pos);
    animateTo(from + dir * boost);
  }

  function onKey(e) {
    if (drag) return;
    const jump = { ArrowDown: 1, ArrowUp: -1, PageDown: 5, PageUp: -5 }[e.key];
    const from = anim ? anim.to : Math.round(pos);
    if (jump) animateTo(from + jump);
    else if (e.key === 'Home') animateTo(0);
    else if (e.key === 'End') animateTo(last);
    else return;
    e.preventDefault();
  }

  const listeners = [
    ['touchstart', onTouchStart, { passive: false }],
    ['touchmove', onTouchMove, { passive: false }],
    ['touchend', onTouchEnd, { passive: false }],
    ['touchcancel', onTouchEnd, { passive: false }],
    ['pointerdown', onPointerDown, false],
    ['pointermove', onPointerMove, false],
    ['pointerup', onPointerUp, false],
    ['pointercancel', onPointerUp, false],
    ['lostpointercapture', onPointerUp, false],
    ['wheel', onWheel, { passive: false }],
    ['keydown', onKey, false],
  ];
  listeners.forEach(([type, fn, o]) => win.addEventListener(type, fn, o));

  render();

  function settledIndex() {
    if (anim) return anim.to;
    return clampIndex(Math.round(pos));
  }

  return {
    getValue() {
      return values[settledIndex()];
    },
    setValue(v, { animate = false, quiet = false } = {}) {
      drag = null;
      const i = nearestIndex(v);
      if (animate && !quiet) {
        animateTo(i);
        return;
      }
      stopMotion();
      pos = i;
      render();
      commit(quiet);
      releaseInteraction(token);
    },
    destroy() {
      stopMotion();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      drag = null;
      releaseInteraction(token);
      listeners.forEach(([type, fn, o]) => win.removeEventListener(type, fn, o));
      root.innerHTML = '';
      root.classList.remove('drum-picker', 'drum-picker--text');
      if (!destroyed) {
        destroyed = true;
        wheelMounted(-1);
      }
    },
  };
}

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
