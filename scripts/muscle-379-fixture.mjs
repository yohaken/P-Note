/**
 * Shared seed + helpers for Build 379 Phase 4 (progress cues).
 * Re-exports 378 harness; own SHOTS under b379-plan.
 * progress variant adds sets only — cells unchanged.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ROOT,
  FRONTEND,
  BUILD,
  PINNED_ISO,
  DATE_KEY,
  YDAY,
  ALLOW_X_SCROLL,
  FAKE_PNG_DATA_URL,
  FOLDABLE_GROUP_IDS,
  PHOTO_INDEX,
  exampleLocalData,
  exampleLocalData377,
  exampleLocalData378,
  startServer,
  installSyncHook,
  waitReady,
  hideToasts,
  openMuscle,
  scrollTableIntoView,
  tapNameBtn,
  applyDarkBody,
  composePair,
  auditOverflowAndType,
  collectBeforeMetrics,
  collectBeforeMetrics377,
  expectedSuggest,
  boot378,
  chromium,
  webkit,
  devices,
} from './muscle-378-fixture.mjs';

export {
  ROOT,
  FRONTEND,
  BUILD,
  PINNED_ISO,
  DATE_KEY,
  YDAY,
  ALLOW_X_SCROLL,
  FAKE_PNG_DATA_URL,
  FOLDABLE_GROUP_IDS,
  PHOTO_INDEX,
  exampleLocalData,
  exampleLocalData377,
  exampleLocalData378,
  startServer,
  installSyncHook,
  waitReady,
  hideToasts,
  openMuscle,
  scrollTableIntoView,
  tapNameBtn,
  applyDarkBody,
  composePair,
  auditOverflowAndType,
  collectBeforeMetrics,
  collectBeforeMetrics377,
  expectedSuggest,
  chromium,
  webkit,
  devices,
};

export const boot379 = boot378;

/** Fixed 379 before-metrics home — not redirected by PNOTE_SHOTS_DIR. */
export const BEFORE_DIR = path.join(ROOT, '.tmp-artifacts/b379-plan');

export const PLAN_DIR = process.env.PNOTE_SHOTS_DIR
  ? path.resolve(ROOT, process.env.PNOTE_SHOTS_DIR)
  : path.join(ROOT, '.tmp-artifacts/b379-plan');

export const SHOTS = process.env.PNOTE_SHOTS_DIR
  ? path.resolve(ROOT, process.env.PNOTE_SHOTS_DIR)
  : path.join(ROOT, '.tmp-artifacts/b379-plan/shots');
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(PLAN_DIR, { recursive: true });

/** Mixed-kind leaf without photos, in a foldable group (bg-quads). */
export const MIXED_LEAF = 'r-quads';

const mapMod = await import(
  pathToFileURL(path.join(FRONTEND, 'js/muscle-map.js')).href + `?v=${BUILD}`
);
const { BEGINNER_GROUPS, ALL_EXERCISES } = mapMod;

function assertGuideMoves() {
  const chest = BEGINNER_GROUPS.find((g) => g.id === 'bg-chest');
  const names = ['เบนช์เพรส', 'วิดพื้น', 'เครื่องดันอก'];
  for (const n of names) {
    if (!chest?.moves?.includes(n)) throw new Error(`guide move ${n} not in bg-chest.moves`);
    const ex = ALL_EXERCISES.find((e) => e.name === n);
    if (!ex || ex.extra) throw new Error(`guide move ${n} missing or extra`);
  }
  const calves = BEGINNER_GROUPS.find((g) => g.id === 'bg-calves');
  const first = calves?.moves?.[0];
  if (!first) throw new Error('bg-calves has no main move');
  const cex = ALL_EXERCISES.find((e) => e.name === first);
  if (!cex || cex.extra) throw new Error(`calves main ${first} missing or extra`);
  return { calvesFirst: first };
}

const { calvesFirst: CALVES_MAIN } = assertGuideMoves();
export { CALVES_MAIN };

