/**
 * Multi-account space scoping (Build 382+).
 * Pure helpers — no Firebase imports; Node-importable for unit tests.
 */
import { CONFIG } from './config.js?v=388';

export const SHARED_SPACE_ID = 'sp-pnote-shared';
export const OWNER_UID = 'pnote-owner';
export const SPACE_RE = /^[A-Za-z0-9_-]{6,64}$/;
export const ACTIVE_SPACE_KEY = 'pnote_active_space';
export const ACCOUNTS_KEY = 'pnote_accounts';
export const MAX_ACCOUNTS = 6;

/** Device-level keys — never scoped by space. */
export const DEVICE_KEYS = new Set([
  ACTIVE_SPACE_KEY,
  ACCOUNTS_KEY,
  'pnote_active_build',
  'pnote_boot_retry_n',
  'pnote_gate',
  'pnote_gate_v',
  'pnote_auth_provider',
  'pnote_space_id',
  'calorie_space_id',
  'pnote_prev_space_id',
  'pnote-entry-mode',
]);

const GMAIL_RE = /^[^@\s]+@gmail\.com$/;

function multiAccountEnabled() {
  return CONFIG.MULTI_ACCOUNT_ENABLED !== false;
}

function allowedEmails() {
  const list = Array.isArray(CONFIG.ALLOWED_EMAILS) ? CONFIG.ALLOWED_EMAILS : [];
  return list.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean);
}

export function isGmailEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  return GMAIL_RE.test(e);
}

function hasGoogleProvider(user) {
  if (!user) return false;
  if (String(user.providerId || '') === 'google.com') return true;
  const rows = Array.isArray(user.providerData) ? user.providerData : [];
  return rows.some((p) => p && String(p.providerId || '') === 'google.com');
}

/** Verified consumer Gmail via Google provider. */
export function isGmailUser(user) {
  if (!user || typeof user !== 'object') return false;
  if (user.isAnonymous) return false;
  if (user.emailVerified !== true) return false;
  if (!hasGoogleProvider(user)) return false;
  return isGmailEmail(user.email);
}

/**
 * Map a signed-in identity to a space + role.
 * Returns null when the identity must be rejected.
 * When MULTI_ACCOUNT_ENABLED is false, only owner identities are accepted (Build 381).
 */
export function spaceForUser(user, opts = {}) {
  if (!user || typeof user !== 'object') return null;
  if (user.isAnonymous) return null;

  const pinFallback = opts.pinFallback !== undefined
    ? Boolean(opts.pinFallback)
    : CONFIG.PIN_CLOUD_FALLBACK_ENABLED !== false;

  if (String(user.uid || '') === OWNER_UID) {
    return pinFallback ? { spaceId: SHARED_SPACE_ID, role: 'owner' } : null;
  }

  if (!isGmailUser(user)) return null;

  const email = String(user.email || '').trim().toLowerCase();
  if (allowedEmails().includes(email)) {
    return { spaceId: SHARED_SPACE_ID, role: 'owner' };
  }

  if (!multiAccountEnabled()) return null;

  const uid = String(user.uid || '').trim();
  if (!uid) return null;
  const spaceId = `sp-u-${uid}`;
  if (!SPACE_RE.test(spaceId)) return null;
  return { spaceId, role: 'user' };
}

export function readActiveSpace() {
  try {
    const raw = String(localStorage.getItem(ACTIVE_SPACE_KEY) || '').trim();
    if (raw && SPACE_RE.test(raw)) return raw;
  } catch {
    /* ignore */
  }
  return SHARED_SPACE_ID;
}

export function writeActiveSpace(spaceId) {
  const id = String(spaceId || '').trim();
  if (!SPACE_RE.test(id)) {
    throw new Error(`invalid space id: ${id}`);
  }
  localStorage.setItem(ACTIVE_SPACE_KEY, id);
  return id;
}

/** Pinned once at module load — a page never changes space. */
export const ACTIVE_SPACE = readActiveSpace();

export function scopedKey(key) {
  const k = String(key || '');
  if (!k) return k;
  if (ACTIVE_SPACE === SHARED_SPACE_ID || DEVICE_KEYS.has(k)) return k;
  return `${k}::${ACTIVE_SPACE}`;
}

export const store = {
  getItem(key) {
    return localStorage.getItem(scopedKey(key));
  },
  setItem(key, value) {
    localStorage.setItem(scopedKey(key), value);
  },
  removeItem(key) {
    localStorage.removeItem(scopedKey(key));
  },
};

function sanitizeAccount(row) {
  if (!row || typeof row !== 'object') return null;
  const uid = String(row.uid || '').trim();
  const email = String(row.email || '').trim().toLowerCase();
  const spaceId = String(row.spaceId || '').trim();
  const lastAt = String(row.lastAt || '').trim();
  if (!uid || !email || !SPACE_RE.test(spaceId)) return null;
  return { uid, email, spaceId, lastAt: lastAt || new Date(0).toISOString() };
}

export function listAccounts() {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeAccount).filter(Boolean).slice(0, MAX_ACCOUNTS);
  } catch {
    return [];
  }
}

export function rememberAccount({ uid, email, spaceId, lastAt } = {}) {
  const entry = sanitizeAccount({
    uid,
    email,
    spaceId,
    lastAt: lastAt || new Date().toISOString(),
  });
  if (!entry) return listAccounts();
  const rest = listAccounts().filter((a) => a.uid !== entry.uid);
  const next = [entry, ...rest].slice(0, MAX_ACCOUNTS);
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}
