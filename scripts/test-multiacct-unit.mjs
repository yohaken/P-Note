/**
 * Build 382 — multi-account space mapping + scoped storage + backend canAccessSpace.
 * No live PIN, no tokens, no Firestore writes.
 *
 *   node scripts/test-multiacct-unit.mjs
 */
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

const memStore = Object.create(null);
globalThis.localStorage = {
  getItem(k) { return Object.prototype.hasOwnProperty.call(memStore, k) ? memStore[k] : null; },
  setItem(k, v) { memStore[k] = String(v); },
  removeItem(k) { delete memStore[k]; },
  clear() { for (const k of Object.keys(memStore)) delete memStore[k]; },
};

const BUILD = (await import('node:fs')).readFileSync(
  path.join(ROOT, 'frontend/note.html'),
  'utf8',
).match(/pnote-build" content="(\d+)"/)?.[1] || '397';
const { CONFIG } = await import(`${pathToFileURL(path.join(ROOT, 'frontend/js/config.js')).href}?v=${BUILD}`);
const scope = await import(`${pathToFileURL(path.join(ROOT, 'frontend/js/account-scope.js')).href}?v=${BUILD}`);
const {
  isGmailEmail,
  isGmailUser,
  spaceForUser,
  SHARED_SPACE_ID,
  OWNER_UID,
  SPACE_RE,
  DEVICE_KEYS,
  scopedKey,
  store,
  listAccounts,
  rememberAccount,
  ACTIVE_SPACE_KEY,
} = scope;
const {
  isOwner,
  isGmailToken,
  canAccessSpace,
} = await import(pathToFileURL(path.join(ROOT, 'backend/src/middleware/auth.js')).href);

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

function gmail(email, extra = {}) {
  return {
    uid: extra.uid || `uid-${email.split('@')[0]}`,
    email,
    emailVerified: extra.emailVerified !== undefined ? extra.emailVerified : true,
    isAnonymous: false,
    providerData: extra.providerData || [{ providerId: 'google.com' }],
    ...extra,
  };
}

assert(CONFIG.MULTI_ACCOUNT_ENABLED === true, 'MULTI_ACCOUNT_ENABLED default true');
assert(CONFIG.PIN_CLOUD_FALLBACK_ENABLED === true, 'PIN_CLOUD_FALLBACK_ENABLED stays true');

assert(isGmailEmail('yohaken@gmail.com') === true, 'isGmailEmail owner');
assert(isGmailEmail('Other@GMAIL.com') === true, 'isGmailEmail case');
assert(isGmailEmail('x@googlemail.com') === false, 'reject googlemail');
assert(isGmailEmail('x@company.com') === false, 'reject workspace');
assert(isGmailEmail('x@gmail.com.evil.com') === false, 'reject evil suffix');
assert(isGmailEmail('x@notgmail.com') === false, 'reject notgmail');
assert(isGmailEmail('x@gmail.co') === false, 'reject gmail.co');

const ownerG = gmail('yohaken@gmail.com', { uid: 'google-owner' });
const otherG = gmail('other@gmail.com', { uid: 'AbCdEfGhIjKlMnOpQrStUvWxYz12' });
const otherCase = gmail('Other@GMAIL.com', { uid: 'caseUid012345678901234567890' });
const workspace = gmail('x@company.com', { uid: 'ws-uid' });
const googlemail = gmail('x@googlemail.com', { uid: 'gm-uid' });
const unverified = gmail('other@gmail.com', { uid: 'uv', emailVerified: false });
const password = gmail('other@gmail.com', { uid: 'pw', providerData: [{ providerId: 'password' }] });
const pin = { uid: OWNER_UID, isAnonymous: false };

assert(isGmailUser(ownerG) === true, 'isGmailUser owner');
assert(isGmailUser(otherG) === true, 'isGmailUser other gmail');
assert(isGmailUser(workspace) === false, 'isGmailUser workspace false');
assert(isGmailUser(googlemail) === false, 'isGmailUser googlemail false');
assert(isGmailUser(unverified) === false, 'isGmailUser unverified false');
assert(isGmailUser(password) === false, 'isGmailUser password false');
assert(isGmailUser(null) === false, 'isGmailUser null');
assert(isGmailUser({ uid: 'a', isAnonymous: true }) === false, 'isGmailUser anonymous');

assert(
  JSON.stringify(spaceForUser(ownerG)) === JSON.stringify({ spaceId: SHARED_SPACE_ID, role: 'owner' }),
  'owner gmail → shared',
);
assert(
  JSON.stringify(spaceForUser(pin, { pinFallback: true })) === JSON.stringify({ spaceId: SHARED_SPACE_ID, role: 'owner' }),
  'pnote-owner → shared',
);
assert(spaceForUser(pin, { pinFallback: false }) === null, 'pnote-owner rejected when fallback off');
assert(
  JSON.stringify(spaceForUser(otherG)) === JSON.stringify({ spaceId: `sp-u-${otherG.uid}`, role: 'user' }),
  'other gmail → sp-u-{uid}',
);
assert(
  JSON.stringify(spaceForUser(otherCase)) === JSON.stringify({ spaceId: `sp-u-${otherCase.uid}`, role: 'user' }),
  'Other@GMAIL.com → user space',
);
assert(spaceForUser(workspace) === null, 'workspace rejected');
assert(spaceForUser(googlemail) === null, 'googlemail rejected');
assert(spaceForUser(unverified) === null, 'unverified rejected');
assert(spaceForUser(password) === null, 'password provider rejected');
assert(spaceForUser(null) === null, 'null rejected');
assert(spaceForUser({ uid: 'x', isAnonymous: true }) === null, 'anonymous rejected');

assert(SPACE_RE.test(`sp-u-${otherG.uid}`) === true, 'sp-u-* matches SPACE_RE');
assert(SPACE_RE.test(SHARED_SPACE_ID) === true, 'shared matches SPACE_RE');

CONFIG.MULTI_ACCOUNT_ENABLED = false;
assert(spaceForUser(otherG) === null, 'MULTI_ACCOUNT_ENABLED=false rejects other gmail');
assert(
  JSON.stringify(spaceForUser(ownerG)) === JSON.stringify({ spaceId: SHARED_SPACE_ID, role: 'owner' }),
  'MULTI_ACCOUNT_ENABLED=false keeps owner',
);
CONFIG.MULTI_ACCOUNT_ENABLED = true;

assert(scopedKey('pnote_local_data') === 'pnote_local_data', 'scopedKey identity on shared ACTIVE_SPACE');
assert(DEVICE_KEYS.has(ACTIVE_SPACE_KEY) === true, 'active space is device key');
assert(DEVICE_KEYS.has('pnote_local_data') === false, 'local data is scoped');

// Accounts list
localStorage.clear();
rememberAccount({ uid: 'u1', email: 'a@gmail.com', spaceId: 'sp-u-u1aaaaaaaaaaaaaaaaaaaaaa', lastAt: '2026-01-02T00:00:00.000Z' });
rememberAccount({ uid: 'u2', email: 'b@gmail.com', spaceId: 'sp-u-u2bbbbbbbbbbbbbbbbbbbbbb', lastAt: '2026-01-03T00:00:00.000Z' });
rememberAccount({ uid: 'u1', email: 'a@gmail.com', spaceId: 'sp-u-u1aaaaaaaaaaaaaaaaaaaaaa', lastAt: '2026-01-04T00:00:00.000Z' });
const accts = listAccounts();
assert(accts.length === 2, 'accounts dedupe by uid');
assert(accts[0].uid === 'u1' && accts[0].lastAt.startsWith('2026-01-04'), 'newest first');
assert(Object.keys(accts[0]).sort().join(',') === 'email,lastAt,spaceId,uid', 'account fields only uid,email,spaceId,lastAt');
rememberAccount({ uid: 'bad', email: 'x@gmail.com', spaceId: 'nope', lastAt: 'x' });
assert(listAccounts().every((a) => SPACE_RE.test(a.spaceId)), 'malformed space dropped');

store.setItem('pnote_local_data', '{"v":1}');
assert(localStorage.getItem('pnote_local_data') === '{"v":1}', 'store writes unprefixed on shared');
assert(store.getItem('pnote_local_data') === '{"v":1}', 'store reads unprefixed on shared');

// Backend
const ownerTok = { uid: OWNER_UID, email: 'yohaken@gmail.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } };
const ownerGmailTok = { uid: 'google-owner', email: 'yohaken@gmail.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } };
const userTok = { uid: otherG.uid, email: 'other@gmail.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } };
const userTok2 = { uid: 'otherUid22222222222222222222', email: 'c@gmail.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } };
const wsTok = { uid: 'ws', email: 'x@company.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } };

assert(isOwner(ownerTok) === true, 'backend isOwner pin');
assert(isOwner(ownerGmailTok) === true, 'backend isOwner owner email');
assert(isGmailToken(userTok) === true, 'isGmailToken user');
assert(isGmailToken(wsTok) === false, 'isGmailToken workspace false');
assert(isGmailToken({ ...userTok, email_verified: false }) === false, 'isGmailToken unverified false');
assert(isGmailToken({ ...userTok, firebase: { sign_in_provider: 'password' } }) === false, 'isGmailToken password false');

assert(canAccessSpace(ownerTok, SHARED_SPACE_ID) === true, 'owner → shared ✓');
assert(canAccessSpace(ownerTok, `sp-u-${otherG.uid}`) === false, 'owner → sp-u-x ✗');
assert(canAccessSpace(userTok, `sp-u-${otherG.uid}`) === true, 'user → own ✓');
assert(canAccessSpace(userTok, SHARED_SPACE_ID) === false, 'user → shared ✗');
assert(canAccessSpace(userTok, `sp-u-${userTok2.uid}`) === false, 'user → other user ✗');
assert(canAccessSpace(userTok, 'sp-legacy-abcdef') === false, 'user → legacy ✗');
assert(canAccessSpace(ownerTok, 'sp-legacy-abcdef') === true, 'owner → legacy ✓');
assert(canAccessSpace(wsTok, `sp-u-ws`) === false, 'workspace token denied');

if (failed) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nPASS test-multiacct-unit');
