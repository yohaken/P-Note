/**
 * Build 374 — unit tests for frontend/js/format-num.js
 *
 *   node scripts/test-format-num.mjs
 */
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mod = await import(pathToFileURL(path.join(ROOT, 'frontend/js/format-num.js')).href);

const {
  formatCompactNumber,
  formatFullNumber,
  formatCompactSigned,
  formatTitleNumber,
  roundDisplay,
} = mod;

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

assert(roundDisplay(91.10000000001, 1) === 91.1, 'roundDisplay trims float residue');
assert(formatFullNumber(91.10000000001, { digits: 1 }) === '91.1', 'full 91.1 not 91.100000');
assert(formatFullNumber(84.8, { digits: 1 }) === '84.8', 'full 84.8');
assert(formatFullNumber(92, { digits: 1 }) === '92', 'full integer stays bare');
assert(formatFullNumber(1550, { digits: 0, group: true }) === '1,550', 'Thai grouping when full+group');

// Tight compact slots (plan §3)
assert(formatCompactNumber(1200, { tight: true }) === '1.2k', '1200 → 1.2k');
assert(formatCompactNumber(2000, { tight: true }) === '2k', '2000 → 2k');
assert(formatCompactNumber(11280, { tight: true }) === '11.3k', '11280 → 11.3k');
assert(formatCompactNumber(53006, { tight: true }) === '53k', '53006 → 53k');
assert(formatCompactNumber(-11280, { tight: true }) === '-11.3k', '−11280 → -11.3k');
assert(formatCompactNumber(999, { tight: true, digits: 0 }) === '999', '999 stays full under threshold');
assert(formatCompactNumber(22.1, { tight: false, digits: 1 }) === '22.1', 'comfortable keeps full');
assert(formatCompactNumber(84.8, { tight: false, digits: 1 }) === '84.8', 'body tile style');

assert(formatCompactSigned(11280, { digits: 0 }) === '+11.3k', 'signed compact positive');
assert(formatCompactSigned(-450, { digits: 0 }) === '-450', 'signed under threshold');
assert(formatCompactSigned(0, { digits: 0 }) === '0', 'signed zero');

assert(formatTitleNumber(11280, { digits: 0 }) === '11,280', 'title keeps full grouped');
assert(formatCompactNumber(1200, { tight: true, unit: '' }) === '1.2k', 'no unit glued by default');
assert(
  formatCompactNumber(null) === '' && formatCompactNumber(undefined) === '' && formatCompactNumber(NaN) === '',
  'non-finite → empty',
);

// At most 1 decimal in k form
assert(!/\.\d{2,}k/.test(formatCompactNumber(12345, { tight: true })), 'k form ≤1 decimal');

if (failed) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nAll format-num checks passed');
