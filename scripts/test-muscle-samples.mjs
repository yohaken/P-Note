/**
 * Build 381 — sample moves on user-added muscle rows.
 * Plan: .tmp-artifacts/b381-plan/plan.md §6.3 (S1–S6 pure layer, N1–N9 data slice).
 * Fake window/localStorage stubs. N6 uses `git archive 2237bb8` (never checkout).
 *
 *   node scripts/test-muscle-samples.mjs                    # N then S
 *   PNOTE_SAMPLES_ONLY=N node scripts/test-muscle-samples.mjs   # data slice only (muscle-samples.js may not exist yet)
 *   PNOTE_SAMPLES_ONLY=S node scripts/test-muscle-samples.mjs   # pure layer only
 *
 * Traps (plan §6.3):
 *  - stamps must be realistic ms (`Date.now() − 3600e3 + n`): tiny stamps are pruned with the tombstones;
 *  - merge tests must use trees stamped by stampMuscleTreeChanges (as persistCalorie does): unstamped trees
 *    merge as whole-tree last-write-wins (380 behaviour) and say nothing about `ex`.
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
const BEFORE_METRICS = path.join(ROOT, '.tmp-artifacts/b381-plan/before-metrics.json');
const BASE_COMMIT = '2237bb8'; // build 380

const ONLY = String(process.env.PNOTE_SAMPLES_ONLY || '').trim().toUpperCase();
const RUN_N = ONLY === '' || ONLY === 'N';
const RUN_S = ONLY === '' || ONLY === 'S';

const v = BUILD;
const url = (rel) => pathToFileURL(path.join(FRONTEND, rel)).href + `?v=${v}`;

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
const deepEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ids = (list) => list.map((e) => e.id);

/* ═════════════════════════ N — data slice (muscle-tree / pending-writes / calorie / import) ═════════════════════════ */

