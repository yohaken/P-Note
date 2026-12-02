/**
 * Shared seed + helpers for Build 378 Phase 3 remainder.
 * Re-exports 377 harness; own SHOTS dir under b378-plan.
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
  boot377,
  chromium,
  webkit,
  devices,
} from './muscle-377-fixture.mjs';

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
  chromium,
  webkit,
  devices,
};

export const boot378 = boot377;

export const SHOTS = process.env.PNOTE_SHOTS_DIR
  ? path.resolve(ROOT, process.env.PNOTE_SHOTS_DIR)
  : path.join(ROOT, '.tmp-artifacts/b378-plan/shots');
fs.mkdirSync(SHOTS, { recursive: true });

const mapMod = await import(
  pathToFileURL(path.join(FRONTEND, 'js/muscle-map.js')).href + `?v=${BUILD}`
);
const suggestMod = await import(
  pathToFileURL(path.join(FRONTEND, 'js/muscle-suggest.js')).href + `?v=${BUILD}`
);
const { EXERCISE_LIBRARY } = mapMod;
const { suggestToday: suggestTodayNow } = suggestMod;

function daysAgo(n) {
  const [y, m, d] = DATE_KEY.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - n));
  return dt.toISOString().slice(0, 10);
}

/**
 * @param {{ variant?: 'default'|'noready'|'fractional', plan?: boolean, planFill?: number }} [opts]
 */
export function exampleLocalData378({ variant = 'default', plan = false, planFill = 0 } = {}) {
  const base = exampleLocalData377({ plan });
  const tree = base.calorie.muscleTree;
  const at = Date.parse(`${DATE_KEY}T04:00:00.000Z`);

  if (variant === 'noready') {
    const days = {};
    Object.keys(tree.cells || {}).forEach((key) => {
      const [rowId] = key.split('|');
      if (!rowId) return;
      const mark = tree.cells[key];
      if (mark !== 1) return;
      const rid = rowId.startsWith('r-') ? rowId.slice(2) : rowId;
      if (rid.startsWith('bg-')) return;
      days[rid] = 14;
    });
    tree.restProfile = { days };
    const oldCalves = `r-calves|${daysAgo(26)}`;
    if (tree.cells[oldCalves] != null) {
      delete tree.cells[oldCalves];
      tree.cells[`r-calves|${daysAgo(10)}`] = 1;
    }
  }

  if (variant === 'fractional') {
    tree.restProfile = {
      days: {
        ...(tree.restProfile?.days || {}),
        'chest-upper': 2.5,
        'chest-lower': 2.5,
        glutes: 2.5,
        'mid-back': 2.5,
        lats: 2.5,
        'lower-back': 2.5,
      },
    };
    delete tree.cells[`r-chest-upper|${DATE_KEY}`];
    delete tree.cells[`r-chest-lower|${DATE_KEY}`];
    tree.cells[`r-chest-upper|${daysAgo(1)}`] = 1;
    tree.cells[`r-chest-lower|${daysAgo(1)}`] = 1;
  }

  if (planFill > 0) {
    const data = suggestTodayNow(tree, DATE_KEY);
    const pickMoveIds = new Set(data.picks.map((p) => p.move?.id).filter(Boolean));
    const ids = EXERCISE_LIBRARY
      .map((e) => e.id)
      .filter((id) => id && !pickMoveIds.has(id))
      .slice(0, planFill);
    tree.movePlan = { [DATE_KEY]: { ids, at } };
  }

  return base;
}

export async function expectedSuggest(variant = 'default', dateKey = DATE_KEY) {
  const { suggestToday, countdownLabel, readinessText } = await import(
    pathToFileURL(path.join(FRONTEND, 'js/muscle-suggest.js')).href + `?v=${BUILD}`
  );
  const local = exampleLocalData378({ variant });
  return {
    data: suggestToday(local.calorie.muscleTree, dateKey),
    countdownLabel,
    readinessText,
  };
}

export async function shot(page, name) {
  await hideToasts(page);
  const dest = path.join(SHOTS, name);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('shot:', dest);
  return dest;
}
