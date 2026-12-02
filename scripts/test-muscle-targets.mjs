/**
 * Build 380 — targets data slice (T1–T8).
 * Fake window/localStorage stubs. T4 uses git archive of 14e104e (never checkout).
 *
 *   node scripts/test-muscle-targets.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

globalThis.window = globalThis.window || { location: { hostname: 'localhost' } };
globalThis.localStorage = globalThis.localStorage || {
  _s: Object.create(null),
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._s, k) ? this._s[k] : null; },
  setItem(k, v) { this._s[k] = String(v); },
  removeItem(k) { delete this._s[k]; },
};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || '?';
const BEFORE_METRICS = path.join(ROOT, '.tmp-artifacts/b380-plan/before-metrics.json');

const v = BUILD;
const treeUrl = pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + `?v=${v}`;
const calUrl = pathToFileURL(path.join(FRONTEND, 'js/calorie.js')).href + `?v=${v}`;
const pwUrl = pathToFileURL(path.join(FRONTEND, 'js/pending-writes.js')).href + `?v=${v}`;
const importUrl = pathToFileURL(path.join(FRONTEND, 'js/import-data.js')).href + `?v=${v}`;

const {
  normalizeMuscleTree,
  toMuscleLayout,
  mergeMuscleTrees,
  mergeMuscleTreeField,
  muscleTreeNeedsPush,
  setMuscleTarget,
  TARGET_MAX,
  stampMuscleTreeChanges,
  isMuscleGroupId,
} = await import(treeUrl);
const { mergeCalorieByUpdatedAt, compactCalorieForStorage, normalizeCalorie } = await import(calUrl);
const { diffCalorieToPendingOps, applyOneOp, applyPendingOpsToNotes } = await import(pwUrl);
const { importFromText, notesDataForCloudPush } = await import(importUrl);

let failed = 0;
let passed = 0;
function ok(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL', msg);
  } else {
    passed += 1;
    console.log('ok', msg);
  }
}
function deepEq(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

const NOW = Date.now();
const emptyNotes = () => ({ version: 9, notes: [], tags: [], calorie: normalizeCalorie({ days: [] }) });

function calWith(tree, at = '2026-11-30T04:00:00.000Z') {
  return normalizeCalorie({ days: [], muscleTree: tree, muscleTreeAt: at, updatedAt: at });
}

// —— T1 normalize ——
{
  const raw = {
    targets: {
      'bg-back': { n: 3, unit: 'sets', at: 200 },
      'bg-chest': { n: 16, unit: 'sets', at: 100 },
      'bg-cardio': { n: 5, unit: 'sets', at: 100 },
      'r-lats': { n: 5, unit: 'sets', at: 100 },
      junk: { n: 5, unit: 'sets', at: 100 },
      'bg-quads': { n: 5, unit: 'sets' },
      'bg-abs': { n: 0, unit: 'sets', at: NOW },
      'bg-glutes': { n: -3, unit: 'sets', at: NOW },
      'bg-hamstrings': { n: 'x', unit: 'sets', at: NOW },
      'bg-triceps': { n: 12.4, unit: 'sets', at: 100 },
      'bg-shoulders': { n: 150, unit: 'sets', at: 100 },
      'bg-biceps': { n: 9, unit: 'days', at: 100 },
      'bg-calves': { n: 5, unit: 'weeks', at: 100 },
      'ug-custom': { n: null, unit: 'sets', at: 1 },
      'bg-chest-x': { n: 5, unit: 'sets', at: 1 },
    },
  };
  const t = normalizeMuscleTree(raw);
  const keys = Object.keys(t.targets || {});
  ok(keys.join(',') === keys.slice().sort().join(','), 'T1 keys sorted');
  ok(t.targets['bg-chest']?.n === 16 && t.targets['bg-back']?.n === 3, 'T1 keeps valid');
  ok(!t.targets['bg-cardio'] && !t.targets['r-lats'] && !t.targets.junk && !t.targets['bg-quads'],
    'T1 drops cardio/leaf/junk/no-at');
  ok(t.targets['bg-abs']?.n === null && t.targets['bg-glutes']?.n === null
    && t.targets['bg-hamstrings']?.n === null, 'T1 n 0/-3/x → null');
  ok(t.targets['bg-triceps']?.n === 12, 'T1 12.4 → 12');
  ok(t.targets['bg-shoulders']?.n === 99, 'T1 150 sets → 99');
  ok(t.targets['bg-biceps']?.n === 7 && t.targets['bg-biceps']?.unit === 'days', 'T1 9 days → 7');
  ok(t.targets['bg-calves']?.unit === 'sets', 'T1 unit default sets');
  ok(!t.targets['ug-custom'], 'T1 tombstone at=1 dropped if present');
  const liveOld = normalizeMuscleTree({ targets: { 'bg-chest': { n: 5, unit: 'sets', at: 1 } } });
  ok(liveOld.targets?.['bg-chest']?.n === 5, 'T1 live at=1 kept');
  const tombOld = normalizeMuscleTree({ targets: { 'bg-chest': { n: null, unit: 'sets', at: 1 } } });
  ok(!tombOld.targets, 'T1 tombstone at=1 dropped');
  ok(normalizeMuscleTree(t) === t, 'T1 idempotent');
  ok(toMuscleLayout(t).tree.targets?.['bg-chest']?.n === 16, 'T1 toMuscleLayout keeps');
  ok(TARGET_MAX.sets === 99 && TARGET_MAX.days === 7, 'T1 TARGET_MAX');
}

// —— T2 setter ——
{
  const set = setMuscleTarget({}, 'bg-abs', 12, 'sets', NOW);
  ok(set.targets?.['bg-abs']?.n === 12 && set.targets['bg-abs'].unit === 'sets'
    && set.targets['bg-abs'].at === NOW && set.updatedAt, 'T2 writes n/unit/at + updatedAt');
  const cleared = setMuscleTarget(set, 'bg-abs', null, 'sets', NOW + 1);
  ok(cleared.targets?.['bg-abs']?.n === null && cleared.targets['bg-abs'].at === NOW + 1, 'T2 clear n:null');
  const bad = setMuscleTarget({}, 'r-lats', 5, 'sets', NOW);
  ok(!bad.targets && !('targets' in bad), 'T2 non-group unchanged (no targets key)');
  const days = setMuscleTarget({}, 'bg-shoulders', 3, 'days', NOW);
  ok(days.targets?.['bg-shoulders']?.unit === 'days' && days.targets['bg-shoulders'].n === 3, 'T2 days unit');
}

// —— T3 merge ——
{
  const a = setMuscleTarget({}, 'bg-chest', 16, 'sets', 200);
  const b = setMuscleTarget({}, 'bg-chest', 10, 'sets', 100);
  ok(mergeMuscleTrees(a, b).targets['bg-chest'].n === 16, 'T3 newer wins a-first');
  ok(mergeMuscleTrees(b, a).targets['bg-chest'].n === 16, 'T3 newer wins b-first');

  const c1 = setMuscleTarget({}, 'bg-chest', 16, 'sets', 100);
  const c2 = setMuscleTarget({}, 'bg-back', 3, 'sets', 100);
  const both = mergeMuscleTrees(c1, c2);
  ok(both.targets['bg-chest']?.n === 16 && both.targets['bg-back']?.n === 3, 'T3 different groups both kept');

  const live = setMuscleTarget({}, 'bg-chest', 16, 'sets', NOW - 1000);
  const tomb = setMuscleTarget({}, 'bg-chest', null, 'sets', NOW);
  ok(mergeMuscleTrees(tomb, live).targets['bg-chest'].n === null, 'T3 newer tombstone wins');
  ok(mergeMuscleTrees(live, setMuscleTarget({}, 'bg-chest', null, 'sets', NOW - 2000)).targets['bg-chest'].n === 16,
    'T3 newer live beats older tombstone');

  const eqA = setMuscleTarget({}, 'bg-chest', 16, 'sets', 100);
  const eqB = setMuscleTarget({}, 'bg-chest', 10, 'sets', 100);
  ok(mergeMuscleTrees(eqA, eqB).targets['bg-chest'].n === 16, 'T3 equal at → a wins');

  const bareA = normalizeMuscleTree({ targets: { 'bg-chest': { n: 5, unit: 'sets', at: 50 } } });
  const bareB = normalizeMuscleTree({ targets: { 'bg-chest': { n: 9, unit: 'sets', at: 40 } } });
  ok(mergeMuscleTrees(bareA, bareB).targets['bg-chest'].n === 5, 'T3 hasStamps targets-only merge');

  const localCal = { muscleTree: a, muscleTreeAt: '2026-11-30T04:00:00.000Z' };
  const remoteCal = { muscleTree: b, muscleTreeAt: '2026-11-29T04:00:00.000Z' };
  ok(muscleTreeNeedsPush(localCal, remoteCal) === true, 'T3 needsPush when targets differ');
  ok(muscleTreeNeedsPush(localCal, localCal) === false, 'T3 needsPush false when equal');
}

// —— T4 stale-build strip (real 379 code via git archive) ——
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pnote-379-'));
  const jsDir = path.join(tmp, 'frontend');
  fs.mkdirSync(jsDir, { recursive: true });
  const arch = spawnSync('bash', ['-lc', `git archive 14e104e frontend/js | tar -x -C "${tmp}"`], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  ok(arch.status === 0, `T4 git archive ok (${arch.status}) ${arch.stderr || ''}`);

  const tree379Url = pathToFileURL(path.join(tmp, 'frontend/js/muscle-tree.js')).href + '?v=379archive';
  const cal379Url = pathToFileURL(path.join(tmp, 'frontend/js/calorie.js')).href + '?v=379archive';
  const tree379 = await import(tree379Url);
  const cal379 = await import(cal379Url);

  const tree380 = setMuscleTarget(
    normalizeMuscleTree({
      cells: { 'r-lats|2026-11-27': 1 },
      sets: { 'r-lats|2026-11-27': { v: '3*10x60', at: NOW } },
    }),
    'bg-chest', 16, 'sets', NOW,
  );
  ok(!!tree380.targets?.['bg-chest'], 'T4 setup has targets');

  // (a) 379 normalize strips
  const stripped = tree379.normalizeMuscleTree(tree380);
  ok(!stripped.targets, 'T4a 379 normalize has no targets');

  // (b) 380 merge with stripped newer / older
  const mNewer = mergeMuscleTrees(stripped, tree380, NOW);
  const mOlder = mergeMuscleTrees(tree380, stripped, NOW);
  ok(mNewer.targets?.['bg-chest']?.n === 16, 'T4b merge stripped-newer keeps targets');
  ok(mOlder.targets?.['bg-chest']?.n === 16, 'T4b merge stripped-older keeps targets');

  // via mergeMuscleTreeField
  const fieldA = mergeMuscleTreeField(
    { muscleTree: tree380, muscleTreeAt: '2026-11-30T04:00:00.000Z' },
    { muscleTree: stripped, muscleTreeAt: '2026-12-01T04:00:00.000Z' },
  );
  const fieldB = mergeMuscleTreeField(
    { muscleTree: tree380, muscleTreeAt: '2026-12-01T04:00:00.000Z' },
    { muscleTree: stripped, muscleTreeAt: '2026-11-30T04:00:00.000Z' },
  );
  ok(fieldA.muscleTree.targets?.['bg-chest']?.n === 16, 'T4b mergeMuscleTreeField stripped newer');
  ok(fieldB.muscleTree.targets?.['bg-chest']?.n === 16, 'T4b mergeMuscleTreeField stripped older');

  // (c) full calorie merge
  const local380 = calWith(tree380, '2026-11-30T04:00:00.000Z');
  const remoteStripped = calWith(stripped, '2026-12-01T04:00:00.000Z');
  const mergedCal = mergeCalorieByUpdatedAt(local380, remoteStripped);
  ok(mergedCal.muscleTree?.targets?.['bg-chest']?.n === 16, 'T4c mergeCalorie keeps targets');
  ok(muscleTreeNeedsPush(local380, remoteStripped) === true, 'T4c muscleTreeNeedsPush true');

  // (d) 379 merge drops; 380 restore
  const m379 = tree379.mergeMuscleTrees(stripped, tree380, NOW);
  ok(!m379.targets, 'T4d 379 merge drops targets');
  const restored = mergeMuscleTrees(tree380, m379, NOW);
  ok(restored.targets?.['bg-chest']?.n === 16, 'T4d 380 merge restores');

  // (e) strip guard
  const stamped = stampMuscleTreeChanges(tree380, stripped, NOW + 5);
  ok(stamped.targets?.['bg-chest']?.n === 16, 'T4e strip guard keeps prev.targets');

  // (f) restamp content edit without stamp change
  const edited = normalizeMuscleTree({
    ...tree380,
    targets: { ...tree380.targets, 'bg-chest': { n: 20, unit: 'sets', at: tree380.targets['bg-chest'].at } },
  });
  // Force past normalize which would keep same at — build raw
  const rawEdited = {
    ...tree380,
    targets: { 'bg-chest': { n: 20, unit: 'sets', at: tree380.targets['bg-chest'].at } },
  };
  const restamped = stampMuscleTreeChanges(tree380, rawEdited, NOW + 9);
  ok(restamped.targets['bg-chest'].n === 20
    && restamped.targets['bg-chest'].at === NOW + 9, 'T4f content edit restamped');

  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  void cal379;
}

// —— T5 pending ——
{
  const prev = calWith(normalizeMuscleTree({}));
  const next = calWith(setMuscleTarget({}, 'bg-abs', 12, 'sets', NOW));
  const ops = diffCalorieToPendingOps(prev, next);
  const targetOps = ops.filter((o) => o.kind === 'setMuscleTarget');
  ok(targetOps.length === 1 && targetOps[0].groupId === 'bg-abs'
    && targetOps[0].n === 12 && targetOps[0].targetAt === NOW, 'T5 one setMuscleTarget op');
  ok(!ops.some((o) => o.kind === 'patchMuscleTreeStruct'), 'T5 no struct for target-only');

  const same = diffCalorieToPendingOps(next, next);
  ok(same.filter((o) => o.kind === 'setMuscleTarget').length === 0, 'T5 no ops when unchanged');

  const withName = setMuscleTarget(
    normalizeMuscleTree({ groupNames: { 'bg-chest': { name: 'อกใหญ่', at: NOW } } }),
    'bg-back', 3, 'sets', NOW,
  );
  const prevNamed = calWith(normalizeMuscleTree({}));
  const nextNamed = calWith(withName);
  const ops2 = diffCalorieToPendingOps(prevNamed, nextNamed);
  const struct = ops2.find((o) => o.kind === 'patchMuscleTreeStruct');
  ok(struct && !('targets' in (struct.tree || {})), 'T5 struct op has no targets');
  const cloudWithTargets = calWith(setMuscleTarget({}, 'bg-glutes', 8, 'sets', NOW - 10));
  const afterStruct = applyOneOp(cloudWithTargets, struct);
  ok(afterStruct.muscleTree.targets?.['bg-glutes']?.n === 8, 'T5 applying struct keeps cloud targets');
}

// —— T6 apply ——
{
  const base = calWith(setMuscleTarget({}, 'bg-chest', 16, 'sets', 100));
  const older = {
    id: 'op1', kind: 'setMuscleTarget', groupId: 'bg-chest', n: 10, unit: 'sets',
    targetAt: 50, at: new Date(50).toISOString(),
  };
  const newer = {
    id: 'op2', kind: 'setMuscleTarget', groupId: 'bg-chest', n: 20, unit: 'sets',
    targetAt: 200, at: new Date(200).toISOString(),
  };
  const tomb = {
    id: 'op3', kind: 'setMuscleTarget', groupId: 'bg-chest', n: null, unit: 'sets',
    targetAt: NOW, at: new Date(NOW).toISOString(),
  };
  ok(applyOneOp(base, older).muscleTree.targets['bg-chest'].n === 16, 'T6 older op ignored');
  ok(applyOneOp(base, newer).muscleTree.targets['bg-chest'].n === 20, 'T6 newer op applied');
  ok(applyOneOp(base, tomb).muscleTree.targets['bg-chest'].n === null, 'T6 tombstone applied');

  const cardioOp = {
    id: 'op4', kind: 'setMuscleTarget', groupId: 'bg-cardio', n: 5, unit: 'sets',
    targetAt: NOW, at: new Date(NOW).toISOString(),
  };
  ok(!applyOneOp(base, cardioOp).muscleTree.targets?.['bg-cardio'], 'T6 bg-cardio ignored');

  const strippedCloud = {
    version: 9,
    notes: [],
    tags: [],
    calorie: calWith(normalizeMuscleTree({ cells: { 'r-lats|2026-11-27': 1 } })),
  };
  const restoreOp = {
    id: 'op5', kind: 'setMuscleTarget', groupId: 'bg-chest', n: 16, unit: 'sets',
    targetAt: NOW, at: new Date(NOW).toISOString(),
  };
  const restored = applyPendingOpsToNotes(strippedCloud, [restoreOp]);
  ok(restored.calorie.muscleTree.targets?.['bg-chest']?.n === 16, 'T6 applyPending restores onto stripped');
  const again = applyPendingOpsToNotes(restored, [restoreOp]);
  ok(again.calorie.muscleTree.targets?.['bg-chest']?.n === 16, 'T6 replay idempotent');
}

// —— T7 export / import ——
{
  const tree = setMuscleTarget(
    setMuscleTarget({}, 'bg-chest', 16, 'sets', NOW),
    'bg-back', 3, 'sets', NOW,
  );
  const notes = {
    version: 9,
    notes: [],
    tags: [],
    calorie: calWith(tree),
  };
  const round = importFromText(JSON.stringify(notes), emptyNotes());
  ok(deepEq(round.calorie.muscleTree.targets, tree.targets), 'T7 import round-trip');

  // hasCloudContent requires a non-blank day (muscleTree alone doesn't count).
  const day = {
    date: '2026-11-30',
    meals: [{ id: 'm1', label: 'x', cal: 1, prot: 0 }],
    updatedAt: '2026-11-30T04:00:00.000Z',
  };
  const a = {
    version: 9, notes: [], tags: [],
    calorie: normalizeCalorie({
      days: [day],
      muscleTree: setMuscleTarget({}, 'bg-chest', 16, 'sets', NOW),
      muscleTreeAt: '2026-11-30T04:00:00.000Z',
      updatedAt: '2026-11-30T04:00:00.000Z',
    }),
  };
  const b = {
    version: 9, notes: [], tags: [],
    calorie: normalizeCalorie({
      days: [day],
      muscleTree: setMuscleTarget({}, 'bg-back', 3, 'sets', NOW + 1),
      muscleTreeAt: '2026-11-30T05:00:00.000Z',
      updatedAt: '2026-11-30T05:00:00.000Z',
    }),
  };
  const mergedImp = importFromText(JSON.stringify(b), a, { merge: true });
  ok(mergedImp.calorie.muscleTree.targets?.['bg-chest']?.n === 16
    && mergedImp.calorie.muscleTree.targets?.['bg-back']?.n === 3, 'T7 merge import keeps both');

  const cal = calWith(tree);
  ok(deepEq(compactCalorieForStorage(cal).muscleTree.targets, tree.targets), 'T7 compact keeps');
  ok(deepEq(notesDataForCloudPush(notes).calorie.muscleTree.targets, tree.targets), 'T7 cloud-push keeps');
}

// —— T8 export count ——
{
  const beforeMetrics = JSON.parse(fs.readFileSync(BEFORE_METRICS, 'utf8'));
  const treeMod = await import(treeUrl);
  const NEW_380 = ['setMuscleTarget', 'TARGET_MAX'];
  const NEW_381 = ['setMuscleNodeEx', 'MUSCLE_EX_MAX'];
  const wantExports = beforeMetrics.treeExports + NEW_380.length + NEW_381.length;
  ok(Object.keys(treeMod).length === wantExports,
    `T8 treeExports ${Object.keys(treeMod).length} vs ${beforeMetrics.treeExports}+${NEW_380.length}+${NEW_381.length}=${wantExports}`);
  ok(NEW_380.every((k) => k in treeMod), 'T8 NEW_380 present');
  ok(NEW_381.every((k) => k in treeMod), 'T8 NEW_381 present');
  ok(isMuscleGroupId('bg-chest') && !isMuscleGroupId('bg-cardio'), 'T8 isMuscleGroupId sanity');
}

if (failed) {
  console.error(`\n${passed} ok / ${failed} fail`);
  process.exit(1);
}
console.log(`\nALL PASS (${passed} ok)`);
