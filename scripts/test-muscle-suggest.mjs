/**
 * Unit tests for Build 377 muscle-suggest (pure) + suggest field plumbing.
 *   node scripts/test-muscle-suggest.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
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

const v = BUILD;
const treeUrl = pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + `?v=${v}`;
const suggestUrl = pathToFileURL(path.join(FRONTEND, 'js/muscle-suggest.js')).href + `?v=${v}`;
const mapUrl = pathToFileURL(path.join(FRONTEND, 'js/muscle-map.js')).href + `?v=${v}`;
const pwUrl = pathToFileURL(path.join(FRONTEND, 'js/pending-writes.js')).href + `?v=${v}`;

const {
  normalizeMuscleTree,
  toMuscleLayout,
  mergeMuscleTrees,
  muscleTreeNeedsPush,
  setMuscleSuggestOff,
  muscleSuggestOff,
  shortGroupLabel,
  renderMuscleLogTableHtml,
  setRowHidden,
  setGroupName,
  REST_SCALE_DAYS,
} = await import(treeUrl);
const { suggestToday } = await import(suggestUrl);
const { BEGINNER_GROUPS, libraryExerciseByName } = await import(mapUrl);
const { diffCalorieToPendingOps, applyOneOp } = await import(pwUrl);

const DATE_KEY = '2026-11-30';
let failed = 0;
function ok(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL', msg);
  } else {
    console.log('ok', msg);
  }
}
function deepEq(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
function daysAgo(n) {
  const [y, m, d] = DATE_KEY.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
}
function freeze(o) {
  return JSON.parse(JSON.stringify(o), (_, v) => {
    if (v && typeof v === 'object') Object.freeze(v);
    return v;
  });
}

function rest2All() {
  const days = {};
  BEGINNER_GROUPS.forEach((g) => g.regions.forEach((rid) => { days[rid] = 2; }));
  return { days };
}

function fixtureCells() {
  return {
    [`r-chest-upper|${DATE_KEY}`]: 1,
    [`r-chest-lower|${DATE_KEY}`]: 1,
    [`r-serratus|${DATE_KEY}`]: 2,
    [`r-lats|${daysAgo(3)}`]: 1,
    [`r-mid-back|${daysAgo(3)}`]: 1,
    [`r-delt-front|${daysAgo(4)}`]: 1,
    [`r-delt-side|${daysAgo(4)}`]: 1,
    [`r-biceps|${daysAgo(1)}`]: 1,
    [`r-glutes|${daysAgo(2)}`]: 1,
    [`r-quads|${daysAgo(5)}`]: 1,
    [`r-calves|${daysAgo(26)}`]: 1,
    [`bg-cardio-0|${DATE_KEY}`]: 200,
  };
}

function baseTree(extra = {}) {
  return normalizeMuscleTree({
    nodes: [],
    cells: fixtureCells(),
    restProfile: rest2All(),
    groupNames: {
      'bg-calves': { name: 'กล้ามน่องและข้อเท้าด้านหลังทั้งสองข้าง', at: 1 },
    },
    ...extra,
  });
}

// —— 1. Empty ——
{
  const r = suggestToday({}, DATE_KEY);
  ok(r.picks.length === 0 && r.waits.length === 0 && r.empty === true, '1 empty');
}

// —— 2. Ranking ——
{
  const t = baseTree();
  const r = suggestToday(t, DATE_KEY);
  ok(deepEq(r.picks.map((p) => p.groupId), ['bg-calves', 'bg-quads', 'bg-shoulders']),
    `2 picks ${r.picks.map((p) => p.groupId)}`);
  ok(deepEq(r.waits.map((w) => `${w.groupId}:${w.daysLeft}`), ['bg-biceps:1', 'bg-chest:2']),
    `2 waits ${r.waits.map((w) => `${w.groupId}:${w.daysLeft}`)}`);
  const r4 = suggestToday(t, DATE_KEY, { max: 4 });
  // days desc: calves7, quads5, shoulders4, back3 — glutes(2) is rank 5
  ok(deepEq(r4.picks.map((p) => p.groupId), ['bg-calves', 'bg-quads', 'bg-shoulders', 'bg-back']),
    `2 rank4=back: ${r4.picks.map((p) => p.groupId)}`);
  const r5 = suggestToday(t, DATE_KEY, { max: 5 });
  ok(r5.picks[4]?.groupId === 'bg-glutes', `2 glutes ready rank5: ${r5.picks.map((p) => p.groupId)}`);
}

// —— 3. Demotion ——
{
  const cells = fixtureCells();
  // secondary delt-front today demotes shoulders
  cells[`r-delt-front|${DATE_KEY}`] = 2;
  // keep shoulders main hit 4 days ago on side only so main still exists
  delete cells[`r-delt-front|${daysAgo(4)}`];
  cells[`r-delt-side|${daysAgo(4)}`] = 1;
  // give back more rest days so without demotion shoulders would beat back... 
  // actually: shoulders days=4 (side), back days=3. With demotion shoulders sorts after non-demoted.
  const t = baseTree({ cells });
  const r = suggestToday(t, DATE_KEY, { max: 5 });
  const ids = r.picks.map((p) => p.groupId);
  const sh = ids.indexOf('bg-shoulders');
  const bk = ids.indexOf('bg-back');
  ok(sh > bk && sh >= 0 && bk >= 0, `3 demotion order back before shoulders: ${ids}`);
  const shoulder = r.picks.find((p) => p.groupId === 'bg-shoulders');
  ok(shoulder?.demoted === true && shoulder.reasons.some((x) => x.includes('วันนี้โดนรอง')),
    `3 demotion reason ${shoulder?.reasons}`);
}

// —— 4. Ties + orderMap ——
{
  const cells = {
    [`r-calves|${daysAgo(10)}`]: 1,
    [`r-quads|${daysAgo(10)}`]: 1,
  };
  const t = baseTree({ cells, groupNames: undefined });
  const r = suggestToday(t, DATE_KEY);
  // table order: quads before calves? BEGINNER: quads index 7, calves 9 — quads first when capped days tie
  ok(deepEq(r.picks.map((p) => p.groupId), ['bg-quads', 'bg-calves']),
    `4 table order ties ${r.picks.map((p) => p.groupId)}`);

  const reordered = normalizeMuscleTree({
    ...t,
    orderMap: {
      _root: { ids: ['bg-calves', 'bg-quads', 'bg-chest', 'bg-back', 'bg-shoulders', 'bg-biceps', 'bg-triceps', 'bg-abs', 'bg-glutes', 'bg-hamstrings', 'bg-cardio'], at: 1 },
    },
  });
  const r2 = suggestToday(reordered, DATE_KEY);
  ok(deepEq(r2.picks.map((p) => p.groupId), ['bg-calves', 'bg-quads']),
    `4 orderMap changes ${r2.picks.map((p) => p.groupId)}`);
}

// —— 5. Hidden / custom / cardio / names / short ——
{
  let t = baseTree();
  t = setRowHidden(t, 'bg-calves', true);
  const r = suggestToday(t, DATE_KEY);
  ok(!r.picks.some((p) => p.groupId === 'bg-calves'), '5 hidden calves excluded');
  ok(!r.picks.some((p) => p.groupId === 'bg-cardio') && !r.waits.some((w) => w.groupId === 'bg-cardio'),
    '5 cardio never picked');

  t = baseTree();
  t = setGroupName(t, 'bg-quads', 'ขาหน้าสุดๆ', 100);
  const r2 = suggestToday(t, DATE_KEY);
  const q = r2.picks.find((p) => p.groupId === 'bg-quads');
  ok(q?.name === 'ขาหน้าสุดๆ', `5 groupNames ${q?.name}`);

  const short6 = shortGroupLabel(toMuscleLayout(baseTree()).tree, 'bg-calves', { max: 6 });
  const short10 = shortGroupLabel(toMuscleLayout(baseTree()).tree, 'bg-calves', { max: 10 });
  ok(short6 === 'น่อง' && short6.length <= 6, `5 short≤6 ${short6}`);
  ok(short10 === 'น่อง' || short10.length <= 10, `5 short≤10 ${short10}`);
  ok(r2.picks.find((p) => p.groupId === 'bg-calves')?.short === 'น่อง'
    || suggestToday(baseTree(), DATE_KEY).picks.find((p) => p.groupId === 'bg-calves')?.short === 'น่อง',
    '5 calves short น่อง');
}

// —— 6. Move choice ——
{
  const at = Date.parse(`${DATE_KEY}T04:00:00.000Z`);
  const withLog = baseTree({
    moveLog: { [daysAgo(5)]: { names: ['เครื่องเลกเพรส'], at } },
  });
  const q = suggestToday(withLog, DATE_KEY).picks.find((p) => p.groupId === 'bg-quads');
  const legPress = libraryExerciseByName('เครื่องเลกเพรส');
  ok(q?.move?.id === legPress?.id, `6 moveLog → leg press ${q?.move?.id}`);

  const noLog = suggestToday(baseTree(), DATE_KEY).picks.find((p) => p.groupId === 'bg-quads');
  const squat = libraryExerciseByName('สควอท');
  ok(noLog?.move?.id === squat?.id, `6 seed squat ${noLog?.move?.id}`);

  const planIds = [legPress?.id].filter(Boolean);
  const planned = suggestToday(withLog, DATE_KEY, { planIds }).picks.find((p) => p.groupId === 'bg-quads');
  ok(planned?.inPlan === true, '6 inPlan');
}

// —— 7. Rest-scale labels ——
{
  const scale = Array.from({ length: REST_SCALE_DAYS }, (_, i) => ({
    label: i === 5 ? 'พร้อมพิเศษ' : `L${i}`,
    tone: 'green',
  }));
  const t = baseTree({ restScale: scale });
  const q = suggestToday(t, DATE_KEY).picks.find((p) => p.groupId === 'bg-quads');
  // quads days=5
  ok(q?.step?.label === 'พร้อมพิเศษ', `7 step label ${q?.step?.label}`);
}

// —— 8. Purity ——
{
  const input = freeze(baseTree({
    moveLog: { [daysAgo(5)]: { names: ['เครื่องเลกเพรส'], at: 1 } },
  }));
  const before = JSON.stringify(input);
  let threw = false;
  let a;
  let b;
  try {
    a = suggestToday(input, DATE_KEY);
    b = suggestToday(input, DATE_KEY);
  } catch (e) {
    threw = true;
    console.error(e);
  }
  ok(!threw, '8 frozen no throw');
  ok(JSON.stringify(input) === before, '8 input unchanged');
  ok(deepEq(a, b), '8 deterministic');
  const hasFn = JSON.stringify(a, (_, v) => (typeof v === 'function' ? 'FN' : v)).includes('FN');
  ok(!hasFn && !('tree' in a) && !a.picks?.tree, '8 no functions / no tree');
  const src = fs.readFileSync(path.join(FRONTEND, 'js/muscle-suggest.js'), 'utf8');
  ok(!/localStorage|document|window|fetch|setStatus|persist/.test(src), '8 source purity grep');
}

// —— 9. shortGroupLabel / day-row HTML ——
{
  const html = renderMuscleLogTableHtml(baseTree(), { todayKey: DATE_KEY, dates: [DATE_KEY, daysAgo(3)] });
  // today has chest main + cardio
  const todayCell = html.match(/data-date="2026-11-30"[^>]*data-day-sum[\s\S]*?<\/td>/);
  ok(Boolean(todayCell), '9 today day-sum cell');
  const gCount = (todayCell?.[0].match(/class="mt-day-g/g) || []).length;
  ok(gCount <= 2, `9 ≤2 chips ${gCount}`);
  ok(/aria-hidden="true"/.test(todayCell?.[0] || '') || /mt-day-flame/.test(todayCell?.[0] || ''),
    '9 flame aria-hidden');
  ok(/aria-label="[^"]*อก/.test(todayCell?.[0] || ''), '9 aria full names');

  // day with 3+ groups
  const cells = {
    [`r-chest-upper|${DATE_KEY}`]: 1,
    [`r-lats|${DATE_KEY}`]: 1,
    [`r-quads|${DATE_KEY}`]: 1,
    [`r-biceps|${DATE_KEY}`]: 1,
  };
  const html2 = renderMuscleLogTableHtml(baseTree({ cells }), { todayKey: DATE_KEY, dates: [DATE_KEY] });
  const cell2 = html2.match(/data-date="2026-11-30"[^>]*data-day-sum[\s\S]*?<\/td>/)?.[0] || '';
  ok(/mt-day-more|>\+\d/.test(cell2), `9 +N when ≥3 ${cell2.slice(0, 120)}`);
  const chips = (cell2.match(/class="mt-day-g/g) || []).length;
  ok(chips <= 2, `9 still ≤2 chips with +N ${chips}`);
}

// —— 10. suggest field ——
{
  ok(normalizeMuscleTree({ suggest: { off: true, at: 100 } }).suggest?.off === true, '10 normalize keeps');
  ok(normalizeMuscleTree({ suggest: { off: true } }).suggest == null, '10 drops without at');
  ok(normalizeMuscleTree({ suggest: { off: true, at: 'nope' } }).suggest == null, '10 junk at');

  const on = setMuscleSuggestOff({}, true, 500);
  ok(muscleSuggestOff(on) === true, '10 setter');
  const layout = toMuscleLayout(on).tree;
  ok(layout.suggest?.off === true && layout.suggest?.at === 500, '10 toMuscleLayout keeps');

  const a = setMuscleSuggestOff({}, true, 200);
  const b = setMuscleSuggestOff({}, false, 100);
  const m1 = mergeMuscleTrees(a, b);
  const m2 = mergeMuscleTrees(b, a);
  ok(m1.suggest?.off === true && m1.suggest?.at === 200, '10 merge newer wins a');
  ok(m2.suggest?.off === true && m2.suggest?.at === 200, '10 merge newer wins b-first');

  const onlyA = mergeMuscleTrees(a, normalizeMuscleTree({}));
  const onlyB = mergeMuscleTrees(normalizeMuscleTree({}), a);
  ok(onlyA.suggest?.off === true && onlyB.suggest?.off === true, '10 one side missing keeps');

  // 376-stripped tree saved last must NOT delete stamped suggest from b
  const stripped = normalizeMuscleTree({ cells: fixtureCells(), restProfile: rest2All() });
  // stripped has no suggest; merge with aAtMs so stampWholeTree may apply — 
  // hasStamps(stripped) is false if no stamps; with aAtMs>0 stampWholeTree stamps cells.
  // Per plan: "a 376-stripped tree saved last does not delete it"
  // mergeMuscleTrees(a=stripped, b=withSuggest): suggest = !b.suggest || (a.suggest && ...) ? a.suggest : b.suggest
  // a.suggest is null, b.suggest exists → !b.suggest is false, (a.suggest && ...) is falsy → suggest = b.suggest
  const kept = mergeMuscleTrees(stripped, a, Date.now());
  ok(kept.suggest?.off === true, '10 376-stripped saved last keeps suggest');

  const localCal = { muscleTree: a, muscleTreeAt: '2026-11-30T04:00:00.000Z' };
  const remoteCal = { muscleTree: setMuscleSuggestOff({}, false, 100), muscleTreeAt: '2026-11-29T04:00:00.000Z' };
  ok(muscleTreeNeedsPush(localCal, remoteCal) === true, '10 needsPush on suggest-only');

  // hasStamps covers suggest: two otherwise-unstamped trees still merge it
  const bareA = normalizeMuscleTree({ suggest: { off: true, at: 50 } });
  const bareB = normalizeMuscleTree({ suggest: { off: false, at: 40 } });
  const mergedBare = mergeMuscleTrees(bareA, bareB);
  ok(mergedBare.suggest?.off === true, '10 hasStamps covers suggest');

  const prevCal = { version: 1, days: [], muscleTree: normalizeMuscleTree({}) };
  const nextCal = { version: 1, days: [], muscleTree: setMuscleSuggestOff(normalizeMuscleTree({}), true, 900) };
  const ops = diffCalorieToPendingOps(prevCal, nextCal);
  const struct = ops.find((o) => o.kind === 'patchMuscleTreeStruct');
  ok(struct?.tree?.suggest?.off === true, `10 pending struct ${JSON.stringify(struct?.tree?.suggest)}`);
  const applied = applyOneOp(prevCal, struct);
  ok(applied?.muscleTree?.suggest?.off === true, '10 applyMuscleOp');

  const before = JSON.parse(JSON.stringify({
    cells: nextCal.muscleTree.cells,
    sets: nextCal.muscleTree.sets || null,
    moveLog: nextCal.muscleTree.moveLog || null,
    movePlan: nextCal.muscleTree.movePlan || null,
  }));
  const toggled = setMuscleSuggestOff(nextCal.muscleTree, false, 901);
  ok(deepEq({
    cells: toggled.cells,
    sets: toggled.sets || null,
    moveLog: toggled.moveLog || null,
    movePlan: toggled.movePlan || null,
  }, before), '10 setter touches nothing else');
}

console.log(failed ? `\nFAILED ${failed}` : '\nALL PASS');
process.exit(failed ? 1 : 0);
