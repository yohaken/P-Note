/**
 * Delete a workout set (Build 398) — unit + UI + layout + photo regression.
 * Fake remote only. Clock via pin-page-clock (never page.clock).
 *
 *   node scripts/test-delete-set-398.mjs
 *   ONLY=review — review cases (skip viewport matrix)
 *
 * Shots → .tmp-artifacts/delete-set/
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
const OUT = path.join(ROOT, '.tmp-artifacts/delete-set');
fs.mkdirSync(OUT, { recursive: true });
const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || FIX_BUILD || '?';

const YDAY = FIX_YDAY;
const MOVE_A = 'Barbell Bench Press';
const MOVE_B = 'Cable Fly';
const MOVE_C = 'Lat Pulldown';

let okCount = 0;
let failCount = 0;
function assert(cond, msg) {
  if (cond) { okCount += 1; console.log('ok:', msg); }
  else { failCount += 1; console.log('FAIL:', msg); }
}

function seedLocalData() {
  const base = exampleLocalData();
  const at = Date.parse(`${DATE_KEY}T04:00:00.000Z`);
  const rowA = `m:${MOVE_A}`;
  const rowB = `m:${MOVE_B}`;
  const rowC = `m:${MOVE_C}`;
  const photoRow = 'r-chest';
  base.calorie.muscleTree = {
    ...(base.calorie.muscleTree || {}),
    nodes: base.calorie.muscleTree?.nodes || [],
    cells: {
      ...(base.calorie.muscleTree?.cells || {}),
      [`r-chest|${DATE_KEY}`]: 1,
      [`r-lats|${DATE_KEY}`]: 1,
    },
    sets: {
      ...(base.calorie.muscleTree?.sets || {}),
      [`${rowA}|${DATE_KEY}`]: { v: '3*10x50/8x50', at },
      [`${rowB}|${DATE_KEY}`]: { v: '10x20/10x20', at },
      [`${rowC}|${DATE_KEY}`]: { v: '12x40', at },
      [`${rowA}|${YDAY}`]: { v: '10x45/10x45', at: at - 86400000 },
      [`${photoRow}|${DATE_KEY}`]: { v: '8x60/8x60', at },
    },
    moveLog: {
      [DATE_KEY]: { names: [MOVE_A, MOVE_B, MOVE_C], at },
      [YDAY]: { names: [MOVE_A], at: at - 86400000 },
    },
  };
  const today = (base.calorie.days || []).find((d) => d.date === DATE_KEY);
  if (today) {
    today.exercises = ['เซ็กส์ ❤️,100', 'วิ่ง,200'];
    today.mus = 300;
  }
  // Seed a photo index entry for r-chest today so thumbs can appear.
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
      localStorage.setItem('pnote_calorie_pane', 'muscle');
      const idx = JSON.parse(localStorage.getItem('pnote_mphoto_index') || '{}');
      idx['r-chest'] = [...new Set([...(idx['r-chest'] || []), dk])];
      localStorage.setItem('pnote_mphoto_index', JSON.stringify(idx));
    } catch { /* */ }
  }, DATE_KEY);

  const page = await context.newPage();
  if (process.env.DBG_NAV) {
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log('NAV', f.url(), new Error().stack.split('\n')[2]); });
    page.on('console', (m) => { if (/error|warn|reload|build/i.test(m.type() + m.text())) console.log('CONSOLE', m.type(), m.text().slice(0, 200)); });
    page.on('pageerror', (e) => console.log('PAGEERR', e.message));
  }
  await page.route(/firebasestorage|storage\.googleapis|firestore\.googleapis/, (route) => route.abort());
  await page.goto(`${baseUrl}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await waitReady(page);
  if (scheme === 'light') await page.evaluate(() => document.body.classList.add('light'));
  else await page.evaluate(() => document.body.classList.remove('light'));
  await page.evaluate(() => {
    window.__PNOTE_SYNC_TEST__.app.openMusclePane?.();
    window.__PNOTE_SYNC_TEST__.app.paintMuscle?.();
  });
  await page.waitForTimeout(150);
  return { context, page };
}

async function layoutSetsChecks(page, label) {
  const info = await page.evaluate(() => {
    const visible = (el) => {
      if (!el || el.closest('[hidden]')) return false;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const rows = [...document.querySelectorAll('.sets-row, .cq-ex-row')].filter(visible);
    const overflow = rows.some((r) => r.scrollWidth > r.clientWidth + 1);
    const dels = [...document.querySelectorAll(
      '.sets-del, .sets-del-ok, .sets-del-cancel, .cq-ex-del, .cq-ex-del-ok, .cq-ex-del-cancel',
    )].filter(visible);
    const fonts = dels.map((el) => parseFloat(getComputedStyle(el).fontSize) || 0);
    const boxes = dels.map((el) => {
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    });
    return { overflow, fonts, boxes };
  });
  assert(!info.overflow, `${label}: no row overflow`);
  if (info.fonts.length) {
    assert(info.fonts.every((f) => f >= 12), `${label}: font ≥12 (${info.fonts.join(',')})`);
  }
  if (info.boxes.length) {
    assert(info.boxes.every((b) => b.w >= 44 && b.h >= 44),
      `${label}: targets ≥44 (${JSON.stringify(info.boxes)})`);
  } else {
    assert(false, `${label}: no visible delete targets`);
  }
}

let baseUrl = '';

async function runViewport(browser, name, scheme, vp, data) {
  const label = `${name} ${vp.width} ${scheme}`;
  console.log(`\n=== ${label} ===`);
  const { context, page } = await newApp(browser, data, { ...vp, scheme });
  const rowA = `m:${MOVE_A}`;
  const rowB = `m:${MOVE_B}`;
  const rowC = `m:${MOVE_C}`;

  if (name === 'chromium' && scheme === 'light' && vp.width === 390) {
    const unit = await page.evaluate(async () => {
      const v = document.querySelector('meta[name="pnote-build"]').content;
      const mt = await import(`./js/muscle-tree.js?v=${v}`);
      const compact = '3*10x50/8x50';
      const expanded = mt.expandSetList(mt.parseSetSpec(compact));
      const back = mt.encodeSetSpec(expanded);
      return {
        expandLen: expanded.length,
        allCount1: expanded.every((s) => s.count === 1),
        back,
        ok: back === '3*10x50/8x50' || back === '10x50/10x50/10x50/8x50',
      };
    });
    assert(unit.expandLen === 4, `expand → 4 rows (got ${unit.expandLen})`);
    assert(unit.allCount1, 'expanded counts are 1');
    assert(unit.ok, `encode round-trip (${unit.back})`);
  }

  const before = await page.evaluate(({ rowA, rowB, rowC, dk, yday }) => {
    const t = window.__PNOTE_SYNC_TEST__.app.getCalorie().muscleTree;
    return {
      a: t.sets[`${rowA}|${dk}`]?.v || '',
      b: t.sets[`${rowB}|${dk}`]?.v || '',
      c: t.sets[`${rowC}|${dk}`]?.v || '',
      names: [...(t.moveLog?.[dk]?.names || [])],
      cells: JSON.stringify(t.cells || {}),
      yA: t.sets[`${rowA}|${yday}`]?.v || '',
      photos: localStorage.getItem('pnote_mphoto_index'),
    };
  }, { rowA, rowB, rowC, dk: DATE_KEY, yday: YDAY });

  await page.evaluate(({ rowA, dk }) => {
    window.__PNOTE_SYNC_TEST__.app.openMuscleDaySheet(rowA, dk, { label: 'Barbell Bench Press' });
  }, { rowA, dk: DATE_KEY });
  await page.waitForSelector('#muscle-sets-overlay:not([hidden]) .sets-row', { timeout: 8000 });

  const draftLen = await page.evaluate(({ rowA, dk }) =>
    window.__PNOTE_SYNC_TEST__.app.setsDraftLen(rowA, dk), { rowA, dk: DATE_KEY });
  assert(draftLen === 4, `${label}: draft expands to 4 (got ${draftLen})`);

  // Cancel confirm
  await page.locator('.sets-row[data-sets-i="1"] [data-sets-del]').tap();
  await page.waitForSelector('.sets-row.is-confirm', { timeout: 3000 });
  await page.locator('[data-sets-del-cancel]').tap();
  await page.waitForFunction(() => !document.querySelector('.sets-row.is-confirm'), null, { timeout: 3000 });
  assert(
    (await page.evaluate(({ rowA, dk }) => window.__PNOTE_SYNC_TEST__.app.setsDraftLen(rowA, dk), { rowA, dk: DATE_KEY })) === 4,
    `${label}: cancel keeps 4`,
  );

  // Confirm delete set 2
  await page.locator('.sets-row[data-sets-i="1"] [data-sets-del]').tap();
  await page.waitForSelector('.sets-row.is-confirm', { timeout: 3000 });
  if (name === 'chromium' && scheme === 'light' && vp.width === 390) {
    await page.screenshot({ path: path.join(OUT, 'after.png'), fullPage: false });
  }
  await page.locator('[data-sets-del-ok]').tap();
  await page.waitForFunction(() => {
    const t = document.getElementById('action-toast');
    const msg = document.getElementById('action-toast-msg')?.textContent || '';
    return t && !t.hidden && t.classList.contains('visible') && msg.includes('ลบเซ็ตแล้ว');
  }, null, { timeout: 5000 });

  if (name === 'chromium' && scheme === 'light' && vp.width === 390) {
    await page.screenshot({ path: path.join(OUT, 'after.png'), fullPage: false });
    console.log('shot:', path.join(OUT, 'after.png'));
  }

  const zOrder = await page.evaluate(() => {
    const toast = document.getElementById('action-toast');
    const sheet = document.getElementById('muscle-sets-overlay');
    return {
      tz: parseInt(getComputedStyle(toast).zIndex, 10) || 0,
      sz: parseInt(getComputedStyle(sheet).zIndex, 10) || 0,
      visible: toast.classList.contains('visible'),
    };
  });
  assert(zOrder.visible && zOrder.tz > zOrder.sz, `${label}: toast above sheet`);

  const afterDel = await page.evaluate(({ rowA, rowB, rowC, dk, before }) => {
    const t = window.__PNOTE_SYNC_TEST__.app.getCalorie().muscleTree;
    const a = t.sets[`${rowA}|${dk}`]?.v || '';
    return {
      a,
      draftLen: window.__PNOTE_SYNC_TEST__.app.setsDraftLen(rowA, dk),
      bSame: (t.sets[`${rowB}|${dk}`]?.v || '') === before.b,
      cSame: (t.sets[`${rowC}|${dk}`]?.v || '') === before.c,
      cellsSame: JSON.stringify(t.cells || {}) === before.cells,
      namesSame: JSON.stringify(t.moveLog?.[dk]?.names || []) === JSON.stringify(before.names),
      photosSame: localStorage.getItem('pnote_mphoto_index') === before.photos,
      aOk: a === '2*10x50/8x50' || a === '10x50/10x50/8x50',
    };
  }, { rowA, rowB, rowC, dk: DATE_KEY, before });
  assert(afterDel.draftLen === 3, `${label}: draft 3 (got ${afterDel.draftLen})`);
  assert(afterDel.aOk, `${label}: stored 3 sets (got ${afterDel.a})`);
  assert(afterDel.bSame && afterDel.cSame, `${label}: B/C untouched`);
  assert(afterDel.cellsSame, `${label}: cells untouched`);
  assert(afterDel.namesSame, `${label}: moveLog untouched`);
  assert(afterDel.photosSame, `${label}: photos untouched`);
  await layoutSetsChecks(page, `${label} sets`);

  // Undo
  await page.locator('#action-toast-undo').tap();
  await page.waitForTimeout(350);
  const afterUndo = await page.evaluate(({ rowA, dk }) => ({
    len: window.__PNOTE_SYNC_TEST__.app.setsDraftLen(rowA, dk),
    v: window.__PNOTE_SYNC_TEST__.app.getCalorie().muscleTree.sets[`${rowA}|${dk}`]?.v || '',
  }), { rowA, dk: DATE_KEY });
  assert(afterUndo.len === 4, `${label}: undo draft 4`);
  assert(
    afterUndo.v === '3*10x50/8x50' || afterUndo.v === '10x50/10x50/10x50/8x50',
    `${label}: undo restores v (${afterUndo.v})`,
  );

  // One confirm at a time
  await page.locator('.sets-row[data-sets-i="0"] [data-sets-del]').tap();
  await page.waitForSelector('.sets-row.is-confirm', { timeout: 3000 });
  await page.locator('.sets-row[data-sets-i="2"] [data-sets-del]').tap();
  assert((await page.locator('.sets-row.is-confirm').count()) === 1, `${label}: one confirm`);
  await page.locator('[data-sets-del-cancel]').tap();

  // Last set on C
  await page.evaluate(({ rowC, dk, labelC }) => {
    window.__PNOTE_SYNC_TEST__.app.openMuscleDaySheet(rowC, dk, { label: labelC });
  }, { rowC, dk: DATE_KEY, labelC: MOVE_C });
  await page.waitForSelector('.sets-row', { timeout: 5000 });
  while ((await page.locator('.sets-row').count()) > 1) {
    await page.locator('.sets-row[data-sets-i="0"] [data-sets-del]').tap();
    await page.locator('[data-sets-del-ok]').tap();
    await page.waitForTimeout(180);
  }
  await page.locator('.sets-row [data-sets-del]').tap();
  const ask = await page.locator('.sets-del-ask').textContent();
  assert((ask || '').includes('เซ็ตสุดท้าย'), `${label}: last-set copy`);
  await page.locator('[data-sets-del-ok]').tap();
  await page.waitForTimeout(400);
  const afterLast = await page.evaluate(({ rowC, dk, moveC }) => {
    const t = window.__PNOTE_SYNC_TEST__.app.getCalorie().muscleTree;
    return {
      v: t.sets[`${rowC}|${dk}`]?.v || '',
      hasC: (t.moveLog?.[dk]?.names || []).includes(moveC),
    };
  }, { rowC, dk: DATE_KEY, moveC: MOVE_C });
  assert(!afterLast.v, `${label}: last → empty v`);
  assert(!afterLast.hasC, `${label}: C left moveLog`);
  if (await page.locator('#action-toast-undo:not([hidden])').isVisible().catch(() => false)) {
    await page.locator('#action-toast-undo').tap();
    await page.waitForTimeout(350);
    const back = await page.evaluate(({ rowC, dk, moveC }) => {
      const t = window.__PNOTE_SYNC_TEST__.app.getCalorie().muscleTree;
      return {
        v: t.sets[`${rowC}|${dk}`]?.v || '',
        hasC: (t.moveLog?.[dk]?.names || []).includes(moveC),
      };
    }, { rowC, dk: DATE_KEY, moveC: MOVE_C });
    assert(Boolean(back.v), `${label}: undo last restores sets`);
    assert(back.hasC, `${label}: undo last restores name`);
  }

  // Backdated via day moves sheet
  await page.evaluate(({ yday }) => {
    window.__PNOTE_SYNC_TEST__.app.openMuscleDayMovesSheet(yday);
  }, { yday: YDAY });
  await page.waitForSelector('[data-day-move]', { timeout: 5000 });
  await page.locator(`[data-day-move="${MOVE_A}"]`).tap();
  await page.waitForSelector('.sets-block .sets-row', { timeout: 5000 });
  assert(
    (await page.evaluate(({ rowA, yday }) => window.__PNOTE_SYNC_TEST__.app.setsDraftLen(rowA, yday),
      { rowA, yday: YDAY })) === 2,
    `${label}: yesterday 2 sets`,
  );
  await page.locator('.sets-row[data-sets-i="0"] [data-sets-del]').tap();
  await page.locator('[data-sets-del-ok]').tap();
  await page.waitForTimeout(350);
  const yAfter = await page.evaluate(({ rowA, yday, dk }) => {
    const t = window.__PNOTE_SYNC_TEST__.app.getCalorie().muscleTree;
    return {
      y: t.sets[`${rowA}|${yday}`]?.v || '',
      today: t.sets[`${rowA}|${dk}`]?.v || '',
    };
  }, { rowA, yday: YDAY, dk: DATE_KEY });
  assert(yAfter.y === '10x45', `${label}: yesterday only (${yAfter.y})`);

  await page.locator('#muscle-sets-close').tap();
  await page.waitForFunction(() => document.getElementById('muscle-sets-overlay')?.hidden === true, null, { timeout: 5000 });

  // Exercise delete
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openMusQuick());
  await page.waitForSelector('#calorie-quick-overlay:not([hidden]) .cq-ex-row', { timeout: 8000 });
  const exBefore = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.exerciseEntries().length);
  await page.locator('.cq-ex-row [data-ex-del]').first().tap();
  await page.waitForSelector('.cq-ex-row.is-confirm [data-ex-del-ok]', { timeout: 3000 });
  await page.locator('.cq-ex-row.is-confirm [data-ex-del-ok]').evaluate((el) => {
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    el.click();
  });
  await page.waitForTimeout(350);
  const exToast = await page.evaluate(() => document.getElementById('action-toast-msg')?.textContent || '');
  assert(exToast.includes('ลบท่าแล้ว'), `${label}: ex toast`);
  assert(
    (await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.exerciseEntries().length)) === exBefore - 1,
    `${label}: ex persisted delete`,
  );
  if (await page.locator('#action-toast-undo:not([hidden])').isVisible().catch(() => false)) {
    await page.locator('#action-toast-undo').tap();
    await page.waitForTimeout(300);
    assert(
      (await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.exerciseEntries().length)) === exBefore,
      `${label}: ex undo`,
    );
  }
  const delBtn = await page.evaluate(() => document.getElementById('calorie-quick-delete')?.textContent?.trim() || '');
  // May be hidden when not in edit mode; if visible must say ลบทั้งวัน
  if (delBtn) assert(delBtn === 'ลบทั้งวัน' || delBtn === 'ลบ', `${label}: del btn ${delBtn}`);
  await layoutSetsChecks(page, `${label} ex`);

  await page.locator('#calorie-quick-cancel').tap().catch(() => {});

  // Photo regression
  await page.evaluate(({ dk }) => {
    window.__PNOTE_SYNC_TEST__.app.openMuscleDaySheet('r-chest', dk, { label: 'อก' });
  }, { dk: DATE_KEY });
  await page.waitForSelector('#muscle-sets-overlay:not([hidden])', { timeout: 5000 });
  const photoUi = await page.evaluate(() => ({
    camera: Boolean(document.querySelector('[data-sets-photo="camera"]')),
    album: Boolean(document.querySelector('[data-sets-photo="album"]')),
    thumbs: document.querySelectorAll('.sets-photo-thumb').length,
  }));
  assert(photoUi.camera && photoUi.album, `${label}: photo buttons`);
  const date0 = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.setsSheetDate());
  if (await page.locator('.sets-row [data-sets-del]').count()) {
    await page.locator('.sets-row[data-sets-i="0"] [data-sets-del]').tap();
    await page.locator('[data-sets-del-ok]').tap();
    await page.waitForTimeout(250);
  }
  const date1 = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.setsSheetDate());
  assert(date0 === date1, `${label}: delete keeps date`);
  if (photoUi.thumbs > 0) {
    await page.locator('.sets-photo-thumb').first().tap();
    await page.waitForTimeout(400);
    const open = await page.evaluate(() => {
      const el = document.getElementById('mphoto-overlay');
      return el && !el.hidden;
    });
    assert(open, `${label}: photo viewer`);
    await page.locator('#mphoto-overlay [data-close-overlay]').first().tap().catch(() => {});
  }

  const badge = await page.evaluate(() => {
    const b = document.getElementById('ctc-life-badge');
    const sex = document.getElementById('ctc-life-sex');
    return { isButton: b?.tagName === 'BUTTON', inside: Boolean(sex?.contains(b)) };
  });
  assert(badge.isButton && !badge.inside, `${label}: badge sibling button`);

  await context.close();
}

function shiftDate(dk, days) {
  const d = new Date(`${dk}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Review fixes: legacy >12 sets, moveLog scope, no phantom day rows, note keeps move, ex undo, whole-day undo. */
async function runReviewCases(browser, name, data) {
  const label = `${name} review`;
  console.log(`\n=== ${label} ===`);
  const FAR = shiftDate(DATE_KEY, -60);
  const at = Date.parse(`${DATE_KEY}T04:00:00.000Z`);
  const seeded = structuredClone(data);
  const mt = seeded.calorie.muscleTree;
  mt.sets[`m:Deadlift|${DATE_KEY}`] = { v: '3*10x50/11*10x60', at };
  mt.sets[`m:Push Up|${DATE_KEY}`] = { v: '10x', at };
  mt.sets[`m:Squat|${FAR}`] = { v: '5x100/5x100', at };
  mt.cellNotes = { ...(mt.cellNotes || {}), [`m:${MOVE_B}|${DATE_KEY}`]: { text: 'โน้ตท่า', at } };
  seeded.calorie.days = (seeded.calorie.days || []).filter((d) => d.date !== FAR);
  // Strength-only for the shared review block (cardio/❤️ sticky → test-delete-heart-399).
  delete mt.cells[`bg-cardio-0|${DATE_KEY}`];
  const todayRow = seeded.calorie.days.find((d) => d.date === DATE_KEY);
  todayRow.exercises = [];
  todayRow.mus = null;
  todayRow.exAt = [];
  const { context, page } = await newApp(browser, seeded, { width: 390, height: 844, scheme: 'light' });
  const app = (fn, arg) => page.evaluate(fn, arg);
  const tapUndo = async () => {
    await page.waitForSelector('#action-toast-undo:not([hidden])', { timeout: 3000 });
    await page.locator('#action-toast-undo').evaluate((el) => el.click());
    await page.waitForTimeout(250);
  };
  const tree = () => app(() => window.__PNOTE_SYNC_TEST__.app.getCalorie().muscleTree);

  // Legacy value with 14 sets: delete one → 13 kept.
  await app(({ dk }) => window.__PNOTE_SYNC_TEST__.app.openMuscleDaySheet('m:Deadlift', dk, { label: 'Deadlift' }), { dk: DATE_KEY });
  await page.waitForSelector('.sets-row', { timeout: 5000 });
  assert((await app(({ dk }) => window.__PNOTE_SYNC_TEST__.app.setsDraftLen('m:Deadlift', dk), { dk: DATE_KEY })) === 14,
    `${label}: 14-set draft keeps all rows`);
  await app(({ dk }) => window.__PNOTE_SYNC_TEST__.app.deleteSetAt('m:Deadlift', dk, 0), { dk: DATE_KEY });
  await page.waitForTimeout(200);
  let t = await tree();
  assert(t.sets[`m:Deadlift|${DATE_KEY}`]?.v === '2*10x50/11*10x60',
    `${label}: 14 → 13 sets stored (${t.sets[`m:Deadlift|${DATE_KEY}`]?.v})`);
  await tapUndo();
  t = await tree();
  assert(t.sets[`m:Deadlift|${DATE_KEY}`]?.v === '3*10x50/11*10x60', `${label}: 14-set undo exact`);

  // Last set of a move not in moveLog: names unchanged on delete AND undo.
  const names0 = JSON.stringify(t.moveLog?.[DATE_KEY]?.names || []);
  await app(({ dk }) => window.__PNOTE_SYNC_TEST__.app.openMuscleDaySheet('m:Push Up', dk, { label: 'Push Up' }), { dk: DATE_KEY });
  await app(({ dk }) => window.__PNOTE_SYNC_TEST__.app.deleteSetAt('m:Push Up', dk, 0), { dk: DATE_KEY });
  await page.waitForTimeout(200);
  t = await tree();
  assert(!t.sets[`m:Push Up|${DATE_KEY}`]?.v, `${label}: unlogged last set deleted`);
  assert(JSON.stringify(t.moveLog?.[DATE_KEY]?.names || []) === names0, `${label}: unlogged delete leaves moveLog`);
  await tapUndo();
  t = await tree();
  assert(t.sets[`m:Push Up|${DATE_KEY}`]?.v === '10x', `${label}: unlogged undo restores set`);
  assert(JSON.stringify(t.moveLog?.[DATE_KEY]?.names || []) === names0, `${label}: undo never adds a name`);

  // Backdated delete on a date with no calorie row: no phantom day row.
  await app(({ far }) => window.__PNOTE_SYNC_TEST__.app.openMuscleDaySheet('m:Squat', far, { label: 'Squat' }), { far: FAR });
  await app(({ far }) => window.__PNOTE_SYNC_TEST__.app.deleteSetAt('m:Squat', far, 0), { far: FAR });
  await page.waitForTimeout(200);
  t = await tree();
  assert(t.sets[`m:Squat|${FAR}`]?.v === '5x100', `${label}: backdated delete on ${FAR}`);
  assert((await app(({ far }) => window.__PNOTE_SYNC_TEST__.app.getDay(far), { far: FAR })) === null,
    `${label}: no day row created on ${FAR}`);

  // Move with a note: last-set delete keeps it in moveLog (note stays reachable).
  await app(({ dk, b }) => window.__PNOTE_SYNC_TEST__.app.openMuscleDaySheet(`m:${b}`, dk, { label: b }), { dk: DATE_KEY, b: MOVE_B });
  await page.waitForSelector('.sets-row', { timeout: 5000 });
  await app(({ dk, b }) => window.__PNOTE_SYNC_TEST__.app.deleteSetAt(`m:${b}`, dk, 0), { dk: DATE_KEY, b: MOVE_B });
  await page.waitForTimeout(150);
  await page.locator('.sets-row [data-sets-del]').tap();
  const askB = await page.locator('.sets-del-ask').textContent();
  assert(!(askB || '').includes('เอาออก'), `${label}: note move copy has no remove warning`);
  await page.locator('[data-sets-del-ok]').tap();
  await page.waitForTimeout(250);
  t = await tree();
  assert(!t.sets[`m:${MOVE_B}|${DATE_KEY}`]?.v, `${label}: B sets cleared`);
  assert((t.moveLog?.[DATE_KEY]?.names || []).includes(MOVE_B), `${label}: B with note stays in moveLog`);
  assert(t.cellNotes?.[`m:${MOVE_B}|${DATE_KEY}`]?.text === 'โน้ตท่า', `${label}: B note untouched`);
  await page.locator('#muscle-sets-close').tap();
  await page.waitForFunction(() => document.getElementById('muscle-sets-overlay')?.hidden === true, null, { timeout: 5000 });

  // Exercise row delete with an unsaved pick in the list.
  const storedEx = () => app(({ dk }) => (window.__PNOTE_SYNC_TEST__.app.getDay(dk)?.exercises || []).join(' | '), { dk: DATE_KEY });
  await app(() => window.__PNOTE_SYNC_TEST__.app.openMusQuick());
  await page.waitForSelector('#calorie-quick-overlay:not([hidden]) .cq-ex-row', { timeout: 8000 });
  const ex0 = await storedEx();
  await app(() => window.__PNOTE_SYNC_TEST__.app.pushExerciseEntry({ nodeId: null, label: 'ว่ายน้ำ', burn: 150, cardio: true, key: '' }));
  const mem0 = await app(() => window.__PNOTE_SYNC_TEST__.app.exerciseEntries().map((e) => e.label));
  const iDel = mem0.findIndex((l) => l.includes('ซี่โครง'));
  assert(iDel >= 0 && ex0.includes('ซี่โครง'), `${label}: seeded stored ซี่โครง (${mem0.join(',')})`);
  assert(await app((i) => window.__PNOTE_SYNC_TEST__.app.deleteExerciseEntryAt(i), iDel), `${label}: ex delete ran`);
  await page.waitForTimeout(200);
  let ex1 = await storedEx();
  let mem1 = await app(() => window.__PNOTE_SYNC_TEST__.app.exerciseEntries().map((e) => e.label));
  assert(!ex1.includes('ซี่โครง') && ex1.includes('อกบน'), `${label}: stored row deleted (${ex1})`);
  assert(!ex1.includes('ว่ายน้ำ'), `${label}: unsaved pick not persisted by delete`);
  assert(mem1.includes('ว่ายน้ำ') && !mem1.some((l) => l.includes('ซี่โครง')), `${label}: memory keeps unsaved pick`);
  await tapUndo();
  ex1 = await storedEx();
  mem1 = await app(() => window.__PNOTE_SYNC_TEST__.app.exerciseEntries().map((e) => e.label));
  assert(ex1 === ex0, `${label}: ex undo restores stored day exactly (${ex1})`);
  assert(mem1.length === mem0.length && mem1.includes('ว่ายน้ำ'), `${label}: ex undo keeps unsaved pick (${mem1.join(',')})`);
  const iSwim = mem1.indexOf('ว่ายน้ำ');
  await app((i) => window.__PNOTE_SYNC_TEST__.app.deleteExerciseEntryAt(i), iSwim);
  await page.waitForTimeout(150);
  assert((await storedEx()) === ex0, `${label}: unsaved pick delete is local only`);
  await page.locator('#calorie-quick-cancel').tap().catch(() => {});

  // Whole-day delete + undo (cells + moveLog restored with fresh stamps).
  const dayId = await app(({ dk }) => window.__PNOTE_SYNC_TEST__.app.getDay(dk)?.id, { dk: DATE_KEY });
  const tBefore = await tree();
  const daySnap = (tr) => JSON.stringify({
    cells: Object.entries(tr.cells || {}).filter(([k]) => k.endsWith(`|${DATE_KEY}`)).sort(),
    names: tr.moveLog?.[DATE_KEY]?.names || [],
    sets: Object.entries(tr.sets || {}).filter(([k]) => k.endsWith(`|${DATE_KEY}`)).sort(),
  });
  await app((id) => { void window.__PNOTE_SYNC_TEST__.app.deleteDayExercises(id); }, dayId);
  await page.waitForSelector('#note-confirm-overlay:not([hidden])', { timeout: 3000 });
  const askDay = await page.locator('#note-confirm-body').textContent();
  assert(/ลบ \d+ ท่าของ/.test(askDay || ''), `${label}: whole-day confirm shows count (${askDay})`);
  await page.locator('#note-confirm-ok').evaluate((el) => el.click());
  await page.waitForFunction(() => (document.getElementById('action-toast-msg')?.textContent || '').includes('ท่าแล้ว · เลิกทำ'),
    null, { timeout: 5000 });
  await page.waitForTimeout(250);
  const tDel = await tree();
  const exDel = await storedEx();
  const dayDel = await app(({ dk }) => window.__PNOTE_SYNC_TEST__.app.getDay(dk), { dk: DATE_KEY });
  assert(!exDel, `${label}: whole day cleared (${exDel} · mus ${dayDel?.mus} · cells ${JSON.stringify(Object.entries(tDel.cells || {}).filter(([k]) => k.endsWith(`|${DATE_KEY}`)))})`);
  assert(JSON.stringify(Object.entries(tDel.sets || {}).filter(([k]) => k.endsWith(`|${DATE_KEY}`)).sort())
    === JSON.stringify(Object.entries(tBefore.sets || {}).filter(([k]) => k.endsWith(`|${DATE_KEY}`)).sort()),
  `${label}: whole-day delete keeps sets`);
  const delAt = tDel.moveLog?.[DATE_KEY]?.at || 0;
  await tapUndo();
  const tUndo = await tree();
  assert(daySnap(tUndo) === daySnap(tBefore), `${label}: whole-day undo restores cells/moveLog`);
  assert((tUndo.moveLog?.[DATE_KEY]?.at || 0) >= delAt, `${label}: undo moveLog stamp ≥ delete stamp`);
  assert((await storedEx()) === ex0, `${label}: whole-day undo restores exercises`);

  await context.close();
}


async function main() {
  console.log(`Build ${BUILD} · delete-set-398 · pin ${DATE_KEY}`);
  assert(Number(BUILD) >= 398, `build meta is 398+ (got ${BUILD})`);

  const { server, base } = await startServer();
  baseUrl = base;
  const data = seedLocalData();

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
        for (const scheme of process.env.ONLY === 'review' ? [] : ['light', 'dark']) {
          for (const vp of [{ width: 390, height: 844 }, { width: 430, height: 932 }]) {
            await runViewport(browser, name, scheme, vp, structuredClone(data));
          }
        }
        await runReviewCases(browser, name, data);
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.close();
  }

  console.log(`\n${okCount} ok · ${failCount} fail`);
  if (failCount) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
