/**
 * note.html exercise deep link: `note.html#exercise=<id>`.
 * `<id>` is an EXERCISE_DB id (free-exercise-db, e.g. "Low_Cable_Crossover") or an app library id
 * ("cable-fly-low-high", "db-…"). The `exercise=` prefix keeps the hash namespaced; note.html uses no other hash.
 * No imports: anatomy.html builds hrefs with it without loading the app.
 */
export const EXERCISE_HASH_KEY = 'exercise';

export function exerciseLinkHref(id, page = 'note.html') {
  return `${page}#${EXERCISE_HASH_KEY}=${encodeURIComponent(String(id || ''))}`;
}

/** @returns {string|null} the id from `#exercise=<id>`, or null for any other hash. */
export function parseExerciseHash(hash) {
  const m = /^#?exercise=([^&#]+)$/.exec(String(hash || ''));
  if (!m) return null;
  let id;
  try {
    id = decodeURIComponent(m[1]).trim();
  } catch {
    return null;
  }
  return id && id.length <= 120 && /^[\w.()\-]+$/.test(id) ? id : null;
}
