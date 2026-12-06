/**
 * Shared "interaction busy" gate — hold while a gesture / wheel animation runs,
 * defer background work until shortly after the last hold releases.
 */

const IDLE_MS = 150;
const MAX_HOLD_MS = 5000;

/** @type {Map<object|symbol, ReturnType<typeof setTimeout>>} */
const holds = new Map();
/** @type {Map<string, () => void>} */
const queue = new Map();
/** @type {ReturnType<typeof setTimeout>|null} */
let idleTimer = null;
let mounted = 0;

function armIdleTimer() {
  if (idleTimer != null) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    idleTimer = null;
    flushDeferred();
  }, IDLE_MS);
}

function flushDeferred() {
  if (holds.size > 0) return;
  const snapshot = [...queue.entries()];
  queue.clear();
  for (const [, fn] of snapshot) {
    try {
      fn();
    } catch (err) {
      console.warn(err);
    }
  }
}

/** Start or refresh a hold for `token`. Idempotent; (re)arms that token's watchdog. */
export function holdInteraction(token) {
  if (idleTimer != null) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  const prev = holds.get(token);
  if (prev != null) clearTimeout(prev);
  const watchdog = setTimeout(() => {
    releaseInteraction(token);
  }, MAX_HOLD_MS);
  holds.set(token, watchdog);
}

/** Idempotent; when no holds remain, arm the idle flush timer. */
export function releaseInteraction(token) {
  if (!holds.has(token)) return;
  const prev = holds.get(token);
  if (prev != null) clearTimeout(prev);
  holds.delete(token);
  if (holds.size === 0) armIdleTimer();
}

/** True while any hold exists OR the idle timer is still pending. */
export function isInteractionBusy() {
  return holds.size > 0 || idleTimer != null;
}

/**
 * If idle, run `fn` sync and return true. Else store under `key`
 * (same key replaces fn but keeps queue position) and return false.
 */
export function runWhenIdle(key, fn) {
  if (!isInteractionBusy()) {
    fn();
    return true;
  }
  queue.set(key, fn);
  return false;
}

/** +1 on wheel mount, -1 on destroy; toggles `drum-open` on <html> while > 0. */
export function wheelMounted(delta) {
  mounted = Math.max(0, mounted + (Number(delta) || 0));
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('drum-open', mounted > 0);
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    for (const t of holds.values()) clearTimeout(t);
    holds.clear();
    if (idleTimer != null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    flushDeferred();
  });
}

if (typeof window !== 'undefined') {
  window.__pnoteInteraction = {
    busy: isInteractionBusy,
    wheelOpen: () => mounted > 0,
    pending: () => [...queue.keys()],
  };
}
