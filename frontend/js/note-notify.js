/**
 * Device notifications for note schedules.
 * Uses Notification API + a lightweight SW (no caching).
 *
 * ทำซ้ำประจำ (recurrence) = advances the note's due date when completed.
 * แจ้งเตือนซ้ำ (notifyRepeat) = nag interval until the note is done — separate.
 */
import { notePriority, NOTE_PRIORITY } from './notes.js?v=382';
import { appIconSrc, peekStoredAppIconId } from './app-icons.js?v=382';
import {
  advanceNotifyFireAt,
  normalizeNotifyRepeat,
  normalizeRemindBefore,
  notifyRepeatLabel,
  reminderFireAtMs,
  remindBeforeLabel,
} from './schedule.js?v=382';
import { store } from './account-scope.js?v=382';

const NOTIFIED_KEY = 'pnote_notified_map';
const SW_URL = './sw-notify.js';
const MAX_TIMER_MS = 14 * 24 * 60 * 60 * 1000;
const PAST_GRACE_MS = 6 * 60 * 60 * 1000;

const PRIORITY_RANK = {
  [NOTE_PRIORITY.NORMAL]: 0,
  [NOTE_PRIORITY.IMPORTANT]: 1,
  [NOTE_PRIORITY.URGENT]: 2,
  [NOTE_PRIORITY.CRITICAL]: 3,
};

const timers = new Map();
let swReg = null;
let activePrefs = null;

