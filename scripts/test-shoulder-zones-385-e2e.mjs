/**
 * Build 385 — shoulder zones in the muscle tab, Playwright 390×844 light + dark.
 * Fake in-page remote only (skipAuth); Storage / Firestore aborted and counted.
 * Exercise photos: read-only GETs to the jsDelivr CDN are allowed (falls back to a tiny PNG).
 * Clock via pin-page-clock (never page.clock).
 *
 *   node scripts/test-shoulder-zones-385-e2e.mjs
 *
 * Shots → .tmp-artifacts/shoulder4/shots
 */
import fs from 'node:fs';
import path from 'node:path';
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

const OUT = path.join(ROOT, '.tmp-artifacts/shoulder4');
const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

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
      mapP: body?.querySelectorAll('.bm-svg .bm-p').length || 0,
      mapRegions: [...new Set([...(body?.querySelectorAll('.bm-svg [data-region]') || [])].map((p) => p.dataset.region))],
      litRegions: [...new Set([...(body?.querySelectorAll('.bm-svg .bm-p') || [])].map((p) => p.dataset.region))].sort(),
    };
  });
}

async function scheme(browser, base, sch) {
  const L = `390x844-${sch}`;
  const { context, page } = await boot(browser, exampleLocalData381({ variant: 'default' }), { width: 390, height: 844, colorScheme: sch });
  // Multi-account gate (382+): the 376 hook's anonymous user never hydrates; act as the owner on the fake remote.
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
    assert(!treeBefore.includes('"r-delt-scap"'), `${L}: stored tree (pre-385 shape) has no ไหล่หลัง-สะบัก row`);

    await openMuscle(page);
    await scrollTableIntoView(page);
    const exp0 = await page.evaluate(() => document.querySelector('.mt-name-btn[data-node-id="bg-shoulders"]')?.getAttribute('aria-expanded'));
    if (exp0 !== 'true') await tapNameBtn(page, 'bg-shoulders');
    await page.waitForSelector('tr.mt-row[data-parent-id="bg-shoulders"]');
    const rows = await page.evaluate(() => [...document.querySelectorAll('#muscle-table tr.mt-row[data-parent-id="bg-shoulders"]')].map((tr) => {
      const btn = tr.querySelector('.mt-name-btn');
      return {
        id: tr.dataset.nodeId,
        name: tr.querySelector('.mt-name-text')?.textContent.replace(/\s+/g, '') || '',
        h: btn ? btn.getBoundingClientRect().height : 0,
      };
    }));
    const zoneRows = rows.filter((r) => r.id.startsWith('r-'));
    assert(JSON.stringify(zoneRows.map((r) => r.name)) === JSON.stringify(['ไหล่หน้า', 'ไหล่ข้าง', 'ไหล่หลัง', 'ไหล่หลัง-สะบัก', 'บ่า']),
      `${L}: ไหล่ shows 5 zone rows incl. บ่า since 386 (${zoneRows.map((r) => r.name).join(' / ')})`);
    assert(!rows.some((r) => r.name === 'ไหล่กลาง'), `${L}: no duplicate ไหล่กลาง row`);
    assert(zoneRows.every((r) => r.h >= 44), `${L}: zone row targets ≥ 44px (${zoneRows.map((r) => Math.round(r.h)).join(',')})`);
    await page.evaluate(() => {
      const host = document.getElementById('muscle-scroll');
      const tr = document.querySelector('tr.mt-row[data-node-id="bg-shoulders"]');
      if (host && tr) host.scrollTop += tr.getBoundingClientRect().top - host.getBoundingClientRect().top - 60;
    });
    await shot(page, `${sch}-01-table-shoulders`);
    const tblAudit = await auditOverflowAndType(page, ['#muscle-table tr[data-parent-id="bg-shoulders"]'], 390);
    assert(tblAudit.tiny.length === 0, `${L}: zone rows text ≥ 12px (${JSON.stringify(tblAudit.tiny).slice(0, 160)})`);

    const want = {
      'delt-front': { name: 'ไหล่หน้า', img: 'Dumbbell_Shoulder_Press' },
      'delt-side': { name: 'ไหล่ข้าง', img: 'Standing_Barbell_Press_Behind_Neck', aka: 'ไหล่กลาง' },
      'delt-rear': { name: 'ไหล่หลัง', img: 'Reverse_Machine_Flyes' },
      'delt-scap': { name: 'ไหล่หลัง-สะบัก', img: 'Face_Pull' },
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
      assert(z.mapP > 0, `${L}: ${w.name} body map highlights (${z.mapP} parts)`);
      const lit = rid === 'delt-scap' ? ['delt-rear', 'mid-back'] : [rid];
      assert(JSON.stringify(z.litRegions) === JSON.stringify(lit), `${L}: ${w.name} lights ${lit.join('+')} (${z.litRegions.join('+')})`);
      assert(!z.mapRegions.includes('delt-scap') && z.mapRegions.includes('delt-rear') && z.mapRegions.includes('mid-back'), `${L}: ${w.name} body map parts keep their owners`);
      const audit = await auditOverflowAndType(page, ['#muscle-region-overlay .mr-sheet'], 390);
      assert(audit.tiny.length === 0, `${L}: ${w.name} sheet text ≥ 12px (${JSON.stringify([...new Set(audit.tiny.map((t) => t.cls + "@" + t.fs))])})`);
      assert(audit.overflow.length === 0, `${L}: ${w.name} sheet no overflow (${JSON.stringify(audit.overflow).slice(0, 160)})`);
      if (rid === 'delt-scap' || rid === 'delt-side') await shot(page, `${sch}-02-zone-${rid}`);
    }

    // Tap a move chip → existing guide detail; tap the picture → the representative move.
    await openZone(page, 'delt-scap');
    await page.locator('#muscle-region-body .mr-zone-move').nth(1).tap();
    await page.waitForSelector('#muscle-picker-overlay:not([hidden])', { timeout: 5000 });
    const detail1 = await page.evaluate(() => document.getElementById('muscle-picker-overlay')?.innerText || '');
    assert(/Cable Rope Rear-Delt Rows|เคเบิลเชือกโรว์ไหล่หลัง/.test(detail1), `${L}: move chip opens guide detail (rope rear-delt row)`);
    await shot(page, `${sch}-03-guide-detail-from-chip`);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#muscle-picker-overlay', { state: 'hidden', timeout: 3000 }).catch(() => {});
    await page.locator('#muscle-region-body .mr-zone-pic').tap();
    await page.waitForSelector('#muscle-picker-overlay:not([hidden])', { timeout: 5000 });
    const detail2 = await page.evaluate(() => document.getElementById('muscle-picker-overlay')?.innerText || '');
    assert(/Face pull|Face Pull|เฟซพูล/.test(detail2), `${L}: zone picture opens Face Pull guide`);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#muscle-picker-overlay', { state: 'hidden', timeout: 3000 }).catch(() => {});

    const treeAfterView = await remoteTree(page);
    assert(treeAfterView === treeBefore, `${L}: viewing zones wrote nothing to the stored tree`);

    // Record by zone (fake remote only): ● หลัก on ไหล่หลัง-สะบัก today.
    await page.locator('#muscle-region-body [data-region-today="1"]').tap();
    await page.waitForTimeout(400);
    const saved = JSON.parse(await remoteTree(page));
    assert(saved?.nodes?.some((n) => n.id === 'r-delt-scap' && n.parentId === 'bg-shoulders')
      && saved.cells?.[`r-delt-scap|${DATE_KEY}`] === 1, `${L}: recording the zone stores its row + today's ●`);
    const before = JSON.parse(treeBefore);
    const userRowsKept = before.nodes.filter((n) => !n.id.startsWith('r-')).every((n) => saved.nodes.some((m) => m.id === n.id && m.name === n.name));
    assert(userRowsKept, `${L}: user custom rows untouched`);
    const cellsKept = Object.entries(before.cells || {}).every(([k, v]) => saved.cells?.[k] === v);
    assert(cellsKept, `${L}: existing marks untouched`);
    await page.evaluate(() => { document.getElementById('muscle-region-overlay').hidden = true; });
    await page.waitForTimeout(200);
    const mark = await page.evaluate((dk) => document.querySelector(`.mt-mark-btn[data-mark-node="r-delt-scap"][data-date="${dk}"]`)?.textContent.trim() || '', DATE_KEY);
    assert(mark === '●', `${L}: table shows ● on ไหล่หลัง-สะบัก today`);
    await page.evaluate(() => {
      const host = document.getElementById('muscle-scroll');
      const tr = document.querySelector('tr.mt-row[data-node-id="bg-shoulders"]');
      if (host && tr) host.scrollTop += tr.getBoundingClientRect().top - host.getBoundingClientRect().top - 60;
    });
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
