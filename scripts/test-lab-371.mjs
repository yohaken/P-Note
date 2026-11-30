/**
 * Build 371 — Playwright lab results UI @ 390×844.
 * Fake remote only. Clock pinned to 29 Nov 2026 Asia/Bangkok.
 * Screenshots → .tmp-artifacts/b371-plan/shots/
 *
 *   node scripts/test-lab-371.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import {
  DATE_KEY,
  PINNED_ISO,
  pinDateInit,
  installPageClock,
  repinPageDate,
} from './pin-page-clock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const SHOTS = path.join(ROOT, '.tmp-artifacts/b371-plan/shots');
fs.mkdirSync(SHOTS, { recursive: true });
const extraShots = fs.existsSync('/workspace') ? '/workspace/pnote-shots' : null;
if (extraShots) fs.mkdirSync(extraShots, { recursive: true });

const require = createRequire(path.join(ROOT, 'package.json'));
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = await import(pathToFileURL(
    '/Users/peerapongyohaken/inews_local/node_modules/playwright/index.js',
  ).href));
}

const HTTP_DATE = 'Sun, 29 Nov 2026 05:00:00 GMT';
const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || '371';

const LAB_ID = 'lab_mx1ufrp9_1gua2y';
const MED_ID = 't_mx1uffq7_qiq3m9';

function baseCalorie(logbook) {
  return {
    version: 1,
    updatedAt: `${DATE_KEY}T12:00:00.000Z`,
    goalMode: 'fixed',
    fixedKcal: 2450,
    fixedProtG: 150,
    defaultBase: 1800,
    heightCm: 170,
    birthDate: '1990-01-01',
    sex: 'male',
    proteinFactor: 1.8,
    freqMeals: [],
    days: [
      {
        id: `day-${DATE_KEY}`,
        date: DATE_KEY,
        updatedAt: `${DATE_KEY}T06:00:00.000Z`,
        meals: ['2000,40'],
        weight: 82.4,
        waist: 80,
      },
      {
        id: 'day-2026-11-20',
        date: '2026-11-20',
        updatedAt: '2026-11-20T06:00:00.000Z',
        meals: ['1800,40'],
        weight: 82.0,
      },
    ],
    logbook,
  };
}

function exampleLocalData(logbook) {
  return {
    version: 9,
    updatedAt: `${DATE_KEY}T12:00:00.000Z`,
    tags: [],
    notes: [],
    workspaces: [{
      id: 'ws-general', name: 'งาน', order: 0,
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }],
    notepads: [],
    homePins: [],
    homePinsAt: '',
    deletions: { notes: {}, notepads: {}, updatedAt: '' },
    calorie: baseCalorie(logbook),
  };
}

function emptyLabLogbook() {
  return {
    v: 1,
    types: {
      [LAB_ID]: {
        at: 100,
        fields: [{ k: 'note', label: 'โน้ต', type: 'text' }],
        icon: 'lab',
        id: LAB_ID,
        lab: {
          linkType: MED_ID,
          trough: 'dayBefore',
          markers: [
            { k: 'tt', label: 'Total T', unit: 'ng/dL', lo: null, hi: null },
            { k: 'ft', label: 'Free T', unit: 'pg/mL', lo: null, hi: null },
            { k: 'e2', label: 'E2', unit: 'pg/mL', lo: null, hi: null },
            { k: 'hct', label: 'Hct', unit: '%', lo: null, hi: null },
            { k: 'psa', label: 'PSA', unit: 'ng/mL', lo: null, hi: null },
            { k: 'ldl', label: 'LDL', unit: 'mg/dL', lo: null, hi: null },
          ],
        },
        name: 'ตรวจเลือด',
        order: 0,
        tpl: 'lab',
      },
      [MED_ID]: {
        at: 90,
        fields: [
          { k: 'dose', label: 'โดส', step: 25, type: 'number', unit: 'mg' },
          { k: 'site', label: 'ที่ฉีด', options: ['glute-L', 'glute-R'], type: 'select' },
          { k: 'note', label: 'โน้ต', type: 'text' },
        ],
        icon: 'syringe',
        id: MED_ID,
        med: {
          ampMg: 250, doseMg: 250, every: 6, form: 'inject',
          qtyOptional: true, rotate: 'alternate', route: 'IM',
          sites: ['glute-L', 'glute-R'], phases: [],
        },
        name: 'Testoviron',
        order: 0,
        tpl: 'med',
      },
    },
    entries: {
      [`d_${MED_ID}_20261115`]: {
        at: 80, d: '2026-11-15', id: `d_${MED_ID}_20261115`,
        t: MED_ID, kind: 'dose', v: { dose: 250, site: 'glute-L' },
      },
      [`d_${MED_ID}_20261121`]: {
        at: 85, d: '2026-11-21', id: `d_${MED_ID}_20261121`,
        t: MED_ID, kind: 'dose', v: { dose: 250, site: 'glute-R' },
      },
      [`d_${MED_ID}_20261127`]: {
        at: 95, d: '2026-11-27', id: `d_${MED_ID}_20261127`,
        t: MED_ID, kind: 'dose', v: { dose: 250, site: 'glute-L' },
      },
    },
  };
}

function filledLabLogbook() {
  const lb = emptyLabLogbook();
  // One range for out-of-range color demos (Hct hi 52).
  lb.types[LAB_ID].lab.markers = lb.types[LAB_ID].lab.markers.map((m) => (
    m.k === 'hct' ? { ...m, hi: 52 } : m
  ));
  // 3 dates: blanks + oor on Hct + <0.1 qualifier.
  lb.entries.l_r2 = {
    at: 210, d: '2026-11-01', id: 'l_r2', t: LAB_ID,
    v: { tt: 610, ft: 14, e2: '<0.1', hct: 51, psa: 0.9 },
  };
  lb.entries.l_r3 = {
    at: 220, d: '2026-11-20', id: 'l_r3', t: LAB_ID,
    v: { tt: 700, hct: 54, ldl: 100 },
  };
  lb.entries.l_r4 = {
    at: 230, d: '2026-11-28', id: 'l_r4', t: LAB_ID,
    v: { tt: 680, ft: 15, hct: 53, psa: 1.0, ldl: 95 },
  };
  return lb;
}

function contentType(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'text/javascript; charset=utf-8';
  if (p.endsWith('.css')) return 'text/css; charset=utf-8';
  if (p.endsWith('.json')) return 'application/json';
  if (p.endsWith('.png')) return 'image/png';
  return 'application/octet-stream';
}

function startServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
        if (urlPath === '/') urlPath = '/note.html';
        const fp = path.join(FRONTEND, urlPath.replace(/^\//, ''));
        if (!fp.startsWith(FRONTEND) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
          res.writeHead(404, { Date: HTTP_DATE }); res.end('missing'); return;
        }
        res.writeHead(200, {
          'Content-Type': contentType(fp),
          'Cache-Control': 'no-store',
          Date: HTTP_DATE,
        });
        fs.createReadStream(fp).pipe(res);
      } catch (err) {
        res.writeHead(500, { Date: HTTP_DATE }); res.end(String(err));
      }
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
    server.on('error', reject);
  });
}

async function installSyncHook(context, localData, remoteData) {
  await context.addInitScript(pinDateInit, { pinnedIso: PINNED_ISO });
  await context.addInitScript((defaults) => {
    const remoteStore = { payload: JSON.parse(JSON.stringify(defaults.remoteData)) };
    const watchers = [];
    let deliverTimer = null;
    let commitCount = 0;
    window.__PNOTE_SYNC_TEST__ = {
      skipAuth: true,
      online: true,
      commitCount: () => commitCount,
      getUser: () => ({ uid: 'sync-test-user', isAnonymous: true }),
      getRemote: () => remoteStore.payload,
      commitRemote: (_id, payload) => {
        commitCount += 1;
        remoteStore.payload = JSON.parse(JSON.stringify(payload));
      },
      setRemote: (payload) => {
        remoteStore.payload = JSON.parse(JSON.stringify(payload));
      },
      deliverSnapshot: () => {
        const data = JSON.parse(JSON.stringify(window.__PNOTE_SYNC_TEST__.getRemote()));
        watchers.forEach((cb) => { try { cb(data); } catch { /* */ } });
      },
      watchRemoteNotes: (_spaceId, onData) => {
        watchers.push(onData);
        deliverTimer = setTimeout(() => {
          onData(JSON.parse(JSON.stringify(window.__PNOTE_SYNC_TEST__.getRemote())));
        }, 40);
        return () => { if (deliverTimer) clearTimeout(deliverTimer); };
      },
      pushRemoteNotesMerged: async (spaceId, resolveMerged) => {
        const remote = window.__PNOTE_SYNC_TEST__.getRemote(spaceId);
        const decision = resolveMerged(remote);
        if (!decision || decision.write === false) {
          return { written: false, data: decision?.data != null ? decision.data : remote, remote, flushedIds: null };
        }
        const payload = JSON.parse(JSON.stringify(decision.data));
        window.__PNOTE_SYNC_TEST__.commitRemote(spaceId, payload);
        return { written: true, data: payload, remote, flushedIds: null };
      },
    };
    try {
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        get() { return true; },
      });
    } catch { /* */ }
    try {
      localStorage.setItem('pnote_gate', 'v2:ok');
      localStorage.setItem('pnote_active_build',
        document.querySelector('meta[name="pnote-build"]')?.content || defaults.build);
      sessionStorage.removeItem('pnote_just_locked');
      localStorage.setItem('pnote_local_data', JSON.stringify(defaults.localData));
      localStorage.removeItem('pnote_pending_writes');
      localStorage.removeItem('pnote_cloud_pending');
      localStorage.removeItem('pnote_logbook_shadow');
      localStorage.removeItem('pnote_lab_ui');
    } catch { /* */ }
  }, {
    localData,
    remoteData,
    build: BUILD,
  });
}

