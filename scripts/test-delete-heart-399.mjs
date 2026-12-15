/**
 * Build 399 — sticky delete for ❤️ lifestyle + tree cardio; one-tap undo snackbar.
 * Mock data only. Clock via pin-page-clock (never page.clock).
 *
 *   node scripts/test-delete-heart-399.mjs
 *   ONLY=unit   — merge/reconcile unit block only
 *   ONLY=ui     — skip viewport matrix
 *
 * Shots → .tmp-artifacts/delete-heart/
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  chromium,
  webkit,
  exampleLocalData,
  startServer,
  installSyncHook,
  waitReady,
  FRONTEND,
  BUILD as FIX_BUILD,
  DATE_KEY,
  YDAY as FIX_YDAY,
} from './muscle-376-fixture.mjs';
import {
  dayExerciseEntries,
  mergeCalorieByUpdatedAt,
  normalizeCalorie,
  setDayExerciseEntries,
} from '../frontend/js/calorie.js';
import { stampMuscleTreeChanges } from '../frontend/js/muscle-tree.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '.tmp-artifacts/delete-heart');
fs.mkdirSync(OUT, { recursive: true });
const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || FIX_BUILD || '?';

const YDAY = FIX_YDAY;
const MOVE_A = 'Barbell Bench Press';

let okCount = 0;
let failCount = 0;
const lines = [];
function assert(cond, msg) {
  if (cond) {
    okCount += 1;
    const m = `ok: ${msg}`;
    console.log(m);
    lines.push(m);
  } else {
    failCount += 1;
    const m = `FAIL: ${msg}`;
    console.log(m);
    lines.push(m);
  }
}

function shiftDate(dk, days) {
  const d = new Date(`${dk}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function seedBase() {
  const base = exampleLocalData();
  const at = Date.parse(`${DATE_KEY}T04:00:00.000Z`);
  base.calorie.muscleTree = {
    ...(base.calorie.muscleTree || {}),
    nodes: base.calorie.muscleTree?.nodes || [],
    cells: {
      ...(base.calorie.muscleTree?.cells || {}),
      [`r-chest|${DATE_KEY}`]: 1,
      [`bg-cardio-0|${DATE_KEY}`]: 200,
      [`bg-cardio-0|${YDAY}`]: 120,
    },
    cellAt: {
      ...(base.calorie.muscleTree?.cellAt || {}),
      [`bg-cardio-0|${DATE_KEY}`]: at,
      [`bg-cardio-0|${YDAY}`]: at - 86400000,
    },
    sets: {
      ...(base.calorie.muscleTree?.sets || {}),
      [`m:${MOVE_A}|${DATE_KEY}`]: { v: '10x50', at },
    },
    moveLog: {
      ...(base.calorie.muscleTree?.moveLog || {}),
      [DATE_KEY]: { names: [MOVE_A], at },
    },
  };
  const today = (base.calorie.days || []).find((d) => d.date === DATE_KEY);
  if (today) {
    today.exercises = ['200,คาร์ดิโอ · วิ่ง', '100,เซ็กส์ ❤️', '1,อก · Barbell Bench Press'];
    today.mus = 300;
    today.musAt = `${DATE_KEY}T04:00:00.000Z`;
    today.exAt = [
      `${DATE_KEY}T04:00:00.000Z,คาร์ดิโอ · วิ่ง#1`,
      `${DATE_KEY}T04:00:00.000Z,เซ็กส์ ❤️#1`,
      `${DATE_KEY}T04:00:00.000Z,อก · Barbell Bench Press#1`,
    ];
  }
  let yday = (base.calorie.days || []).find((d) => d.date === YDAY);
  if (!yday) {
    yday = { id: 'd-yday-heart', date: YDAY, meals: [] };
    base.calorie.days.push(yday);
  }
  yday.exercises = ['120,คาร์ดิโอ · วิ่ง', '80,เซ็กส์ ❤️'];
  yday.mus = 200;
  yday.exAt = [
    `${YDAY}T04:00:00.000Z,คาร์ดิโอ · วิ่ง#1`,
    `${YDAY}T04:00:00.000Z,เซ็กส์ ❤️#1`,
  ];
  return base;
}

async function newApp(browser, data, { width = 390, height = 844, scheme = 'dark' } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: scheme,
    timezoneId: 'Asia/Bangkok',
  });
  await installSyncHook(context, data);
  await context.addInitScript((dk) => {
    try {
      localStorage.setItem('pnote_calorie_pane', 'main');
    } catch { /* */ }
    void dk;
  }, DATE_KEY);
  const page = await context.newPage();
  await page.route(/firebasestorage|storage\.googleapis|firestore\.googleapis/, (route) => route.abort());
  await page.goto(`${baseUrl}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await waitReady(page);
  if (scheme === 'light') await page.evaluate(() => document.body.classList.add('light'));
  else await page.evaluate(() => document.body.classList.remove('light'));
  await page.waitForTimeout(150);
  return { context, page };
}

/** Unit: tree cardio + freeform lifestyle deletes stick across remote merge; undo restores. */
function runStickyDeleteMergeCases() {
  console.log('\n=== sticky-delete merge (unit) ===');
  lines.push('=== sticky-delete merge (unit) ===');
  const label = 'sticky-merge';
  const otherDay = shiftDate(DATE_KEY, -1);
  const at0 = `${DATE_KEY}T04:00:00.000Z`;
  const atOther = `${otherDay}T04:00:00.000Z`;
  const raw = {
    version: 8,
    days: [
      {
        id: 'd-today',
        date: DATE_KEY,
        exercises: ['200,คาร์ดิโอ · วิ่ง', '100,เซ็กส์ ❤️', '50,ว่ายน้ำ'],
        mus: 350,
        updatedAt: at0,
        musAt: at0,
        exAt: [
          `${at0},คาร์ดิโอ · วิ่ง#1`,
          `${at0},เซ็กส์ ❤️#1`,
          `${at0},ว่ายน้ำ#1`,
        ],
      },
      {
        id: 'd-yday',
        date: otherDay,
        exercises: ['150,คาร์ดิโอ · วิ่ง', '80,เซ็กส์ ❤️'],
        mus: 230,
        updatedAt: atOther,
        musAt: atOther,
        exAt: [`${atOther},คาร์ดิโอ · วิ่ง#1`, `${atOther},เซ็กส์ ❤️#1`],
      },
    ],
    muscleTree: {
      cells: {
        [`bg-cardio-0|${DATE_KEY}`]: 200,
        [`bg-cardio-0|${otherDay}`]: 150,
        [`r-chest|${DATE_KEY}`]: 1,
      },
      cellAt: {
        [`bg-cardio-0|${DATE_KEY}`]: Date.parse(at0),
        [`bg-cardio-0|${otherDay}`]: Date.parse(atOther),
        [`r-chest|${DATE_KEY}`]: Date.parse(at0),
      },
      updatedAt: at0,
    },
    muscleTreeAt: at0,
  };
  const sheet = normalizeCalorie(raw);
  const remote = structuredClone(sheet);
  const day = sheet.days.find((d) => d.date === DATE_KEY);
  const entries = dayExerciseEntries(sheet, day);
  assert(entries.some((e) => e.label.includes('วิ่ง') && e.nodeId), `${label}: seeded tree cardio`);
  assert(entries.some((e) => e.label.includes('เซ็กส์') && !e.nodeId), `${label}: seeded lifestyle`);
  const strengthBefore = JSON.stringify(sheet.muscleTree.cells[`r-chest|${DATE_KEY}`]);
  const otherBefore = JSON.stringify({
    ex: sheet.days.find((d) => d.date === otherDay).exercises,
    cell: sheet.muscleTree.cells[`bg-cardio-0|${otherDay}`],
  });

  const keep = entries.filter((e) => !e.label.includes('วิ่ง') && !e.label.includes('เซ็กส์'));
  let local = setDayExerciseEntries(sheet, DATE_KEY, keep, { order: keep.map((e) => e.key) });
  local = {
    ...local,
    muscleTree: stampMuscleTreeChanges(sheet.muscleTree, local.muscleTree),
    muscleTreeAt: new Date().toISOString(),
  };
  const localDay = local.days.find((d) => d.date === DATE_KEY);
  const localEx = (localDay.exercises || []).join('|');
  const localAt = (localDay.exAt || []).join('|');
  assert(!localEx.includes('วิ่ง') && !localEx.includes('เซ็กส์') && localEx.includes('ว่ายน้ำ'),
    `${label}: local delete drops cardio+life (${localEx})`);
  assert(localAt.includes('-') && localAt.includes('วิ่ง') && localAt.includes('เซ็กส์'),
    `${label}: tombstones written for cardio+life`);
  assert(JSON.stringify(local.muscleTree.cells[`r-chest|${DATE_KEY}`]) === strengthBefore,
    `${label}: other workout cell byte-identical`);
  assert(JSON.stringify({
    ex: local.days.find((d) => d.date === otherDay).exercises,
    cell: local.muscleTree.cells[`bg-cardio-0|${otherDay}`],
  }) === otherBefore, `${label}: other day byte-identical after local delete`);

  const merged = mergeCalorieByUpdatedAt(local, remote);
  const mDay = merged.days.find((d) => d.date === DATE_KEY);
  const mEx = (mDay.exercises || []).join('|');
  const mOther = (merged.days.find((d) => d.date === otherDay).exercises || []).join('|');
  assert(!mEx.includes('วิ่ง') && !mEx.includes('เซ็กส์') && mEx.includes('ว่ายน้ำ'),
    `${label}: remote merge does not resurrect (${mEx})`);
  assert(mOther.includes('วิ่ง') && mOther.includes('เซ็กส์'),
    `${label}: merge leaves other day intact (${mOther})`);
  assert(merged.muscleTree.cells[`bg-cardio-0|${otherDay}`] === 150,
    `${label}: merge keeps other-day cardio cell`);
  assert(!(merged.muscleTree.cells[`bg-cardio-0|${DATE_KEY}`] > 0),
    `${label}: merge keeps today cardio cell cleared`);
  assert(JSON.stringify(merged.muscleTree.cells[`r-chest|${DATE_KEY}`]) === strengthBefore,
    `${label}: merge leaves strength cell`);

  const round = mergeCalorieByUpdatedAt(merged, remote);
  const rEx = (round.days.find((d) => d.date === DATE_KEY).exercises || []).join('|');
  assert(!rEx.includes('วิ่ง') && !rEx.includes('เซ็กส์'), `${label}: second merge still sticky (${rEx})`);

  // Reload-style normalize must not resurrect.
  const reloaded = normalizeCalorie(structuredClone(merged));
  const relEx = (reloaded.days.find((d) => d.date === DATE_KEY).exercises || []).join('|');
  assert(!relEx.includes('วิ่ง') && !relEx.includes('เซ็กส์') && relEx.includes('ว่ายน้ำ'),
    `${label}: normalize/reload sticky (${relEx})`);

  // Undo-style restore of cardio only (fresher stamp wins merge).
  const curEntries = dayExerciseEntries(merged, mDay);
  const restored = [
    ...curEntries,
    { nodeId: 'bg-cardio-0', label: 'คาร์ดิโอ · วิ่ง', burn: 200, cardio: true, key: '' },
  ];
  let undone = setDayExerciseEntries(merged, DATE_KEY, restored, { order: restored.map((e) => e.key || '') });
  undone = {
    ...undone,
    muscleTree: stampMuscleTreeChanges(merged.muscleTree, undone.muscleTree),
    muscleTreeAt: new Date().toISOString(),
  };
  const uEx = (undone.days.find((d) => d.date === DATE_KEY).exercises || []).join('|');
  assert(uEx.includes('วิ่ง') && uEx.includes('ว่ายน้ำ') && !uEx.includes('เซ็กส์'),
    `${label}: undo restores cardio only (${uEx})`);
  const uMerge = mergeCalorieByUpdatedAt(undone, merged);
  const umEx = (uMerge.days.find((d) => d.date === DATE_KEY).exercises || []).join('|');
  assert(umEx.includes('วิ่ง') && !umEx.includes('เซ็กส์'),
    `${label}: undo survives merge (${umEx})`);

  // Whole-day clear sticks for cardio + ❤️ + freeform.
  let cleared = setDayExerciseEntries(sheet, DATE_KEY, [], { order: [] });
  cleared = {
    ...cleared,
    muscleTree: stampMuscleTreeChanges(sheet.muscleTree, cleared.muscleTree),
    muscleTreeAt: new Date().toISOString(),
  };
  const cMerge = mergeCalorieByUpdatedAt(cleared, remote);
  const cEx = (cMerge.days.find((d) => d.date === DATE_KEY).exercises || []).join('|');
  const cAt = (cMerge.days.find((d) => d.date === DATE_KEY).exAt || []).join('|');
  assert(!cEx, `${label}: whole-day merge sticky (${cEx})`);
  assert(cAt.includes('วิ่ง') && cAt.includes('เซ็กส์'), `${label}: whole-day tombs (${cAt})`);
  assert((cMerge.days.find((d) => d.date === otherDay).exercises || []).join('|').includes('วิ่ง'),
    `${label}: whole-day leaves other day`);

  // Two ❤️ on one day, delete #2 only: tomb on #2 must not eat surviving #1.
  const t1 = new Date(Date.parse(at0) + 60_000).toISOString();
  const twoRaw = structuredClone(raw);
  const twoDay = twoRaw.days.find((d) => d.date === DATE_KEY);
  twoDay.exercises = [...twoDay.exercises, '60,เซ็กส์ ❤️'];
  twoDay.exAt = [...twoDay.exAt, `${t1},เซ็กส์ ❤️#2`];
  const two = normalizeCalorie(twoRaw);
  const twoEntries = dayExerciseEntries(two, two.days.find((d) => d.date === DATE_KEY));
  let heartSeen = 0;
  const keepOne = twoEntries.filter((e) => !(e.label.includes('เซ็กส์') && ++heartSeen === 2));
  const oneLeft = setDayExerciseEntries(two, DATE_KEY, keepOne);
  const hearts = (s) => (s.days.find((d) => d.date === DATE_KEY).exercises || [])
    .filter((c) => c.includes('เซ็กส์')).length;
  assert(hearts(oneLeft) === 1, `${label}: delete ❤️#2 keeps ❤️#1`);
  assert(hearts(normalizeCalorie(structuredClone(oneLeft))) === 1,
    `${label}: ❤️#1 survives reload with #2 tomb`);
  assert(hearts(mergeCalorieByUpdatedAt(oneLeft, two)) === 1,
    `${label}: ❤️#1 survives merge with stale remote (#2 stays dead)`);
}

