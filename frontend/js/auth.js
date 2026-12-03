import { auth, initFirebase, getDb, isAuthStateSettled } from './firebase.js?v=385';
import {
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  signInWithCustomToken,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import { waitForPendingWrites } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import { CONFIG } from './config.js?v=385';
import {
  AUTH_PROVIDER_KEY,
  OWNER_UID,
  REJECTED_ACCOUNT_MSG,
  REJECTED_NON_GMAIL_MSG,
  clearAuthProvider,
  getAuthProvider,
  isAllowedCloudUser,
  isPinCloudFallbackEnabled,
  isStandalonePwa,
  rejectMessageForUser,
  setAuthProvider,
  shouldOfferCloudRelink,
} from './auth-gate.js?v=385';
import {
  ACTIVE_SPACE,
  listAccounts,
  rememberAccount,
  spaceForUser,
  store,
  writeActiveSpace,
} from './account-scope.js?v=385';

export {
  AUTH_PROVIDER_KEY,
  REJECTED_ACCOUNT_MSG,
  REJECTED_NON_GMAIL_MSG,
  clearAuthProvider,
  getAuthProvider,
  isAllowedCloudUser,
  isPinCloudFallbackEnabled,
  isStandalonePwa,
  rejectMessageForUser,
  setAuthProvider,
  shouldOfferCloudRelink,
};

const GATE_KEY = 'pnote_gate';
const GATE_VERIFIER_KEY = 'pnote_gate_v';
const GATE_OK = 'v2:ok';
const PBKDF2_ITER = 150000;
const GOOGLE_REDIRECT_FLAG = 'pnote_google_redirect';
const SPACE_RELOAD_KEY = 'pnote_space_reload_n';
const SPACE_RELOAD_MAX = 2;
const FLUSH_OWNER_TIMEOUT_MS = 5000;
const REDIRECT_RESULT_TIMEOUT_MS = 8000;

/** sessionStorage — survives reload for one paint so earlyPinGate stays locked */
export const JUST_LOCKED_KEY = 'pnote_just_locked';

/** While true, watchAuth never recreates a cloud session. */
let authSuppressed = false;
let cloudPending = false;
/** Raw PIN held briefly for background cloud exchange after local unlock. */
let pendingPin = null;
let pendingWritesFlushFn = null;
let stopSyncBeforeReloadFn = null;
const skipAuthWatchers = new Set();
let authToastHandler = null;

function syncTestHook() {
  try {
    return typeof window !== 'undefined' ? window.__PNOTE_SYNC_TEST__ : null;
  } catch {
    return null;
  }
}

function apiBase() {
  return String(CONFIG.API_BASE_URL || '').replace(/\/$/, '');
}

function bufToHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBuf(hex) {
  const clean = String(hex || '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function derivePinHash(pin, saltBuf, iter = PBKDF2_ITER) {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(pin)),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBuf, iterations: iter, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return bufToHex(bits);
}

function readVerifier() {
  try {
    const raw = store.getItem(GATE_VERIFIER_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (!v || typeof v.salt !== 'string' || typeof v.hash !== 'string') return null;
    const iter = Number(v.iter) || PBKDF2_ITER;
    return { salt: v.salt, iter, hash: v.hash };
  } catch {
    return null;
  }
}

async function writeVerifier(pin) {
  if (await verifyLocalPin(pin)) return readVerifier();
  const saltBuf = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePinHash(pin, saltBuf, PBKDF2_ITER);
  const payload = {
    salt: bufToHex(saltBuf),
    iter: PBKDF2_ITER,
    hash,
  };
  try {
    store.setItem(GATE_VERIFIER_KEY, JSON.stringify(payload));
  } catch {
    /* quota */
  }
  return payload;
}

async function verifyLocalPin(pin) {
  const v = readVerifier();
  if (!v) return false;
  const got = await derivePinHash(pin, hexToBuf(v.salt), v.iter);
  return got === v.hash;
}

function setGateOk() {
  try {
    store.setItem(GATE_KEY, GATE_OK);
  } catch {
    /* ignore */
  }
}

function markUnlockedLocally(pin) {
  authSuppressed = false;
  pendingPin = String(pin || '');
  try {
    sessionStorage.removeItem(JUST_LOCKED_KEY);
  } catch {
    /* ignore */
  }
  setGateOk();
  setAuthProvider('pin');
}

export function isAuthSuppressed() {
  return authSuppressed;
}

export function setAuthSuppressed(value) {
  authSuppressed = Boolean(value);
}

export function isCloudPending() {
  return cloudPending;
}

export function setAuthToastHandler(fn) {
  authToastHandler = typeof fn === 'function' ? fn : null;
}

export function setPendingWritesFlushFn(fn) {
  pendingWritesFlushFn = typeof fn === 'function' ? fn : null;
}

export function setStopSyncBeforeReloadFn(fn) {
  stopSyncBeforeReloadFn = typeof fn === 'function' ? fn : null;
}

function emitAuthToast(message) {
  const msg = String(message || '');
  if (!msg) return;
  if (authToastHandler) {
    try { authToastHandler(msg); } catch { /* ignore */ }
    return;
  }
  try {
    window.dispatchEvent(new CustomEvent('pnote-auth-toast', { detail: { message: msg } }));
  } catch {
    /* ignore */
  }
}

function notifySkipAuthWatchers() {
  for (const emit of skipAuthWatchers) {
    try { emit(); } catch { /* ignore */ }
  }
}

/**
 * App is open when a persisted Google session exists, or the legacy PIN gate is set.
 * Google session: no PIN overlay.
 */
export function isPinUnlocked() {
  if (authSuppressed) return false;
  try {
    if (sessionStorage.getItem(JUST_LOCKED_KEY) === '1') return false;
  } catch {
    /* ignore */
  }
  if (hookSkipsAuth()) {
    try {
      if (getAuthProvider() === 'google') return true;
    } catch {
      /* ignore */
    }
    try {
      const g = store.getItem(GATE_KEY);
      return g === GATE_OK || (Boolean(g) && g.indexOf('v1:') === 0);
    } catch {
      return false;
    }
  }
  if (isAllowedCloudUser(auth?.currentUser)) return true;
  if (getAuthProvider() === 'google') {
    // Optimistic until persisted Auth state is restored; then Google is the lock.
    if (!isAuthStateSettled()) return true;
    return false;
  }
  if (!isPinCloudFallbackEnabled()) return false;
  try {
    const g = store.getItem(GATE_KEY);
    return g === GATE_OK || (Boolean(g) && g.indexOf('v1:') === 0);
  } catch {
    return false;
  }
}

function v1Suffix() {
  try {
    const g = store.getItem(GATE_KEY) || '';
    if (g.indexOf('v1:') === 0) return g.slice(3);
  } catch {
    /* ignore */
  }
  return '';
}

function buildGoogleProvider({ loginHint, selectAccount } = {}) {
  const provider = new GoogleAuthProvider();
  const params = {};
  if (selectAccount) params.prompt = 'select_account';
  let hint = loginHint;
  if (hint === undefined) {
    const remembered = listAccounts();
    hint = remembered[0]?.email || '';
  }
  const hintStr = String(hint || '').trim();
  if (hintStr) params.login_hint = hintStr;
  if (Object.keys(params).length) provider.setCustomParameters(params);
  return provider;
}

function mapAuthError(error) {
  const code = error?.code || '';
  const msg = String(error?.message || '');
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new Error('ยกเลิกแล้ว');
  }
  if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
    return new Error('เปิดหน้าต่าง Google ไม่ได้ · ลองอีกครั้ง หรือใช้รหัส PIN');
  }
  if (code === 'auth/network-request-failed') {
    return new Error('เน็ตมีปัญหา · ลองใหม่');
  }
  return new Error(msg || 'เข้าสู่ระบบไม่สำเร็จ');
}

function fakeTestUser() {
  const hook = syncTestHook();
  if (hook && typeof hook.getUser === 'function') return hook.getUser();
  return { uid: 'pnote-sync-test', isAnonymous: true };
}

function hookSkipsAuth() {
  const hook = syncTestHook();
  return Boolean(hook && hook.skipAuth);
}

async function firebaseSignOutSafe() {
  const hook = syncTestHook();
  if (hook && hook.skipAuth) return;
  try {
    if (auth) await firebaseSignOut(auth);
  } catch {
    /* ignore */
  }
}

/**
 * Reject a non-allowlisted account. Never touches pnote_local_data / pnote_pending_writes.
 */
let lastRejectAt = 0;
async function rejectUnauthorizedUser(user = null) {
  const now = Date.now();
  const quiet = now - lastRejectAt < 1500;
  lastRejectAt = now;
  if (!quiet) emitAuthToast(rejectMessageForUser(user));
  await firebaseSignOutSafe();
  notifySkipAuthWatchers();
}

function spaceReloadCount() {
  try {
    return Number(sessionStorage.getItem(SPACE_RELOAD_KEY) || 0) || 0;
  } catch {
    return 0;
  }
}

function bumpSpaceReload() {
  try {
    sessionStorage.setItem(SPACE_RELOAD_KEY, String(spaceReloadCount() + 1));
  } catch {
    /* ignore */
  }
}

function clearSpaceReloadGuard() {
  try { sessionStorage.removeItem(SPACE_RELOAD_KEY); } catch { /* ignore */ }
}

function switchActiveSpaceAndReload(spaceId) {
  try {
    if (typeof stopSyncBeforeReloadFn === 'function') stopSyncBeforeReloadFn();
  } catch {
    /* ignore */
  }
  if (spaceReloadCount() >= SPACE_RELOAD_MAX) {
    emitAuthToast(REJECTED_NON_GMAIL_MSG);
    return false;
  }
  bumpSpaceReload();
  try {
    writeActiveSpace(spaceId);
  } catch (err) {
    console.warn('writeActiveSpace failed', err);
    return false;
  }
  try {
    location.reload();
  } catch {
    /* ignore */
  }
  return true;
}

async function adoptCloudUser(user, { enforceAllowlist = false } = {}) {
  if (!user) return null;
  const checkAllowlist = enforceAllowlist || !hookSkipsAuth();
  if (checkAllowlist && !isAllowedCloudUser(user)) {
    await rejectUnauthorizedUser(user);
    return null;
  }
  const mapped = spaceForUser(user);
  if (mapped && String(user.uid) !== OWNER_UID) {
    rememberAccount({
      uid: user.uid,
      email: user.email,
      spaceId: mapped.spaceId,
      lastAt: new Date().toISOString(),
    });
  } else if (mapped && mapped.role === 'owner' && String(user.email || '')) {
    rememberAccount({
      uid: user.uid,
      email: user.email,
      spaceId: mapped.spaceId,
      lastAt: new Date().toISOString(),
    });
  }
  if (mapped && mapped.spaceId !== ACTIVE_SPACE) {
    switchActiveSpaceAndReload(mapped.spaceId);
    return null;
  }
  clearSpaceReloadGuard();
  authSuppressed = false;
  cloudPending = false;
  try { sessionStorage.removeItem(JUST_LOCKED_KEY); } catch { /* ignore */ }
  if (isAllowedCloudUser(user) && String(user.uid) !== OWNER_UID) {
    setAuthProvider('google');
    setGateOk();
  } else if (String(user.uid) === OWNER_UID && isPinCloudFallbackEnabled()) {
    setAuthProvider('pin');
    setGateOk();
  }
  notifySkipAuthWatchers();
  return user;
}

/**
 * Flush Firestore SDK queue (~5s) then replay pnote_pending_writes.
 * Call when opening the login/relink sheet — not inside the Google click
 * before popup (iOS user-gesture).
 */
export async function flushBeforeGoogleSwitch() {
  const hook = syncTestHook();
  if (hook && typeof hook.flushBeforeGoogleSwitch === 'function') {
    try { await hook.flushBeforeGoogleSwitch(); } catch { /* ignore */ }
  }
  try {
    if (auth?.currentUser && !hookSkipsAuth()) {
      const db = getDb();
      await Promise.race([
        waitForPendingWrites(db),
        new Promise((resolve) => setTimeout(resolve, FLUSH_OWNER_TIMEOUT_MS)),
      ]);
    }
  } catch {
    /* timeout / not inited — pending-writes replay still runs */
  }
  if (pendingWritesFlushFn) {
    try { await pendingWritesFlushFn(); } catch { /* ignore */ }
  }
}

async function handleGooglePopupFailure(error, provider) {
  const code = error?.code || '';
  const popupFail = code === 'auth/popup-blocked'
    || code === 'auth/operation-not-supported-in-this-environment';
  if (!popupFail) throw mapAuthError(error);

  if (isStandalonePwa()) {
    const err = new Error(
      isPinCloudFallbackEnabled()
        ? 'เปิด Google ในแอปไม่ได้ · ใช้รหัส PIN แทนได้ชั่วคราว'
        : 'เปิด Google ในแอปไม่ได้ · ลองใหม่จากปุ่มเข้าด้วย Google',
    );
    err.code = 'standalone_popup_failed';
    throw err;
  }

  try {
    sessionStorage.setItem(GOOGLE_REDIRECT_FLAG, '1');
  } catch {
    /* ignore */
  }
  await signInWithRedirect(auth, provider);
  return null;
}

/**
 * Google popup only. Never signInWithRedirect in standalone PWA.
 * Caller must not await anything else before this on iOS (Firebase pre-inited).
 * @param {{ loginHint?: string, selectAccount?: boolean }} [opts]
 */
export function startGoogleLogin(opts = {}) {
  const hook = syncTestHook();
  if (hook && typeof hook.startGoogleLogin === 'function') {
    return Promise.resolve(hook.startGoogleLogin(opts))
      .then((user) => adoptCloudUser(user, { enforceAllowlist: true }));
  }
  if (hook && hook.skipAuth) {
    return Promise.resolve(adoptCloudUser(fakeTestUser(), { enforceAllowlist: true }));
  }
  if (!auth) {
    return Promise.reject(new Error('กำลังเตรียมการเข้าสู่ระบบ · แตะอีกครั้ง'));
  }
  const provider = buildGoogleProvider(opts);
  return signInWithPopup(auth, provider)
    .then((cred) => adoptCloudUser(cred?.user || null, { enforceAllowlist: true }))
    .catch((err) => handleGooglePopupFailure(err, provider));
}

/**
 * Exchange PIN for a Firebase custom-token session.
 * @returns {Promise<import('firebase/auth').User|null>}
 */
export async function exchangePinForSession(pin) {
  const hook = syncTestHook();
  if (hook && hook.skipAuth) {
    return fakeTestUser();
  }
  if (hook && typeof hook.exchangePinForSession === 'function') {
    const user = await hook.exchangePinForSession(pin);
    return adoptCloudUser(user, { enforceAllowlist: true });
  }
  if (!isPinCloudFallbackEnabled()) {
    cloudPending = true;
    return null;
  }
  try {
    await initFirebase();
    const res = await fetch(`${apiBase()}/api/auth/pin`, {
      method: 'POST',
      mode: 'cors',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: String(pin || '') }),
    });
    if (res.status === 401 || res.status === 429 || !res.ok) {
      cloudPending = true;
      return null;
    }
    const data = await res.json();
    const customToken = data?.customToken;
    if (!customToken) {
      cloudPending = true;
      return null;
    }
    const cred = await signInWithCustomToken(auth, customToken);
    return adoptCloudUser(cred.user);
  } catch {
    cloudPending = true;
    return null;
  }
}

