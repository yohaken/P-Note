/**
 * Build 379 — pure progress cue helpers (P1–P10).
 * No browser. Fake tree from muscle-379-fixture.
 *
 *   node scripts/test-muscle-progress.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ROOT,
  FRONTEND,
  BUILD,
  PLAN_DIR,
  BEFORE_DIR,
  DATE_KEY,
  MIXED_LEAF,
  exampleLocalData379,
} from './muscle-379-fixture.mjs';

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) {
    passed += 1;
    console.log('ok', msg);
  } else {
    failed += 1;
    console.error('FAIL', msg);
  }
}

assert(Number(BUILD) >= 381, `build meta is 381+ (got ${BUILD})`);

const treeMod = await import(
  pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + `?v=${BUILD}`
);
const prog = await import(
  pathToFileURL(path.join(FRONTEND, 'js/muscle-progress.js')).href + `?v=${BUILD}`
);

const {
  normalizeMuscleTree,
  parseSetSpec,
} = treeMod;
const {
  PROGRESS_POINTS,
  setSessions,
  topSetText,
  progressCue,
  sparklinePoints,
  lastSessionsByRow,
  guideLastText,
} = prog;

const beforeMetrics = JSON.parse(
  fs.readFileSync(path.join(BEFORE_DIR, 'before-metrics.json'), 'utf8'),
);

function progressTree() {
  return normalizeMuscleTree(exampleLocalData379({ variant: 'progress' }).calorie.muscleTree);
}

function deepFreeze(o) {
  if (!o || typeof o !== 'object') return o;
  Object.freeze(o);
  Object.values(o).forEach(deepFreeze);
  return o;
}

function sessionFromRaw(v) {
  const parts = parseSetSpec(v);
  const tree = normalizeMuscleTree({
    nodes: [],
    cells: {},
    sets: { [`r-x|2026-11-20`]: { v, at: 1 } },
  });
  // Use progressCue machinery via a synthetic tree so topOfSets stays private
  const cue = progressCue(tree, 'r-x', '2026-11-30');
  return cue;
}

/* ─── P1 sessions ─── */
{
  const tree = progressTree();
  const a = setSessions(tree, 'r-lats', '2026-11-27');
  assert(
    JSON.stringify(a.map((s) => s.date)) === JSON.stringify([
      '2026-11-23', '2026-11-20', '2026-11-16', '2026-11-09', '2026-11-02',
    ]),
    `P1 sessions r-lats@11-27 dates (${a.map((s) => s.date).join(',')})`,
  );
  const b = setSessions(tree, 'r-lats', '2026-11-30');
  assert(b[0]?.date === '2026-11-27', `P1 @11-30 starts at 11-27 (got ${b[0]?.date})`);
  assert(!a.some((s) => s.date === '2026-11-25'), 'P1 11-25 abc absent');
  assert(!a.some((s) => String(s.date).includes('lats-x')), 'P1 r-lats-x never included');
  assert(setSessions(tree, 'r-lats', null).length === 0, 'P1 missing beforeKey → []');
  assert(setSessions(tree, 'r-lats', 'nope').length === 0, 'P1 invalid beforeKey → []');
  assert(setSessions(tree, 'r-lats', '2026-11-01').length === 0, 'P1 future-only excluded');
  // future dates relative to beforeKey
  const trap = setSessions(tree, 'r-lats', '2026-11-10');
  assert(!trap.some((s) => s.date >= '2026-11-10'), 'P1 dates ≥ beforeKey excluded');
}

/* ─── P2 top set ─── */
{
  const cases = [
    ['3*10x60/1*6x62.5', '62.5 กก. × 6', 4],
    ['3*10x60/3*12x60', '60 กก. × 12', 6],
    ['3*12x', '12 ครั้ง · น้ำหนักตัว', 3],
    ['3*45s', '45 วิ', 3],
    ['3*12x/3*10x20', '20 กก. × 10', 6],
    ['0x50', '50 กก.', 1],
  ];
  for (const [raw, want, count] of cases) {
    const tree = normalizeMuscleTree({
      nodes: [], cells: {},
      sets: { [`r-t|2026-11-20`]: { v: raw, at: 1 } },
    });
    const cue = progressCue(tree, 'r-t', '2026-11-30');
    assert(cue?.v === `${want} · ${count} เซ็ต`, `P2 ${raw} → ${cue?.v} (want ${want} · ${count} เซ็ต)`);
  }
  const skip = normalizeMuscleTree({
    nodes: [], cells: {},
    sets: { [`r-t|2026-11-20`]: { v: '0x', at: 1 } },
  });
  assert(progressCue(skip, 'r-t', '2026-11-30') === null, 'P2 0x alone → session skipped');
}