function loadNotified() {
  try {
    const raw = store.getItem(NOTIFIED_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveNotified(map) {
  try {
    store.setItem(NOTIFIED_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

function configKey(note) {
  return `${note.scheduledAt}::${normalizeRemindBefore(note.remindBefore)}::${normalizeNotifyRepeat(note.notifyRepeat)}`;
}

function getNotifyState(note) {
  const raw = loadNotified()[note.id];
  if (!raw) return null;
  if (typeof raw === 'string') {
    // legacy: just a stamp string
    return { key: raw, lastFireAt: null };
  }
  if (raw && typeof raw === 'object') {
    return {
      key: String(raw.key || ''),
      lastFireAt: Number.isFinite(raw.lastFireAt) ? raw.lastFireAt : null,
    };
  }
  return null;
}

function setNotifyState(note, lastFireAt) {
  const map = loadNotified();
  map[note.id] = { key: configKey(note), lastFireAt };
  saveNotified(map);
}

function configChanged(note) {
  const st = getNotifyState(note);
  if (!st) return false;
  return st.key !== configKey(note);
}

export function notificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function notificationPermission() {
  if (!notificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function registerNotifyServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    swReg = await navigator.serviceWorker.register(SW_URL, { scope: './' });
    return swReg;
  } catch (err) {
    console.warn('notify SW register failed', err);
    return null;
  }
}

export async function requestNotificationPermission() {
  if (!notificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

function clearTimers() {
  timers.forEach((id) => clearTimeout(id));
  timers.clear();
}

function prefsOrDefault(prefs) {
  return prefs && typeof prefs === 'object' ? prefs : activePrefs || {};
}

function noteMatchesPrefs(note, prefs) {
  const p = prefsOrDefault(prefs);
  const min = PRIORITY_RANK[p.minPriority] ?? 0;
  const rank = PRIORITY_RANK[notePriority(note)] ?? 0;
  if (rank < min) return false;

  const tagIds = Array.isArray(p.tagIds) ? p.tagIds.filter(Boolean) : [];
  if (tagIds.length) {
    const noteTags = Array.isArray(note.tagIds) ? note.tagIds : [];
    if (!tagIds.some((id) => noteTags.includes(id))) return false;
  }
  return true;
}

function formatWhen(iso) {
  const when = iso ? new Date(iso) : null;
  if (!when || Number.isNaN(when.getTime())) return '';
  return when.toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildTitle(note, prefs) {
  const p = prefsOrDefault(prefs);
  const label = String(p.label || 'แคลโน้ต').trim() || 'แคลโน้ต';
  const noteTitle = (note.title && String(note.title).trim()) || 'โน้ตถึงกำหนด';
  return `${label} · ${noteTitle}`;
}

function buildBody(note, prefs) {
  const p = prefsOrDefault(prefs);
  const previewMode = p.preview || 'full';
  const time = formatWhen(note.scheduledAt);
  const bits = [];
  const rb = normalizeRemindBefore(note.remindBefore);
  if (rb !== 'at' && rb !== 'default') bits.push(remindBeforeLabel(note.remindBefore));
  const nr = normalizeNotifyRepeat(note.notifyRepeat);
  if (nr !== 'none') bits.push(notifyRepeatLabel(note.notifyRepeat));
  const extra = bits.length ? ` · ${bits.join(' · ')}` : '';

  if (previewMode === 'hidden') {
    return time ? `ถึงกำหนด ${time}${extra}` : 'มีกำหนดการถึงเวลาแล้ว';
  }
  if (previewMode === 'title') {
    return (time || 'ถึงกำหนดแล้ว') + extra;
  }

  const preview = String(note.content || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
  if (time && preview) return `${time}${extra} · ${preview}`;
  if (time) return time + extra;
  return preview || 'ถึงกำหนดแล้ว';
}

function buildOptions(note, prefs, { test = false } = {}) {
  const p = prefsOrDefault(prefs);
  const silent = p.sound === false;
  const vibrateOn = p.vibrate !== false && !silent;
  const options = {
    body: test ? 'ทดสอบการแจ้งเตือนตามค่าที่ตั้งไว้' : buildBody(note, p),
    tag: test
      ? 'pnote-test'
      : `pnote-${note.id}-${normalizeNotifyRepeat(note.notifyRepeat)}`,
    renotify: true,
    silent,
    requireInteraction: Boolean(p.persistent),
    data: {
      noteId: note?.id || null,
      scheduledAt: note?.scheduledAt || null,
      remindBefore: normalizeRemindBefore(note?.remindBefore),
      notifyRepeat: normalizeNotifyRepeat(note?.notifyRepeat),
      url: './note.html',
      label: String(p.label || 'แคลโน้ต'),
    },
    icon: appIconSrc(peekStoredAppIconId(), 192),
    badge: appIconSrc(peekStoredAppIconId(), 192),
  };
  if (vibrateOn) options.vibrate = [180, 80, 180];
  return options;
}

async function displayNotification(title, options) {
  const reg = swReg || (await navigator.serviceWorker?.getRegistration?.());
  if (reg?.showNotification) {
    await reg.showNotification(title, options);
    return true;
  }
  // eslint-disable-next-line no-new
  new Notification(title, options);
  return true;
}

function fireAtForNote(note, prefs) {
  return reminderFireAtMs(
    note.scheduledAt,
    note.remindBefore,
    prefsOrDefault(prefs).earlyMinutes || 0,
  );
}

/**
 * Next time this note should alert.
 * - none: once at base fire time
 * - repeat: after last fire, advance; keep nagging while note stays active
 */
function resolveNextFireAt(note, prefs) {
  const base = fireAtForNote(note, prefs);
  if (base == null) return null;

  const repeat = normalizeNotifyRepeat(note.notifyRepeat);
  const st = configChanged(note) ? null : getNotifyState(note);

  if (repeat === 'none') {
    if (st?.lastFireAt) return null; // already fired once for this config
    return base;
  }

  // Repeating nag
  if (!st?.lastFireAt) return base;

  let next = advanceNotifyFireAt(st.lastFireAt, repeat);
  if (next == null) return null;
  const now = Date.now();
  // Catch up if app was closed for a while — fire at the next upcoming slot
  let guard = 0;
  while (next < now - 30 * 1000 && guard < 400) {
    const advanced = advanceNotifyFireAt(next, repeat);
    if (advanced == null || advanced <= next) break;
    next = advanced;
    guard += 1;
  }
  return next;
}

async function showNoteNotification(note, prefs, fireAt) {
  if (!notificationSupported() || Notification.permission !== 'granted') return false;
  if (!note?.id || !note.scheduledAt) return false;
  if (!noteMatchesPrefs(note, prefs)) return false;

  const p = prefsOrDefault(prefs);
  try {
    await displayNotification(buildTitle(note, p), buildOptions(note, p));
    setNotifyState(note, fireAt || Date.now());
    return true;
  } catch (err) {
    console.warn('show notification failed', err);
    return false;
  }
}

function scheduleOne(note, fireAt, prefs) {
  const delay = fireAt - Date.now();
  if (timers.has(note.id)) {
    clearTimeout(timers.get(note.id));
    timers.delete(note.id);
  }
  // Far future: arm a wake timer, then re-resolve (covers >14d dues while page stays open).
  if (delay > MAX_TIMER_MS) {
    const id = setTimeout(() => {
      timers.delete(note.id);
      const next = resolveNextFireAt(note, prefs);
      if (next != null) scheduleOne(note, next, prefs);
    }, MAX_TIMER_MS);
    timers.set(note.id, id);
    return true;
  }
  if (delay <= 0) {
    showNoteNotification(note, prefs, fireAt).then(() => {
      // After a repeating fire, schedule the following one
      if (normalizeNotifyRepeat(note.notifyRepeat) !== 'none') {
        const next = resolveNextFireAt(note, prefs);
        if (next != null && next > Date.now()) scheduleOne(note, next, prefs);
      }
    });
    return true;
  }
  const id = setTimeout(() => {
    timers.delete(note.id);
    showNoteNotification(note, prefs, fireAt).then(() => {
      if (normalizeNotifyRepeat(note.notifyRepeat) !== 'none') {
        const next = resolveNextFireAt(note, prefs);
        if (next != null) scheduleOne(note, next, prefs);
      }
    });
  }, delay);
  timers.set(note.id, id);
  return true;
}

let keepaliveTimer = null;

/** Re-arm notifications periodically while the page stays open. */
export function startNotifyKeepalive(getNotes, getPrefs, intervalMs = 15 * 60 * 1000) {
  stopNotifyKeepalive();
  keepaliveTimer = setInterval(() => {
    try {
      const notes = typeof getNotes === 'function' ? getNotes() : getNotes;
      const prefs = typeof getPrefs === 'function' ? getPrefs() : getPrefs;
      syncNoteNotifications(notes, prefs);
    } catch (err) {
      console.warn('notify keepalive failed', err);
    }
  }, Math.max(60 * 1000, intervalMs));
}

export function stopNotifyKeepalive() {
  if (keepaliveTimer) {
    clearInterval(keepaliveTimer);
    keepaliveTimer = null;
  }
}

/**
 * @param {Array} notes active notes
 * @param {object} prefs notifyPrefs from settings
 */
export function syncNoteNotifications(notes, prefs = {}) {
  activePrefs = prefs;
  clearTimers();
  const enabled = Boolean(prefs?.enabled);
  if (!enabled || !notificationSupported() || Notification.permission !== 'granted') {
    return { scheduled: 0, dueNow: 0 };
  }

  const list = Array.isArray(notes) ? notes : [];
  const now = Date.now();
  let scheduled = 0;
  let dueNow = 0;

  list.forEach((note) => {
    if (!note?.scheduledAt) return;
    if (!noteMatchesPrefs(note, prefs)) return;

    const fireAt = resolveNextFireAt(note, prefs);
    if (fireAt == null) return;

    const dueTime = new Date(note.scheduledAt).getTime();
    const repeating = normalizeNotifyRepeat(note.notifyRepeat) !== 'none';

    if (fireAt <= now) {
      // One-shot: only within grace around due. Repeating: always ok while active.
      const okWindow =
        repeating ||
        (Number.isFinite(dueTime) && now <= dueTime + PAST_GRACE_MS) ||
        now - fireAt <= PAST_GRACE_MS;
      if (okWindow) {
        dueNow += 1;
        scheduleOne(note, fireAt, prefs);
      }
      return;
    }

    if (fireAt - now <= MAX_TIMER_MS) {
      if (scheduleOne(note, fireAt, prefs)) scheduled += 1;
    }
  });

  return { scheduled, dueNow };
}

export async function sendTestNotification(prefs = {}) {
  if (!notificationSupported()) return { ok: false, reason: 'unsupported' };
  let perm = Notification.permission;
  if (perm !== 'granted') {
    perm = await requestNotificationPermission();
  }
  if (perm !== 'granted') return { ok: false, reason: perm };

  await registerNotifyServiceWorker();
  const p = prefsOrDefault(prefs);
  const label = String(p.label || 'แคลโน้ต').trim() || 'แคลโน้ต';
  try {
    await displayNotification(
      `${label} · ทดสอบ`,
      buildOptions(
        {
          id: 'test',
          scheduledAt: new Date().toISOString(),
          title: 'ทดสอบ',
          content: '',
          remindBefore: 'at',
          notifyRepeat: 'none',
        },
        p,
        { test: true },
      ),
    );
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: String(err) };
  }
}

/* ── Generic local reminders (hormone / health, build 366) ───────────────
 * Opt-in only. Lock-screen body stays generic (no drug names/doses).
 * True push while the app is fully closed needs FCM + backend — out of scope.
 */

const localReminderTimers = new Map();
const LOCAL_REMINDER_FIRED_KEY = 'pnote_local_reminder_fired';
const GENERIC_HEALTH_BODY = 'ถึงเวลาบันทึกสุขภาพ';

function loadFiredLocalReminders() {
  try {
    const raw = store.getItem(LOCAL_REMINDER_FIRED_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function markLocalReminderFired(id, fireAt) {
  try {
    const map = loadFiredLocalReminders();
    map[String(id)] = Number(fireAt) || Date.now();
    // Prune old keys (>14d)
    const cut = Date.now() - 14 * 24 * 60 * 60 * 1000;
    for (const [k, v] of Object.entries(map)) {
      if (!Number.isFinite(v) || v < cut) delete map[k];
    }
    store.setItem(LOCAL_REMINDER_FIRED_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

export function clearLocalReminder(id) {
  const key = String(id || '');
  if (!key) return;
  if (localReminderTimers.has(key)) {
    clearTimeout(localReminderTimers.get(key));
    localReminderTimers.delete(key);
  }
}

export function clearAllLocalReminders() {
  localReminderTimers.forEach((tid) => clearTimeout(tid));
  localReminderTimers.clear();
}

/**
 * Schedule one local Notification (page-open timers + SW showNotification).
 * @param {{ id: string, fireAt: number|Date|string, title?: string, body?: string }} opts
 * @returns {{ ok: boolean, reason?: string, scheduled?: boolean, fired?: boolean }}
 */
export function scheduleLocalReminder({
  id,
  fireAt,
  title = 'แคลโน้ต',
  body = GENERIC_HEALTH_BODY,
} = {}) {
  const key = String(id || '').trim();
  if (!key) return { ok: false, reason: 'missing-id' };
  const when = fireAt instanceof Date
    ? fireAt.getTime()
    : typeof fireAt === 'number'
      ? fireAt
      : Date.parse(String(fireAt || ''));
  if (!Number.isFinite(when)) return { ok: false, reason: 'bad-fireAt' };

  clearLocalReminder(key);

  if (!notificationSupported()) return { ok: false, reason: 'unsupported' };
  if (Notification.permission !== 'granted') return { ok: false, reason: Notification.permission };

  const firedMap = loadFiredLocalReminders();
  // Anti-repeat: same reminder id must not re-fire within 12h even if fireAt
  // is recomputed on every snapshot/save/tab paint (stable fireAt still preferred).
  if (firedMap[key] && Date.now() - Number(firedMap[key]) < 12 * 60 * 60 * 1000) {
    return { ok: true, scheduled: false, fired: true };
  }

  const fire = async () => {
    localReminderTimers.delete(key);
    try {
      await displayNotification(String(title || 'แคลโน้ต').slice(0, 80), {
        body: String(body || GENERIC_HEALTH_BODY).slice(0, 120),
        tag: `pnote-local-${key}`,
        renotify: true,
        data: { url: './note.html', kind: 'local-reminder', id: key },
        icon: appIconSrc(peekStoredAppIconId(), 192),
        badge: appIconSrc(peekStoredAppIconId(), 192),
      });
      markLocalReminderFired(key, Date.now());
    } catch (err) {
      console.warn('local reminder failed', err);
    }
  };

  const delay = when - Date.now();
  if (delay <= 0) {
    // Due now / overdue — fire once (guard above already checked 12h).
    fire();
    return { ok: true, scheduled: false, fired: true };
  }
  if (delay > MAX_TIMER_MS) {
    const tid = setTimeout(() => {
      localReminderTimers.delete(key);
      scheduleLocalReminder({ id: key, fireAt: when, title, body });
    }, MAX_TIMER_MS);
    localReminderTimers.set(key, tid);
    return { ok: true, scheduled: true };
  }
  const tid = setTimeout(fire, delay);
  localReminderTimers.set(key, tid);
  return { ok: true, scheduled: true };
}

/** Friendly Thai copy about iPhone / PWA notification limits. */
export function localReminderCapabilityCopy() {
  const supported = notificationSupported();
  const perm = notificationPermission();
  const iphoneHint = [
    'บน iPhone: เพิ่มไปที่หน้าจอโฮม (PWA) และใช้ iOS 16.4 ขึ้นไป',
    'เปิดในแท็บ Safari อย่างเดียวมักไม่มีการแจ้งเตือนของระบบ',
  ].join(' ');
  if (!supported) {
    return {
      supported: false,
      permission: 'unsupported',
      headline: 'เบราว์เซอร์นี้ยังไม่รองรับการแจ้งเตือนของระบบ',
      detail: [
        iphoneHint,
        'ตอนนี้จะใช้เฉพาะจุดเตือนในแอป (จุดบนปุ่มฮอร์โมนและชิปในบันทึก) แทน',
        'ไม่มีเซิร์ฟเวอร์ส่งพุช — ถ้าปิดแอปจากตัวสลับแอปจนถูกปิดสนิท ตัวจับเวลาอาจไม่ทำงาน',
      ].join(' '),
      fallbackOnly: true,
    };
  }
  return {
    supported: true,
    permission: perm,
    headline: 'แจ้งเตือนบนเครื่อง (ไม่บังคับ)',
    detail: [
      'เปิดได้เฉพาะเมื่อคุณอนุญาต — เราจะขอสิทธิ์เมื่อคุณกดปุ่มเท่านั้น',
      iphoneHint,
      'ถ้าปฏิเสธสิทธิ์ จะใช้จุดเตือนในแอปแทน',
      'ไม่มีเซิร์ฟเวอร์ส่งพุช — แจ้งเตือนอาศัยตัวจับเวลาขณะแอปเปิดอยู่',
      'ถ้าปิดแอปจากตัวสลับแอปจนถูกปิดสนิท ตัวจับเวลาอาจไม่ทำงาน',
    ].join(' '),
    fallbackOnly: perm === 'denied',
    genericBody: GENERIC_HEALTH_BODY,
  };
}

/**
 * Stable Bangkok morning fireAt for a due date key (default 08:00).
 * Overdue / past slots still resolve to that wall-clock — scheduleLocalReminder
 * fires once then anti-repeats for 12h.
 */
function stableHealthFireAtMs(dateKey, hour = 8) {
  const key = String(dateKey || '').slice(0, 10);
  const m = key.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return Date.now();
  const h = Math.max(0, Math.min(23, Number(hour) || 8));
  // Asia/Bangkok = UTC+7 year-round
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), h - 7, 0, 0);
}

/**
 * Arm local reminders for due health items (doses / stock).
 * Body is always generic — never includes drug names or doses on the lock screen.
 * Uses a stable per-item fireAt (Bangkok morning of the due date) — never
 * Date.now()+N on every repaint.
 */
export function syncLocalHealthReminders(items, {
  enabled = false,
  title = 'แคลโน้ต',
  body = GENERIC_HEALTH_BODY,
  fireAtMs = null,
  reminderHour = 8,
} = {}) {
  clearAllLocalReminders();
  if (!enabled) return { scheduled: 0, reason: 'off' };
  if (!notificationSupported() || Notification.permission !== 'granted') {
    return { scheduled: 0, reason: notificationPermission() };
  }
  const list = Array.isArray(items) ? items : [];
  const override = Number.isFinite(Number(fireAtMs)) ? Number(fireAtMs) : null;
  let scheduled = 0;
  for (const item of list) {
    if (!item || (item.kind !== 'dose' && item.kind !== 'stock' && item.kind !== 'custom')) continue;
    const dateKey = String(item.date || '').slice(0, 10);
    const id = `health-${item.kind}-${item.typeId || item.id || 'x'}-${dateKey}`;
    const when = override != null ? override : stableHealthFireAtMs(dateKey || undefined, reminderHour);
    const res = scheduleLocalReminder({
      id,
      fireAt: when,
      title,
      body: GENERIC_HEALTH_BODY || body,
    });
    if (res.ok && (res.scheduled || res.fired)) scheduled += 1;
  }
  return { scheduled, reason: 'ok' };
}

export async function sendTestHealthReminder(prefs = {}) {
  const copy = localReminderCapabilityCopy();
  if (!copy.supported) return { ok: false, reason: 'unsupported', copy };
  let perm = Notification.permission;
  if (perm !== 'granted') {
    perm = await requestNotificationPermission();
  }
  if (perm !== 'granted') return { ok: false, reason: perm, copy };
  await registerNotifyServiceWorker();
  const label = String(prefs.label || 'แคลโน้ต').trim() || 'แคลโน้ต';
  try {
    await displayNotification(`${label} · ทดสอบ`, {
      body: GENERIC_HEALTH_BODY,
      tag: 'pnote-health-test',
      renotify: true,
      data: { url: './note.html', kind: 'local-reminder-test' },
      icon: appIconSrc(peekStoredAppIconId(), 192),
      badge: appIconSrc(peekStoredAppIconId(), 192),
    });
    return { ok: true, copy };
  } catch (err) {
    return { ok: false, reason: String(err), copy };
  }
}