/**
 * Unlock with PIN (cloud fallback). Never call /api/auth/pin when the flag is off.
 * @returns {Promise<boolean>}
 */
export async function unlockWithPin(raw) {
  if (!isPinCloudFallbackEnabled()) return false;
  const pin = String(raw ?? '').trim();
  if (!pin) return false;

  const hook = syncTestHook();
  if (hook && typeof hook.verifyPin === 'function') {
    const ok = await hook.verifyPin(pin);
    if (!ok) return false;
    markUnlockedLocally(pin);
    notifySkipAuthWatchers();
    return true;
  }

  const hasVerifier = Boolean(readVerifier());
  if (hasVerifier) {
    const localOk = await verifyLocalPin(pin);
    if (localOk) {
      markUnlockedLocally(pin);
      notifySkipAuthWatchers();
      if (!auth?.currentUser) {
        void exchangePinForSession(pin);
      }
      return true;
    }
  }

  try {
    await initFirebase();
    const res = await fetch(`${apiBase()}/api/auth/pin`, {
      method: 'POST',
      mode: 'cors',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    if (res.status === 401) {
      throw new Error('รหัสไม่ถูกต้อง');
    }
    if (res.status === 429) {
      throw new Error('ลองผิดหลายครั้ง · รอสักครู่แล้วลองใหม่');
    }
    if (!res.ok) {
      throw new Error(
        hasVerifier
          ? 'รหัสไม่ถูกต้อง'
          : 'ต้องต่อเน็ตเพื่อปลดล็อกครั้งแรก',
      );
    }
    const data = await res.json();
    const customToken = data?.customToken;
    if (!customToken) {
      throw new Error('ต้องต่อเน็ตเพื่อปลดล็อกครั้งแรก');
    }
    const cred = await signInWithCustomToken(auth, customToken);
    await writeVerifier(pin);
    markUnlockedLocally(pin);
    await adoptCloudUser(cred.user);
    return true;
  } catch (err) {
    if (
      err?.message === 'รหัสไม่ถูกต้อง' ||
      err?.message === 'ลองผิดหลายครั้ง · รอสักครู่แล้วลองใหม่' ||
      err?.message === 'ต้องต่อเน็ตเพื่อปลดล็อกครั้งแรก'
    ) {
      throw err;
    }
    if (!hasVerifier) {
      throw new Error('ต้องต่อเน็ตเพื่อปลดล็อกครั้งแรก');
    }
    throw new Error('รหัสไม่ถูกต้อง');
  }
}

export function clearPinUnlock() {
  try {
    store.removeItem(GATE_KEY);
  } catch {
    /* ignore */
  }
  pendingPin = null;
}

async function migrateV1Marker() {
  const pin = v1Suffix();
  if (!pin) return;
  if (!isPinCloudFallbackEnabled()) return;
  if (!readVerifier()) {
    try {
      await writeVerifier(pin);
    } catch {
      /* ignore */
    }
  }
  const user = await exchangePinForSession(pin);
  if (user) {
    setGateOk();
    pendingPin = null;
  }
}

/** Drop persisted Firebase anonymous sessions (build 353); rules deny anon. */
async function dropStaleAnonymous() {
  if (!auth?.currentUser?.isAnonymous) return false;
  try {
    await firebaseSignOut(auth);
  } catch {
    /* ignore */
  }
  return true;
}

async function ensureCloudSession() {
  const hook = syncTestHook();
  if (hook && hook.skipAuth) {
    return fakeTestUser();
  }
  await initFirebase();
  await dropStaleAnonymous();
  if (auth.currentUser) {
    if (isAllowedCloudUser(auth.currentUser)) {
      return adoptCloudUser(auth.currentUser);
    }
    await rejectUnauthorizedUser(auth.currentUser);
    return null;
  }

  const pin = pendingPin || v1Suffix();
  if (!pin || !isPinCloudFallbackEnabled()) {
    cloudPending = true;
    return null;
  }
  return exchangePinForSession(pin);
}

/**
 * PIN/Google unlocked locally but cloud session missing — or PIN-era device
 * that should switch to Google (iPhone nudge).
 */
export function needsCloudRelink() {
  return shouldOfferCloudRelink({
    unlocked: isPinUnlocked(),
    skipAuth: hookSkipsAuth(),
    provider: getAuthProvider(),
    authReady: isAuthStateSettled(),
    currentUserAllowed: isAllowedCloudUser(auth?.currentUser),
  });
}

export function isAuthRedirectPending() {
  try {
    return sessionStorage.getItem(GOOGLE_REDIRECT_FLAG) === '1';
  } catch {
    return false;
  }
}

export async function handleAuthRedirect() {
  const hook = syncTestHook();
  if (hook && hook.skipAuth) return null;
  if (!isAuthRedirectPending()) return null;
  await initFirebase();
  try {
    const cred = await Promise.race([
      getRedirectResult(auth),
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error('redirect_timeout')), REDIRECT_RESULT_TIMEOUT_MS);
      }),
    ]);
    try { sessionStorage.removeItem(GOOGLE_REDIRECT_FLAG); } catch { /* ignore */ }
    if (!cred?.user) return null;
    return adoptCloudUser(cred.user, { enforceAllowlist: true });
  } catch (err) {
    try { sessionStorage.removeItem(GOOGLE_REDIRECT_FLAG); } catch { /* ignore */ }
    if (String(err?.message || '') === 'redirect_timeout') return null;
    throw mapAuthError(err);
  }
}

