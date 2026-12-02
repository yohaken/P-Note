/**
 * Shared seed + helpers for Build 380 Phase 5 (7-day volume + optional targets).
 * Re-exports 379 harness; own SHOTS under b380-plan.
 * targets variant adds sets + targets only — cells unchanged (suggest identical).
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
  exampleLocalData379,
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
  expectedProgress,
  boot379,
  chromium,
  webkit,
  devices,
} from './muscle-379-fixture.mjs';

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
  exampleLocalData379,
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
  expectedProgress,
  chromium,
  webkit,
  devices,
};

export const boot380 = boot379;

export const PLAN_DIR = process.env.PNOTE_SHOTS_DIR
  ? path.resolve(ROOT, process.env.PNOTE_SHOTS_DIR)
  : path.join(ROOT, '.tmp-artifacts/b380-plan');

export const SHOTS = process.env.PNOTE_SHOTS_DIR
  ? path.resolve(ROOT, process.env.PNOTE_SHOTS_DIR)
  : path.join(ROOT, '.tmp-artifacts/b380-plan/shots');

/** Fixed before-metrics path — never redirected by PNOTE_SHOTS_DIR. */
export const BEFORE_METRICS = path.join(ROOT, '.tmp-artifacts/b380-plan/before-metrics.json');

fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(PLAN_DIR, { recursive: true });

const mapMod = await import(
  pathToFileURL(path.join(FRONTEND, 'js/muscle-map.js')).href + `?v=${BUILD}`
);
const { libraryExerciseByName } = mapMod;

{
  const bench = libraryExerciseByName('เบนช์เพรส');
  if (!bench?.p?.includes('chest-lower')) {
    throw new Error('เบนช์เพรส.p must include chest-lower');
  }
  const calf = libraryExerciseByName('เขย่งยืน');
  if (!calf?.p || calf.p.join() !== 'calves') {
    throw new Error('เขย่งยืน.p must be calves');
  }
  const biceps = mapMod.BEGINNER_GROUPS.find((g) => g.id === 'bg-biceps');
  if (!biceps?.regions?.includes('forearms')) {
    throw new Error('r-forearms must be in bg-biceps');
  }
}

/**
 * @param {{ variant?: 'default'|'targets'|'progress'|'noready'|'fractional', plan?: boolean, planFill?: number }} [opts]
 */
export function exampleLocalData380({ variant = 'default', plan = false, planFill = 0 } = {}) {
  if (variant === 'targets') {
    const base = exampleLocalData379({ variant: 'default', plan, planFill });
    const tree = base.calorie.muscleTree;
    const at = Date.parse(`${DATE_KEY}T04:00:00.000Z`);
    const sets = { ...(tree.sets || {}) };
    const put = (key, v) => { sets[key] = { v, at }; };

    put('r-chest-upper|2026-11-30', '4*10x60');
    put('m:เบนช์เพรส|2026-11-29', '4*10x120');
    put('r-chest-lower|2026-11-23', '5*10x50'); // outside 7d on 30/11
    put('r-chest-lower|2026-12-01', '3*10x50'); // future; counts after 6/12 rollover
    put('m:เขย่งยืน|2026-11-25', '3*15x40');
    put('r-forearms|2026-11-28', '3*45s');

    tree.sets = sets;
    tree.targets = {
      'bg-chest': { n: 16, unit: 'sets', at },
      'bg-back': { n: 3, unit: 'sets', at },
      'bg-shoulders': { n: 2, unit: 'days', at },
      'bg-glutes': { n: 8, unit: 'sets', at },
      'bg-calves': { n: null, unit: 'sets', at },
      'bg-cardio': { n: 5, unit: 'sets', at }, // dropped (not a group id for targets)
      'r-lats': { n: 5, unit: 'sets', at }, // leaf — dropped
      'bg-quads': { n: 5, unit: 'sets' }, // no at — dropped
    };
    return base;
  }
  return exampleLocalData379({ variant, plan, planFill });
}

/**
 * Expected volume from the live muscle-volume module (call after step 5).
 * @param {'default'|'targets'} variant
 * @param {string} [todayKey]
 * @param {'7d'|'week'} [mode]
 */
export async function expectedVolume(variant = 'default', todayKey = DATE_KEY, mode = '7d') {
  const volMod = await import(
    pathToFileURL(path.join(FRONTEND, 'js/muscle-volume.js')).href + `?v=${BUILD}`
  );
  const treeMod = await import(
    pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + `?v=${BUILD}`
  );
  const local = exampleLocalData380({ variant });
  const tree = treeMod.normalizeMuscleTree(local.calorie.muscleTree);
  return volMod.groupVolumes(tree, todayKey, { mode });
}

export async function shot(page, name) {
  await hideToasts(page);
  const dest = path.join(SHOTS, name);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('shot:', dest);
  return dest;
}

console.log('[muscle-380-fixture] BUILD=', BUILD, 'SHOTS=', SHOTS);