async function layoutHeartChecks(page, label) {
  const info = await page.evaluate(() => {
    const visible = (el) => {
      if (!el || el.closest('[hidden]')) return false;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const rows = [...document.querySelectorAll('.cq-ex-row')].filter(visible);
    const overflow = rows.some((r) => r.scrollWidth > r.clientWidth + 1);
    const dels = [...document.querySelectorAll(
      '.cq-ex-del, .cq-ex-del-ok, .cq-ex-del-cancel, #action-toast-undo',
    )].filter(visible);
    const fonts = dels.map((el) => parseFloat(getComputedStyle(el).fontSize) || 0);
    const boxes = dels.map((el) => {
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), t: el.className || el.id };
    });
    const badge = document.getElementById('ctc-life-badge');
    return {
      overflow,
      fonts,
      boxes,
      badgeAria: badge?.getAttribute('aria-label') || '',
      badgeTitle: badge?.getAttribute('title') || '',
    };
  });
  assert(!info.overflow, `${label}: no row overflow`);
  if (info.fonts.length) {
    assert(info.fonts.every((f) => f >= 12), `${label}: font ≥12 (${info.fonts.join(',')})`);
  }
  if (info.boxes.length) {
    assert(info.boxes.every((b) => b.w >= 44 && b.h >= 44),
      `${label}: targets ≥44 (${JSON.stringify(info.boxes)})`);
  }
  assert(/จัดการ|ลบ/.test(info.badgeAria) && /ลบ/.test(info.badgeTitle),
    `${label}: badge manage/delete copy (${info.badgeAria} / ${info.badgeTitle})`);
}