/* ─── P3 never guess ─── */
{
  const raws = ['abc', '10 x 50', '4 เซ็ต 10 ครั้ง', 'x10', '10x50/foo'];
  for (const raw of raws) {
    const tree = normalizeMuscleTree({
      nodes: [], cells: {},
      sets: { [`r-t|2026-11-20`]: { v: raw, at: 1 } },
    });
    // normalizeExSets re-encodes; use un-normalised path via setSessions on a raw-ish tree
    // progressCue always normalizeMuscleTree first — so inject after normalize by rebuilding
  }
  // Direct parse: only 10x50/foo yields usable sets (50 kg × 10); others empty
  assert(parseSetSpec('abc').length === 0, 'P3 abc parses empty');
  assert(parseSetSpec('10 x 50').length === 0, 'P3 spaced parses empty');
  assert(parseSetSpec('4 เซ็ต 10 ครั้ง').length === 0, 'P3 thai free text empty');
  assert(parseSetSpec('x10').length === 0, 'P3 x10 empty');
  const foo = parseSetSpec('10x50/foo');
  assert(foo.length === 1 && foo[0].kg === 50 && foo[0].reps === 10, 'P3 10x50/foo keeps 10x50 only');

  // Build tree bypassing normalize of v by using already-canonical values and
  // also a hand-rolled object that normalize will keep for 10x50/foo
  const t1 = normalizeMuscleTree({
    nodes: [], cells: {},
    sets: { 'r-t|2026-11-20': { v: '10x50/foo', at: Date.parse('2026-11-20T04:00:00Z') } },
  });
  const c1 = progressCue(t1, 'r-t', '2026-11-30');
  assert(c1?.v === '50 กก. × 10 · 1 เซ็ต', `P3 10x50/foo cue (${c1?.v})`);
  for (const raw of ['abc', '10 x 50', '4 เซ็ต 10 ครั้ง', 'x10']) {
    const t = normalizeMuscleTree({
      nodes: [], cells: {},
      sets: { 'r-t|2026-11-20': { v: raw, at: Date.parse('2026-11-20T04:00:00Z') } },
    });
    assert(progressCue(t, 'r-t', '2026-11-30') === null, `P3 ${raw} → no session`);
  }
}

/* ─── P4 text ─── */
{
  const tree = progressTree();
  const cue = progressCue(tree, 'r-lats', '2026-11-27');
  assert(cue?.k === 'ครั้งก่อน · จ 23/11', `P4 k (${cue?.k})`);
  assert(cue?.v === '62.5 กก. × 6 · 4 เซ็ต', `P4 v (${cue?.v})`);
  const gKg = guideLastText(cue.last);
  assert(gKg === 'ครั้งก่อน 23/11 · 62.5 กก. × 6', `P4 guide kg (${gKg})`);

  const repsTree = normalizeMuscleTree({
    nodes: [], cells: {},
    sets: { 'r-t|2026-11-20': { v: '3*12x', at: 1 } },
  });
  const rCue = progressCue(repsTree, 'r-t', '2026-11-30');
  assert(rCue?.v === '12 ครั้ง · น้ำหนักตัว · 3 เซ็ต', `P4 reps v (${rCue?.v})`);
  assert(guideLastText(rCue.last) === 'ครั้งก่อน 20/11 · 12 ครั้ง · น้ำหนักตัว', 'P4 guide reps');

  const secTree = normalizeMuscleTree({
    nodes: [], cells: {},
    sets: { 'r-t|2026-11-20': { v: '45s', at: 1 } },
  });
  const sCue = progressCue(secTree, 'r-t', '2026-11-30');
  assert(sCue?.v === '45 วิ · 1 เซ็ต', `P4 sec v (${sCue?.v})`);
  assert(guideLastText(sCue.last) === 'ครั้งก่อน 20/11 · 45 วิ', 'P4 guide sec');

  const zTree = normalizeMuscleTree({
    nodes: [], cells: {},
    sets: { 'r-t|2026-11-20': { v: '0x50', at: 1 } },
  });
  const zCue = progressCue(zTree, 'r-t', '2026-11-30');
  assert(zCue?.v === '50 กก. · 1 เซ็ต', `P4 reps-0 (${zCue?.v})`);
}

