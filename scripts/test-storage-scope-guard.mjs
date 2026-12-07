/**
 * Build 382 — static guard: raw localStorage only in allowed files;
 * SHARED_SPACE_ID not used as a silent fallback outside account-scope / remote.
 *
 *   node scripts/test-storage-scope-guard.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');

const ALLOWED_LOCALSTORAGE_FILES = new Set([
  'js/account-scope.js',
  'js/cache-bootstrap.js',
  // read-only theme bootstrap for anatomy.html (pnote_active_space + pnote_settings, no writes)
  'js/anatomy-theme.js',
  // read-only theme bootstrap for chem.html (pnote_active_space + pnote_settings, no writes)
  'js/chem-theme.js',
  'note.html',
]);

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === 'data') continue;
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(js|html)$/.test(name)) out.push(p);
  }
  return out;
}

const reItem = /localStorage\.(getItem|setItem|removeItem)\s*\(/g;
const offenders = [];
for (const file of walk(FRONTEND)) {
  const rel = path.relative(FRONTEND, file).split(path.sep).join('/');
  const src = fs.readFileSync(file, 'utf8');
  if (!reItem.test(src)) continue;
  reItem.lastIndex = 0;
  if (ALLOWED_LOCALSTORAGE_FILES.has(rel)) continue;
  const hits = [...src.matchAll(reItem)].map((m) => m[0]);
  offenders.push({ rel, hits: hits.length });
}

assert(offenders.length === 0, `no raw localStorage outside allowlist (${offenders.map((o) => o.rel).join(', ') || 'none'})`);

const noteHtml = fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8');
assert(
  /pnote_active_space/.test(noteHtml) && /pnote_settings::/.test(noteHtml),
  'earlyAppIcon scopes pnote_settings via pnote_active_space',
);
assert(
  /earlyPinGate[\s\S]*pnote_gate/.test(noteHtml),
  'earlyPinGate still uses device gate keys',
);

// SHARED_SPACE_ID fallback guard: "|| SHARED_SPACE_ID" should only appear in
// account-scope / remote (and tests). Soft check during step 2 — step 3 removes app.js fallbacks.
const soft = [];
for (const file of walk(path.join(FRONTEND, 'js'))) {
  const rel = path.relative(FRONTEND, file).split(path.sep).join('/');
  if (rel === 'js/account-scope.js' || rel === 'js/remote.js') continue;
  const src = fs.readFileSync(file, 'utf8');
  if (/\|\|\s*SHARED_SPACE_ID\b/.test(src)) soft.push(rel);
}
console.log('info: || SHARED_SPACE_ID remaining outside account-scope/remote:', soft.join(', ') || 'none');

if (failed) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nPASS test-storage-scope-guard');