/** UI: delete tree cardio + ❤️; persist sticks across merge+reload; ลบทั้งวัน. */
async function runStickyUiCases(browser, name, data) {
  const label = `${name} sticky-ui`;
  console.log(`\n=== ${label} ===`);
  lines.push(`=== ${label} ===`);
  const seeded = structuredClone(data);
  const { context, page } = await newApp(browser, seeded, { width: 390, height: 844, scheme: 'light' });
  const app = (fn, arg) => page.evaluate(fn, arg);
  const storedEx = () => app(({ dk }) => (window.__PNOTE_SYNC_TEST__.app.getDay(dk)?.exercises || []).join(' | '), { dk: DATE_KEY });
  const storedAt = () => app(({ dk }) => (window.__PNOTE_SYNC_TEST__.app.getDay(dk)?.exAt || []).join(' | '), { dk: DATE_KEY });
  const mergeVs = (remote) => app(async ({ remote: r, dk }) => {
    const v = document.querySelector('meta[name="pnote-build"]').content;
    const cal = await import(`./js/calorie.js?v=${v}`);
    const local = window.__PNOTE_SYNC_TEST__.app.getCalorie();
    const merged = cal.mergeCalorieByUpdatedAt(local, r);
    const day = merged.days.find((d) => d.date === dk);
    return {
      ex: (day?.exercises || []).join('|'),
      at: (day?.exAt || []).join('|'),
      cell: merged.muscleTree?.cells?.[`bg-cardio-0|${dk}`],
    };
  }, { remote, dk: DATE_KEY });
  const tapUndo = async () => {
    await page.waitForSelector('#action-toast-undo:not([hidden])', { timeout: 3000 });
    await page.locator('#action-toast-undo').evaluate((el) => el.click());
    await page.waitForTimeout(250);
  };

  await app(() => window.__PNOTE_SYNC_TEST__.app.openMusQuick());
  await page.waitForSelector('#calorie-quick-overlay:not([hidden]) .cq-ex-row', { timeout: 8000 });
  await layoutHeartChecks(page, `${label} list`);

  const mem0 = await app(() => window.__PNOTE_SYNC_TEST__.app.exerciseEntries().map((e) => e.label));
  const iCardio = mem0.findIndex((l) => l.includes('วิ่ง'));
  const iLife = mem0.findIndex((l) => l.includes('เซ็กส์'));
  assert(iCardio >= 0 && iLife >= 0, `${label}: list has cardio+life (${mem0.join(',')})`);

  // --- Cardio delete → merge check → undo restore ---
  const remoteCardio = await app(() => JSON.parse(JSON.stringify(window.__PNOTE_SYNC_TEST__.app.getCalorie())));
  assert(await app((i) => window.__PNOTE_SYNC_TEST__.app.deleteExerciseEntryAt(i), iCardio), `${label}: delete cardio`);
  await page.waitForTimeout(200);
  let ex = await storedEx();
  let atStr = await storedAt();
  assert(!ex.includes('วิ่ง') && ex.includes('เซ็กส์'), `${label}: cardio gone, life stays (${ex})`);
  assert(atStr.includes('-') && atStr.includes('วิ่ง'), `${label}: cardio tombstone (${atStr})`);
  const mCardio = await mergeVs(remoteCardio);
  assert(!mCardio.ex.includes('วิ่ง') && mCardio.ex.includes('เซ็กส์'),
    `${label}: cardio sticky after merge (${mCardio.ex})`);
  assert(!(mCardio.cell > 0), `${label}: cardio cell cleared after merge`);
  await tapUndo();
  assert((await storedEx()).includes('วิ่ง') && (await storedEx()).includes('เซ็กส์'),
    `${label}: cardio undo restores`);

  // Delete again, then disk/normalize round-trip (harness re-seeds localStorage on
  // full page reload, so cold-start is simulated via saved payload + normalize).
  const memR = await app(() => window.__PNOTE_SYNC_TEST__.app.exerciseEntries().map((e) => e.label));
  const iC2 = memR.findIndex((l) => l.includes('วิ่ง'));
  assert(iC2 >= 0 && await app((i) => window.__PNOTE_SYNC_TEST__.app.deleteExerciseEntryAt(i), iC2),
    `${label}: delete cardio for reload`);
  await page.waitForTimeout(200);
  const diskCardio = await app(async ({ dk }) => {
    const v = document.querySelector('meta[name="pnote-build"]').content;
    const cal = await import(`./js/calorie.js?v=${v}`);
    const raw = JSON.parse(localStorage.getItem('pnote_local_data') || '{}');
    const norm = cal.normalizeCalorie(raw.calorie);
    const day = norm.days.find((d) => d.date === dk);
    return {
      ex: (day?.exercises || []).join('|'),
      cell: norm.muscleTree?.cells?.[`bg-cardio-0|${dk}`],
    };
  }, { dk: DATE_KEY });
  assert(!diskCardio.ex.includes('วิ่ง') && diskCardio.ex.includes('เซ็กส์'),
    `${label}: cardio sticky after reload (${diskCardio.ex})`);
  assert(!(diskCardio.cell > 0), `${label}: cardio cell cleared on disk reload`);
  await tapUndo();
  assert((await storedEx()).includes('วิ่ง'), `${label}: cardio restored after reload check`);

  // --- ❤️ delete sticks (merge + disk reload) ---
  await app(() => window.__PNOTE_SYNC_TEST__.app.openMusQuick());
  await page.waitForSelector('#calorie-quick-overlay:not([hidden]) .cq-ex-row', { timeout: 8000 });
  const mem3 = await app(() => window.__PNOTE_SYNC_TEST__.app.exerciseEntries().map((e) => e.label));
  const iL = mem3.findIndex((l) => l.includes('เซ็กส์'));
  const remoteLife = await app(() => JSON.parse(JSON.stringify(window.__PNOTE_SYNC_TEST__.app.getCalorie())));
  assert(iL >= 0 && await app((i) => window.__PNOTE_SYNC_TEST__.app.deleteExerciseEntryAt(i), iL), `${label}: delete life`);
  await page.waitForTimeout(200);
  ex = await storedEx();
  atStr = await storedAt();
  assert(!ex.includes('เซ็กส์'), `${label}: life gone (${ex})`);
  assert(atStr.includes('เซ็กส์') && atStr.includes('-'), `${label}: life tombstone`);
  const mLife = await mergeVs(remoteLife);
  assert(!mLife.ex.includes('เซ็กส์'), `${label}: life sticky after merge (${mLife.ex})`);
  const diskLife = await app(async ({ dk }) => {
    const v = document.querySelector('meta[name="pnote-build"]').content;
    const cal = await import(`./js/calorie.js?v=${v}`);
    const raw = JSON.parse(localStorage.getItem('pnote_local_data') || '{}');
    const norm = cal.normalizeCalorie(raw.calorie);
    return (norm.days.find((d) => d.date === dk)?.exercises || []).join('|');
  }, { dk: DATE_KEY });
  assert(!diskLife.includes('เซ็กส์'), `${label}: life sticky after reload (${diskLife})`);
  await tapUndo();
  assert((await storedEx()).includes('เซ็กส์'), `${label}: life undo`);

  // Confirm UI for ❤️ row
  const mem4 = await app(() => window.__PNOTE_SYNC_TEST__.app.exerciseEntries().map((e) => e.label));
  const iL2 = mem4.findIndex((l) => l.includes('เซ็กส์'));
  await page.locator(`.cq-ex-row[data-ex-i="${iL2}"] .cq-ex-del`).tap();
  await page.waitForSelector('.cq-ex-row.is-confirm .cq-ex-del-ok', { timeout: 2000 });
  await layoutHeartChecks(page, `${label} confirm`);
  if (name === 'chromium') {
    await page.screenshot({ path: path.join(OUT, 'heart-confirm-390.png'), fullPage: false });
  }
  await page.locator('.cq-ex-del-cancel').tap();

  // --- ลบทั้งวัน ---
  const dayId = await app(({ dk }) => window.__PNOTE_SYNC_TEST__.app.getDay(dk)?.id, { dk: DATE_KEY });
  const remoteWhole = await app(() => JSON.parse(JSON.stringify(window.__PNOTE_SYNC_TEST__.app.getCalorie())));
  await app((id) => { void window.__PNOTE_SYNC_TEST__.app.deleteDayExercises(id); }, dayId);
  await page.waitForSelector('#note-confirm-overlay:not([hidden])', { timeout: 3000 });
  await page.locator('#note-confirm-ok').evaluate((el) => el.click());
  await page.waitForFunction(() => (document.getElementById('action-toast-msg')?.textContent || '').includes('ท่าแล้ว · เลิกทำ'),
    null, { timeout: 5000 });
  await page.waitForTimeout(200);
  ex = await storedEx();
  atStr = await storedAt();
  assert(!ex, `${label}: whole-day cleared (${ex})`);
  assert(atStr.includes('-'), `${label}: whole-day tombs (${atStr})`);
  const mWhole = await mergeVs(remoteWhole);
  assert(!mWhole.ex, `${label}: whole-day sticky after merge (${mWhole.ex})`);
  const yEx = await app(({ dk }) => (window.__PNOTE_SYNC_TEST__.app.getDay(dk)?.exercises || []).join(' | '), { dk: YDAY });
  assert(yEx.includes('วิ่ง'), `${label}: whole-day leaves yesterday (${yEx})`);
  await tapUndo();
  const afterWholeUndo = await storedEx();
  assert(afterWholeUndo.includes('วิ่ง') && afterWholeUndo.includes('เซ็กส์'),
    `${label}: whole-day undo (${afterWholeUndo})`);

  await context.close();
}