/**
 * Unlock with PIN then ensure a Firebase custom-token session for Firestore.
 * @param {string} [pin] — if omitted, uses already-unlocked gate from localStorage
 */
export async function startLogin(pin) {
  try {
    if (pin != null && String(pin).length) {
      const ok = await unlockWithPin(pin);
      if (!ok) {
        throw new Error('รหัสไม่ถูกต้อง');
      }
    } else if (!isPinUnlocked()) {
      throw new Error('ใส่รหัสก่อน');
    } else if (String(store.getItem(GATE_KEY) || '').indexOf('v1:') === 0) {
      await migrateV1Marker();
    }
    authSuppressed = false;
    const user = await ensureCloudSession();
    return user;
  } catch (error) {
    if (
      error?.message === 'รหัสไม่ถูกต้อง' ||
      error?.message === 'ใส่รหัสก่อน' ||
      error?.message === 'ลองผิดหลายครั้ง · รอสักครู่แล้วลองใหม่' ||
      error?.message === 'ต้องต่อเน็ตเพื่อปลดล็อกครั้งแรก'
    ) {
      throw error;
    }
    throw mapAuthError(error);
  }
}

/** Returns current session user only when the app is unlocked. */
export async function getAllowedUser() {
  if (!isPinUnlocked() || authSuppressed) return null;
  try {
    if (String(store.getItem(GATE_KEY) || '').indexOf('v1:') === 0) {
      await migrateV1Marker();
    }
    const user = await ensureCloudSession();
    if (hookSkipsAuth()) return user;
    if (user && !isAllowedCloudUser(user)) {
      await rejectUnauthorizedUser(user);
      return null;
    }
    return user;
  } catch (error) {
    console.warn('getAllowedUser session failed', error);
    return null;
  }
}

