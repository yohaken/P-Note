import { CONFIG } from './config.js?v=381';
import { store } from './account-scope.js?v=381';

export const AUTH_PROVIDER_KEY = 'pnote_auth_provider';
export const REJECTED_ACCOUNT_MSG = 'บัญชีนี้ไม่ได้รับอนุญาต';
export const OWNER_UID = 'pnote-owner';

/** Local keys that auth reject / Google switch must never wipe. */
export const PRESERVE_ON_AUTH_REJECT = ['pnote_local_data', 'pnote_pending_writes'];

/**
 * Cloud PIN fallback (`POST /api/auth/pin` → uid pnote-owner).
 * Turn off 7 days after Google works on the iPhone PWA — do not flip here.
 */
export function isPinCloudFallbackEnabled() {
  return CONFIG.PIN_CLOUD_FALLBACK_ENABLED !== false;
}

export function isStandalonePwa() {
  try {
    if (typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)')?.matches) {
      return true;
    }
  } catch {
    /* ignore */
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.standalone === true) return true;
  } catch {
    /* ignore */
  }
  return false;
}

export function allowedEmails() {
  const list = Array.isArray(CONFIG.ALLOWED_EMAILS) ? CONFIG.ALLOWED_EMAILS : [];
  return list.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean);
}

export function getAuthProvider() {
  try {
    return String(store.getItem(AUTH_PROVIDER_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setAuthProvider(value) {
  try {
    const v = String(value || '').trim();
    if (!v) store.removeItem(AUTH_PROVIDER_KEY);
    else store.setItem(AUTH_PROVIDER_KEY, v);
  } catch {
    /* ignore */
  }
}

export function clearAuthProvider() {
  setAuthProvider('');
}

function hasGoogleProvider(user) {
  if (!user) return false;
  if (String(user.providerId || '') === 'google.com') return true;
  const rows = Array.isArray(user.providerData) ? user.providerData : [];
  return rows.some((p) => p && String(p.providerId || '') === 'google.com');
}

/**
 * Cloud session allowlist:
 * (a) uid pnote-owner while PIN cloud fallback is enabled
 * (b) ALLOWED_EMAILS + emailVerified + google.com provider
 */
export function isAllowedCloudUser(user, opts = {}) {
  if (!user || typeof user !== 'object') return false;
  if (user.isAnonymous) return false;
  const pinFallback = opts.pinFallback !== undefined
    ? Boolean(opts.pinFallback)
    : isPinCloudFallbackEnabled();
  if (String(user.uid || '') === OWNER_UID) return pinFallback;
  const email = String(user.email || '').trim().toLowerCase();
  if (!email || !allowedEmails().includes(email)) return false;
  if (user.emailVerified !== true) return false;
  return hasGoogleProvider(user);
}

/**
 * When to show the relink chip / "เข้าด้วย Google" nudge.
 * PIN-era devices always nudge. Google marker with no session after Auth is ready also nudges.
 */
export function shouldOfferCloudRelink({
  unlocked,
  skipAuth,
  provider,
  authReady,
  currentUserAllowed,
} = {}) {
  if (!unlocked || skipAuth) return false;
  if (currentUserAllowed && provider === 'google') return false;
  if (provider === 'google') {
    if (!authReady) return false;
    return !currentUserAllowed;
  }
  return true;
}

