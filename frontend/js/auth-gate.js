import { CONFIG } from './config.js?v=394';
import {
  OWNER_UID,
  isGmailUser,
  spaceForUser,
  store,
} from './account-scope.js?v=394';

export { OWNER_UID };
export const AUTH_PROVIDER_KEY = 'pnote_auth_provider';
export const REJECTED_ACCOUNT_MSG = 'บัญชีนี้ไม่ได้รับอนุญาต';
export const REJECTED_NON_GMAIL_MSG = 'บัญชีนี้ไม่ได้รับอนุญาต · ใช้ได้เฉพาะ @gmail.com';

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

/**
 * Cloud session allowlist: any identity that maps to a space
 * (owner / PIN / verified Gmail). Non-Gmail and unverified stay rejected.
 */
export function isAllowedCloudUser(user, opts = {}) {
  return spaceForUser(user, opts) !== null;
}

/** Prefer the non-Gmail copy when the identity is not a verified consumer Gmail. */
export function rejectMessageForUser(user) {
  if (user && isGmailUser(user) && CONFIG.MULTI_ACCOUNT_ENABLED === false) {
    return REJECTED_ACCOUNT_MSG;
  }
  if (user && !isGmailUser(user) && String(user.uid || '') !== OWNER_UID) {
    return REJECTED_NON_GMAIL_MSG;
  }
  return REJECTED_ACCOUNT_MSG;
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