/* ─── P5 series ─── */
{
  const tree = progressTree();
  const cue = progressCue(tree, 'r-lats', '2026-11-27');
  assert(
    JSON.stringify(cue?.series?.values) === JSON.stringify([55, 57.5, 57.5, 60, 62.5]),
    `P5 values (${cue?.series?.values})`,
  );
  assert(cue?.series?.trend === '+7.5 กก. ใน 5 ครั้งล่าสุด', `P5 trend (${cue?.series?.trend})`);
  assert(
    cue?.series?.aria === 'น้ำหนักสูงสุด 5 ครั้งล่าสุด 55, 57.5, 57.5, 60, 62.5 กก.',
    `P5 aria (${cue?.series?.aria})`,
  );

  const mixed = progressCue(tree, MIXED_LEAF, '2026-11-28');
  assert(mixed?.v === '45 วิ · 1 เซ็ต', `P5 mixed v (${mixed?.v})`);
  assert(mixed?.series === null, 'P5 mixed series null (1 sec point)');

  // falling
  const fall = normalizeMuscleTree({
    nodes: [], cells: {},
    sets: {
      'r-f|2026-11-10': { v: '3*10x60', at: 1 },
      'r-f|2026-11-17': { v: '3*10x55', at: 1 },
      'r-f|2026-11-24': { v: '3*10x50', at: 1 },
    },
  });
  const fCue = progressCue(fall, 'r-f', '2026-11-30');
  assert(fCue?.series?.trend === '\u221210 กก. ใน 3 ครั้งล่าสุด',
    `P5 falling (${fCue?.series?.trend})`);
  assert(fCue?.series?.trend.includes('\u2212'), `P5 uses U+2212 (${fCue?.series?.trend})`);

  const flat = normalizeMuscleTree({
    nodes: [], cells: {},
    sets: {
      'r-f|2026-11-10': { v: '3*10x60', at: 1 },
      'r-f|2026-11-17': { v: '3*10x60', at: 1 },
      'r-f|2026-11-24': { v: '3*10x60', at: 1 },
    },
  });
  const flatCue = progressCue(flat, 'r-f', '2026-11-30');
  assert(flatCue?.series?.trend === 'เท่าเดิมใน 3 ครั้งล่าสุด', `P5 flat (${flatCue?.series?.trend})`);

  // 7-session history → exactly 5
  const sets7 = {};
  for (let i = 0; i < 7; i += 1) {
    const d = `2026-11-${String(10 + i).padStart(2, '0')}`;
    sets7[`r-7|${d}`] = { v: `3*10x${50 + i}`, at: 1 };
  }
  const t7 = normalizeMuscleTree({ nodes: [], cells: {}, sets: sets7 });
  const c7 = progressCue(t7, 'r-7', '2026-11-30');
  assert(c7?.series?.values?.length === 5, `P5 7→5 points (${c7?.series?.values})`);
  assert(PROGRESS_POINTS === 5, 'P5 PROGRESS_POINTS = 5');
}

/* ─── P6 sparkline ─── */
{
  const sp = sparklinePoints([55, 57.5, 57.5, 60, 62.5]);
  assert(sp.points === '6,38 27,27.3 48,27.3 69,16.7 90,6', `P6 points (${sp.points})`);
  assert(sp.points.startsWith('6,') && sp.last.x === 90, `P6 first x=6 last x=90`);
  assert(sp.points.includes('38') && sp.last.y === 6, 'P6 min→y38 max→y6');
  const flat = sparklinePoints([10, 10, 10]);
  assert(flat.points.split(' ').every((p) => p.endsWith(',22')), `P6 flat y=22 (${flat.points})`);
  const two = sparklinePoints([1, 2]);
  assert(two.points.startsWith('6,') && two.last.x === 90, `P6 2pts x 6 and 90 (${two.points})`);
}

/* ─── P7 index ─── */
{
  const tree = progressTree();
  const k = DATE_KEY;
  const map = lastSessionsByRow(tree, k);
  for (const row of map.keys()) {
    const a = map.get(row);
    const b = setSessions(tree, row, k)[0];
    assert(
      a && b && a.date === b.date && a.count === b.count && a.top.kind === b.top.kind
        && a.top.kg === b.top.kg && a.top.reps === b.top.reps && a.top.sec === b.top.sec,
      `P7 ${row} matches setSessions[0]`,
    );
  }
  assert(map.size > 0, `P7 map size ${map.size}`);
}

