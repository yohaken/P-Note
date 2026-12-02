import { adminAuth } from '../firebaseAdmin.js';

export const OWNER_UID = 'pnote-owner';
export const OWNER_EMAIL = process.env.OWNER_EMAIL || 'yohaken@gmail.com';
export const USER_SPACE_RE = /^sp-u-(.+)$/;
const GMAIL_RE = /^[^@\s]+@gmail\.com$/;

export function isOwner(t) {
  return (
    t?.uid === OWNER_UID ||
    (t?.email === OWNER_EMAIL && t?.email_verified === true)
  );
}

/** Verified consumer Gmail via Google sign-in (token claims). */
export function isGmailToken(t) {
  if (!t || typeof t !== 'object') return false;
  if (t.email_verified !== true) return false;
  const signIn = String(t.firebase?.sign_in_provider || '').trim();
  if (signIn !== 'google.com') return false;
  const email = String(t.email || '').trim().toLowerCase();
  return GMAIL_RE.test(email);
}

/**
 * Owner identities reach shared + legacy ids (not sp-u-*).
 * Gmail users reach only spaces/sp-u-{own uid}.
 */
export function canAccessSpace(t, spaceId) {
  const id = String(spaceId || '').trim();
  if (!t || !id) return false;
  const m = USER_SPACE_RE.exec(id);
  if (m) {
    return t.uid === m[1] && isGmailToken(t);
  }
  return isOwner(t);
}

async function verifyBearer(req, res) {
  if (process.env.FIRESTORE_EMULATOR_HOST && process.env.PNOTE_DEV_SKIP_AUTH === '1') {
    return { uid: OWNER_UID };
  }

  const header = req.get('authorization') || '';
  const match = /^Bearer (.+)$/.exec(header);
  if (!match) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }

  try {
    return await adminAuth().verifyIdToken(match[1]);
  } catch {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
}

export async function requireOwner(req, res, next) {
  const decoded = await verifyBearer(req, res);
  if (!decoded) return;
  if (!isOwner(decoded)) {
    res.status(403).json({ error: 'forbidden' });
    return;
  }
  req.user = decoded;
  next();
}

/** Require the caller to own req.params.spaceId (or be owner for non-user spaces). */
export async function requireSpaceAccess(req, res, next) {
  const decoded = await verifyBearer(req, res);
  if (!decoded) return;
  const spaceId = String(req.params?.spaceId || '').trim();
  if (!canAccessSpace(decoded, spaceId)) {
    res.status(403).json({ error: 'forbidden' });
    return;
  }
  req.user = decoded;
  next();
}
