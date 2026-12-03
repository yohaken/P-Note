/**
 * Build 386 — บ่า (upper trapezius) shown in ไหล่, Playwright 390×844 light + dark.
 * Seeds a pre-386 tree (บ่า saved under หลัง with a mark + a user row) on the fake in-page remote
 * (skipAuth); Storage / Firestore aborted and counted. Exercise photos: read-only GETs to jsDelivr
 * (falls back to a tiny PNG). Clock via pin-page-clock (never page.clock).
 *
 *   node scripts/test-shoulder-traps-386-e2e.mjs
 *
 * Shots → .tmp-artifacts/shoulder-zones-check/shots
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ROOT,
  BUILD,
  DATE_KEY,
  exampleLocalData381,
  startServer,
  waitReady,
  hideToasts,
  openMuscle,
  scrollTableIntoView,
  tapNameBtn,
  applyDarkBody,
  auditOverflowAndType,
  chromium,
} from './muscle-381-fixture.mjs';
import { boot } from './muscle-376-fixture.mjs';

const OUT = path.join(ROOT, '.tmp-artifacts/shoulder-zones-check');
const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const treeMod = await import(`${pathToFileURL(path.join(ROOT, 'frontend/js/muscle-tree.js')).href}?v=${BUILD}`);

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

let okCount = 0;
let failCount = 0;
function assert(cond, msg) {
  if (cond) { okCount += 1; console.log('ok:', msg); } else { failCount += 1; console.error('FAIL:', msg); }
}

const pageErrors = [];
const blockedTotals = {};
let cdnFallbacks = 0;

const PAST = (() => {
  const d = new Date(`${DATE_KEY}T12:00:00`);
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();

/** Fixed rows as a pre-386 build saved them: บ่า under หลัง, no ไหล่หลัง-สะบัก row, plus a user row. */
function pre386Data() {
  const data = exampleLocalData381({ variant: 'default' });
  const nodes = treeMod.defaultMuscleNodes()
    .filter((n) => n.id !== 'r-delt-scap')
    .map((n) => {
      if (n.id === 'r-traps-upper') return { ...n, parentId: 'bg-back', order: 3 };
      if (n.id === 'r-neck') return { ...n, order: 4 };
      return n;
    });
  nodes.push({ id: 'um-neck386', name: 'คอบ่า', parentId: 'bg-back', order: 9 });
  data.calorie.muscleTree = {
    nodes,
    cells: { [`r-traps-upper|${PAST}`]: 1, [`um-neck386|${PAST}`]: 2 },
    updatedAt: `${PAST}T08:00:00.000Z`,
  };
  return data;
}

async function shot(page, name) {
  await hideToasts(page);
  await page.waitForTimeout(150);
  const dest = path.join(SHOTS, `${name}.png`);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('shot:', dest);
}

const remoteTree = (page) => page.evaluate(() => JSON.stringify(window.__PNOTE_SYNC_TEST__.getRemote()?.calorie?.muscleTree || null));

async function openZone(page, rid) {
  await page.evaluate(() => { const o = document.getElementById('muscle-region-overlay'); if (o) o.hidden = true; });
  await tapNameBtn(page, `r-${rid}`);
  await page.waitForSelector('#muscle-region-overlay:not([hidden]) #muscle-region-body', { timeout: 5000 });
  await page.waitForTimeout(120);
}

async function zoneState(page) {
  return page.evaluate(() => {
    const body = document.getElementById('muscle-region-body');
    const card = body?.querySelector('.mr-zone');
    const img = card?.querySelector('.mr-zone-pic img');
    const chips = [...(card?.querySelectorAll('.mr-zone-move') || [])];
    const pic = card?.querySelector('.mr-zone-pic');
    return {
      title: document.getElementById('muscle-region-title')?.textContent || '',
      card: Boolean(card),
      job: card?.querySelector('.mr-zone-job')?.textContent || '',
      img: img?.getAttribute('src') || '',
      imgOk: Boolean(img && img.complete && img.naturalWidth > 0),
      picH: pic ? pic.getBoundingClientRect().height : 0,
      chips: chips.map((c) => ({ text: c.textContent.trim(), h: c.getBoundingClientRect().height, id: c.dataset.exDetail })),
      guideRows: body?.querySelectorAll('.mr-ex-row').length || 0,
      litRegions: [...new Set([...(body?.querySelectorAll('.bm-svg .bm-p') || [])].map((p) => p.dataset.region))].sort(),
      group: body?.querySelector('.mr-sci')?.textContent || '',
    };
  });
}