async function runN() {
  const tree = await import(url('js/muscle-tree.js'));
  const {
    normalizeMuscleTree,
    toMuscleLayout,
    mergeMuscleTrees,
    mergeMuscleTreeField,
    stampMuscleTreeChanges,
    addCustomMuscle,
    addCustomGroup,
    addMuscleChild,
    setMuscleNodeEx,
    MUSCLE_EX_MAX,
    renameMuscleNode,
    placeMuscleRow,
    setNodeMuscles,
    removeMuscleNode,
    renderMuscleLogTableHtml,
    regionRestMaps,
    isCustomMuscleId,
  } = tree;
  const { mergeCalorieByUpdatedAt, compactCalorieForStorage, normalizeCalorie } = await import(url('js/calorie.js'));
  const { diffCalorieToPendingOps, applyOneOp } = await import(url('js/pending-writes.js'));
  const { importFromText, notesDataForCloudPush } = await import(url('js/import-data.js'));

  // Realistic ms stamps (trap: tiny stamps get pruned with the tombstones).
  const T0 = Date.now() - 3600e3;
  const iso = (n) => new Date(T0 + n).toISOString();

  const BASE = toMuscleLayout(normalizeMuscleTree({})).tree; // fixed rows only
  const UM = (id, name, ex, at, parentId = 'bg-back', order = 5) => ({
    id,
    name,
    parentId,
    order,
    ...(ex !== undefined ? { ex } : {}),
    ...(at ? { at } : {}),
  });
  const withNodes = (extra, base = BASE) => normalizeMuscleTree({ ...base, nodes: [...base.nodes, ...extra] });
  const node = (t, id) => t.nodes.find((n) => n.id === id);
  const exOf = (t, id) => node(t, id)?.ex;
  const calWith = (t, n = 0) => normalizeCalorie({
    days: [], muscleTree: t, muscleTreeAt: iso(n), updatedAt: iso(n),
  });
  const emptyNotes = () => ({ version: 9, notes: [], tags: [], calorie: normalizeCalorie({ days: [] }) });

  // 380 code by git archive (never checkout).
  let t380 = null;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pnote-380-'));
  try {
    const arch = spawnSync('bash', ['-lc', `git archive ${BASE_COMMIT} frontend/js | tar -x -C "${tmp}"`], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    ok(arch.status === 0, `N6 git archive ${BASE_COMMIT} ok (${arch.status}) ${arch.stderr || ''}`);
    if (arch.status === 0) {
      t380 = await import(pathToFileURL(path.join(tmp, 'frontend/js/muscle-tree.js')).href + '?v=380archive');
    }
  } catch (err) {
    ok(false, `N6 380 archive import threw: ${err?.message || err}`);
  }

  // —— N1 normalise ——
  {
    const one = (ex, id = 'um-a1', parentId = 'bg-back') => normalizeMuscleTree({
      ...BASE,
      nodes: [...BASE.nodes, UM(id, 'X', ex, T0 + 1, parentId, 9)],
    });
    ok(deepEq(exOf(one(['  a ', 'a', 'b', ' b']), 'um-a1'), ['a', 'b']), 'N1 trims + de-dupes (pick order kept)');
    ok(deepEq(exOf(one([1, null, {}, ['z'], 'c', true]), 'um-a1'), ['c']), 'N1 non-strings dropped');
    ok(deepEq(exOf(one(['x'.repeat(81), 'x'.repeat(80), '', '   ']), 'um-a1'), ['x'.repeat(80)]), 'N1 > 80 chars dropped (80 kept), blanks dropped');
    const many = Array.from({ length: 15 }, (_, i) => `m${i}`);
    ok(MUSCLE_EX_MAX === 12, `N1 MUSCLE_EX_MAX = 12 (${MUSCLE_EX_MAX})`);
    ok(deepEq(exOf(one(many), 'um-a1'), many.slice(0, 12)), 'N1 cap 12 keeps the first 12');
    const empty = node(one([]), 'um-a1');
    ok(Array.isArray(empty.ex) && empty.ex.length === 0, 'N1 [] kept (user cleared it)');
    ok(!('ex' in node(normalizeMuscleTree({
      ...BASE, nodes: [...BASE.nodes, UM('um-a1', 'X', undefined, T0 + 1, 'bg-back', 9)],
    }), 'um-a1')), 'N1 absent stays absent');
    ['abc', { 0: 'a' }, 7, null, true].forEach((bad, i) => {
      ok(!('ex' in node(one(bad), 'um-a1')), `N1 non-array ex ignored (#${i} ${JSON.stringify(bad)})`);
    });

    // ex only on um-* nodes.
    const ug = addCustomGroup(BASE, 'วันดึง');
    const baseUg = ug.tree;
    const cardio = addMuscleChild(BASE, 'bg-cardio', 'เดินชัน');
    const cardioId = cardio.node?.id;
    const raw = {
      ...baseUg,
      nodes: baseUg.nodes.map((n) => (n.id === 'r-lats' || n.id === 'bg-back' || n.id === ug.node.id ? { ...n, ex: ['a'] } : n))
        .concat([
          { ...cardio.node, ex: ['a'], at: T0 + 1 },
          UM('um-under-ug', 'ใต้กลุ่มเอง', ['a', 'b'], T0 + 1, ug.node.id, 0),
        ]),
    };
    const nt = normalizeMuscleTree(raw);
    ok(!('ex' in node(nt, 'r-lats')), 'N1 ex ignored on r-* row');
    ok(!('ex' in node(nt, 'bg-back')), 'N1 ex ignored on bg-* group');
    ok(!('ex' in node(nt, ug.node.id)), 'N1 ex ignored on ug-* group');
    ok(!!cardioId && !isCustomMuscleId(cardioId) && !('ex' in node(nt, cardioId)), `N1 ex ignored on cardio node (${cardioId})`);
    ok(deepEq(exOf(nt, 'um-under-ug'), ['a', 'b']), 'N1 ex kept on um-* under a ug-* group');
    ok(normalizeMuscleTree(nt) === nt, 'N1 normalise idempotent with ex');
  }

  // —— N2 addCustomMuscle ——
  {
    const keys380 = t380 ? Object.keys(t380.addCustomMuscle(t380.normalizeMuscleTree({}), 'bg-back', 'คอบ่า').node) : null;
    [undefined, null, []].forEach((arg) => {
      const res = arg === undefined
        ? addCustomMuscle(BASE, 'bg-back', 'คอบ่า')
        : addCustomMuscle(BASE, 'bg-back', 'คอบ่า', arg);
      const n = res.node;
      ok(n && Object.keys(n).join(',') === 'id,name,parentId,order', `N2 no picks (${JSON.stringify(arg)}) → keys id,name,parentId,order (${n && Object.keys(n)})`);
      ok(!!node(res.tree, n.id) && !('ex' in node(res.tree, n.id)), `N2 no picks (${JSON.stringify(arg)}) → tree node has no ex`);
      if (keys380) ok(Object.keys(n).join(',') === keys380.join(','), `N2 no picks (${JSON.stringify(arg)}) = 380 node shape (${keys380})`);
    });
    const picked = addCustomMuscle(BASE, 'bg-back', 'ไหล่หลัง', ['rear-delt-fly', 'face-pull']);
    ok(deepEq(picked.node.ex, ['rear-delt-fly', 'face-pull']) && deepEq(exOf(picked.tree, picked.node.id), ['rear-delt-fly', 'face-pull']),
      'N2 with picks → ex set (node + tree)');
    ok(/^um-/.test(picked.node.id) && picked.node.parentId === 'bg-back', 'N2 um-* id under the group');
    const dirty = addCustomMuscle(BASE, 'bg-back', 'ไหล่หลัง', [' a ', 'a', 7, 'b']);
    ok(deepEq(dirty.node.ex, ['a', 'b']), 'N2 picks sanitised');
    const capped = addCustomMuscle(BASE, 'bg-back', 'ไหล่หลัง', Array.from({ length: 20 }, (_, i) => `m${i}`));
    ok(capped.node.ex.length === MUSCLE_EX_MAX, 'N2 picks capped at 12');
    const dup = addCustomMuscle(picked.tree, 'bg-back', 'ไหล่หลัง', ['x']);
    ok(dup.dup === true && !dup.node, 'N2 duplicate name still returns dup');
    const blank = addCustomMuscle(BASE, 'bg-back', '   ', ['x']);
    ok(!blank.node && !blank.dup, 'N2 blank name → no node');
    const cardioGroup = addCustomMuscle(BASE, 'bg-cardio', 'ปั่นจักรยาน', ['x']);
    ok(!cardioGroup.node, 'N2 cardio group is not a muscle group (no node)');
    const ugRes = addCustomGroup(BASE, 'วันดึง');
    const underUg = addCustomMuscle(ugRes.tree, ugRes.node.id, 'ไหล่หลัง', ['a']);
    ok(underUg.node && underUg.node.parentId === ugRes.node.id && deepEq(underUg.node.ex, ['a']), 'N2 picks work under a user group (ug-*)');
  }

  // —— N3 setMuscleNodeEx ——
  {
    const T = withNodes([UM('um-a1', 'X', ['a', 'b'], T0 + 1), UM('um-n1', 'Y', undefined, T0 + 1, 'bg-back', 6)]);
    const snap = JSON.stringify(T);
    const same = setMuscleNodeEx(T, 'um-a1', ['a', 'b']);
    ok(same.changed === false && same.tree === T, 'N3 same list → changed false + same tree');
    const dirtySame = setMuscleNodeEx(T, 'um-a1', [' a', 'b ', 'a']);
    ok(dirtySame.changed === false && dirtySame.tree === T, 'N3 same list after sanitising → unchanged');
    const re = setMuscleNodeEx(T, 'um-a1', ['b', 'a']);
    ok(re.changed === true && deepEq(exOf(re.tree, 'um-a1'), ['b', 'a']), 'N3 reorder = change');
    const clear = setMuscleNodeEx(T, 'um-a1', []);
    ok(clear.changed === true && Array.isArray(exOf(clear.tree, 'um-a1')) && exOf(clear.tree, 'um-a1').length === 0, 'N3 clear → [] kept (key stays)');
    const add = setMuscleNodeEx(T, 'um-n1', ['c']);
    ok(add.changed === true && deepEq(exOf(add.tree, 'um-n1'), ['c']), 'N3 absent + list → change');
    [[], undefined, null].forEach((arg) => {
      const r = setMuscleNodeEx(T, 'um-n1', arg);
      ok(r.changed === false && !('ex' in node(r.tree, 'um-n1')), `N3 name-only row + ${JSON.stringify(arg)} → unchanged, no ex key`);
    });
    const capped = setMuscleNodeEx(T, 'um-a1', Array.from({ length: 20 }, (_, i) => `m${i}`));
    ok(capped.changed === true && exOf(capped.tree, 'um-a1').length === MUSCLE_EX_MAX, 'N3 capped at 12');
    [['r-lats', 'fixed row'], ['bg-back', 'group'], ['um-nope', 'unknown id']].forEach(([id, label]) => {
      const r = setMuscleNodeEx(T, id, ['a']);
      ok(r.changed === false && !node(r.tree, id)?.ex, `N3 ${label} (${id}) → unchanged`);
    });
    ok(JSON.stringify(T) === snap, 'N3 input tree not mutated');
    ok(setMuscleNodeEx(clear.tree, 'um-a1', []).changed === false, 'N3 [] → [] unchanged');
  }

  // —— N4 other paths keep ex ——
  {
    const T = withNodes([UM('um-a1', 'X', ['a', 'b'], T0 + 1)]);
    const keep = (t, label) => ok(deepEq(exOf(normalizeMuscleTree(t), 'um-a1'), ['a', 'b']), `N4 ${label} keeps ex`);
    keep(renameMuscleNode(T, 'um-a1', 'Y').tree, 'renameMuscleNode');
    ok(node(renameMuscleNode(T, 'um-a1', 'Y').tree, 'um-a1').name === 'Y', 'N4 renameMuscleNode renamed');
    keep(placeMuscleRow(T, 'um-a1', 'bg-shoulders', null, T0 + 5).tree, 'placeMuscleRow (reparent)');
    keep(placeMuscleRow(T, 'um-a1', 'bg-back', 'r-lats', T0 + 5).tree, 'placeMuscleRow (reorder)');
    keep(toMuscleLayout(T).tree, 'toMuscleLayout');
    keep(setNodeMuscles(T, 'um-a1', { p: ['lats'], s: [] }), 'setNodeMuscles (set)');
    keep(setNodeMuscles(setNodeMuscles(T, 'um-a1', { p: ['lats'], s: [] }), 'um-a1', null), 'setNodeMuscles (clear)');
    keep(JSON.parse(JSON.stringify(T)), 'JSON round trip');
    ok(deepEq(JSON.parse(JSON.stringify(T)), JSON.parse(JSON.stringify(normalizeMuscleTree(JSON.parse(JSON.stringify(T)))))), 'N4 JSON round trip is a fixed point');
    keep(normalizeCalorie({ days: [], muscleTree: T }).muscleTree, 'normalizeCalorie');

    const cal = calWith(T, 1);
    const notes = { version: 9, notes: [], tags: [], calorie: cal };
    keep(compactCalorieForStorage(cal).muscleTree, 'compactCalorieForStorage');
    keep(notesDataForCloudPush(notes).calorie.muscleTree, 'notesDataForCloudPush');
    keep(importFromText(JSON.stringify(notes), emptyNotes()).calorie.muscleTree, 'importFromText (replace)');

    // Merge import (needs a non-blank day to count as cloud content).
    const day = { date: '2026-11-30', meals: [{ id: 'm1', label: 'x', cal: 1, prot: 0 }], updatedAt: iso(0) };
    const tA = stampMuscleTreeChanges(BASE, withNodes([UM('um-a1', 'X', ['a', 'b'])]), T0 + 10);
    const tB = stampMuscleTreeChanges(BASE, withNodes([UM('um-b1', 'Z', ['c'])]), T0 + 20);
    const mk = (t, n) => ({
      version: 9, notes: [], tags: [],
      calorie: normalizeCalorie({ days: [day], muscleTree: t, muscleTreeAt: iso(n), updatedAt: iso(n) }),
    });
    const merged = importFromText(JSON.stringify(mk(tB, 20)), mk(tA, 10), { merge: true });
    ok(deepEq(exOf(merged.calorie.muscleTree, 'um-a1'), ['a', 'b']) && deepEq(exOf(merged.calorie.muscleTree, 'um-b1'), ['c']),
      'N4 importFromText (merge: true) keeps ex of both devices');

    // mergeCalorieByUpdatedAt on stamped trees, both argument orders.
    const calA = calWith(tA, 10);
    const calB = calWith(tB, 20);
    [['A,B', mergeCalorieByUpdatedAt(calA, calB)], ['B,A', mergeCalorieByUpdatedAt(calB, calA)]].forEach(([lab, m]) => {
      ok(deepEq(exOf(m.muscleTree, 'um-a1'), ['a', 'b']) && deepEq(exOf(m.muscleTree, 'um-b1'), ['c']),
        `N4 mergeCalorieByUpdatedAt (${lab}) keeps both rows' ex`);
    });
    // Same row edited on two devices: the newer stamp wins whole, in both orders.
    const dA = stampMuscleTreeChanges(tA, setMuscleNodeEx(tA, 'um-a1', ['a', 'b', 'q']).tree, T0 + 30);
    const dB = stampMuscleTreeChanges(tA, setMuscleNodeEx(tA, 'um-a1', ['c']).tree, T0 + 40);
    [['A,B', mergeCalorieByUpdatedAt(calWith(dA, 30), calWith(dB, 40))], ['B,A', mergeCalorieByUpdatedAt(calWith(dB, 40), calWith(dA, 30))]].forEach(([lab, m]) => {
      ok(deepEq(exOf(m.muscleTree, 'um-a1'), ['c']), `N4 mergeCalorieByUpdatedAt same row (${lab}) newer ex wins (${JSON.stringify(exOf(m.muscleTree, 'um-a1'))})`);
    });
    const mf = mergeMuscleTreeField({ muscleTree: dA, muscleTreeAt: iso(30) }, { muscleTree: dB, muscleTreeAt: iso(40) });
    ok(deepEq(exOf(mf.muscleTree, 'um-a1'), ['c']), 'N4 mergeMuscleTreeField newer ex wins');
  }

  // —— N5 stamp ——
  {
    const added = addCustomMuscle(BASE, 'bg-back', 'ไหล่หลัง', ['a', 'b']);
    const id = added.node.id;
    const s1 = stampMuscleTreeChanges(BASE, added.tree, T0 + 1);
    ok(node(s1, id).at === T0 + 1 && deepEq(exOf(s1, id), ['a', 'b']), 'N5 new node stamped, ex kept');
    ok(s1.nodes.filter((n) => n.id !== id).every((n) => !n.at), 'N5 other nodes not stamped by an add');

    const two = stampMuscleTreeChanges(BASE, withNodes([UM('um-a1', 'X', ['a'], 0), UM('um-b1', 'Y', ['b'], 0, 'bg-back', 6)]), T0 + 1);
    ok(node(two, 'um-a1').at === T0 + 1 && node(two, 'um-b1').at === T0 + 1, 'N5 setup: both rows stamped T0+1');
    const edited = stampMuscleTreeChanges(two, setMuscleNodeEx(two, 'um-a1', ['a', 'z']).tree, T0 + 2);
    ok(node(edited, 'um-a1').at === T0 + 2 && deepEq(exOf(edited, 'um-a1'), ['a', 'z']), 'N5 ex edit restamps that node');
    ok(node(edited, 'um-b1').at === T0 + 1, 'N5 ex edit leaves the other um node stamp alone');
    ok(edited.nodes.filter((n) => !/^um-(a|b)1$/.test(n.id)).every((n) => !n.at), 'N5 ex edit leaves fixed rows unstamped');

    const idem = stampMuscleTreeChanges(edited, edited, T0 + 3);
    ok(idem === edited || deepEq(idem.nodes, edited.nodes), 'N5 no change → no restamp (same object)');
    const cloned = stampMuscleTreeChanges(edited, JSON.parse(JSON.stringify(edited)), T0 + 3);
    ok(node(cloned, 'um-a1').at === T0 + 2 && node(cloned, 'um-b1').at === T0 + 1, 'N5 no change (deep clone) → stamps unchanged');
    const unchangedSet = stampMuscleTreeChanges(edited, setMuscleNodeEx(edited, 'um-a1', ['a', 'z']).tree, T0 + 3);
    ok(node(unchangedSet, 'um-a1').at === T0 + 2, 'N5 setMuscleNodeEx same list → no restamp');

    // Strip guard: a tree stripped by the real 380 normaliser keeps ex and is not restamped.
    if (t380) {
      const stripped = t380.normalizeMuscleTree(JSON.parse(JSON.stringify(edited)));
      ok(!('ex' in node(stripped, 'um-a1')), 'N5 setup: real 380 normaliser drops ex');
      const guarded = stampMuscleTreeChanges(edited, stripped, T0 + 4);
      ok(deepEq(exOf(guarded, 'um-a1'), ['a', 'z']) && deepEq(exOf(guarded, 'um-b1'), ['b']), 'N5 strip guard keeps ex of prev');
      ok(node(guarded, 'um-a1').at === T0 + 2 && node(guarded, 'um-b1').at === T0 + 1, 'N5 strip guard does not restamp');
      const renamed380 = t380.normalizeMuscleTree({
        ...JSON.parse(JSON.stringify(edited)),
        nodes: edited.nodes.map((n) => (n.id === 'um-a1' ? { ...n, name: 'Renamed' } : n)),
      });
      const guardedRename = stampMuscleTreeChanges(edited, renamed380, T0 + 4);
      ok(node(guardedRename, 'um-a1').name === 'Renamed' && deepEq(exOf(guardedRename, 'um-a1'), ['a', 'z'])
        && node(guardedRename, 'um-a1').at === T0 + 4, 'N5 strip guard + rename: ex kept, node restamped');
    } else {
      ok(false, 'N5 strip guard needs the 380 archive');
    }

    const cleared = stampMuscleTreeChanges(edited, setMuscleNodeEx(edited, 'um-a1', []).tree, T0 + 5);
    ok(node(cleared, 'um-a1').at === T0 + 5 && Array.isArray(exOf(cleared, 'um-a1')) && exOf(cleared, 'um-a1').length === 0,
      'N5 clearing ([]) stamps and keeps []');
    ok(node(cleared, 'um-b1').at === T0 + 1, 'N5 clearing leaves the other node alone');
    const stillCleared = stampMuscleTreeChanges(cleared, JSON.parse(JSON.stringify(cleared)), T0 + 6);
    ok(Array.isArray(exOf(stillCleared, 'um-a1')) && node(stillCleared, 'um-a1').at === T0 + 5, 'N5 [] survives a no-op stamp');
  }

  // —— N6 merge with the real 380 code ——
  if (!t380) {
    ok(false, 'N6 skipped: 380 archive missing');
  } else {
    const mk381 = (name, ex, at, base = BASE) => stampMuscleTreeChanges(
      base,
      withNodes([UM('um-a1', name, ex, 0)], base),
      at,
    );
    const T381 = mk381('X', ['a', 'b'], T0 + 10);
    ok(node(T381, 'um-a1').at === T0 + 10, 'N6 setup: stamped 381 tree');
    ok(!('ex' in node(t380.normalizeMuscleTree(JSON.parse(JSON.stringify(T381))), 'um-a1')), 'N6 380 normalizeMuscleTree drops ex');

    // A 380 device renames the row and saves: name changes, ex is gone, node restamped.
    const from380 = (at, name = 'Y') => t380.normalizeMuscleTree({
      ...JSON.parse(JSON.stringify(T381)),
      nodes: T381.nodes.map((n) => (n.id === 'um-a1' ? { ...n, name, at } : n)),
    });
    const s380 = from380(T0 + 20);
    ok(node(s380, 'um-a1').name === 'Y' && !('ex' in node(s380, 'um-a1')), 'N6 setup: 380-stripped newer rename');

    [['stripped,381', mergeMuscleTrees(s380, T381, T0 + 20)], ['381,stripped', mergeMuscleTrees(T381, s380, T0 + 10)]].forEach(([lab, m]) => {
      ok(node(m, 'um-a1').name === 'Y' && deepEq(exOf(m, 'um-a1'), ['a', 'b']), `N6 newer 380 rename keeps new name + ex (${lab})`);
    });
    const tie = from380(T0 + 10);
    [['stripped,381', mergeMuscleTrees(tie, T381, T0 + 10)], ['381,stripped', mergeMuscleTrees(T381, tie, T0 + 10)]].forEach(([lab, m]) => {
      ok(deepEq(exOf(m, 'um-a1'), ['a', 'b']), `N6 stamp tie keeps ex (${lab})`);
    });
    // Same, through the field merge the app really calls.
    const viaField = mergeMuscleTreeField(
      { muscleTree: T381, muscleTreeAt: iso(10) },
      { muscleTree: s380, muscleTreeAt: iso(20) },
    );
    ok(node(viaField.muscleTree, 'um-a1').name === 'Y' && deepEq(exOf(viaField.muscleTree, 'um-a1'), ['a', 'b']),
      'N6 mergeMuscleTreeField (380 newer) keeps ex');

    // Newer [] beats older list; newer list beats older list (both orders).
    const old = mk381('X', ['a', 'b'], T0 + 10);
    const newEmpty = stampMuscleTreeChanges(old, setMuscleNodeEx(old, 'um-a1', []).tree, T0 + 20);
    const newList = stampMuscleTreeChanges(old, setMuscleNodeEx(old, 'um-a1', ['c']).tree, T0 + 20);
    [['new,old', mergeMuscleTrees(newEmpty, old, T0 + 20)], ['old,new', mergeMuscleTrees(old, newEmpty, T0 + 10)]].forEach(([lab, m]) => {
      ok(Array.isArray(exOf(m, 'um-a1')) && exOf(m, 'um-a1').length === 0, `N6 newer [] beats older list (${lab})`);
    });
    [['new,old', mergeMuscleTrees(newList, old, T0 + 20)], ['old,new', mergeMuscleTrees(old, newList, T0 + 10)]].forEach(([lab, m]) => {
      ok(deepEq(exOf(m, 'um-a1'), ['c']), `N6 newer list beats older list (${lab})`);
    });

    // A 380 merge result merged again by 381 with the local copy restores ex.
    const m380 = t380.mergeMuscleTrees(s380, T381, T0 + 20);
    ok(node(m380, 'um-a1').name === 'Y' && !('ex' in node(m380, 'um-a1')), 'N6 setup: 380 merge result has no ex');
    [['380result,local', mergeMuscleTrees(m380, T381, T0 + 20)], ['local,380result', mergeMuscleTrees(T381, m380, T0 + 10)]].forEach(([lab, m]) => {
      ok(node(m, 'um-a1').name === 'Y' && deepEq(exOf(m, 'um-a1'), ['a', 'b']), `N6 381 re-merge restores ex (${lab})`);
    });

    // Tombstone still deletes the node.
    const removedTree = stampMuscleTreeChanges(T381, removeMuscleNode(T381, 'um-a1', T0 + 30).tree, T0 + 30);
    ok(!node(removedTree, 'um-a1') && (removedTree.removed?.['um-a1'] || 0) >= T0 + 30, 'N6 setup: removal stamped as tombstone');
    [['removed,381', mergeMuscleTrees(removedTree, T381, T0 + 30)], ['381,removed', mergeMuscleTrees(T381, removedTree, T0 + 10)]].forEach(([lab, m]) => {
      ok(!node(m, 'um-a1'), `N6 newer tombstone still deletes the node (${lab})`);
    });
    const readded = mk381('X', ['z'], T0 + 40, removedTree);
    ok(node(readded, 'um-a1') && node(readded, 'um-a1').at === T0 + 40, 'N6 setup: re-added node newer than the tombstone');
    [['readded,removed', mergeMuscleTrees(readded, removedTree, T0 + 40)], ['removed,readded', mergeMuscleTrees(removedTree, readded, T0 + 30)]].forEach(([lab, m]) => {
      ok(deepEq(exOf(m, 'um-a1'), ['z']), `N6 node newer than its tombstone stays with ex (${lab})`);
    });
  }

  // —— N7 pending ——
  {
    const prevT = stampMuscleTreeChanges(BASE, withNodes([UM('um-a1', 'X', ['a'], 0)]), T0 + 10);
    const nextT = stampMuscleTreeChanges(prevT, setMuscleNodeEx(prevT, 'um-a1', ['a', 'b']).tree, T0 + 20);
    const prev = calWith(prevT, 10);
    const next = calWith(nextT, 20);
    const ops = diffCalorieToPendingOps(prev, next);
    ok(ops.length === 1 && ops[0].kind === 'patchMuscleTreeStruct', `N7 ex edit → exactly one patchMuscleTreeStruct op (${ops.map((o) => o.kind).join(',')})`);
    const opNode = ops[0]?.tree?.nodes?.find((n) => n.id === 'um-a1');
    ok(deepEq(opNode?.ex, ['a', 'b']), `N7 op node carries ex (${JSON.stringify(opNode?.ex)})`);
    ok(diffCalorieToPendingOps(next, next).length === 0, 'N7 no change → 0 ops');
    ok(diffCalorieToPendingOps(next, calWith(setMuscleNodeEx(nextT, 'um-a1', ['a', 'b']).tree, 20)).length === 0, 'N7 same list → 0 ops');

    // Create with picks: one struct op carrying ex.
    const created = addCustomMuscle(BASE, 'bg-back', 'ไหล่หลัง', ['rear-delt-fly']);
    const createdT = stampMuscleTreeChanges(BASE, created.tree, T0 + 20);
    const cops = diffCalorieToPendingOps(calWith(BASE, 10), calWith(createdT, 20));
    ok(cops.length === 1 && cops[0].kind === 'patchMuscleTreeStruct'
      && deepEq(cops[0].tree.nodes.find((n) => n.id === created.node.id)?.ex, ['rear-delt-fly']), 'N7 create with picks → one struct op carrying ex');

    const op = ops[0];
    const cloud = calWith(prevT, 10);
    const applied = applyOneOp(cloud, op);
    ok(deepEq(exOf(applied.muscleTree, 'um-a1'), ['a', 'b']), 'N7 applyOneOp onto a cloud copy ends with ex');
    if (t380) {
      const strippedOlder = t380.normalizeMuscleTree(JSON.parse(JSON.stringify(prevT)));
      ok(!('ex' in node(strippedOlder, 'um-a1')), 'N7 setup: cloud copy stripped by 380');
      const onStripped = applyOneOp(calWith(strippedOlder, 10), op);
      ok(deepEq(exOf(onStripped.muscleTree, 'um-a1'), ['a', 'b']), 'N7 applyOneOp onto a 380-stripped cloud copy ends with ex');
      // The stripped cloud copy is newer (a 380 rename): name from the cloud, ex from the op.
      const strippedNewer = t380.normalizeMuscleTree({
        ...JSON.parse(JSON.stringify(prevT)),
        nodes: prevT.nodes.map((n) => (n.id === 'um-a1' ? { ...n, name: 'Y', at: T0 + 30 } : n)),
      });
      const onNewer = applyOneOp(calWith(strippedNewer, 30), op);
      ok(node(onNewer.muscleTree, 'um-a1').name === 'Y' && deepEq(exOf(onNewer.muscleTree, 'um-a1'), ['a', 'b']),
        'N7 applyOneOp onto a newer 380-stripped copy keeps its name and gets ex');
    } else {
      ok(false, 'N7 380-stripped cases need the 380 archive');
    }
  }

  // —— N8 no side effects (suggest / volume / rest / table) ——
  {
    try {
      const fx = await import('./muscle-381-fixture.mjs');
      const suggestMod = await import(url('js/muscle-suggest.js'));
      const volMod = await import(url('js/muscle-volume.js'));
      const withEx = fx.exampleLocalData381({ variant: 'custom' }).calorie.muscleTree;
      ok(withEx.nodes.some((n) => Array.isArray(n.ex) && n.ex.length), 'N8 setup: custom fixture has ex');
      const without = JSON.parse(JSON.stringify(withEx));
      without.nodes.forEach((n) => { delete n.ex; });
      ok(!without.nodes.some((n) => 'ex' in n), 'N8 setup: same tree with ex removed');
      const dk = fx.DATE_KEY;
      ok(deepEq(suggestMod.suggestToday(withEx, dk), suggestMod.suggestToday(without, dk)), 'N8 suggestToday equal with / without ex');
      ['7d', 'week'].forEach((mode) => {
        ok(deepEq(volMod.groupVolumes(normalizeMuscleTree(withEx), dk, { mode }), volMod.groupVolumes(normalizeMuscleTree(without), dk, { mode })),
          `N8 groupVolumes(${mode}) equal with / without ex`);
      });
      ok(deepEq(regionRestMaps(withEx, dk), regionRestMaps(without, dk)), 'N8 regionRestMaps equal with / without ex');
      const dates = [];
      for (let i = 0; i < 7; i += 1) {
        const [y, m, d] = dk.split('-').map(Number);
        dates.push(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
      }
      const opts = { dates, selectedId: '', todayKey: dk, expandAll: false, expandedIds: new Set(['bg-back']) };
      ok(renderMuscleLogTableHtml(normalizeMuscleTree(withEx), opts) === renderMuscleLogTableHtml(normalizeMuscleTree(without), opts),
        'N8 renderMuscleLogTableHtml byte-equal with / without ex');
    } catch (err) {
      ok(false, `N8 threw: ${err?.stack || err}`);
    }
  }

  // —— N9 export pins ——
  {
    let before = null;
    try {
      before = JSON.parse(fs.readFileSync(BEFORE_METRICS, 'utf8'));
    } catch (err) {
      ok(false, `N9 before-metrics.json unreadable (${err?.message || err})`);
    }
    if (before) {
      const NEW_381 = ['setMuscleNodeEx', 'MUSCLE_EX_MAX'];
      const have = Object.keys(tree).length;
      ok(have === before.treeExports + NEW_381.length, `N9 treeExports ${have} vs ${before.treeExports}+${NEW_381.length}`);
      ok(NEW_381.every((k) => k in tree), `N9 NEW_381 present (${NEW_381.join(',')})`);
    }
  }

  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
}

/* ═════════════════════════ S — pure layer (muscle-samples.js) ═════════════════════════ */

async function runS() {
  const samples = await import(url('js/muscle-samples.js'));
  const {
    sampleListModel, sampleSuggestions, sampleById, sampleMeta, searchExercises, normQ,
    SAMPLE_SHOWN, SAMPLE_MORE_MAX, SAMPLE_SEARCH_LIMIT,
  } = samples;
  const mapMod = await import(url('js/muscle-map.js'));
  const { ALL_EXERCISES, EXERCISE_LIBRARY, BEGINNER_GROUPS, MUSCLE_REGIONS } = mapMod;

  // —— S1 expected table (plan §2.2) ——
  {
    const HEAD = (s) => `ท่าตัวอย่าง · ตรงกับ「${s}」`;
    const REAR = ['rear-delt-fly', 'reverse-pec-deck', 'face-pull', 'band-pull-apart'];
    const G = (id, name) => ({ groupId: id, groupName: name });
    const BACK = G('bg-back', 'หลัง');
    const SHOULDERS = G('bg-shoulders', 'ไหล่');
    const CHEST = G('bg-chest', 'อก');
    const NONE = G('', '');
    const USER = G('ug-user381', 'วันดึง');
    const rows = [
      ['ไหล่หลัง @ หลัง', 'ไหล่หลัง', BACK, 'region', ['delt-rear'], HEAD('ไหล่หลัง'), '', REAR, 0],
      ['ไหล่หลัง @ ไหล่', 'ไหล่หลัง', SHOULDERS, 'region', ['delt-rear'], HEAD('ไหล่หลัง'), '', REAR, 0],
      ['ไหล่หลัง @ none', 'ไหล่หลัง', NONE, 'region', ['delt-rear'], HEAD('ไหล่หลัง'), '', REAR, 0],
      ['Rear Delt @ หลัง', 'Rear Delt', BACK, 'region', ['delt-rear'], HEAD('ไหล่หลัง'), '', REAR, 0],
      ['rear delts @ หลัง', 'rear delts', BACK, 'region', ['delt-rear'], HEAD('ไหล่หลัง'), '', REAR, 0],
      ['หลัง @ ไหล่', 'หลัง', SHOULDERS, 'region', ['delt-rear'], HEAD('ไหล่หลัง'), '', REAR, 0],
      ['หลัง @ หลัง', 'หลัง', BACK, 'region', ['lats', 'mid-back'], HEAD('ปีก · กลางหลัง'), '',
        ['lat-pulldown', 'seated-cable-row', 'pull-up', 'wide-cable-row', 'incline-db-row', 'wide-pulldown'], 13],
      ['ก้น @ หลัง', 'ก้น', BACK, 'region', ['glutes'], HEAD('ก้น'), '',
        ['squat', 'lunge', 'hip-thrust', 'romanian-deadlift', 'glute-kickback', 'deadlift'], 17],
      ['อกกลาง @ อก', 'อกกลาง', CHEST, 'region', ['chest-lower'], HEAD('อกกลาง'), '',
        ['push-up', 'bench-press', 'chest-press-machine', 'knee-push-up', 'incline-push-up', 'decline-bench'], 10],
      ['คอบ่า @ หลัง', 'คอบ่า', BACK, 'region', ['traps-upper'], HEAD('บ่า'), '',
        ['shrug', 'bb-shrug', 'farmer-carry', 'power-clean'], 0],
      ['เฟซพูล @ หลัง', 'เฟซพูล', BACK, 'region', ['delt-rear', 'mid-back'], HEAD('ไหล่หลัง · กลางหลัง'), '',
        ['face-pull', 'rear-delt-fly', 'seated-cable-row', 'reverse-pec-deck', 'wide-cable-row', 'incline-db-row'], 6],
      ['hip @ หลัง', 'hip', BACK, 'name', [], 'ท่าตัวอย่าง · ชื่อใกล้เคียง「hip」', '',
        ['hip-thrust', 'hip-thrust-machine', 'hip-adduction', 'hip-abduction', 'cable-abduction'], 0],
      ['(empty) @ หลัง', '', BACK, 'group', [], 'ท่ายอดนิยมในกลุ่ม「หลัง」', '', ['lat-pulldown', 'seated-cable-row', 'pull-up'], 0],
      ['xyz @ หลัง', 'xyz', BACK, 'group', [], 'ท่ายอดนิยมในกลุ่ม「หลัง」', '', ['lat-pulldown', 'seated-cable-row', 'pull-up'], 0],
      ['(empty) @ ไหล่', '', SHOULDERS, 'group', [], 'ท่ายอดนิยมในกลุ่ม「ไหล่」', '', ['overhead-press', 'lateral-raise', 'rear-delt-fly'], 0],
      ['(empty) @ user group', '', USER, 'none', [], '', 'พิมพ์ชื่อกล้าม แล้วท่าตัวอย่างจะขึ้นตรงนี้', [], 0],
      ['xyz @ user group', 'xyz', USER, 'none', [], '', 'ยังไม่มีท่าตัวอย่างที่ตรงกับ「xyz」 · ค้นหาท่าอื่นได้ที่ช่องด้านบน', [], 0],
    ];
    rows.forEach(([label, name, g, kind, regions, head, hint, first, more]) => {
      const s = sampleSuggestions(name, g);
      const m = sampleListModel({ picked: [], name, ...g });
      ok(s.kind === kind && m.kind === kind, `S1 ${label}: kind ${m.kind} = ${kind}`);
      ok(deepEq(s.regions, regions), `S1 ${label}: regions ${JSON.stringify(s.regions)} = ${JSON.stringify(regions)}`);
      ok(m.head === head, `S1 ${label}: head "${m.head}" = "${head}"`);
      ok(m.hint === hint, `S1 ${label}: hint "${m.hint}" = "${hint}"`);
      ok(deepEq(ids(m.rows), first.slice(0, SAMPLE_SHOWN)) && m.rows.length === first.length,
        `S1 ${label}: first rows ${ids(m.rows).join(',')} = ${first.join(',')}`);
      ok(m.more === more, `S1 ${label}: more ${m.more} = ${more}`);
      ok(m.total === m.rows.length + m.more && deepEq(m.pinned, []), `S1 ${label}: total ${m.total} = rows ${m.rows.length} + more ${m.more}`);
    });
    const gluteAll = sampleListModel({ picked: [], name: 'ก้น', ...BACK, showAll: true });
    ok(gluteAll.rows.length === 23 && gluteAll.more === 0, `S1 ก้น showAll → 23 rows, more 0 (${gluteAll.rows.length}/${gluteAll.more})`);
  }

  // —— S2 search ——
  {
    ok(deepEq(ids(searchExercises('เฟซ', ALL_EXERCISES)), ['face-pull']), `S2 เฟซ → face-pull only (${ids(searchExercises('เฟซ', ALL_EXERCISES)).join(',')})`);
    const a = ids(searchExercises('สควอช', ALL_EXERCISES));
    const b = ids(searchExercises('สควอท', ALL_EXERCISES));
    ok(deepEq(a, b) && b.length === 54, `S2 สควอช = สควอท = 54 ids (${a.length}/${b.length})`);
    ok(searchExercises('zzzz', ALL_EXERCISES).length === 0, 'S2 zzzz → []');
    ok(searchExercises('', ALL_EXERCISES).length === 0 && searchExercises('   ', ALL_EXERCISES).length === 0, 'S2 empty → []');
    ok(searchExercises('สควอท').length === 54, 'S2 default list = ALL_EXERCISES');
    const curated = new Set(ids(EXERCISE_LIBRARY));
    ['สควอท', 'hip', 'อก', 'bench', 'ไหล่หลัง', 'pull'].forEach((q) => {
      const r = ids(searchExercises(q, EXERCISE_LIBRARY));
      ok(r.every((id) => curated.has(id)), `S2 search("${q}", EXERCISE_LIBRARY) ⊆ curated list (${r.length})`);
    });
    ok(normQ('สควอช') === normQ('สควอท') && normQ('ดัมเบลล์') === normQ('ดัมเบล'), 'S2 normQ loose spelling');
  }

  // —— S3 list model ——
  {
    const picked = ['rear-delt-fly', 'zz-unknown', 'face-pull', 'rear-delt-fly'];
    const base = { picked, name: 'ไหล่หลัง', groupId: 'bg-back', groupName: 'หลัง' };
    const m = sampleListModel(base);
    ok(deepEq(ids(m.pinned), ['rear-delt-fly', 'face-pull']), `S3 pinned = known picks in order (${ids(m.pinned).join(',')})`);
    ok(deepEq(ids(m.rows), ['reverse-pec-deck', 'band-pull-apart']) && m.more === 0, `S3 rows = rest (${ids(m.rows).join(',')}), more ${m.more}`);
    const s = sampleListModel({ ...base, query: 'สควอท' });
    ok(s.kind === 'search' && s.rows.length === SAMPLE_SEARCH_LIMIT && s.more === 0 && s.total === 54, `S3 search สควอท: kind ${s.kind}, ${s.rows.length} rows, more ${s.more}, total ${s.total}`);
    ok(s.hint === `แสดง ${SAMPLE_SEARCH_LIMIT} จาก 54 ท่า · พิมพ์ให้เจาะจงขึ้น` && s.head === 'ผลค้นหา「สควอท」 · 54 ท่า', `S3 search cap hint + head ("${s.hint}" / "${s.head}")`);
    const none = sampleListModel({ ...base, query: 'zzzz' });
    ok(none.kind === 'search' && none.rows.length === 0 && none.hint === 'ไม่พบท่า「zzzz」' && none.head === '', 'S3 search no result hint');
    const face = sampleListModel({ ...base, query: 'เฟซ' });
    ok(deepEq(ids(face.pinned), ['rear-delt-fly', 'face-pull']) && face.rows.length === 0 && face.total === 1, 'S3 search เฟซ: face-pull only pinned, not repeated');
    const glute = sampleListModel({ picked: [], name: 'ก้น', groupId: 'bg-back', groupName: 'หลัง' });
    const gluteAll = sampleListModel({ picked: [], name: 'ก้น', groupId: 'bg-back', groupName: 'หลัง', showAll: true });
    ok(glute.rows.length === 6 && glute.more === 17, `S3 ก้น: ${glute.rows.length} rows + more ${glute.more}`);
    ok(gluteAll.rows.length === 23 && gluteAll.more === 0 && gluteAll.rows.length <= SAMPLE_MORE_MAX, `S3 ก้น showAll: ${gluteAll.rows.length} rows, more ${gluteAll.more}`);
    const noRepeat = [
      m, s, none, face, glute, gluteAll,
      sampleListModel({ picked: ['squat', 'lunge', 'zz'], name: 'ก้น', groupId: 'bg-back', groupName: 'หลัง', showAll: true }),
      sampleListModel({ picked: ['lat-pulldown'], name: '', groupId: 'bg-back', groupName: 'หลัง' }),
      sampleListModel({ picked: ['hip-thrust'], name: 'hip', groupId: 'bg-back', groupName: 'หลัง' }),
      sampleListModel({ picked: ['face-pull', 'rear-delt-fly'], name: 'เฟซพูล', groupId: 'bg-back', groupName: 'หลัง', showAll: true }),
    ];
    noRepeat.forEach((x, i) => {
      const all = [...ids(x.pinned), ...ids(x.rows)];
      ok(new Set(all).size === all.length, `S3 no id twice across pinned + rows (#${i}: ${all.length})`);
    });
    const pinnedGlute = sampleListModel({ picked: ['squat'], name: 'ก้น', groupId: 'bg-back', groupName: 'หลัง' });
    ok(ids(pinnedGlute.pinned).join() === 'squat' && !ids(pinnedGlute.rows).includes('squat') && pinnedGlute.rows.length === 6,
      'S3 a picked suggestion leaves the rows (rows refilled to 6)');
  }

  // —— S4 every suggestion resolves ——
  {
    const cases = [
      ['ไหล่หลัง', 'bg-back', 'หลัง'], ['Rear Delt', 'bg-back', 'หลัง'], ['หลัง', 'bg-shoulders', 'ไหล่'], ['หลัง', 'bg-back', 'หลัง'],
      ['ก้น', 'bg-back', 'หลัง'], ['อกกลาง', 'bg-chest', 'อก'], ['คอบ่า', 'bg-back', 'หลัง'], ['เฟซพูล', 'bg-back', 'หลัง'],
      ['hip', 'bg-back', 'หลัง'], ['', 'bg-back', 'หลัง'], ['xyz', 'bg-shoulders', 'ไหล่'],
    ];
    cases.forEach(([name, groupId, groupName]) => {
      const s = sampleSuggestions(name, { groupId, groupName });
      const label = `"${name}" @ ${groupName}`;
      ok(s.list.every((e) => sampleById(e.id) === e), `S4 ${label}: every suggested move resolves through sampleById (${s.list.length})`);
      ok(new Set(ids(s.list)).size === s.list.length, `S4 ${label}: suggestions unique`);
      if (s.kind === 'region') {
        const key = normQ(name);
        const bad = s.list.filter((e) => !(s.regions.some((r) => e.p.includes(r)) || [e.name, e.en, ...(e.aka || [])].some((n) => normQ(n) === key)));
        ok(bad.length === 0, `S4 ${label}: each move has a region in p or is named like the text (bad ${ids(bad).join(',')})`);
      }
    });
    ok(sampleMeta(sampleById('rear-delt-fly')) === 'Reverse fly · ดัมเบล', `S4 sampleMeta(rear-delt-fly) = Reverse fly · ดัมเบล (${sampleMeta(sampleById('rear-delt-fly'))})`);
    ok(sampleById('rear-delt-fly')?.name === 'ฟลายไหล่หลัง', 'S4 rear-delt-fly name ฟลายไหล่หลัง');
    ok(sampleById('nope') === null && sampleById('') === null && sampleById(null) === null, 'S4 sampleById(unknown) = null');
    ok(sampleMeta(null) === '', 'S4 sampleMeta(null) = ""');
  }

  // —— S5 coverage ——
  {
    BEGINNER_GROUPS.forEach((g) => {
      const s = sampleSuggestions('', { groupId: g.id, groupName: g.name });
      ok(s.kind === 'group' && s.list.length >= 1, `S5 ${g.name}: ≥ 1 starter for an empty name (${s.list.length})`);
      ok(new Set(ids(s.list)).size === s.list.length, `S5 ${g.name}: starter ids unique`);
      if (g.name === 'น่อง') ok(s.list.length === 1, `S5 น่อง has exactly 1 starter (${s.list.length})`);
    });
    MUSCLE_REGIONS.forEach((r) => {
      const s = sampleSuggestions(r.name, {});
      if (r.name === 'ซี่โครง') {
        ok(s.kind !== 'region', `S5 ${r.name}: no main-role moves → not region (${s.kind})`);
      } else {
        ok(s.kind === 'region' && s.list.length >= 1, `S5 region ${r.name} → kind region (${s.kind}, ${s.list.length})`);
      }
    });
  }

  // —— S6 purity + exports ——
  {
    const file = path.join(FRONTEND, 'js/muscle-samples.js');
    const src = fs.readFileSync(file, 'utf8');
    const banned = ['document', 'window', 'localStorage', 'sessionStorage', 'Date', 'fetch'].filter((w) => src.includes(w));
    ok(banned.length === 0, `S6 source has no ${banned.length ? banned.join(',') : 'document/window/localStorage/Date/fetch'}`);
    const specs = [...src.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)].map((x) => x[1]);
    ok(specs.length === 1 && specs[0] === `./muscle-map.js?v=${BUILD}`, `S6 only import is ./muscle-map.js?v=${BUILD} (${specs.join(' | ')})`);
    ok(!/\bimport\s*\(/.test(src) && !/\brequire\s*\(/.test(src), 'S6 no dynamic import / require');
    const want = ['SAMPLE_MORE_MAX', 'SAMPLE_SEARCH_LIMIT', 'SAMPLE_SHOWN', 'normQ', 'sampleById', 'sampleListModel', 'sampleMeta', 'sampleSuggestions', 'searchExercises'];
    ok(deepEq(Object.keys(samples).sort(), [...want].sort()), `S6 exports = ${want.join(', ')} (got ${Object.keys(samples).sort().join(', ')})`);
  }
}

/* ═════════════════════════ main ═════════════════════════ */

console.log(`build ${BUILD}; run ${ONLY || 'N+S'}`);
try {
  if (RUN_N) await runN();
  if (RUN_S) await runS();
} catch (err) {
  failed += 1;
  console.error('FAIL threw', err?.stack || err);
}

if (failed) {
  console.error(`\n${passed} ok / ${failed} fail`);
  process.exit(1);
}
console.log(`\nALL PASS (${passed} ok)`);
