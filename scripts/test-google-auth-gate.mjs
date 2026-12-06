/**
 * BUILD 368 — Google allowlist + PIN fallback flag + backend isOwner.
 * No live PIN, no tokens, no Firestore writes.
 *
 *   node scripts/test-google-auth-gate.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

globalThis.window = globalThis.window || {
  location: { hostname: 'localhost' },
  matchMedia: () => ({ matches: false }),
};
try {
  if (!globalThis.navigator) globalThis.navigator = { standalone: false };
} catch {
  /* Node 25+ navigator is read-only */
}
try {
  if (!globalThis.localStorage) {
    globalThis.localStorage = {
      _s: Object.create(null),
      getItem(k) { return Object.prototype.hasOwnProperty.call(this._s, k) ? this._s[k] : null; },
      setItem(k, v) { this._s[k] = String(v); },
      removeItem(k) { delete this._s[k]; },
    };
  }
} catch {
  /* ignore */
}

const { CONFIG } = await import(`${pathToFileURL(path.join(ROOT, 'frontend/js/config.js')).href}?v=390`);
const {
  PRESERVE_ON_AUTH_REJECT,
  REJECTED_ACCOUNT_MSG,
  isAllowedCloudUser,
  isPinCloudFallbackEnabled,
  isStandalonePwa,
  shouldOfferCloudRelink,
} = await import(`${pathToFileURL(path.join(ROOT, 'frontend/js/auth-gate.js')).href}?v=390`);
const { isOwner } = await import(pathToFileURL(path.join(ROOT, 'backend/src/middleware/auth.js')).href);

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

const allowedGoogle = {
  uid: 'google-allowed-test',
  email: 'yohaken@gmail.com',
  emailVerified: true,
  isAnonymous: false,
  providerData: [{ providerId: 'google.com' }],
};
const otherGoogle = {
  uid: 'google-other-test',
  email: 'other.person@gmail.com',
  emailVerified: true,
  isAnonymous: false,
  providerData: [{ providerId: 'google.com' }],
};
const unverified = {
  ...allowedGoogle,
  uid: 'google-unverified',
  emailVerified: false,
};
const owner = { uid: 'pnote-owner', isAnonymous: false };

assert(isAllowedCloudUser(allowedGoogle) === true, 'allowed Google yohaken@gmail.com');
assert(isAllowedCloudUser(otherGoogle) === true, 'other Gmail allowed (own space)');
assert(isAllowedCloudUser(unverified) === false, 'unverified allowed-email rejected');
assert(isAllowedCloudUser({ ...allowedGoogle, providerData: [] }) === false, 'no google.com provider rejected');
assert(isAllowedCloudUser(owner, { pinFallback: true }) === true, 'pnote-owner allowed while fallback on');
assert(isAllowedCloudUser(owner, { pinFallback: false }) === false, 'pnote-owner rejected while fallback off');
assert(isAllowedCloudUser({ uid: 'sync-test-user', isAnonymous: true }) === false, 'anonymous rejected');
assert(
  isAllowedCloudUser({
    uid: 'ws',
    email: 'x@company.com',
    emailVerified: true,
    isAnonymous: false,
    providerData: [{ providerId: 'google.com' }],
  }) === false,
  'Workspace Google rejected',
);

CONFIG.PIN_CLOUD_FALLBACK_ENABLED = false;
assert(isPinCloudFallbackEnabled() === false, 'flag false hides PIN fallback');
assert(isAllowedCloudUser(owner) === false, 'owner denied when flag false');
CONFIG.PIN_CLOUD_FALLBACK_ENABLED = true;
assert(isPinCloudFallbackEnabled() === true, 'flag true keeps PIN fallback');

assert(isStandalonePwa() === false, 'node env is not standalone PWA');
assert(REJECTED_ACCOUNT_MSG === 'บัญชีนี้ไม่ได้รับอนุญาต', 'Thai reject copy');
assert(
  PRESERVE_ON_AUTH_REJECT.includes('pnote_local_data')
    && PRESERVE_ON_AUTH_REJECT.includes('pnote_pending_writes'),
  'reject must preserve local data + pending writes',
);

assert(isOwner({ uid: 'pnote-owner' }) === true, 'backend isOwner pnote-owner');
assert(
  isOwner({ uid: 'google-allowed-test', email: 'yohaken@gmail.com', email_verified: true }) === true,
  'backend isOwner verified yohaken@gmail.com',
);
assert(
  isOwner({ uid: 'google-other-test', email: 'other.person@gmail.com', email_verified: true }) === false,
  'backend isOwner other email denied',
);
assert(
  isOwner({ uid: 'x', email: 'yohaken@gmail.com', email_verified: false }) === false,
  'backend isOwner unverified email denied',
);

const authSrc = fs.readFileSync(path.join(ROOT, 'frontend/js/auth.js'), 'utf8');
assert(!/removeItem\(\s*['"]pnote_local_data['"]/.test(authSrc), 'auth.js never wipes pnote_local_data');
assert(!/removeItem\(\s*['"]pnote_pending_writes['"]/.test(authSrc), 'auth.js never wipes pnote_pending_writes');
assert(!/PNOTE_PIN_SHA256/.test(authSrc), 'no PIN hash env name in client auth');
assert(authSrc.includes('signInWithPopup'), 'uses popup');
assert(authSrc.includes('isStandalonePwa()'), 'standalone PWA guard present');
assert(authSrc.includes('signInWithRedirect'), 'redirect exists only as non-standalone fallback');


assert(shouldOfferCloudRelink({ unlocked: false, skipAuth: false, provider: 'pin', authReady: true, currentUserAllowed: false }) === false, 'locked app no relink');
assert(shouldOfferCloudRelink({ unlocked: true, skipAuth: true, provider: 'pin', authReady: true, currentUserAllowed: false }) === false, 'skipAuth no relink');
assert(shouldOfferCloudRelink({ unlocked: true, skipAuth: false, provider: 'google', authReady: true, currentUserAllowed: true }) === false, 'allowed Google no relink');
assert(shouldOfferCloudRelink({ unlocked: true, skipAuth: false, provider: 'google', authReady: false, currentUserAllowed: false }) === false, 'Google before auth init no chip flash');
assert(shouldOfferCloudRelink({ unlocked: true, skipAuth: false, provider: 'google', authReady: true, currentUserAllowed: false }) === true, 'expired Google session offers relink');
assert(shouldOfferCloudRelink({ unlocked: true, skipAuth: false, provider: 'pin', authReady: true, currentUserAllowed: false }) === true, 'PIN-era device nudges Google');
assert(shouldOfferCloudRelink({ unlocked: true, skipAuth: false, provider: '', authReady: true, currentUserAllowed: false }) === true, 'legacy gate without provider nudges Google');

const dumped = JSON.stringify({ allowedGoogle, otherGoogle, owner, REJECTED_ACCOUNT_MSG });
assert(!/ya29\.|Bearer |customToken/.test(dumped), 'unit dump has no tokens');

if (failed) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nPASS test-google-auth-gate');