async function openLabs(page) {
  await page.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 });
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  await page.click('[data-hormone-seg="labs"]');
  await page.waitForSelector('.lab-pane, .lab-summary', { timeout: 10000 });
}

async function hideToasts(page) {
  await page.evaluate(() => {
    const action = document.getElementById('action-toast');
    if (action) { action.hidden = true; action.classList.remove('visible'); }
    const sync = document.getElementById('sync-saved-overlay');
    if (sync) sync.hidden = true;
    document.querySelectorAll('.hcal-toast').forEach((el) => el.remove());
  });
}

async function waitToastsGone(page, timeout = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const visible = await page.evaluate(() => {
      const action = document.getElementById('action-toast');
      const sync = document.getElementById('sync-saved-overlay');
      const actionOn = action && !action.hidden && action.classList.contains('visible');
      const syncOn = sync && !sync.hidden;
      return Boolean(actionOn || syncOn || document.querySelector('.hcal-toast'));
    });
    if (!visible) {
      await page.waitForTimeout(80);
      return;
    }
    await page.waitForTimeout(120);
  }
  await hideToasts(page);
}

/** Real phone-frame viewport shot @ 390×844 (not an element crop). */
async function shot(page, name) {
  await waitToastsGone(page);
  await hideToasts(page);
  const dest = path.join(SHOTS, name);
  await page.screenshot({ path: dest, fullPage: false });
  if (extraShots) fs.copyFileSync(dest, path.join(extraShots, name));
  console.log('shot:', dest);
}