const rowsOf = (page, gid) => page.evaluate((g) => [...document.querySelectorAll(`#muscle-table tr.mt-row[data-parent-id="${g}"]`)].map((tr) => {
  const btn = tr.querySelector('.mt-name-btn');
  return { id: tr.dataset.nodeId, name: tr.querySelector('.mt-name-text')?.textContent.replace(/\s+/g, '') || '', h: btn ? btn.getBoundingClientRect().height : 0 };
}), gid);

async function expand(page, gid) {
  const exp = await page.evaluate((g) => document.querySelector(`.mt-name-btn[data-node-id="${g}"]`)?.getAttribute('aria-expanded'), gid);
  if (exp !== 'true') await tapNameBtn(page, gid);
  await page.waitForSelector(`tr.mt-row[data-parent-id="${gid}"]`);
}

async function scrollToGroup(page, gid) {
  await page.evaluate((g) => {
    const host = document.getElementById('muscle-scroll');
    const tr = document.querySelector(`tr.mt-row[data-node-id="${g}"]`);
    if (host && tr) host.scrollTop += tr.getBoundingClientRect().top - host.getBoundingClientRect().top - 60;
  }, gid);
}

async function scheme(browser, base, sch) {
  const L = `390x844-${sch}`;
  const { context, page } = await boot(browser, pre386Data(), { width: 390, height: 844, colorScheme: sch });
  await context.addInitScript(() => {
    const t = window.__PNOTE_SYNC_TEST__;
    if (t) {
      t.getUser = () => ({
        uid: 'google-owner', email: 'yohaken@gmail.com', emailVerified: true, isAnonymous: false,
        providerId: 'google.com', providerData: [{ providerId: 'google.com', email: 'yohaken@gmail.com' }],
      });
    }
    try {
      localStorage.setItem('pnote_active_space', 'sp-pnote-shared');
      localStorage.setItem('pnote_auth_provider', 'google');
    } catch { /* */ }
  });
  page.on('pageerror', (e) => pageErrors.push(`${sch}: ${e?.message || e}`));
  await page.route(/cdn\.jsdelivr\.net/, async (route) => {
    if (route.request().method() !== 'GET') return route.abort();
    try {
      const res = await route.fetch({ timeout: 8000 });
      return route.fulfill({ response: res });
    } catch {
      cdnFallbacks += 1;
      return route.fulfill({ status: 200, contentType: 'image/png', body: TINY_PNG });
    }
  });
  try {
    await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitReady(page);
    if (sch === 'dark') await applyDarkBody(page);
    else await page.evaluate(() => document.body.classList.add('light'));
    const treeBefore = await remoteTree(page);
    const before = JSON.parse(treeBefore);
    assert(before?.nodes?.find((n) => n.id === 'r-traps-upper')?.parentId === 'bg-back', `${L}: stored tree is pre-386 (บ่า saved under หลัง)`);

    await openMuscle(page);
    await scrollTableIntoView(page);
    await expand(page, 'bg-shoulders');
    await expand(page, 'bg-back');
    const sh = (await rowsOf(page, 'bg-shoulders')).filter((r) => r.id.startsWith('r-'));
    const back = await rowsOf(page, 'bg-back');
    assert(JSON.stringify(sh.map((r) => r.name)) === JSON.stringify(['ไหล่หน้า', 'ไหล่ข้าง', 'ไหล่หลัง', 'ไหล่หลัง-สะบัก', 'บ่า']),
      `${L}: ไหล่ shows 5 zone rows (${sh.map((r) => r.name).join(' / ')})`);
    assert(!back.some((r) => r.id === 'r-traps-upper'), `${L}: หลัง no longer shows บ่า (${back.map((r) => r.name).join(' / ')})`);
    assert(back.some((r) => r.id === 'r-neck') && back.some((r) => r.id === 'um-neck386'), `${L}: หลัง keeps คอ + user row คอบ่า`);
    const allIds = await page.evaluate(() => [...document.querySelectorAll('#muscle-table tr.mt-row[data-node-id="r-traps-upper"]')].length);
    assert(allIds === 1, `${L}: exactly one บ่า row in the table`);
    assert(!sh.some((r) => r.name === 'ไหล่กลาง'), `${L}: no duplicate ไหล่กลาง row`);
    assert(sh.every((r) => r.h >= 44), `${L}: zone row targets ≥ 44px (${sh.map((r) => Math.round(r.h)).join(',')})`);
    const pastMark = await page.evaluate((dk) => document.querySelector(`.mt-mark-btn[data-mark-node="r-traps-upper"][data-date="${dk}"]`)?.textContent.trim() || '', PAST);
    assert(pastMark === '●', `${L}: existing บ่า mark (${PAST}) still on the row`);
    await scrollToGroup(page, 'bg-shoulders');
    await shot(page, `${sch}-01-table-shoulders`);
    const tblAudit = await auditOverflowAndType(page, ['#muscle-table tr[data-parent-id="bg-shoulders"]'], 390);
    assert(tblAudit.tiny.length === 0, `${L}: zone rows text ≥ 12px (${JSON.stringify(tblAudit.tiny).slice(0, 160)})`);

    const want = {
      'delt-front': { name: 'ไหล่หน้า', img: 'Dumbbell_Shoulder_Press', lit: ['delt-front'] },
      'delt-side': { name: 'ไหล่ข้าง', img: 'Standing_Barbell_Press_Behind_Neck', aka: 'ไหล่กลาง', lit: ['delt-side'] },
      'delt-rear': { name: 'ไหล่หลัง', img: 'Reverse_Machine_Flyes', lit: ['delt-rear'] },
      'delt-scap': { name: 'ไหล่หลัง-สะบัก', img: 'Face_Pull', lit: ['delt-rear', 'mid-back'] },
      'traps-upper': { name: 'บ่า', img: 'Upright_Barbell_Row', aka: 'ทราพีเซียสบน', lit: ['traps-upper'] },
    };
    for (const [rid, w] of Object.entries(want)) {
      await openZone(page, rid);
      await page.waitForFunction(() => {
        const img = document.querySelector('#muscle-region-body .mr-zone-pic img');
        return img && img.complete;
      }, null, { timeout: 10000 }).catch(() => {});
      const z = await zoneState(page);
      assert(z.title === w.name && z.card, `${L}: tap ${w.name} → zone card (${z.title})`);
      assert(/หน้าที่/.test(z.job) && (!w.aka || z.job.includes(w.aka)), `${L}: ${w.name} short info${w.aka ? ` + alias ${w.aka}` : ''}`);
      assert(z.img.includes(`/${w.img}/0.jpg`) && z.imgOk, `${L}: ${w.name} picture ${w.img} loaded`);
      assert(z.chips.length === 3 && z.chips.every((c) => c.h >= 44), `${L}: ${w.name} 3 move chips ≥ 44px (${z.chips.map((c) => Math.round(c.h)).join(',')})`);
      assert(z.picH >= 44, `${L}: ${w.name} picture target ≥ 44px`);
      assert(z.guideRows > 0, `${L}: ${w.name} ท่าไกด์ list still shown (${z.guideRows})`);
      assert(JSON.stringify(z.litRegions) === JSON.stringify(w.lit), `${L}: ${w.name} lights ${w.lit.join('+')} (${z.litRegions.join('+')})`);
      if (rid === 'traps-upper') assert(/กลุ่มไหล่/.test(z.group), `${L}: บ่า sheet says กลุ่มไหล่ (${z.group.slice(-30)})`);
      const audit = await auditOverflowAndType(page, ['#muscle-region-overlay .mr-sheet'], 390);
      assert(audit.tiny.length === 0, `${L}: ${w.name} sheet text ≥ 12px (${JSON.stringify([...new Set(audit.tiny.map((t) => `${t.cls}@${t.fs}`))])})`);
      assert(audit.overflow.length === 0, `${L}: ${w.name} sheet no overflow (${JSON.stringify(audit.overflow).slice(0, 160)})`);
      if (rid === 'traps-upper') await shot(page, `${sch}-02-zone-traps-upper`);
    }

    // บ่า: chip → existing guide (shrug); picture → upright row.
    await openZone(page, 'traps-upper');
    await page.locator('#muscle-region-body .mr-zone-move').nth(1).tap();
    await page.waitForSelector('#muscle-picker-overlay:not([hidden])', { timeout: 5000 });
    const detail1 = await page.evaluate(() => document.getElementById('muscle-picker-overlay')?.innerText || '');
    assert(/Shrug|ยักไหล่/.test(detail1), `${L}: บ่า chip opens shrug guide`);
    await shot(page, `${sch}-03-guide-from-traps-chip`);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#muscle-picker-overlay', { state: 'hidden', timeout: 3000 }).catch(() => {});
    await page.locator('#muscle-region-body .mr-zone-pic').tap();
    await page.waitForSelector('#muscle-picker-overlay:not([hidden])', { timeout: 5000 });
    const detail2 = await page.evaluate(() => document.getElementById('muscle-picker-overlay')?.innerText || '');
    assert(/Upright|อัพไรท์โรว์/.test(detail2), `${L}: บ่า picture opens upright row guide`);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#muscle-picker-overlay', { state: 'hidden', timeout: 3000 }).catch(() => {});

    const treeAfterView = await remoteTree(page);
    assert(treeAfterView === treeBefore, `${L}: viewing ไหล่ + zones wrote nothing to the stored tree`);

    // Record บ่า today (fake remote only): same row id, marks kept.
    await page.locator('#muscle-region-body [data-region-today="1"]').tap();
    await page.waitForTimeout(400);
    const saved = JSON.parse(await remoteTree(page));
    const rows = saved?.nodes?.filter((n) => n.id === 'r-traps-upper') || [];
    assert(rows.length === 1 && saved.cells?.[`r-traps-upper|${DATE_KEY}`] === 1, `${L}: recording บ่า stores today's ● on r-traps-upper`);
    assert(saved.cells?.[`r-traps-upper|${PAST}`] === 1, `${L}: earlier บ่า mark kept`);
    const userRowsKept = before.nodes.filter((n) => !n.id.startsWith('r-')).every((n) => saved.nodes.some((m) => m.id === n.id && m.name === n.name && m.parentId === n.parentId));
    assert(userRowsKept, `${L}: user custom rows untouched`);
    const cellsKept = Object.entries(before.cells || {}).every(([k, v]) => saved.cells?.[k] === v);
    assert(cellsKept, `${L}: existing marks untouched`);
    assert(!saved.nodes.some((n) => n.id === 'r-delt-scap'), `${L}: idle ไหล่หลัง-สะบัก row still not saved`);
    await page.evaluate(() => { document.getElementById('muscle-region-overlay').hidden = true; });
    await page.waitForTimeout(200);
    const mark = await page.evaluate((dk) => document.querySelector(`.mt-mark-btn[data-mark-node="r-traps-upper"][data-date="${dk}"]`)?.textContent.trim() || '', DATE_KEY);
    assert(mark === '●', `${L}: table shows ● on บ่า today`);
    await scrollToGroup(page, 'bg-shoulders');
    await shot(page, `${sch}-04-table-recorded`);
  } finally {
    const b = page.__pnoteBlockedExternal?.() || {};
    Object.keys(b).forEach((k) => { blockedTotals[k] = (blockedTotals[k] || 0) + (b[k] || 0); });
    await context.close();
  }
}

const { server, base } = await startServer();
const browser = await chromium.launch({ headless: true });
try {
  for (const sch of ['light', 'dark']) {
    try {
      await scheme(browser, base, sch);
    } catch (err) {
      failCount += 1;
      console.error(`FAIL: ${sch} suite threw`, err?.stack || err);
    }
  }
  assert(pageErrors.length === 0, `no page errors (${pageErrors.join(' | ').slice(0, 200)})`);
  const liveHits = (blockedTotals.firestoreGoogleapis || 0) + (blockedTotals.firebasestorage || 0) + (blockedTotals.storageGoogleapis || 0);
  assert(liveHits === 0, `0 Firestore / Storage requests (${JSON.stringify(blockedTotals)})`);
} finally {
  await browser.close();
  server.close();
}
console.log(`\n${okCount} ok / ${failCount} fail (build ${BUILD}, cdn fallbacks ${cdnFallbacks})`);
fs.writeFileSync(path.join(OUT, 'e2e-result.json'), JSON.stringify({ build: BUILD, ok: okCount, fail: failCount, pageErrors, blockedTotals, cdnFallbacks }, null, 2));
process.exit(failCount ? 1 : 0);
