/**
 * Shared seed + helpers for Build 381 (sample moves on user-added muscle rows).
 * Re-exports 380 harness; own SHOTS under b381-plan.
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
  exampleLocalData380,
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
  expectedVolume,
  boot380,
  chromium,
  webkit,
  devices,
} from './muscle-380-fixture.mjs';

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
  exampleLocalData380,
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
  expectedVolume,
  chromium,
  webkit,
  devices,
};

export const boot381 = boot380;

export const P = '56x-muscle-create';

export const PLAN_DIR = process.env.PNOTE_SHOTS_DIR
  ? path.resolve(ROOT, process.env.PNOTE_SHOTS_DIR)
  : path.join(ROOT, '.tmp-artifacts/b381-plan');

export const SHOTS = process.env.PNOTE_SHOTS_DIR
  ? path.resolve(ROOT, process.env.PNOTE_SHOTS_DIR)
  : path.join(ROOT, '.tmp-artifacts/b381-plan/shots');

/** Fixed before-metrics path — never redirected by PNOTE_SHOTS_DIR. */
export const BEFORE_METRICS = path.join(ROOT, '.tmp-artifacts/b381-plan/before-metrics.json');

fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(PLAN_DIR, { recursive: true });

const treeMod = await import(
  pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + `?v=${BUILD}`
);
const {
  normalizeMuscleTree,
  toMuscleLayout,
  manageRows,
} = treeMod;

/**
 * @param {{ variant?: 'default'|'custom'|'unknown'|'targets'|'progress'|'noready'|'fractional', plan?: boolean, planFill?: number }} [opts]
 */
export function exampleLocalData381({ variant = 'default', plan = false, planFill = 0 } = {}) {
  if (variant === 'custom' || variant === 'unknown') {
    const base = exampleLocalData380({ variant: 'default', plan, planFill });
    const laid = toMuscleLayout(normalizeMuscleTree(base.calorie.muscleTree));
    const tree = JSON.parse(JSON.stringify(laid.tree));
    const at = Date.parse(PINNED_ISO) - 3 * 86400000;
    // Append after the current หลัง children (บ่า moved to ไหล่ in build 386).
    const nextBackOrder = Math.max(-1, ...tree.nodes.filter((n) => n.parentId === 'bg-back').map((n) => n.order)) + 1;
    tree.nodes.push(
      { id: 'um-rear381', name: 'ไหล่หลัง', parentId: 'bg-back', order: nextBackOrder, ex: ['rear-delt-fly', 'face-pull'], at },
      { id: 'um-plain381', name: 'คอบ่า', parentId: 'bg-back', order: nextBackOrder + 1, at },
    );
    tree.updatedAt = new Date(at).toISOString();
    if (variant === 'unknown') {
      const rear = tree.nodes.find((n) => n.id === 'um-rear381');
      if (rear) rear.ex = ['rear-delt-fly', 'face-pull', 'zz-unknown-id'];
    }
    base.calorie.muscleTree = tree;
    // Verify layout is stable (no write on boot) and หลัง lists the expected children.
    const check = toMuscleLayout(normalizeMuscleTree(tree));
    if (check.changed !== false) {
      throw new Error('exampleLocalData381 custom: toMuscleLayout.changed must be false');
    }
    const underBack = manageRows(check.tree)
      .filter((r) => r.parentId === 'bg-back' || (r.id && manageRows(check.tree).find((x) => x.id === r.id)?.parentId === 'bg-back'))
      .map((r) => r.name);
    // manageRows returns flat list; pick children of bg-back by parentId on nodes.
    const names = check.tree.nodes
      .filter((n) => n.parentId === 'bg-back')
      .sort((a, b) => a.order - b.order)
      .map((n) => n.name);
    // บ่า (traps-upper) is filed under ไหล่ since 386.
    const want = 'ปีก, กลางหลัง, หลังล่าง, คอ, ไหล่หลัง, คอบ่า';
    if (names.join(', ') !== want) {
      throw new Error(`exampleLocalData381 custom under หลัง: got ${names.join(', ')} want ${want} (underBack=${underBack.join(',')})`);
    }
    return base;
  }
  return exampleLocalData380({ variant, plan, planFill });
}

/**
 * Expected sample list from the live muscle-samples module (call after step 5).
 * @returns {Promise<{ kind: string, head: string, hint: string, more: number, total: number, pinned: string[], rows: string[] }>}
 */
export async function expectedSamples(args = {}) {
  const samplesMod = await import(
    pathToFileURL(path.join(FRONTEND, 'js/muscle-samples.js')).href + `?v=${BUILD}`
  );
  const m = samplesMod.sampleListModel(args);
  return {
    kind: m.kind,
    head: m.head,
    hint: m.hint,
    more: m.more,
    total: m.total,
    pinned: m.pinned.map((e) => e.id),
    rows: m.rows.map((e) => e.id),
  };
}

export async function shot(page, name, { toasts = false } = {}) {
  if (!toasts) await hideToasts(page);
  const dest = path.join(SHOTS, name.endsWith('.png') ? name : `${name}.png`);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('shot:', dest);
  return dest;
}

console.log('[muscle-381-fixture] BUILD=', BUILD, 'SHOTS=', SHOTS);
