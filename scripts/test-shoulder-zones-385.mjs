/**
 * Build 385 — shoulder zones (ไหล่หน้า / ไหล่ข้าง=ไหล่กลาง / ไหล่หลัง / ไหล่หลัง-สะบัก).
 * Pure layer only; no network, no storage writes.
 *   node scripts/test-shoulder-zones-385.mjs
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

const SCAP = 'r-delt-scap';
const shoulders = map.BEGINNER_GROUPS.find((g) => g.id === 'bg-shoulders');

// Z1 zones: four, no second mid-delt row
ok(JSON.stringify(shoulders.regions) === JSON.stringify(['delt-front', 'delt-side', 'delt-rear', 'delt-scap', 'traps-upper']), 'Z1 bg-shoulders = front/side/rear/scap + บ่า (386)');
ok(map.regionById('delt-scap')?.name === 'ไหล่หลัง-สะบัก', 'Z1 delt-scap name ไหล่หลัง-สะบัก');
ok(!map.MUSCLE_REGIONS.some((r) => r.name === 'ไหล่กลาง'), 'Z1 no region named ไหล่กลาง');
ok(map.regionById('delt-side').aka.includes('ไหล่กลาง'), 'Z1 ไหล่กลาง is an alias of ไหล่ข้าง');
ok(map.MUSCLE_REGIONS.filter((r) => r.group === 'shoulders' && /^delt-/.test(r.id)).length === 4, 'Z1 exactly 4 delt regions');

// Z2 body map: shared parts keep their owners, SVG unchanged
ok(map.regionOfPart('deltoid-rear-left') === 'delt-rear', 'Z2 deltoid-rear part stays delt-rear');
ok(map.regionOfPart('traps-mid') === 'mid-back', 'Z2 traps-mid part stays mid-back');
ok(JSON.stringify(map.mapRegionsOf('delt-scap')) === JSON.stringify(['delt-rear', 'mid-back']), 'Z2 delt-scap lights delt-rear + mid-back');
ok(JSON.stringify(map.mapRegionsOf('delt-side')) === JSON.stringify(['delt-side']), 'Z2 plain region maps to itself');
const svg = map.renderBodySvg('back') + map.renderBodySvg('front');
ok(!svg.includes('data-region="delt-scap"') && svg.includes('data-region="delt-rear"') && svg.includes('data-region="mid-back"'), 'Z2 SVG has no delt-scap part, keeps delt-rear/mid-back');

// Z3 zone info: job + 3 guide moves + picture of the representative move
const rep = { 'delt-front': 'Dumbbell_Shoulder_Press', 'delt-side': 'Standing_Barbell_Press_Behind_Neck', 'delt-rear': 'Reverse_Machine_Flyes', 'delt-scap': 'Face_Pull' };
Object.entries(rep).forEach(([rid, dbId]) => {
  const z = zones.zoneInfo(rid);
  ok(z && z.job && z.moves.length === 3, `Z3 ${rid} has job + 3 moves`);
  ok(z && z.img.includes(`/${dbId}/0.jpg`), `Z3 ${rid} picture = ${dbId}`);
  ok(z && z.moves.every((e) => map.ALL_EXERCISES.some((x) => x.id === e.id)), `Z3 ${rid} moves are existing guide moves`);
});
ok(zones.zoneInfo('delt-front').moves.some((e) => e.id === 'upright-row'), 'Z3 ไหล่หน้า lists upright row');
ok(zones.zoneInfo('delt-side').moves.some((e) => e.id === 'upright-row'), 'Z3 ไหล่ข้าง lists upright row');
ok(zones.zoneInfo('delt-scap').moves.some((e) => e.id === 'db-Cable_Rope_Rear-Delt_Rows'), 'Z3 ไหล่หลัง-สะบัก lists rope rear-delt row');
ok(zones.zoneInfo('delt-side').aka === 'ไหล่กลาง', 'Z3 ไหล่ข้าง card says ไหล่กลาง');
ok(zones.zoneInfo('chest-upper') === null, 'Z3 no card outside shoulders');

// Z4 guide lists untouched
ok(map.exercisesForRegion('delt-rear').some((e) => e.id === 'reverse-pec-deck' && e.role === 'p'), 'Z4 delt-rear guide list unchanged');
ok(map.exercisesForRegion('delt-scap').length === 0, 'Z4 no library move retagged to delt-scap');

// Z5 a tree saved before 385 (no delt-scap row) with a user row + marks
const today = '2026-12-03';
const oldNodes = tree.defaultMuscleNodes().filter((n) => n.id !== SCAP);
oldNodes.push({ id: 'um-mine', name: 'ไหล่ของฉัน', parentId: 'bg-shoulders', order: 9 });
const stored = tree.normalizeMuscleTree({
  nodes: oldNodes,
  cells: { [`r-delt-rear|${today}`]: 1, [`um-mine|${today}`]: 2 },
  updatedAt: '2026-12-01T00:00:00.000Z',
});
const storedJson = JSON.stringify(stored);
ok(!stored.nodes.some((n) => n.id === SCAP), 'Z5 fixture has no delt-scap row');
const lay = tree.toMuscleLayout(stored);
ok(lay.changed === false, 'Z5 toMuscleLayout: not changed → no automatic save');
const kids = lay.tree.nodes.filter((n) => n.parentId === 'bg-shoulders').map((n) => n.id);
ok(JSON.stringify(kids) === JSON.stringify(['r-delt-front', 'r-delt-side', 'r-delt-rear', SCAP, 'r-traps-upper', 'um-mine']), 'Z5 layout shows delt-scap after ไหล่หลัง, user row kept');
ok(JSON.stringify(stored) === storedJson, 'Z5 stored tree object not mutated');

// Z6 save path (stampMuscleTreeChanges, as persistCalorie) drops the untouched row; a used row is kept
const NOW = Date.now();
const stamped = tree.stampMuscleTreeChanges(stored, lay.tree, NOW);
ok(!stamped.nodes.some((n) => n.id === SCAP), 'Z6 idle delt-scap row not saved');
ok(stamped.nodes.every((n) => !n.at), 'Z6 no node stamps from the new row');
ok(!stamped.removed, 'Z6 no tombstones');
ok(JSON.stringify(stamped.cells) === JSON.stringify(stored.cells), 'Z6 cells unchanged');
const otherEdit = tree.setMuscleCellInTree(lay.tree, 'r-delt-front', today, 1).tree;
const savedOther = tree.stampMuscleTreeChanges(stored, otherEdit, NOW);
ok(!savedOther.nodes.some((n) => n.id === SCAP) && savedOther.cells[`r-delt-front|${today}`] === 1, 'Z6 editing another row saves that edit only');
const markedTree = tree.setMuscleCellInTree(lay.tree, SCAP, today, 1).tree;
const keep = tree.stampMuscleTreeChanges(stored, markedTree, NOW);
ok(keep.nodes.some((n) => n.id === SCAP) && keep.cells[`${SCAP}|${today}`] === 1, 'Z6 marked delt-scap row is saved with its cell');
const hidden = tree.setRowHidden(lay.tree, SCAP, true);
ok(tree.stampMuscleTreeChanges(stored, hidden, NOW).nodes.some((n) => n.id === SCAP), 'Z6 hidden delt-scap row is saved');
const cleared = tree.setMuscleCellInTree(keep, SCAP, today, null).tree;
ok(tree.stampMuscleTreeChanges(keep, cleared, NOW + 1).nodes.some((n) => n.id === SCAP), 'Z6 once stored, clearing a mark keeps the row');
ok(!('dropIdleLazyRows' in tree), 'Z6 helper stays internal (export count unchanged)');

// Z7 table: one row per zone
const html = tree.renderMuscleLogTableHtml(stored, { todayKey: today, expandAll: true });
ok((html.match(/data-muscle-region="delt-scap"/g) || []).length === 1, 'Z7 table has one ไหล่หลัง-สะบัก row');
ok((html.match(/data-muscle-region="delt-side"/g) || []).length === 1, 'Z7 table has one ไหล่ข้าง row');
ok(!html.includes('ไหล่กลาง'), 'Z7 no ไหล่กลาง row');

// Z9 sample suggestions for user-added rows
const samples = await import(url('muscle-samples.js'));
const sMid = samples.sampleSuggestions('ไหล่กลาง', {});
ok(sMid.kind === 'region' && JSON.stringify(sMid.regions) === JSON.stringify(['delt-side']), 'Z9 typed ไหล่กลาง → ไหล่ข้าง moves');
const sScap = samples.sampleSuggestions('ไหล่หลัง-สะบัก', {});
ok(sScap.kind === 'region' && sScap.list.some((e) => e.id === 'face-pull') && sScap.list.some((e) => e.id === 'rear-delt-fly'), 'Z9 typed ไหล่หลัง-สะบัก → rear-delt + scapular moves (face pull)');

// Z8 a fresh tree (never saved) includes the zone
ok(tree.normalizeMuscleTree(null).nodes.some((n) => n.id === SCAP), 'Z8 default tree includes delt-scap');

console.log(`\n${passed} ok / ${failed} fail (build ${BUILD})`);
process.exit(failed ? 1 : 0);
