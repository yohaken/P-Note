/**
 * Button quick-add pad for meal kcal / protein (Build 387+; Build 389+: sign toggle).
 * Same controller interface as mountDrumPicker: getValue / setValue / destroy.
 * DOM is built once; taps never re-render the tree.
 */

/**
 * @param {HTMLElement} root
 * @param {{
 *   value?: number,
 *   max: number,
 *   steps: number[],
 *   unit?: string,
 *   label?: string,
 *   ariaLabel?: string,
 *   onChange?: (value: number) => void,
 * }} opts
 */
export function mountQuickAddPad(root, opts) {
  const max = Math.max(0, Math.round(Number(opts.max) || 0));
  const steps = (Array.isArray(opts.steps) ? opts.steps : [])
    .map((n) => Math.round(Number(n)))
    .filter((n) => Number.isFinite(n) && n > 0);
  const unit = String(opts.unit || '');
  const label = String(opts.label || '');
  const ariaLabel = String(opts.ariaLabel || label || 'ค่า');
  const onChange = typeof opts.onChange === 'function' ? opts.onChange : null;

  let value = clamp(opts.value);
  /** @type {1 | -1} */
  let sign = 1;
  /** @type {number[]} */
  const history = [];
  let silent = false;
  let typedSessionPushed = false;
  let focusSnapshot = value;

  function clamp(raw) {
    const n = Math.round(Number(raw));
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(max, n);
  }

  const stepBtns = steps
    .map((n) => `<button type="button" class="qa-step" data-step="${n}">+${n}</button>`)
    .join('');

  root.innerHTML = `
    <div class="qa-pad">
      <div class="qa-head">
        <span class="qa-label">${escapeHtml(label)}</span>
        <label class="qa-total"><input class="qa-total-input" type="text" inputmode="numeric" pattern="[0-9]*" enterkeyhint="done" autocomplete="off" aria-label="${escapeAttr(ariaLabel)}"><span class="qa-unit">${escapeHtml(unit)}</span></label>
        <button type="button" class="qa-fn" data-qa="undo" aria-label="ย้อน ${escapeAttr(label)}">ย้อน</button>
        <button type="button" class="qa-fn" data-qa="clear" aria-label="ล้าง ${escapeAttr(label)}">ล้าง</button>
      </div>
      <div class="qa-steps"><button type="button" class="qa-sign" data-qa="sign" aria-pressed="false" aria-label="สลับบวก/ลบ ${escapeAttr(label)}"><span class="qa-sign-p">+</span><span class="qa-sign-m">−</span></button>${stepBtns}</div>
    </div>
  `;

  const padEl = root.querySelector('.qa-pad');
  const signBtn = root.querySelector('[data-qa="sign"]');
  const stepEls = [...root.querySelectorAll('.qa-step')];
  const input = root.querySelector('.qa-total-input');
  const undoBtn = root.querySelector('[data-qa="undo"]');
  const clearBtn = root.querySelector('[data-qa="clear"]');
  input.value = String(value);
  syncFnDisabled();

  function syncFnDisabled() {
    const undoOff = history.length === 0;
    const clearOff = value === 0;
    if (undoBtn.disabled !== undoOff) undoBtn.disabled = undoOff;
    if (clearBtn.disabled !== clearOff) clearBtn.disabled = clearOff;
  }

  function syncSignUi() {
    const minus = sign < 0;
    padEl.classList.toggle('qa-pad--minus', minus);
    signBtn.setAttribute('aria-pressed', minus ? 'true' : 'false');
    const prefix = minus ? '−' : '+';
    for (const el of stepEls) {
      el.textContent = `${prefix}${el.dataset.step}`;
    }
  }

  function writeInput() {
    const s = String(value);
    if (input.value !== s) input.value = s;
  }

  function emit() {
    if (onChange && !silent) onChange(value);
  }

  function pushHistory(prev) {
    history.push(prev);
    if (history.length > 50) history.shift();
  }

  function onClick(e) {
    const stepEl = e.target?.closest?.('[data-step]');
    if (stepEl && root.contains(stepEl)) {
      const n = Math.round(Number(stepEl.dataset.step));
      if (!(n > 0)) return;
      const prev = value;
      const next = sign < 0 ? Math.max(0, value - n) : Math.min(max, value + n);
      if (sign < 0 && next === value) return;
      pushHistory(prev);
      value = next;
      writeInput();
      syncFnDisabled();
      emit();
      return;
    }
    const qa = e.target?.closest?.('[data-qa]');
    if (!qa || !root.contains(qa)) return;
    const action = qa.dataset.qa;
    if (action === 'sign') {
      sign = sign < 0 ? 1 : -1;
      syncSignUi();
      return;
    }
    if (action === 'undo') {
      if (!history.length) return;
      value = clamp(history.pop());
      writeInput();
      syncFnDisabled();
      emit();
      return;
    }
    if (action === 'clear') {
      if (value === 0) return;
      pushHistory(value);
      value = 0;
      writeInput();
      syncFnDisabled();
      emit();
    }
  }

  function onTouchStart() {
    /* iOS Safari applies :active only when a touch listener exists. */
  }

  function onFocus() {
    typedSessionPushed = false;
    focusSnapshot = value;
  }

  function onInput() {
    const raw = String(input.value || '');
    const digits = raw.replace(/\D/g, '');
    if (raw !== digits) input.value = digits;
    const next = digits === '' ? 0 : clamp(Number(digits));
    if (!typedSessionPushed) {
      pushHistory(focusSnapshot);
      typedSessionPushed = true;
    }
    value = next;
    if (digits !== '' && String(Number(digits)) !== String(value) && input.value !== String(value)) {
      input.value = String(value);
    }
    syncFnDisabled();
    emit();
  }

  function onBlur() {
    writeInput();
  }

  function onChangeEvt() {
    writeInput();
  }

  function onKeyDown(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      input.blur();
    }
  }

  root.addEventListener('click', onClick);
  root.addEventListener('touchstart', onTouchStart, { passive: true });
  input.addEventListener('focus', onFocus);
  input.addEventListener('input', onInput);
  input.addEventListener('blur', onBlur);
  input.addEventListener('change', onChangeEvt);
  input.addEventListener('keydown', onKeyDown);

  return {
    getValue() {
      return value;
    },
    setValue(v, { quiet = false } = {}) {
      value = clamp(v);
      writeInput();
      syncFnDisabled();
      if (!quiet) emit();
    },
    destroy() {
      root.removeEventListener('click', onClick);
      root.removeEventListener('touchstart', onTouchStart);
      input.removeEventListener('focus', onFocus);
      input.removeEventListener('input', onInput);
      input.removeEventListener('blur', onBlur);
      input.removeEventListener('change', onChangeEvt);
      input.removeEventListener('keydown', onKeyDown);
      root.innerHTML = '';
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