/** One-tap ❤️ → undo snackbar removes only that entry; screenshot. */
async function runOneTapUndo(browser, data) {
  const label = 'one-tap-undo';
  console.log(`\n=== ${label} ===`);
  lines.push(`=== ${label} ===`);
  const seeded = structuredClone(data);
  // Start without lifestyle so one-tap is the only new ❤️.
  const today = seeded.calorie.days.find((d) => d.date === DATE_KEY);
  if (today) {
    today.exercises = (today.exercises || []).filter((c) => !String(c).includes('เซ็กส์'));
    today.exAt = (today.exAt || []).filter((c) => !String(c).includes('เซ็กส์'));
    today.mus = 200;
  }
  const { context, page } = await newApp(browser, seeded, { width: 390, height: 844, scheme: 'light' });
  const app = (fn, arg) => page.evaluate(fn, arg);
  const storedEx = () => app(({ dk }) => (window.__PNOTE_SYNC_TEST__.app.getDay(dk)?.exercises || []).join(' | '), { dk: DATE_KEY });

  const before = await storedEx();
  assert(!before.includes('เซ็กส์'), `${label}: no ❤️ before (${before})`);
  assert(before.includes('วิ่ง') || before.includes('Barbell') || before.includes('อก'),
    `${label}: other workout present (${before})`);

  await app(() => window.__PNOTE_SYNC_TEST__.app.addLifestyle('sex'));
  await page.waitForFunction(
    () => (document.getElementById('action-toast-msg')?.textContent || '').includes('บันทึกเซ็กส์'),
    null,
    { timeout: 4000 },
  );
  const toast = await page.evaluate(() => ({
    msg: document.getElementById('action-toast-msg')?.textContent || '',
    undoVisible: Boolean(document.getElementById('action-toast-undo') && !document.getElementById('action-toast-undo').hidden),
  }));
  assert(/บันทึกเซ็กส์ ❤️ แล้ว/.test(toast.msg) && /เลิกทำ/.test(toast.msg),
    `${label}: toast copy (${toast.msg})`);
  assert(toast.undoVisible, `${label}: undo button visible`);

  const mid = await storedEx();
  assert(mid.includes('เซ็กส์'), `${label}: ❤️ logged (${mid})`);
  const otherBits = before.split(' | ').filter(Boolean);
  assert(otherBits.every((b) => mid.includes(b)),
    `${label}: prior workout still present (${mid} vs ${before})`);

  await page.screenshot({ path: path.join(OUT, 'heart-390.png'), fullPage: false });
  assert(fs.existsSync(path.join(OUT, 'heart-390.png')), `${label}: screenshot saved`);

  await page.locator('#action-toast-undo').evaluate((el) => el.click());
  await page.waitForTimeout(300);
  const after = await storedEx();
  assert(!after.includes('เซ็กส์'), `${label}: undo removed ❤️ (${after})`);
  // Byte-ish: same exercise cells as before (order may vary for tree slots).
  const beforeSet = new Set((before.split(' | ').filter(Boolean)));
  const afterSet = new Set((after.split(' | ').filter(Boolean)));
  assert([...beforeSet].every((c) => afterSet.has(c)) && afterSet.size === beforeSet.size,
    `${label}: prior state restored exactly (${after} vs ${before})`);

  // Undo sticks across merge with a remote that still has the ❤️.
  const remoteWithHeart = await app(async ({ dk, burn }) => {
    const v = document.querySelector('meta[name="pnote-build"]').content;
    const cal = await import(`./js/calorie.js?v=${v}`);
    const local = window.__PNOTE_SYNC_TEST__.app.getCalorie();
    const day = local.days.find((d) => d.date === dk);
    const entries = cal.dayExerciseEntries(local, day);
    entries.push({ nodeId: null, label: 'เซ็กส์ ❤️', burn, cardio: true, key: '' });
    // Stale remote: older stamps
    const stale = structuredClone(local);
    const sDay = stale.days.find((d) => d.date === dk);
    sDay.exercises = [...(day.exercises || []), '100,เซ็กส์ ❤️'];
    sDay.exAt = [...(day.exAt || []).filter((x) => !String(x).includes('เซ็กส์')),
      `${dk}T04:00:00.000Z,เซ็กส์ ❤️#1`];
    sDay.musAt = `${dk}T04:00:00.000Z`;
    sDay.updatedAt = `${dk}T04:00:00.000Z`;
    const merged = cal.mergeCalorieByUpdatedAt(local, stale);
    return (merged.days.find((d) => d.date === dk)?.exercises || []).join('|');
  }, { dk: DATE_KEY, burn: 100 });
  assert(!remoteWithHeart.includes('เซ็กส์'), `${label}: undo sticky vs stale remote (${remoteWithHeart})`);

  // Long-press picker path uses same helper.
  await app(() => window.__PNOTE_SYNC_TEST__.app.addLifestyle('sex', 100));
  await page.waitForFunction(
    () => (document.getElementById('action-toast-msg')?.textContent || '').includes('บันทึกเซ็กส์'),
    null,
    { timeout: 4000 },
  );
  assert((await storedEx()).includes('เซ็กส์'), `${label}: picker path logs`);
  await page.locator('#action-toast-undo').evaluate((el) => el.click());
  await page.waitForTimeout(250);
  assert(!(await storedEx()).includes('เซ็กส์'), `${label}: picker path undo`);

  await context.close();
}

