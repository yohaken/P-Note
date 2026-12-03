/**
 * Build 386 — บ่า (upper trapezius, region traps-upper) re-filed from หลัง to ไหล่.
 * One canonical row (r-traps-upper); old saved trees move without a write. Pure layer only.
 *   node scripts/test-shoulder-traps-386.mjs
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
const url = (f) => pathToFileURL(path.join(FRONTEND, 'js', f)).href + `?v=${BUILD}`;

const map = await import(url('muscle-map.js'));
const tree = await import(url('muscle-tree.js'));
const zones = await import(url('muscle-zones.js'));

let failed = 0;
let passed = 0;
function ok(cond, msg) {
  if (cond) { passed += 1; console.log(`ok  ${msg}`); } else { failed += 1; console.log(`FAIL ${msg}`); }
}

const TR = 'r-traps-upper';
const today = '2026-12-03';
const g = (id) => map.BEGINNER_GROUPS.find((x) => x.id === id);
const kidsOf = (t, gid) => t.nodes.filter((n) => n.parentId === gid).map((n) => n.id);

// T1 groups: one canonical region, filed in ไหล่ only; คอ stays in หลัง
ok(g('bg-shoulders').regions.includes('traps-upper'), 'T1 ไหล่ includes บ่า');
ok(!g('bg-back').regions.includes('traps-upper'), 'T1 หลัง no longer lists บ่า');
ok(g('bg-back').regions.includes('neck') && !g('bg-shoulders').regions.includes('neck'), 'T1 คอ stays in หลัง');
ok(map.BEGINNER_GROUPS.flatMap((x) => x.regions).filter((r) => r === 'traps-upper').length === 1, 'T1 บ่า filed once');
ok(map.MUSCLE_REGIONS.filter((r) => r.parts.includes('traps-upper')).length === 1, 'T1 no second upper-trap region');
ok(map.regionById('traps-upper')?.name === 'บ่า' && map.regionById('traps-upper').group === 'shoulders', 'T1 region บ่า unchanged (group shoulders)');
ok(map.beginnerGroupOfRegion('traps-upper')?.id === 'bg-shoulders', 'T1 beginnerGroupOfRegion → ไหล่');
ok(new Set(map.MUSCLE_REGIONS.map((r) => r.id)).size === map.MUSCLE_REGIONS.length, 'T1 region ids unique');

// T2 a tree saved before 386: บ่า under หลัง (order 3), คอ order 4, with marks + a user row
const oldNodes = tree.defaultMuscleNodes()
  .filter((n) => n.id !== 'r-delt-scap')
  .map((n) => {
    if (n.id === TR) return { ...n, parentId: 'bg-back', order: 3 };
    if (n.id === 'r-neck') return { ...n, order: 4 };
    if (n.parentId === 'bg-shoulders' && n.id.startsWith('r-')) return { ...n };
    return n;
  });
oldNodes.push({ id: 'um-mine', name: 'หลังของฉัน', parentId: 'bg-back', order: 9 });
const rawOld = {
  nodes: oldNodes,
  cells: { [`${TR}|${today}`]: 1, [`r-neck|${today}`]: 2, [`um-mine|${today}`]: 1 },
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const rawJson = JSON.stringify(rawOld);
const stored = tree.normalizeMuscleTree(rawOld);
ok(stored.nodes.filter((n) => n.id === TR).length === 1, 'T2 one บ่า row');
ok(stored.nodes.find((n) => n.id === TR)?.parentId === 'bg-shoulders', 'T2 old stored บ่า shows under ไหล่');
ok(stored.cells[`${TR}|${today}`] === 1, 'T2 บ่า mark kept on the same row id');
ok(JSON.stringify(rawOld) === rawJson, 'T2 raw stored tree not mutated');
const lay = tree.toMuscleLayout(stored);
ok(lay.changed === false, 'T2 toMuscleLayout: not changed → no automatic save');
ok(JSON.stringify(kidsOf(lay.tree, 'bg-shoulders')) === JSON.stringify(['r-delt-front', 'r-delt-side', 'r-delt-rear', 'r-delt-scap', TR]), 'T2 ไหล่ rows: หน้า/ข้าง/หลัง/หลัง-สะบัก/บ่า');
ok(JSON.stringify(kidsOf(lay.tree, 'bg-back')) === JSON.stringify(['r-lats', 'r-mid-back', 'r-lower-back', 'r-neck', 'um-mine']), 'T2 หลัง rows keep คอ + user row, no บ่า');
const layRaw = tree.toMuscleLayout(rawOld);
ok(layRaw.changed === false, 'T2 toMuscleLayout on raw old tree: not changed');

// T3 save path: nothing stamped for the re-filed row
const NOW = Date.now();
const stamped = tree.stampMuscleTreeChanges(rawOld, lay.tree, NOW);
ok(stamped.nodes.every((n) => !n.at), 'T3 no node stamps');
ok(!stamped.removed && !stamped.parentMap, 'T3 no tombstones / parentMap entries');
ok(JSON.stringify(stamped.cells) === JSON.stringify(stored.cells), 'T3 cells unchanged');
const marked = tree.setMuscleCellInTree(lay.tree, TR, '2026-12-02', 2).tree;
const savedMark = tree.stampMuscleTreeChanges(rawOld, marked, NOW);
ok(savedMark.cells[`${TR}|2026-12-02`] === 2 && savedMark.nodes.find((n) => n.id === TR)?.parentId === 'bg-shoulders', 'T3 marking บ่า saves on r-traps-upper under ไหล่');

// T4 a user's explicit move (parentMap) still wins
const keepBack = tree.normalizeMuscleTree({ ...rawOld, parentMap: { [TR]: { parent: 'bg-back', at: NOW - 1000 } } });
ok(keepBack.nodes.find((n) => n.id === TR)?.parentId === 'bg-back', 'T4 parentMap → หลัง respected');
ok(tree.toMuscleLayout(keepBack).tree.nodes.find((n) => n.id === TR)?.parentId === 'bg-back', 'T4 layout keeps user choice');
const moved = tree.placeMuscleRow(lay.tree, TR, 'bg-back', null, NOW);
ok(moved.changed && moved.tree.nodes.find((n) => n.id === TR)?.parentId === 'bg-back', 'T4 user can still move บ่า to หลัง');
ok(tree.toMuscleLayout(moved.tree).tree.nodes.find((n) => n.id === TR)?.parentId === 'bg-back', 'T4 moved row stays');
const toArms = tree.normalizeMuscleTree({ ...rawOld, nodes: rawOld.nodes.map((n) => (n.id === TR ? { ...n, parentId: 'bg-biceps' } : n)) });
ok(toArms.nodes.find((n) => n.id === TR)?.parentId === 'bg-biceps', 'T4 stored parent other than old หลัง is kept');

// T5 merge with a device still on the old build
const merged = tree.mergeMuscleTreeField({ muscleTree: rawOld }, { muscleTree: savedMark }).muscleTree;
ok(merged.nodes.filter((n) => n.id === TR).length === 1 && merged.nodes.find((n) => n.id === TR).parentId === 'bg-shoulders', 'T5 merge → one บ่า row under ไหล่');

// T6 table: exactly one บ่า row, in ไหล่
const html = tree.renderMuscleLogTableHtml(rawOld, { todayKey: today, expandAll: true });
ok((html.match(/data-muscle-region="traps-upper"/g) || []).length === 1, 'T6 table has one บ่า row');
const trRow = html.match(/<tr[^>]*data-node-id="r-traps-upper"[^>]*>/)?.[0] || '';
ok(/data-parent-id="bg-shoulders"/.test(trRow), 'T6 บ่า row sits in ไหล่');

// T7 zone card: short info + 3 existing guide moves, picture = Upright_Barbell_Row
const z = zones.zoneInfo('traps-upper');
ok(z && z.job && z.aka === 'ทราพีเซียสบน', 'T7 บ่า card job + alias ทราพีเซียสบน');
ok(z && z.img.includes('/Upright_Barbell_Row/0.jpg'), 'T7 picture = Upright_Barbell_Row');
ok(z && JSON.stringify(z.moves.map((e) => e.id)) === JSON.stringify(['upright-row', 'shrug', 'bb-shrug']), 'T7 moves = upright row / shrug / barbell shrug');
ok(map.exercisesForRegion('traps-upper').some((e) => e.id === 'shrug' && e.role === 'p'), 'T7 guide list for บ่า unchanged');

console.log(`\n${passed} ok / ${failed} fail (build ${BUILD})`);
process.exit(failed ? 1 : 0);
