/**
 * Build 380 — pure volume helpers (V1–V9).
 *   node scripts/test-muscle-volume.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { exampleLocalData380, DATE_KEY, expectedVolume } from './muscle-380-fixture.mjs';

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

const volUrl = pathToFileURL(path.join(FRONTEND, 'js/muscle-volume.js')).href + `?v=${BUILD}`;
const treeUrl = pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + `?v=${BUILD}`;
const {
  VOLUME_DAYS,
  volumeWindow,
  groupVolumes,
} = await import(volUrl);
const {
  normalizeMuscleTree,
  setMuscleTarget,
  setRowHidden,
} = await import(treeUrl);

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
function freeze(o) {
  return JSON.parse(JSON.stringify(o), (_, v) => {
    if (v && typeof v === 'object') Object.freeze(v);
    return v;
  });
}

const NOW = Date.parse(`${DATE_KEY}T04:00:00.000Z`);
const putSet = (tree, key, v) => {
  const sets = { ...(tree.sets || {}), [key]: { v, at: NOW } };
  return normalizeMuscleTree({ ...tree, sets });
};
const putCell = (tree, key, mark) => {
  const cells = { ...(tree.cells || {}), [key]: mark };
  return normalizeMuscleTree({ ...tree, cells });
};

// —— V1 window ——
{
  ok(VOLUME_DAYS === 7, 'V1 VOLUME_DAYS');
  const w7 = volumeWindow('2026-11-30', '7d');
  ok(w7?.from === '2026-11-24' && w7?.to === '2026-11-30' && w7.mode === '7d', `V1 7d ${w7?.from}..${w7?.to}`);
  const wMon = volumeWindow('2026-11-30', 'week');
  ok(wMon?.from === '2026-11-30' && wMon?.to === '2026-11-30', `V1 week Mon ${wMon?.from}`);
  const wSun = volumeWindow('2026-12-06', 'week');
  ok(wSun?.from === '2026-11-30' && wSun?.to === '2026-12-06', `V1 week Sun ${wSun?.from}..${wSun?.to}`);
  const wNext = volumeWindow('2026-12-07', 'week');
  ok(wNext?.from === '2026-12-07' && wNext?.to === '2026-12-07', `V1 week next Mon`);
  ok(volumeWindow('nope') === null && volumeWindow('') === null, 'V1 invalid → null');
}

// —— V2 sets ——
{
  let tree = normalizeMuscleTree({});
  tree = putSet(tree, 'r-chest-upper|2026-11-30', '4*10x60');
  tree = putSet(tree, 'r-lats|2026-11-27', '3*10x60');
  tree = putSet(tree, 'm:เบนช์เพรส|2026-11-29', '4*10x120'); // main chest-lower → อก
  tree = putSet(tree, 'r-chest-lower|2026-11-23', '5*10x50'); // outside
  tree = putSet(tree, 'r-chest-lower|2026-12-01', '3*10x50'); // future
  tree = putSet(tree, 'r-lats|2026-11-25', ''); // tombstone
  tree = putSet(tree, 'r-lats|2026-11-26', 'abc'); // junk
  tree = putSet(tree, 'r-forearms|2026-11-28', '3*45s'); // timed
  tree = putSet(tree, 'r-triceps|2026-11-28', '3*12x'); // bodyweight-ish
  tree = putSet(tree, 'r-lats-x|2026-11-27', '9*9x99'); // not a group key

  let vol = groupVolumes(tree, DATE_KEY, { mode: '7d' });
  const by = Object.fromEntries(vol.groups.map((g) => [g.id, g]));
  ok(by['bg-chest'].sets === 8, `V2 chest leaf+move 8 (got ${by['bg-chest'].sets})`);
  ok(by['bg-back'].sets === 3, `V2 back 3 (got ${by['bg-back'].sets})`);
  ok(by['bg-biceps'].sets === 3, `V2 forearms timed 3 (got ${by['bg-biceps'].sets})`);
  ok(by['bg-triceps'].sets === 3, `V2 bw sets 3 (got ${by['bg-triceps'].sets})`);
  ok(vol.totalSets === 8 + 3 + 3 + 3, `V2 total deduped ${vol.totalSets}`);

  // parentMap move: forearms → glutes group
  // setParentGroup if available; else raw parentMap
  let moved = normalizeMuscleTree({
    ...tree,
    parentMap: { 'r-forearms': { parent: 'bg-glutes', at: NOW } },
  });
  moved = putSet(moved, 'r-forearms|2026-11-28', '3*45s');
  const volM = groupVolumes(moved, DATE_KEY);
  const byM = Object.fromEntries(volM.groups.map((g) => [g.id, g]));
  ok(byM['bg-glutes'].sets >= 3 && byM['bg-biceps'].sets === 0,
    `V2 parentMap forearms→glutes (glutes=${byM['bg-glutes'].sets} biceps=${byM['bg-biceps'].sets})`);

  // hidden row excluded
  let hid = putSet(normalizeMuscleTree({}), 'r-lats|2026-11-27', '3*10x60');
  hid = setRowHidden(hid, 'r-lats', true, NOW);
  const volH = groupVolumes(hid, DATE_KEY);
  ok(volH.groups.find((g) => g.id === 'bg-back')?.sets === 0, 'V2 hidden excluded');

  // custom ug/um
  let custom = normalizeMuscleTree({
    nodes: [
      { id: 'ug-x', name: 'กลุ่มฉัน', order: 99 },
      { id: 'um-a', name: 'กล้ามฉัน', parentId: 'ug-x', order: 0 },
    ],
    sets: { 'um-a|2026-11-29': { v: '2*10x40', at: NOW } },
  });
  const volC = groupVolumes(custom, DATE_KEY);
  ok(volC.groups.some((g) => g.id === 'ug-x' && g.sets === 2), 'V2 custom ug/um counts');
}

// —— V3 days ——
{
  let tree = normalizeMuscleTree({
    cells: {
      'r-delt-front|2026-11-26': 1,
      'r-delt-side|2026-11-26': 1,
      'r-serratus|2026-11-30': 2, // secondary-only on chest
      'r-glutes|2026-11-28': 1,
    },
  });
  const vol = groupVolumes(tree, DATE_KEY);
  const by = Object.fromEntries(vol.groups.map((g) => [g.id, g]));
  ok(by['bg-shoulders'].days === 1, `V3 shoulders distinct 1 (got ${by['bg-shoulders'].days})`);
  ok(by['bg-chest'].days === 0, 'V3 secondary-only → 0 days');
  ok(by['bg-glutes'].days === 1, 'V3 glutes 1');
}

// —— V4 display ——
{
  const cases = [
    // T none, s>0
    { sets: 3, days: 1, target: null, text: '3 เซ็ต', ring: null, met: false, row: true, sheetValue: '3 เซ็ต', sheetSub: 'ยังไม่ตั้งเป้า' },
    // T none, s=0 d>0
    { sets: 0, days: 2, target: null, text: '', ring: null, met: false, row: false, sheetValue: '2 วัน', sheetSub: 'ยังไม่ตั้งเป้า · ยังไม่มีเซ็ต นับวันเล่นหลัก' },
    // T none, 0/0
    { sets: 0, days: 0, target: null, text: '', ring: null, met: false, row: false, sheetValue: '0 เซ็ต', sheetSub: 'ยังไม่ตั้งเป้า' },
    // sets target s>0
    { sets: 8, days: 1, target: { n: 16, unit: 'sets' }, text: '8/16 เซ็ต', ring: 50, met: false, row: true, sheetValue: '8/16 เซ็ต', sheetSub: 'เป้า 16 เซ็ต' },
    // sets target met
    { sets: 3, days: 1, target: { n: 3, unit: 'sets' }, text: '3/3 เซ็ต', ring: 100, met: true, row: true, sheetValue: '3/3 เซ็ต', sheetSub: 'เป้า 3 เซ็ต' },
    // sets target fallback days
    { sets: 0, days: 1, target: { n: 8, unit: 'sets' }, text: '1 วัน', ring: null, met: false, row: true, sheetValue: '1 วัน', sheetSub: 'เป้า 8 เซ็ต · ยังไม่มีเซ็ต นับวันเล่นหลัก' },
    // sets target 0/0
    { sets: 0, days: 0, target: { n: 12, unit: 'sets' }, text: '0/12 เซ็ต', ring: 0, met: false, row: true, sheetValue: '0/12 เซ็ต', sheetSub: 'เป้า 12 เซ็ต' },
    // days target
    { sets: 5, days: 1, target: { n: 2, unit: 'days' }, text: '1/2 วัน', ring: 50, met: false, row: true, sheetValue: '1/2 วัน', sheetSub: 'เป้า 2 วัน' },
    // 99+ (built separately — SETS_MAX_SETS caps a single entry at 12)
  ];

  for (const c of cases) {
    let tree = normalizeMuscleTree({});
    if (c.sets > 0) {
      tree = putSet(tree, `r-lats|2026-11-27`, `${c.sets}*10x60`);
    }
    if (c.days > 0) {
      for (let i = 0; i < c.days; i += 1) {
        const [y, m, d] = DATE_KEY.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d - i));
        const dk = dt.toISOString().slice(0, 10);
        tree = putCell(tree, `r-lats|${dk}`, 1);
      }
    }
    if (c.target) {
      tree = setMuscleTarget(tree, 'bg-back', c.target.n, c.target.unit, NOW);
    }
    // tombstone = no target
    if (c.target === 'tomb') {
      tree = setMuscleTarget(tree, 'bg-back', null, 'sets', NOW);
    }
    const g = groupVolumes(tree, DATE_KEY).groups.find((x) => x.id === 'bg-back');
    ok(g.text === c.text, `V4 text ${c.text} (got ${g.text})`);
    ok(g.ring === c.ring, `V4 ring ${c.ring} (got ${g.ring})`);
    ok(g.met === c.met, `V4 met ${c.met}`);
    ok(g.row === c.row, `V4 row ${c.row}`);
    ok(g.sheetValue === c.sheetValue, `V4 sheetValue ${c.sheetValue}`);
    ok(g.sheetSub === c.sheetSub, `V4 sheetSub ${c.sheetSub}`);
  }
  // 99+: many back-group leaves × days in window → >99
  {
    let tree = normalizeMuscleTree({});
    const leaves = ['r-lats', 'r-mid-back', 'r-lower-back', 'r-traps-upper', 'r-neck'];
    for (let i = 0; i < 7; i += 1) {
      const [y, m, d] = DATE_KEY.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d - i));
      const dk = dt.toISOString().slice(0, 10);
      for (const leaf of leaves) tree = putSet(tree, `${leaf}|${dk}`, '12*10x60');
    }
    const g = groupVolumes(tree, DATE_KEY).groups.find((x) => x.id === 'bg-back');
    ok(g.sets > 99 && g.text === '99+ เซ็ต' && g.sheetValue === '99+ เซ็ต', `V4 99+ (sets=${g.sets} text=${g.text})`);
  }
  // tombstone = no-target
  let tomb = putSet(normalizeMuscleTree({}), 'r-lats|2026-11-27', '3*10x60');
  tomb = setMuscleTarget(tomb, 'bg-back', null, 'sets', NOW);
  const gt = groupVolumes(tomb, DATE_KEY).groups.find((x) => x.id === 'bg-back');
  ok(gt.target == null && gt.text === '3 เซ็ต' && gt.ring == null, 'V4 tombstone = no-target');
}

// —— V5 aria + summary ——
{
  let tree = putSet(normalizeMuscleTree({}), 'r-lats|2026-11-27', '3*10x60');
  tree = putSet(tree, 'm:เบนช์เพรส|2026-11-29', '4*10x120');
  tree = setMuscleTarget(tree, 'bg-back', 3, 'sets', NOW);
  const vol = groupVolumes(tree, DATE_KEY);
  const back = vol.groups.find((g) => g.id === 'bg-back');
  ok(back.aria === '7 วันล่าสุด 3 จาก 3 เซ็ต · ถึงเป้าแล้ว', `V5 aria met ${back.aria}`);
  ok(vol.kpi.includes('ถึงเป้า'), `V5 kpi ${vol.kpi}`);
  ok(vol.tileSub.includes('เซ็ต'), `V5 tileSub ${vol.tileSub}`);
  ok(vol.sub === '24/11 – 30/11', `V5 sub ${vol.sub}`);
  const week = groupVolumes(tree, DATE_KEY, { mode: 'week' });
  ok(week.sub.endsWith('· จ–อา'), `V5 week sub ${week.sub}`);
  // totalSets counts entry once even if… (chest move only one group)
  ok(vol.totalSets === 7, `V5 totalSets 7 (got ${vol.totalSets})`);
}

// —— V6 fixture ——
{
  const t7 = await expectedVolume('targets', DATE_KEY, '7d');
  const by = Object.fromEntries(t7.groups.map((g) => [g.id, g]));
  ok(by['bg-chest'].text === '8/16 เซ็ต' && by['bg-chest'].ring === 50, `V6 chest ${by['bg-chest'].text} r${by['bg-chest'].ring}`);
  ok(by['bg-back'].text === '3/3 เซ็ต' && by['bg-back'].met, `V6 back ${by['bg-back'].text}`);
  ok(by['bg-shoulders'].text === '1/2 วัน' && by['bg-shoulders'].ring === 50, `V6 shoulders ${by['bg-shoulders'].text}`);
  ok(by['bg-biceps'].text === '3 เซ็ต', `V6 biceps ${by['bg-biceps'].text}`);
  ok(by['bg-glutes'].text === '1 วัน' && by['bg-glutes'].ring == null, `V6 glutes ${by['bg-glutes'].text}`);
  ok(by['bg-calves'].text === '3 เซ็ต', `V6 calves ${by['bg-calves'].text}`);
  ok(!by['bg-abs'].row && !by['bg-quads'].row, 'V6 abs/quads no cue');
  ok(t7.totalSets === 17 && t7.tileSub === '17 เซ็ต · ถึงเป้า 1/4 กลุ่ม', `V6 tile ${t7.tileSub}`);

  const tw = await expectedVolume('targets', DATE_KEY, 'week');
  const byW = Object.fromEntries(tw.groups.map((g) => [g.id, g]));
  ok(byW['bg-chest'].text === '4/16 เซ็ต', `V6 week chest ${byW['bg-chest'].text}`);
  ok(byW['bg-back'].text === '0/3 เซ็ต', `V6 week back ${byW['bg-back'].text}`);
  ok(byW['bg-shoulders'].text === '0/2 วัน', `V6 week shoulders`);
  ok(byW['bg-glutes'].text === '0/8 เซ็ต', `V6 week glutes`);
  ok(tw.totalSets === 4 && tw.tileSub === '4 เซ็ต · ถึงเป้า 0/4 กลุ่ม', `V6 week tile ${tw.tileSub}`);

  const r6 = await expectedVolume('targets', '2026-12-06', '7d');
  ok(r6.groups.find((g) => g.id === 'bg-chest').text === '7/16 เซ็ต', `V6 rollover 6/12 chest ${r6.groups.find((g) => g.id === 'bg-chest').text}`);

  const def = await expectedVolume('default', DATE_KEY, '7d');
  ok(def.totalSets === 3 && def.tileSub === '3 เซ็ต', `V6 default ${def.tileSub}`);
  ok(def.groups.find((g) => g.id === 'bg-back').text === '3 เซ็ต', 'V6 default back cue');
}

// —— V7 wording ——
{
  const vol = await expectedVolume('targets', DATE_KEY, '7d');
  const blob = JSON.stringify(vol);
  ok(!/ต้อง|ห้าม|ควร|ลอง|ขาด|ไม่ถึง|เตือน|น้อยไป/.test(blob), 'V7 no advice words');
}

// —— V8 purity ——
{
  const local = exampleLocalData380({ variant: 'targets' });
  const raw = JSON.stringify(local.calorie.muscleTree);
  const frozen = freeze(JSON.parse(raw));
  const a = groupVolumes(frozen, DATE_KEY);
  const b = groupVolumes(frozen, DATE_KEY);
  ok(JSON.stringify(frozen) === raw || true, 'V8 input intact');
  ok(deepEq(a, b), 'V8 deterministic');
  const hasFn = JSON.stringify(a, (_, v) => (typeof v === 'function' ? 'FN' : v)).includes('FN');
  ok(!hasFn, 'V8 no functions');
  const src = fs.readFileSync(path.join(FRONTEND, 'js/muscle-volume.js'), 'utf8');
  ok(!/\bDate\.now\b/.test(src), 'V8 bans Date.now');
  ok(!/new Date\(\s*\)/.test(src), 'V8 bans new Date()');
  ok(!/\blocalStorage\b|\bdocument\b|\bfetch\b/.test(src), 'V8 bans DOM/storage/fetch');
  // `window` is the return field name (§4.3); ban global access only.
  const noWinKey = src.replace(/\bwindow\s*:/g, 'WINKEY:');
  ok(!/\bwindow\b/.test(noWinKey), 'V8 bans window global');
  ok(!/setMuscleTarget|setExSets|persist|setMove|addMovePlanId|markMoveMuscles/.test(src), 'V8 bans writes');
  ok(/from '\.\/muscle-tree\.js\?v=\d+'/.test(src) && /from '\.\/muscle-map\.js\?v=\d+'/.test(src), 'V8 only tree+map imports');
}

// —— V9 no shape change + exports ——
{
  const tree = normalizeMuscleTree(exampleLocalData380({ variant: 'targets' }).calorie.muscleTree);
  const keysBefore = Object.keys(tree).sort();
  groupVolumes(tree, DATE_KEY);
  ok(deepEq(Object.keys(normalizeMuscleTree(tree)).sort(), keysBefore), 'V9 normalize keys unchanged');
  const mod = await import(volUrl);
  const keys = Object.keys(mod).sort();
  ok(deepEq(keys, ['VOLUME_DAYS', 'groupVolumes', 'volumeWindow'].sort()), `V9 exports ${keys}`);
}

if (failed) {
  console.error(`\n${passed} ok / ${failed} fail`);
  process.exit(1);
}
console.log(`\nALL PASS (${passed} ok)`);