async function runViewportMatrix(browser, name, data) {
  for (const scheme of ['light', 'dark']) {
    for (const vp of [{ width: 390, height: 844 }, { width: 430, height: 932 }]) {
      const label = `${name} ${vp.width} ${scheme}`;
      console.log(`\n=== ${label} ===`);
      lines.push(`=== ${label} ===`);
      const { context, page } = await newApp(browser, structuredClone(data), { ...vp, scheme });
      await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openMusQuick());
      await page.waitForSelector('#calorie-quick-overlay:not([hidden]) .cq-ex-row', { timeout: 8000 });
      const mem = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.exerciseEntries().map((e) => e.label));
      const iLife = mem.findIndex((l) => l.includes('เซ็กส์'));
      if (iLife >= 0) {
        await page.locator(`.cq-ex-row[data-ex-i="${iLife}"] .cq-ex-del`).tap();
        await page.waitForSelector('.cq-ex-row.is-confirm', { timeout: 2000 }).catch(() => {});
      }
      await layoutHeartChecks(page, label);
      await context.close();
    }
  }
}

let baseUrl = '';

async function main() {
  console.log(`Build ${BUILD} · delete-heart-399 · pin ${DATE_KEY}`);
  lines.push(`Build ${BUILD} · delete-heart-399 · pin ${DATE_KEY}`);
  assert(Number(BUILD) >= 399, `build meta is 399+ (got ${BUILD})`);

  runStickyDeleteMergeCases();
  if (process.env.ONLY === 'unit') {
    writeResult();
    console.log(`\n${okCount} ok · ${failCount} fail`);
    if (failCount) process.exit(1);
    return;
  }

  const { server, base } = await startServer();
  baseUrl = base;
  const data = seedBase();

  const engines = [
    { name: 'chromium', eng: chromium },
    { name: 'webkit', eng: webkit },
  ];

  try {
    for (const { name, eng } of engines) {
      if (!eng) {
        console.warn(`skip ${name}`);
        continue;
      }
      const browser = await eng.launch({ headless: true });
      try {
        if (process.env.ONLY !== 'ui') {
          await runViewportMatrix(browser, name, data);
        }
        await runStickyUiCases(browser, name, data);
        if (name === 'chromium') {
          await runOneTapUndo(browser, data);
        }
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.close();
  }

  writeResult();
  console.log(`\n${okCount} ok · ${failCount} fail`);
  if (failCount) process.exit(1);
}

function writeResult() {
  const body = [
    `# delete-heart build ${BUILD}`,
    '',
    `${okCount} ok · ${failCount} fail`,
    '',
    ...lines,
    '',
    fs.existsSync(path.join(OUT, 'heart-390.png'))
      ? 'Screenshot: heart-390.png (❤️ undo snackbar @ 390px)'
      : 'Screenshot: missing',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'RESULT.md'), body);
}

main().catch((err) => {
  console.error(err);
  try { writeResult(); } catch { /* */ }
  process.exit(1);
});