function phoneContext(browser) {
  return browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'th-TH',
    timezoneId: 'Asia/Bangkok',
  });
}

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

const blockedHosts = [];
const { server, base } = await startServer();
const browser = await chromium.launch({ headless: true });

try {
  // --- Empty state ---
  {
    const context = await phoneContext(browser);
    await context.route('**/*', async (route) => {
      const url = route.request().url();
      if (/firestore\.googleapis\.com|identitytoolkit|\/api\/auth\/pin/.test(url)) {
        blockedHosts.push(url);
        return route.abort();
      }
      return route.continue();
    });
    const emptyLb = emptyLabLogbook();
    const local = exampleLocalData(emptyLb);
    const remote = exampleLocalData(emptyLb);
    remote.updatedAt = '2026-11-01T00:00:00.000Z';
    await installSyncHook(context, local, remote);
    const page = await context.newPage();
    await installPageClock(page, PINNED_ISO);
    await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded' });
    await repinPageDate(page, PINNED_ISO);
    await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__?.skipAuth === true, null, { timeout: 10000 });
    const pinToday = await page.evaluate(() => new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date()));
    assert(pinToday === DATE_KEY, `page today pinned ${DATE_KEY} (got ${pinToday})`);
    await openLabs(page);
    const bodyText = await page.locator('.lab-pane').innerText();
    assert(bodyText.includes('ยังไม่มีผลตรวจ') || bodyText.includes('บันทึกผลครั้งแรก') || bodyText.includes('บันทึกผลตรวจ'),
      'empty state copy');
    assert(bodyText.includes('ข้อมูลส่วนตัว ไม่ใช่คำแนะนำทางการแพทย์ ปรึกษาแพทย์'), 'disclaimer visible');
    assert(bodyText.includes('เพิ่มค่า'), 'Thai + เพิ่มค่า');
    assert(bodyText.includes('ยังไม่ได้ตั้งช่วงค่า'), 'setup-range hint when no lo/hi');
    // Scroll sheet to top so summary + empty state fill the phone frame; dock stays at bottom.
    await page.evaluate(() => {
      const sheet = document.getElementById('calorie-hormone-sheet');
      if (sheet) sheet.scrollTop = 0;
    });
    await shot(page, '38x-lab-empty.png');
    await context.close();
  }

  // --- Filled table / form / trend ---
  {
    const context = await phoneContext(browser);
    await context.route('**/*', async (route) => {
      const url = route.request().url();
      if (/firestore\.googleapis\.com|identitytoolkit|\/api\/auth\/pin/.test(url)) {
        blockedHosts.push(url);
        return route.abort();
      }
      return route.continue();
    });
    const filled = filledLabLogbook();
    const local = exampleLocalData(filled);
    const remote = exampleLocalData(filled);
    remote.updatedAt = '2026-11-01T00:00:00.000Z';
    await installSyncHook(context, local, remote);
    const page = await context.newPage();
    await installPageClock(page, PINNED_ISO);
    await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded' });
    await repinPageDate(page, PINNED_ISO);
    await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__?.skipAuth === true, null, { timeout: 10000 });
    await openLabs(page);

    await page.waitForSelector('.lab-table', { timeout: 10000 });
    const summaryText = await page.locator('.lab-summary').innerText();
    assert(summaryText.includes('ข้อมูลส่วนตัว ไม่ใช่คำแนะนำทางการแพทย์ ปรึกษาแพทย์'), 'summary disclaimer');
    assert(/ครั้งหน้า|ล่าสุด|ครบรอบ/.test(summaryText), 'summary next/latest copy');
    await page.evaluate(() => {
      const sheet = document.getElementById('calorie-hormone-sheet');
      if (sheet) sheet.scrollTop = 0;
      document.querySelector('.lab-summary')?.scrollIntoView({ block: 'start' });
    });
    await shot(page, '38x-lab-summary.png');

    const scrollInfo = await page.evaluate(() => {
      const sc = document.querySelector('.lab-table-scroll');
      const mk = document.querySelector('th.lab-mk, td.lab-mk');
      if (!sc || !mk) return null;
      const before = mk.getBoundingClientRect().left;
      sc.scrollLeft = 200;
      const after = mk.getBoundingClientRect().left;
      return {
        scrollWidth: sc.scrollWidth,
        clientWidth: sc.clientWidth,
        before,
        after,
        sticky: Math.abs(before - after) < 1,
      };
    });
    // Build 374: prefer fit at 390; keep sticky if multi-col scroll is still needed.
    assert(scrollInfo, 'lab-table-scroll present');
    const needsScroll = scrollInfo.scrollWidth > scrollInfo.clientWidth + 1;
    if (needsScroll) {
      assert(scrollInfo.sticky, 'marker column sticky when scrolling');
      console.log('ok: lab table scrolls horizontally (sticky ok)');
    } else {
      console.log('ok: lab table fits without horizontal scroll');
    }

    const hiCount = await page.locator('.lab-cell--hi').count();
    assert(hiCount >= 1, `out-of-range hi cell present (${hiCount})`);
    const blankCount = await page.locator('.lab-cell--blank, .lab-cell-btn:has-text("·")').count();
    assert(blankCount >= 1, 'blank cells present');
    const rawQual = await page.locator('.lab-cell-v', { hasText: '<0.1' }).count();
    assert(rawQual >= 1, '<0.1 shown raw');
    const unrangedHi = await page.evaluate(() => {
      const cells = [...document.querySelectorAll('[data-lab-mk="tt"]')];
      return cells.some((b) => b.closest('.lab-cell--hi, .lab-cell--lo'));
    });
    assert(!unrangedHi, 'unranged markers never colored');

    const newestHeader = await page.locator('.lab-col-btn').first().innerText();
    assert(/หลังฉีด|mg/.test(newestHeader), `header shows หลังฉีด/mg (got ${newestHeader.replace(/\s+/g, ' ')})`);

    const catBtn = page.locator('[data-lab-toggle-cat="horm"]').first();
    if (await catBtn.count()) {
      await catBtn.click();
      await page.waitForTimeout(100);
      const hidden = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('[data-lab-mk-trend="tt"]')];
        return rows.length === 0;
      });
      assert(hidden, 'collapsing category hides rows');
      await catBtn.click();
    }

    await page.evaluate(() => {
      const sheet = document.getElementById('calorie-hormone-sheet');
      if (sheet) sheet.scrollTop = 0;
      document.querySelector('.lab-table')?.scrollIntoView({ block: 'start' });
    });
    await shot(page, '38x-lab-table.png');

    const small = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('.lab-pane button, .lab-pane input')];
      return nodes
        .filter((n) => n.offsetParent !== null)
        .map((n) => {
          const r = n.getBoundingClientRect();
          return { w: r.width, h: r.height, t: (n.innerText || n.getAttribute('aria-label') || '').slice(0, 40) };
        })
        .filter((x) => x.w < 44 || x.h < 44);
    });
    assert(small.length === 0, `44px hit targets (bad: ${JSON.stringify(small.slice(0, 3))})`);

    // form — flex footer บันทึก always above calorie-topnav; show header + fields.
    await page.locator('[data-lab-add-result]').click();
    await page.waitForSelector('#hormone-lab-result-form', { timeout: 8000 });
    const formText = await page.locator('.hormone-form-pane').innerText();
    assert(formText.includes('บันทึกผลตรวจ') || formText.includes('แก้ไขผลตรวจ'), 'form title Thai');
    await page.evaluate(() => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      const sheet = document.getElementById('calorie-hormone-sheet');
      if (sheet) sheet.scrollTop = 0;
      document.querySelector('.lab-result-scroll')?.scrollTo?.(0, 0);
    });
    await page.waitForTimeout(150);
    const saveGeom = await page.evaluate(() => {
      const btn = document.querySelector('.lab-save-bar button[type="submit"]');
      const nav = document.getElementById('calorie-topnav');
      const head = document.querySelector('.lab-result-wrap .hormone-title');
      if (!btn) return { ok: false, reason: 'no-btn' };
      const r = btn.getBoundingClientRect();
      const n = nav?.getBoundingClientRect();
      const h = head?.getBoundingClientRect();
      const aboveNav = !n || n.height < 1 || r.bottom <= n.top + 2;
      const headOk = !h || (h.top >= 0 && h.bottom > 0 && h.bottom < r.top);
      return {
        ok: r.height > 0 && r.top >= 0 && aboveNav && headOk,
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        navTop: n ? Math.round(n.top) : null,
        headTop: h ? Math.round(h.top) : null,
        text: (btn.textContent || '').trim(),
      };
    });
    assert(saveGeom.ok && /บันทึก/.test(saveGeom.text || ''),
      `บันทึก visible above calorie dock (got ${JSON.stringify(saveGeom)})`);
    await shot(page, '38x-lab-form.png');

    // Enter on marker input must move focus, not submit.
    await page.locator('.hormone-lab-val[data-mk="tt"]').fill('690');
    await page.locator('.hormone-lab-val[data-mk="tt"]').press('Enter');
    const focusedMk = await page.evaluate(() => document.activeElement?.getAttribute?.('data-mk') || '');
    assert(focusedMk && focusedMk !== 'tt', `Enter moves to next input (focused ${focusedMk})`);
    assert(await page.locator('#hormone-lab-result-form').count() === 1, 'Enter did not submit form');

    await page.fill('#hormone-lab-result-date', DATE_KEY);
    await page.locator('.lab-save-bar button[type="submit"]').click();
    await page.waitForSelector('.lab-table', { timeout: 8000 });
    await waitToastsGone(page);
    const firstCol = await page.locator('.lab-col-btn').first().innerText();
    assert(firstCol.includes('29') || firstCol.includes('พ.ย') || firstCol.includes('ย.'), 'newest column first after save');

    await page.locator('[data-lab-add-marker]').click();
    await page.waitForSelector('.lab-marker-sheet', { timeout: 8000 });
    const nameInput = page.locator('#hormone-lab-mk-label');
    if (await nameInput.count()) {
      await nameInput.fill('Zinc');
      await page.locator('#hormone-lab-marker-form button[type="submit"]').click();
      await page.waitForTimeout(400);
    }
    if (await page.locator('.lab-marker-sheet').count()) {
      const lhChip = page.locator('[data-lab-catalog-add="lh"]');
      if (await lhChip.count()) {
        await lhChip.click();
        await page.waitForTimeout(300);
      }
    }
    if (await page.locator('.lab-table').count() === 0) {
      await page.locator('#hormone-form-back').click();
      await page.waitForSelector('.lab-table', { timeout: 8000 });
    }

    await page.locator('[data-lab-mk-trend="tt"]').first().click();
    await page.waitForSelector('.lab-trend-sheet', { timeout: 8000 });
    const trendHasSvg = await page.locator('.lab-trend-sheet svg').count();
    assert(trendHasSvg >= 1, 'trend sheet has svg');
    const trendText = await page.locator('.lab-trend-sheet').innerText();
    assert(/%|Δ|▲|▼|＝/.test(trendText), 'trend shows Δ/%');
    await waitToastsGone(page);
    await page.evaluate(() => {
      const sheet = document.getElementById('calorie-hormone-sheet');
      if (sheet) sheet.scrollTop = 0;
    });
    await shot(page, '38x-lab-trend.png');
    await page.locator('.lab-trend-sheet button:has-text("ปิด")').click();

    await context.close();
  }

  assert(blockedHosts.length === 0, `no live firebase/pin calls (got ${blockedHosts.length})`);
} finally {
  await browser.close();
  server.close();
}

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall lab-371 playwright checks passed');
console.log('shots:', SHOTS);