/* ─── P8 wording ─── */
{
  const tree = progressTree();
  const ban = /ต้อง|ห้าม|ควร|ลอง|เพิ่มน้ำหนัก/;
  const cue = progressCue(tree, 'r-lats', '2026-11-27');
  const texts = [cue?.k, cue?.v, cue?.series?.trend, cue?.series?.aria, guideLastText(cue?.last)];
  assert(texts.every((t) => t && !ban.test(t)), `P8 no advice words (${texts.join(' | ')})`);
}

/* ─── P9 purity / no write ─── */
{
  const raw = exampleLocalData379({ variant: 'progress' }).calorie.muscleTree;
  const snap = JSON.stringify(raw);
  const frozen = deepFreeze(JSON.parse(snap));
  const a = progressCue(frozen, 'r-lats', '2026-11-27');
  const b = progressCue(frozen, 'r-lats', '2026-11-27');
  assert(snap === JSON.stringify(raw), 'P9 input JSON unchanged');
  assert(JSON.stringify(a) === JSON.stringify(b), 'P9 two calls deep-equal');
  const hasFn = (x) => {
    if (typeof x === 'function') return true;
    if (!x || typeof x !== 'object') return false;
    return Object.values(x).some(hasFn);
  };
  assert(!hasFn(a) && !hasFn(lastSessionsByRow(frozen, DATE_KEY)), 'P9 results contain no functions');

  const src = fs.readFileSync(path.join(FRONTEND, 'js/muscle-progress.js'), 'utf8');
  assert(!/\bDate\.now\b/.test(src), 'P9 bans Date.now');
  assert(!/new Date\(\s*\)/.test(src), 'P9 bans new Date()');
  assert(!/\blocalStorage\b/.test(src), 'P9 bans localStorage');
  assert(!/\bdocument\b/.test(src), 'P9 bans document');
  assert(!/\bwindow\b/.test(src), 'P9 bans window');
  assert(!/\bfetch\b/.test(src), 'P9 bans fetch');
  assert(!/\b(setExSets|encodeSetSpec|persist|setMove|addMovePlanId|markMoveMuscles)\b/.test(src),
    'P9 bans write identifiers');
  const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
  assert(imports.length === 1 && imports[0].startsWith('./muscle-tree.js'),
    `P9 only imports muscle-tree (${imports})`);
}

/* ─── P10 no shape change ─── */
{
  const raw = exampleLocalData379({ variant: 'progress' }).calorie.muscleTree;
  const before = Object.keys(normalizeMuscleTree(raw)).sort().join(',');
  progressCue(raw, 'r-lats', '2026-11-27');
  lastSessionsByRow(raw, DATE_KEY);
  const after = Object.keys(normalizeMuscleTree(raw)).sort().join(',');
  assert(before === after, 'P10 normalize keys unchanged');
  const NEW_380 = ['setMuscleTarget', 'TARGET_MAX'];
  const NEW_381 = ['setMuscleNodeEx', 'MUSCLE_EX_MAX'];
  const NEW_398 = ['expandSetList'];
  const wantExports = beforeMetrics.treeExports + NEW_380.length + NEW_381.length + NEW_398.length;
  assert(
    Object.keys(treeMod).length === wantExports,
    `P10 treeExports ${Object.keys(treeMod).length} vs ${beforeMetrics.treeExports}+${NEW_380.length}+${NEW_381.length}+${NEW_398.length}=${wantExports}`,
  );
  assert(NEW_398.every((k) => k in treeMod), `P10 new 398 exports present (${NEW_398.join(',')})`);
  assert(NEW_380.every((k) => k in treeMod), `P10 new 380 exports present (${NEW_380.join(',')})`);
  assert(NEW_381.every((k) => k in treeMod), `P10 new 381 exports present (${NEW_381.join(',')})`);
  const exportNames = Object.keys(prog).sort();
  const want = [
    'PROGRESS_POINTS',
    'guideLastText',
    'lastSessionsByRow',
    'progressCue',
    'setSessions',
    'sparklinePoints',
    'topSetText',
  ].sort();
  assert(JSON.stringify(exportNames) === JSON.stringify(want),
    `P10 exports (${exportNames.join(',')})`);
}

console.log(`\n${passed} ok / ${failed} fail`);
process.exit(failed ? 1 : 0);