/**
 * @param {{ variant?: 'default'|'progress'|'noready'|'fractional', plan?: boolean, planFill?: number }} [opts]
 */
export function exampleLocalData379({ variant = 'default', plan = false, planFill = 0 } = {}) {
  if (variant === 'progress') {
    const base = exampleLocalData378({ variant: 'default', plan, planFill });
    const tree = base.calorie.muscleTree;
    const at = Date.parse(`${DATE_KEY}T04:00:00.000Z`);
    const sets = { ...(tree.sets || {}) };
    const put = (key, v) => { sets[key] = { v, at }; };

    // r-lats history (cells unchanged; 11-27 already present as 3*10x60)
    put('r-lats|2026-11-02', '3*10x55');
    put('r-lats|2026-11-09', '3*10x57.5');
    put('r-lats|2026-11-16', '3*8x57.5');
    put('r-lats|2026-11-20', '4*10x60');
    put('r-lats|2026-11-23', '3*10x60/1*6x62.5');
    put('r-lats|2026-11-25', 'abc'); // tombstone after normalize
    // existing r-lats|2026-11-27 kept

    put('r-lats-x|2026-11-24', '9*9x99'); // exact-prefix trap

    // mixed leaf (r-quads): reps → kg → sec → kg on open day
    put(`${MIXED_LEAF}|2026-11-20`, '3*12x');
    put(`${MIXED_LEAF}|2026-11-24`, '3*10x20');
    put(`${MIXED_LEAF}|2026-11-26`, '45s');
    put(`${MIXED_LEAF}|2026-11-28`, '3*10x20');

    // guide moves
    put('m:เบนช์เพรส|2026-11-22', '4*10x100');
    put('m:เบนช์เพรส|2026-11-26', '4*10x110');
    put('m:เบนช์เพรส|2026-11-29', '4*10x120');
    put('m:วิดพื้น|2026-11-28', '3*15x');
    put('m:เครื่องดันอก|2026-11-27', 'junk');
    put(`m:${CALVES_MAIN}|2026-11-25`, '3*15x40');

    tree.sets = sets;
    return base;
  }
  return exampleLocalData378({ variant, plan, planFill });
}

export async function expectedProgress(variant, rowKey, beforeKey) {
  const mod = await import(
    pathToFileURL(path.join(FRONTEND, 'js/muscle-progress.js')).href + `?v=${BUILD}`
  );
  const treeMod = await import(
    pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + `?v=${BUILD}`
  );
  const local = exampleLocalData379({ variant });
  const tree = treeMod.normalizeMuscleTree(local.calorie.muscleTree);
  return mod.progressCue(tree, rowKey, beforeKey);
}

export async function expectedGuide(variant, todayKey = DATE_KEY) {
  const mod = await import(
    pathToFileURL(path.join(FRONTEND, 'js/muscle-progress.js')).href + `?v=${BUILD}`
  );
  const treeMod = await import(
    pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + `?v=${BUILD}`
  );
  const local = exampleLocalData379({ variant });
  const tree = treeMod.normalizeMuscleTree(local.calorie.muscleTree);
  const lastBy = mod.lastSessionsByRow(tree, todayKey);
  const texts = new Map();
  for (const [k, s] of lastBy) texts.set(k, mod.guideLastText(s));
  return { lastBy, texts };
}

export async function shot(page, name) {
  await hideToasts(page);
  const dest = path.join(SHOTS, name);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('shot:', dest);
  return dest;
}

// Node-side verify on import (guide names + mixed leaf)
{
  if (!FOLDABLE_GROUP_IDS.includes('bg-quads')) {
    throw new Error('MIXED_LEAF group bg-quads not foldable');
  }
  console.log('[muscle-379-fixture] MIXED_LEAF=', MIXED_LEAF, 'CALVES_MAIN=', CALVES_MAIN, 'BUILD=', BUILD);
}