export function watchAuth(callback) {
  const hook = syncTestHook();
  if (hook && hook.skipAuth) {
    const emit = () => {
      if (authSuppressed || !isPinUnlocked()) {
        callback(null);
        return;
      }
      callback(fakeTestUser());
    };
    Promise.resolve().then(emit);
    skipAuthWatchers.add(emit);
    return () => { skipAuthWatchers.delete(emit); };
  }
  return onAuthStateChanged(auth, async (user) => {
    if (authSuppressed || !isPinUnlocked()) {
      callback(null);
      return;
    }
    if (user && user.isAnonymous) {
      await dropStaleAnonymous();
      return;
    }
    if (user && !isAllowedCloudUser(user)) {
      await rejectUnauthorizedUser(user);
      callback(null);
      return;
    }
    if (!user) {
      try {
        const next = await ensureCloudSession();
        if (authSuppressed || !isPinUnlocked()) {
          callback(null);
          return;
        }
        callback(next);
      } catch {
        callback(null);
      }
      return;
    }
    const adopted = await adoptCloudUser(user);
    if (!adopted) {
      callback(null);
      return;
    }
    callback(adopted);
  });
}

/**
 * Sign out Firebase, clear provider marker, show Google login.
 * Local notes and pending writes stay.
 */
export async function signOut() {
  authSuppressed = true;
  clearPinUnlock();
  clearAuthProvider();
  try {
    sessionStorage.setItem(JUST_LOCKED_KEY, '1');
  } catch {
    /* ignore */
  }
  notifySkipAuthWatchers();
  const hook = syncTestHook();
  if (hook && hook.skipAuth) return;
  await initFirebase();
  try {
    await firebaseSignOut(auth);
  } catch {
    /* ignore */
  }
}
