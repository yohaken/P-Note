/**
 * Build 371 — realistic end-user trial on TEST data only.
 * Playwright 390×844, clock 29 Nov 2026 Asia/Bangkok, fake remote only.
 *
 *   node scripts/test-lab-371-trial.mjs
 *
 * Shots → .tmp-artifacts/b371-plan/shots/39x-trial-*.png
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

let failed = 0;
const notes = [];
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}
function note(msg) {
  notes.push(msg);
  console.log('note:', msg);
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

/** Live-shaped shell: Testoviron + ตรวจเลือด (6 markers, no results). */
function liveShellLogbook() {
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
          note: 'IM ก้น · ยังไม่นับจำนวนแอมป์',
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
    calorie: {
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
      ],
      logbook,
    },
  };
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

/** Today's dose count + visible history dose rows for a med (DATE_KEY). */
async function todayDoseAudit(page, medId, dateKey = DATE_KEY) {
  return page.evaluate(({ mid, dk }) => {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date());
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    const doses = Object.values(lb.entries || {}).filter((e) => e && !e.del && e.t === mid
      && (e.kind === 'dose' || (!e.kind && e.v?.dose != null)));
    const todayDoses = doses.filter((e) => e.d === dk);
    const card = document.querySelector(`.hormone-med-card[data-med-id="${mid}"]`);
    const histRows = [...(card?.querySelectorAll('.hormone-hist-row') || [])];
    const histDoseRows = histRows.filter((row) => {
      if (row.hasAttribute('data-hormone-symptom')) return false;
      const txt = row.textContent || '';
      // Thai short date for dk, e.g. "จ. 29 พ.ย."
      const [y, m, d] = dk.split('-').map(Number);
      const months = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
        'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
      const needle = `${d} ${months[m]}`;
      return txt.includes(needle);
    });
    return {
      wallToday: today,
      logbookCount: todayDoses.length,
      histDoseRows: histDoseRows.length,
      dates: doses.map((e) => e.d).sort(),
      ids: todayDoses.map((e) => e.id).sort(),
    };
  }, { mid: medId, dk: dateKey });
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

async function waitToastsGone(page, timeout = 8000) {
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
      await page.waitForTimeout(100);
      return;
    }
    await page.waitForTimeout(150);
  }
  await hideToasts(page);
}

async function shot(page, name) {
  await waitToastsGone(page);
  await hideToasts(page);
  const dest = path.join(SHOTS, name);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('shot:', dest);
}

async function openHormone(page) {
  await page.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 });
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
}

async function goSeg(page, seg) {
  await page.click(`[data-hormone-seg="${seg}"]`);
  await page.waitForTimeout(200);
}

async function fillLabResult(page, { date, values, noteText = '' }) {
  await page.locator('[data-lab-add-result]').click();
  await page.waitForSelector('#hormone-lab-result-form', { timeout: 8000 });
  await page.fill('#hormone-lab-result-date', date);
  for (const [k, v] of Object.entries(values)) {
    const inp = page.locator(`.hormone-lab-val[data-mk="${k}"]`);
    if (await inp.count()) await inp.fill(String(v));
  }
  if (noteText) await page.fill('#hormone-lab-result-note', noteText);
  // Ensure บันทึก is reachable
  await page.evaluate(() => {
    document.querySelector('.lab-save-bar')?.scrollIntoView({ block: 'end' });
  });
  await page.locator('.lab-save-bar button[type="submit"]').click();
  await page.waitForSelector('.lab-table, .lab-pane', { timeout: 8000 });
  await waitToastsGone(page);
}

async function skipSymptomIfPresent(page) {
  if (await page.locator('#hormone-sym-skip').count()) {
    await page.click('#hormone-sym-skip');
    await page.waitForTimeout(200);
  }
  if (await page.locator('#hormone-symptom-form').count()) {
    // leave via skip/back if available
    const skip = page.locator('#hormone-sym-skip');
    if (await skip.count()) await skip.click();
  }
}

const blockedHosts = [];
const dialogs = [];
const dialogCtl = { next: 'accept' };

const { server, base } = await startServer();
const browser = await chromium.launch({ headless: true });

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'th-TH',
    timezoneId: 'Asia/Bangkok',
  });
  await context.route('**/*', async (route) => {
    const url = route.request().url();
    if (/firestore\.googleapis\.com|identitytoolkit|\/api\/auth\/pin/.test(url)) {
      blockedHosts.push(url);
      return route.abort();
    }
    return route.continue();
  });

  const shell = liveShellLogbook();
  const local = exampleLocalData(shell);
  const remote = exampleLocalData(shell);
  remote.updatedAt = '2026-11-01T00:00:00.000Z';
  await installSyncHook(context, local, remote);

  const page = await context.newPage();
  await installPageClock(page, PINNED_ISO);
  page.on('dialog', async (d) => {
    const msg = d.message();
    dialogs.push(msg);
    const accept = dialogCtl.next === 'accept';
    dialogCtl.next = 'accept';
    if (accept) await d.accept();
    else await d.dismiss();
  });

  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded' });
  await repinPageDate(page, PINNED_ISO);
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__?.skipAuth === true, null, { timeout: 10000 });
  const clockCheck = await page.evaluate(() => {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date());
    return { today, ms: Date.now(), ctor: new Date().toISOString() };
  });
  assert(clockCheck.today === DATE_KEY,
    `page today pinned ${DATE_KEY} (got ${JSON.stringify(clockCheck)})`);
  await openHormone(page);

  // ========== 1. Blood tests ==========
  await goSeg(page, 'labs');
  await page.waitForSelector('.lab-pane, .lab-summary', { timeout: 10000 });
  assert(
    (await page.locator('.lab-pane').innerText()).includes('ยังไม่มีผลตรวจ')
      || (await page.locator('.lab-pane').innerText()).includes('บันทึกผล'),
    'start empty labs',
  );

  await fillLabResult(page, {
    date: '2026-11-01',
    values: { tt: 610, ft: 14, e2: '<0.1', hct: 51, psa: 0.9 },
  });
  await fillLabResult(page, {
    date: '2026-11-20',
    values: { tt: 700, hct: 54, ldl: 100 },
  });
  await fillLabResult(page, {
    date: '2026-11-28',
    values: { tt: 680, ft: 15, hct: 53, psa: 1.0, ldl: 95 },
  });

  // Custom marker
  await page.locator('[data-lab-add-marker]').click();
  await page.waitForSelector('.lab-marker-sheet, #hormone-lab-marker-form', { timeout: 8000 });
  await page.fill('#hormone-lab-mk-label', 'Zinc');
  const unitInp = page.locator('#hormone-lab-mk-unit');
  if (await unitInp.count()) await unitInp.fill('µg/dL');
  await page.locator('#hormone-lab-marker-form button[type="submit"]').click();
  await page.waitForTimeout(400);
  if (await page.locator('.lab-marker-sheet').count()) {
    await page.locator('#hormone-form-back').click().catch(() => {});
  }
  await page.waitForSelector('.lab-table, .lab-pane', { timeout: 8000 });
  await waitToastsGone(page);
  assert((await page.locator('.lab-pane').innerText()).includes('Zinc'), 'custom marker Zinc added');

  // Set Hct range via trend → แก้ไขค่า
  await page.locator('[data-lab-mk-trend="hct"]').first().click();
  await page.waitForSelector('.lab-trend-sheet', { timeout: 8000 });
  await page.locator('[data-lab-marker-edit="hct"]').click();
  await page.waitForSelector('#hormone-lab-mk-hi', { timeout: 8000 });
  await page.fill('#hormone-lab-mk-hi', '52');
  await page.locator('#hormone-lab-marker-form button[type="submit"]').click();
  await page.waitForTimeout(400);
  // may land on trend or list
  if (await page.locator('.lab-trend-sheet').count()) {
    await page.locator('.lab-trend-sheet button:has-text("ปิด")').click();
  }
  if (await page.locator('#hormone-form-back').count() && !(await page.locator('.lab-table').count())) {
    await page.locator('#hormone-form-back').click();
  }
  await page.waitForSelector('.lab-table', { timeout: 8000 });
  await waitToastsGone(page);

  const hiCount = await page.locator('.lab-cell--hi').count();
  assert(hiCount >= 1, `Hct out-of-range colored (${hiCount})`);
  const ttColored = await page.evaluate(() => [...document.querySelectorAll('[data-lab-mk="tt"]')]
    .some((b) => b.closest('.lab-cell--hi, .lab-cell--lo')));
  assert(!ttColored, 'unranged markers not colored');
  const blankOk = await page.locator('.lab-cell--blank, .lab-cell-btn:has-text("·")').count();
  assert(blankOk >= 1, 'blank cells present');
  const hasArrow = await page.evaluate(() => /▲|▼|＝/.test(document.querySelector('.lab-pane')?.innerText || ''));
  assert(hasArrow, 'comparison arrows visible');

  await page.evaluate(() => {
    const sheet = document.getElementById('calorie-hormone-sheet');
    if (sheet) sheet.scrollTop = 0;
    document.querySelector('.lab-table')?.scrollIntoView({ block: 'start' });
  });
  await shot(page, '39x-trial-table.png');

  await page.evaluate(() => {
    document.querySelector('.lab-summary')?.scrollIntoView({ block: 'start' });
  });
  const summaryTxt = await page.locator('.lab-summary').innerText();
  assert(summaryTxt.includes('ข้อมูลส่วนตัว ไม่ใช่คำแนะนำทางการแพทย์'), 'summary disclaimer');
  assert(/นอกช่วง|ครั้งหน้า|ครบรอบ|ล่าสุด/.test(summaryTxt), 'summary has tips');
  await shot(page, '39x-trial-summary.png');

  // Trend
  await page.locator('[data-lab-mk-trend="tt"]').first().click();
  await page.waitForSelector('.lab-trend-sheet', { timeout: 8000 });
  await waitToastsGone(page);
  await page.evaluate(() => {
    const sheet = document.getElementById('calorie-hormone-sheet');
    if (sheet) sheet.scrollTop = 0;
  });
  await shot(page, '39x-trial-trend.png');
  await page.locator('.lab-trend-sheet button:has-text("ปิด")').click();

  // Optional: set 12-week interval — next date must move off trough-only พ. 2 ธ.ค.
  const beforeInterval = await page.locator('.lab-summary').innerText();
  note(`pre-12w tip: ${beforeInterval.split('\n').slice(0, 3).join(' | ')}`);
  await page.locator('[data-lab-edit-settings]').click();
  await page.waitForSelector('#hormone-lab-type-form', { timeout: 8000 });
  const week12 = page.locator('[data-lab-interval="12"]');
  if (await week12.count()) {
    await week12.click();
    await page.locator('#hormone-lab-type-form button[type="submit"]').click();
    await page.waitForSelector('.lab-pane, .lab-summary', { timeout: 8000 });
    await waitToastsGone(page);
    const afterInterval = await page.locator('.lab-summary').innerText();
    const tipLine = (afterInterval.split('\n').map((l) => l.trim()).find((l) => /ครั้งหน้า|ครบรอบ/.test(l)) || '');
    assert(/ครั้งหน้า|ครบรอบ|สัปดาห์/.test(afterInterval), 'next-test after 12w interval');
    assert(!/2 ธ\.ค/.test(tipLine) && !/2026-12-02/.test(afterInterval),
      `12w next-test left trough-only พ. 2 ธ.ค. (tip: ${tipLine || afterInterval.slice(0, 120)})`);
    // last 28 พ.ย. + 84d → floor 20 ก.พ.; first trough on/after = พ. 24 ก.พ.
    assert(/24 ก\.พ/.test(tipLine) || /24 ก\.พ/.test(afterInterval),
      `12w next-test พ. 24 ก.พ. (tip: ${tipLine || afterInterval.slice(0, 160)})`);
    note(`interval tip: ${tipLine || afterInterval.split('\n').slice(0, 4).join(' | ')}`);
    await page.evaluate(() => {
      const sheet = document.getElementById('calorie-hormone-sheet');
      if (sheet) sheet.scrollTop = 0;
      document.querySelector('.lab-summary')?.scrollIntoView({ block: 'start' });
    });
    await shot(page, '39x-trial-next-12w.png');
  } else {
    await page.locator('#hormone-form-back').click();
    note('12-week chip missing — skipped interval');
  }

  // Form shot (new result)
  await page.locator('[data-lab-add-result]').click();
  await page.waitForSelector('#hormone-lab-result-form', { timeout: 8000 });
  await page.evaluate(() => {
    document.querySelector('.lab-result-scroll')?.scrollTo?.(0, 0);
  });
  const saveVis = await page.evaluate(() => {
    const btn = document.querySelector('.lab-save-bar button[type="submit"]');
    const nav = document.getElementById('calorie-topnav');
    if (!btn) return false;
    const r = btn.getBoundingClientRect();
    const n = nav?.getBoundingClientRect();
    const aboveNav = !n || n.height < 1 || r.bottom <= n.top + 3;
    return r.height > 0 && r.top >= 0 && aboveNav;
  });
  assert(saveVis, 'trial form บันทึก visible above dock');
  await shot(page, '39x-trial-form.png');
  await page.locator('#hormone-form-back').click();
  await page.waitForSelector('.lab-table', { timeout: 8000 });

  // ========== 2. Oral med (daily, with stock) + vitamin (daily, no stock) ==========
  await goSeg(page, 'meds');
  await page.click('#hormone-add-btn');
  await page.waitForSelector('#hormone-drug-form', { timeout: 8000 });
  await page.click('[data-form-mode="oral"]');
  await page.fill('#hormone-name', 'Anastrozole');
  await page.fill('#hormone-dose', '0.5');
  await page.fill('#hormone-every', '1');
  await page.click('#hormone-save-btn');
  await page.waitForSelector('.hormone-med-card', { timeout: 8000 });
  await waitToastsGone(page);

  // Add stock for oral
  const oralId = await page.evaluate(() => {
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    return Object.values(lb.types || {}).find((t) => !t.del && t.name === 'Anastrozole')?.id || null;
  });
  assert(Boolean(oralId), `oral med id (${oralId})`);
  await page.locator(`[data-hormone-stock="${oralId}"]`).first().click();
  await page.waitForSelector('#hormone-stock-form', { timeout: 8000 });
  await page.fill('#hormone-stock-amps', '30');
  await page.locator('#hormone-stock-form button[type="submit"]').click();
  await page.waitForSelector('.hormone-med-card, .hormone-stock-pane', { timeout: 8000 });
  await waitToastsGone(page);

  // Vitamin via อื่นๆ
  await goSeg(page, 'other');
  await page.click('#hormone-add-vitamin-btn');
  await page.waitForSelector('#hormone-drug-form', { timeout: 8000 });
  await page.fill('#hormone-name', 'Vitamin D');
  await page.fill('#hormone-dose', '2000');
  await page.fill('#hormone-every', '1');
  await page.click('#hormone-save-btn');
  await page.waitForSelector('.hormone-list, .hormone-med-card, .hormone-pane', { timeout: 8000 });
  await waitToastsGone(page);
  const vitOk = await page.evaluate(() => {
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    return Object.values(lb.types || {}).some((t) => !t.del && t.name === 'Vitamin D');
  });
  assert(vitOk, 'vitamin added without stock');

  // Calendar + บันทึกยา with 2+ meds → Thai picker
  await goSeg(page, 'calendar');
  await page.waitForSelector('.hcal-grid', { timeout: 8000 });
  const todayRing = await page.evaluate((dk) => {
    const cell = document.querySelector(`.hcal-cell[data-cal-day="${dk}"]`);
    return {
      hasTodayClass: cell?.classList.contains('is-today') || false,
      formDefault: null,
    };
  }, DATE_KEY);
  assert(todayRing.hasTodayClass, `calendar today ring on ${DATE_KEY}`);
  await page.click(`[data-cal-day="${DATE_KEY}"]`);
  await page.waitForSelector('.hcal-day-sheet', { timeout: 8000 });
  await page.click('#hormone-cal-add-med');
  await page.waitForSelector('#hormone-choice-dlg', { timeout: 8000 });
  const pickLabels = await page.$$eval('[data-hormone-choice]', (els) => els.map((e) => e.textContent.trim()));
  assert(
    pickLabels.includes('Testoviron')
      && pickLabels.includes('Anastrozole')
      && pickLabels.includes('Vitamin D')
      && pickLabels.includes('ยกเลิก'),
    `cal-add-med picker (${pickLabels.join('/')})`,
  );
  // Open inject form via picker — default date must be pinned today; then back out
  await page.locator(`[data-hormone-choice="${MED_ID}"]`).click();
  await page.waitForSelector('#hormone-dose-form', { timeout: 8000 });
  const defDate = await page.inputValue('#hormone-dose-date');
  const formTitle0 = (await page.locator('.hormone-title').textContent() || '').trim();
  assert(defDate === DATE_KEY, `form default date ${DATE_KEY} (got ${defDate})`);
  assert(formTitle0 === 'บันทึกโดส', `new inject form title บันทึกโดส (got ${formTitle0})`);
  await page.click('#hormone-form-back');
  await page.waitForSelector('.hcal-grid, .hcal-day-sheet', { timeout: 8000 });
  if (await page.locator('#hormone-day-close').count()) {
    await page.click('#hormone-day-close');
  }

  // Phase-aware mg: three phases so backdate / today / due each differ
  // p1 1–26 พ.ย. 200 · p2 27 พ.ย.–2 ธ.ค. 250 · p3 from 3 ธ.ค. 300
  // (today 29 พ.ย. ≠ due 3 ธ.ค.; last seed 27 พ.ย. + 6d → due 3 ธ.ค.)
  await page.evaluate((medId) => {
    const app = window.__PNOTE_SYNC_TEST__.app;
    const lb = app.getLogbook();
    const t = lb.types[medId];
    if (!t?.med) return;
    t.med.phases = [
      { id: 'p1', label: 'โหลด', from: '2026-11-01', to: '2026-11-26', doseMg: 200, every: 6 },
      { id: 'p2', label: 'กลาง', from: '2026-11-27', to: '2026-12-02', doseMg: 250, every: 6 },
      { id: 'p3', label: 'คงที่', from: '2026-12-03', doseMg: 300, every: 6 },
    ];
    t.med.doseMg = 250;
    app.persistLogbook(lb, { status: '' });
    app.paintHormone();
  }, MED_ID);
  await page.waitForTimeout(200);

  // Backdated calendar form must prefill phase mg for that date (200), not today's 250
  await goSeg(page, 'calendar');
  await page.waitForSelector('.hcal-grid', { timeout: 8000 });
  await page.click('[data-cal-day="2026-11-25"]');
  await page.waitForSelector('.hcal-day-sheet', { timeout: 8000 });
  await page.click('#hormone-cal-add-med');
  await page.waitForSelector('#hormone-choice-dlg, #hormone-dose-form', { timeout: 8000 });
  if (await page.locator('#hormone-choice-dlg').count()) {
    await page.locator(`[data-hormone-choice="${MED_ID}"]`).click();
  }
  await page.waitForSelector('#hormone-dose-form', { timeout: 8000 });
  const prefillDate = await page.inputValue('#hormone-dose-date');
  const prefillMg = await page.inputValue('#hormone-dose-mg');
  assert(prefillDate === '2026-11-25', `backdate form date 2026-11-25 (got ${prefillDate})`);
  assert(Number(prefillMg) === 200, `backdate form mg phase1 200 (got ${prefillMg})`);
  // Change date into phase 3 → mg refreshes to 300 (old code would keep today's phase)
  await page.fill('#hormone-dose-date', '2026-12-03');
  await page.locator('#hormone-dose-date').dispatchEvent('change');
  await page.waitForTimeout(100);
  const mgPhase3 = await page.inputValue('#hormone-dose-mg');
  assert(Number(mgPhase3) === 300, `date→phase3 refreshes mg to 300 (got ${mgPhase3})`);
  // Manual mg edit then date change → keep custom
  await page.fill('#hormone-dose-mg', '180');
  await page.locator('#hormone-dose-mg').dispatchEvent('input');
  await page.fill('#hormone-dose-date', '2026-11-25');
  await page.locator('#hormone-dose-date').dispatchEvent('change');
  await page.waitForTimeout(100);
  const mgCustom = await page.inputValue('#hormone-dose-mg');
  assert(Number(mgCustom) === 180, `manual mg kept after date change (got ${mgCustom})`);
  // Discard the dirty form — save must come from a fresh prefill (no manual mg fill)
  await page.click('#hormone-form-back');
  await page.waitForTimeout(200);
  if (await page.locator('#hormone-day-close').count()) {
    await page.click('#hormone-day-close');
  }

  // Reopen fresh form for 2026-11-25 and save without touching mg
  await goSeg(page, 'calendar');
  await page.waitForSelector('.hcal-grid', { timeout: 8000 });
  await page.click('[data-cal-day="2026-11-25"]');
  await page.waitForSelector('.hcal-day-sheet', { timeout: 8000 });
  await page.click('#hormone-cal-add-med');
  await page.waitForSelector('#hormone-choice-dlg, #hormone-dose-form', { timeout: 8000 });
  if (await page.locator('#hormone-choice-dlg').count()) {
    await page.locator(`[data-hormone-choice="${MED_ID}"]`).click();
  }
  await page.waitForSelector('#hormone-dose-form', { timeout: 8000 });
  const savePrefillMg = await page.inputValue('#hormone-dose-mg');
  assert(Number(savePrefillMg) === 200, `fresh backdate prefill 200 (got ${savePrefillMg})`);
  const hasSites = await page.locator('#hormone-dose-sites').count();
  assert(hasSites >= 1, 'backdate form is inject (has site chips)');
  const formTitle = (await page.locator('.hormone-title').textContent() || '').trim();
  assert(formTitle === 'บันทึกโดส' || formTitle === 'แก้ไขโดส',
    `dose form title (got ${formTitle})`);
  assert(!/ฉีดแล้ว/.test(formTitle), 'dose form title is not tick CTA');
  await page.evaluate(() => {
    const btn = document.querySelector('[data-dose-site="glute-L"]') || document.querySelector('[data-dose-site]');
    btn?.click();
  });
  await page.locator('#hormone-dose-form button[type="submit"]').click();
  await page.waitForTimeout(400);
  if (await page.locator('#hormone-symptom-form').count()) {
    await page.click('#hormone-sym-skip');
  }
  await waitToastsGone(page);
  if (await page.locator('#hormone-day-close').count()) {
    await page.click('#hormone-day-close');
  }
  if (await page.locator('#hormone-form-back').count() && !(await page.locator('.hcal-grid').count())) {
    await page.locator('#hormone-form-back').click();
  }

  const backdated = await page.evaluate((medId) => {
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    const e = Object.values(lb.entries || {}).find((x) => x && !x.del && x.t === medId
      && x.d === '2026-11-25' && (x.kind === 'dose' || x.v?.dose != null));
    return { ok: Boolean(e), dose: e?.v?.dose, id: e?.id || null };
  }, MED_ID);
  assert(backdated.ok, 'backdated dose 25 พ.ย. saved');
  assert(Number(backdated.dose) === 200, `backdated dose stores phase1 200 from prefill (got ${backdated.dose})`);

  // Edit saved dose: change date into another phase → mg stays at the saved value
  await goSeg(page, 'meds');
  await page.waitForSelector(`.hormone-med-card[data-med-id="${MED_ID}"]`, { timeout: 8000 });
  assert(Boolean(backdated.id), `backdated entry id (${backdated.id})`);
  await page.locator(`[data-hormone-entry="${backdated.id}"]`).click();
  await page.waitForSelector('#hormone-dose-form', { timeout: 8000 });
  const editTitle = (await page.locator('.hormone-title').textContent() || '').trim();
  assert(editTitle === 'แก้ไขโดส', `edit form title (got ${editTitle})`);
  const editMgBefore = await page.inputValue('#hormone-dose-mg');
  assert(Number(editMgBefore) === 200, `edit form opens with saved 200 (got ${editMgBefore})`);
  await page.fill('#hormone-dose-date', '2026-12-03');
  await page.locator('#hormone-dose-date').dispatchEvent('change');
  await page.waitForTimeout(100);
  const editMgAfter = await page.inputValue('#hormone-dose-mg');
  assert(Number(editMgAfter) === 200, `edit date→phase3 keeps saved mg 200 (got ${editMgAfter})`);
  await page.click('#hormone-form-back');
  await page.waitForSelector(`.hormone-med-card[data-med-id="${MED_ID}"]`, { timeout: 8000 });
  const stillBackdated = await page.evaluate((medId) => {
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    const e = Object.values(lb.entries || {}).find((x) => x && !x.del && x.t === medId
      && x.d === '2026-11-25' && (x.kind === 'dose' || x.v?.dose != null));
    return { ok: Boolean(e), dose: e?.v?.dose };
  }, MED_ID);
  assert(stillBackdated.ok && Number(stillBackdated.dose) === 200,
    `edit dismissed — 25 พ.ย. still 200 (got ${JSON.stringify(stillBackdated)})`);

  // ========== 3. Log Testoviron injections ==========
  await goSeg(page, 'meds');
  await page.waitForSelector(`.hormone-med-card[data-med-id="${MED_ID}"], .hormone-tick`, { timeout: 8000 });

  // One-tap วันกำหนด → due-date phase mg (300 on 3 ธ.ค.), not today's 250
  const tick = page.locator(`.hormone-med-card[data-med-id="${MED_ID}"] .hormone-tick`).first();
  dialogCtl.next = 'accept';
  await tick.click();
  await page.waitForSelector('[data-hormone-choice="due"]', { timeout: 8000 });
  const choiceLabels = await page.$$eval('[data-hormone-choice]', (els) => els.map((e) => e.textContent.trim()));
  assert(
    choiceLabels.includes('วันนี้') && choiceLabels.includes('วันกำหนด') && choiceLabels.includes('ยกเลิก'),
    `one-tap 3-choice (${choiceLabels.join('/')})`,
  );
  await shot(page, '39x-trial-one-tap.png');
  await page.click('[data-hormone-choice="due"]');
  await page.waitForTimeout(500);
  if (await page.locator('#hormone-symptom-form').count()) {
    await page.click('#hormone-sym-skip');
    await page.waitForTimeout(300);
  }
  await waitToastsGone(page);
  const dueLogged = await page.evaluate((medId) => {
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    const e = Object.values(lb.entries || {}).find((x) => x && !x.del && x.t === medId
      && x.d === '2026-12-03' && (x.kind === 'dose' || x.v?.dose != null));
    return { ok: Boolean(e), dose: e?.v?.dose };
  }, MED_ID);
  assert(dueLogged.ok, 'วันกำหนด logged 2026-12-03');
  assert(Number(dueLogged.dose) === 300, `วันกำหนด stores due-phase 300 (got ${dueLogged.dose})`);

  // One-tap วันนี้ → today's phase mg (250 on 29 พ.ย.)
  await tick.click();
  await page.waitForSelector('[data-hormone-choice="today"]', { timeout: 8000 });
  await page.click('[data-hormone-choice="today"]');
  await page.waitForTimeout(400);
  if (await page.locator('#hormone-symptom-form').count()) {
    await page.click('#hormone-sym-skip');
    await page.waitForTimeout(300);
  }
  await waitToastsGone(page);
  const afterOneTap = await todayDoseAudit(page, MED_ID);
  assert(afterOneTap.wallToday === DATE_KEY, `one-tap wall today ${DATE_KEY} (${afterOneTap.wallToday})`);
  assert(afterOneTap.logbookCount === 1,
    `one-tap adds exactly 1 dose on ${DATE_KEY} (${JSON.stringify(afterOneTap)})`);
  const todayDoseMg = await page.evaluate(({ mid, dk }) => {
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    const e = Object.values(lb.entries || {}).find((x) => x && !x.del && x.t === mid && x.d === dk
      && (x.kind === 'dose' || x.v?.dose != null));
    return e?.v?.dose;
  }, { mid: MED_ID, dk: DATE_KEY });
  assert(Number(todayDoseMg) === 250, `วันนี้ stores today-phase 250 (got ${todayDoseMg})`);

  // Duplicate dose today — cancel must not add; confirm adds exactly one more
  await goSeg(page, 'meds');
  await page.waitForSelector(`.hormone-med-card[data-med-id="${MED_ID}"] .hormone-tick`, { timeout: 8000 });
  const beforeDup = await todayDoseAudit(page, MED_ID);
  assert(beforeDup.logbookCount === 1, `pre-dup count 1 (${JSON.stringify(beforeDup)})`);

  dialogCtl.next = 'dismiss';
  const dupAt = dialogs.length;
  await page.locator(`.hormone-med-card[data-med-id="${MED_ID}"] .hormone-tick`).first().click();
  if (await page.locator('[data-hormone-choice="today"]').count()) {
    await page.click('[data-hormone-choice="today"]');
  }
  const dupStart = Date.now();
  while (dialogs.length === dupAt && Date.now() - dupStart < 4000) {
    await page.waitForTimeout(100);
  }
  const cancelMsg = dialogs[dupAt] || '';
  assert(/มีโดสวันนี้แล้ว/.test(cancelMsg), `duplicate cancel dialog (got ${cancelMsg})`);
  await waitToastsGone(page);
  if (await page.locator('#hormone-symptom-form').count()) {
    await page.click('#hormone-sym-skip');
  }
  const afterCancel = await todayDoseAudit(page, MED_ID);
  assert(afterCancel.logbookCount === 1,
    `dup cancel must NOT add a dose (got ${JSON.stringify(afterCancel)})`);

  dialogCtl.next = 'accept';
  const dupAt2 = dialogs.length;
  await page.locator(`.hormone-med-card[data-med-id="${MED_ID}"] .hormone-tick`).first().click();
  if (await page.locator('[data-hormone-choice="today"]').count()) {
    await page.click('[data-hormone-choice="today"]');
  }
  const dupStart2 = Date.now();
  while (dialogs.length === dupAt2 && Date.now() - dupStart2 < 4000) {
    await page.waitForTimeout(100);
  }
  assert(/มีโดสวันนี้แล้ว/.test(dialogs[dupAt2] || ''), 'duplicate confirm dialog');
  // Fill symptom on this 2nd dose (do NOT tick again — that used to add a 3rd dose)
  await page.waitForSelector('#hormone-symptom-form', { timeout: 8000 });
  const acne = page.locator('[data-sym-tag="acne"]');
  if (await acne.count()) await acne.click();
  await page.fill('#hormone-sym-note', 'สิวขึ้นหลังฉีด (ทดลอง)');
  await page.locator('#hormone-symptom-form button[type="submit"]').click();
  await page.waitForSelector('.hormone-med-card', { timeout: 8000 });
  await waitToastsGone(page);

  const afterConfirm = await todayDoseAudit(page, MED_ID);
  assert(afterConfirm.wallToday === DATE_KEY, `confirm wall today ${DATE_KEY}`);
  assert(afterConfirm.logbookCount === 2,
    `exactly 2 doses on ${DATE_KEY} after confirm (${JSON.stringify(afterConfirm)})`);
  assert(afterConfirm.histDoseRows === afterConfirm.logbookCount,
    `history dose rows match logbook (${JSON.stringify(afterConfirm)})`);
  const hist = await page.locator(`.hormone-med-card[data-med-id="${MED_ID}"] .hormone-hist`).innerText();
  assert(/สิว|อาการ/.test(hist), 'symptom in history');
  assert(!/30 พ\.ย/.test(hist), `history dates on ${DATE_KEY}, not 30 พ.ย.`);

  // ========== 4. Adjust stock ==========
  await goSeg(page, 'stock');
  await page.waitForSelector('.hormone-stock-pane', { timeout: 8000 });
  await page.locator(`[data-hormone-stock="${MED_ID}"]`).first().click();
  await page.waitForSelector('#hormone-stock-form', { timeout: 8000 });
  await page.fill('#hormone-stock-amps', '4');
  await page.locator('#hormone-stock-form button[type="submit"]').click();
  await page.waitForSelector('.hormone-stock-pane, .hormone-med-card', { timeout: 8000 });
  await waitToastsGone(page);
  await goSeg(page, 'stock');
  await page.waitForSelector('.hormone-stock-pane', { timeout: 8000 });
  const stockTxt = await page.locator('.hormone-stock-pane').innerText();
  assert(/Testoviron|Anastrozole|เหลือ|แอมป์|สต็อก/.test(stockTxt), 'stock pane shows meds');
  await page.evaluate(() => {
    const sheet = document.getElementById('calorie-hormone-sheet');
    if (sheet) sheet.scrollTop = 0;
  });
  await shot(page, '39x-trial-stock.png');

  // ========== 5. History (doses + symptom already logged; no extra tick) ==========
  await goSeg(page, 'meds');
  await page.waitForSelector(`.hormone-med-card[data-med-id="${MED_ID}"]`, { timeout: 8000 });
  const finalAudit = await todayDoseAudit(page, MED_ID);
  assert(finalAudit.logbookCount === 2,
    `final today dose count still 2 (${JSON.stringify(finalAudit)})`);
  assert(finalAudit.histDoseRows === 2,
    `final history dose rows = 2 (${JSON.stringify(finalAudit)})`);
  await page.evaluate((medId) => {
    const sheet = document.getElementById('calorie-hormone-sheet');
    if (sheet) sheet.scrollTop = 0;
    document.querySelector(`.hormone-med-card[data-med-id="${medId}"] .hormone-hist`)
      ?.scrollIntoView({ block: 'center' });
  }, MED_ID);
  await shot(page, '39x-trial-history.png');

  // ========== 6. Cross-check calendar + labs ==========
  await goSeg(page, 'calendar');
  await page.waitForSelector('.hcal-grid', { timeout: 8000 });
  const calBits = await page.evaluate(() => {
    const dots = {
      done: document.querySelectorAll('.hcal-dot-done').length,
      due: document.querySelectorAll('.hcal-dot-due').length,
      blood: document.querySelectorAll('.hcal-dot-blood').length,
      oral: document.querySelectorAll('.hcal-dot-oral').length,
    };
    const title = document.querySelector('.hcal-title')?.textContent || '';
    return { dots, title };
  });
  assert(calBits.dots.done >= 1, `calendar done dots (${calBits.dots.done})`);
  assert(calBits.dots.blood >= 1, `calendar blood ◆ (${calBits.dots.blood})`);
  note(`calendar: ${JSON.stringify(calBits)}`);
  await page.evaluate(() => {
    const sheet = document.getElementById('calorie-hormone-sheet');
    if (sheet) sheet.scrollTop = 0;
  });
  await shot(page, '39x-trial-calendar.png');

  await goSeg(page, 'labs');
  await page.waitForSelector('.lab-table', { timeout: 8000 });
  const finalLabs = await page.locator('.lab-pane').innerText();
  assert(finalLabs.includes('Zinc'), 'labs still show Zinc');
  assert(/Hct/.test(finalLabs), 'labs show Hct');
  const finalSummary = await page.locator('.lab-summary').innerText();
  assert(finalSummary.includes('ปรึกษาแพทย์'), 'final disclaimer');

  assert(blockedHosts.length === 0, `no live firebase (got ${blockedHosts.length})`);
  await context.close();
} finally {
  await browser.close();
  server.close();
}

if (failed) {
  console.error(`\n${failed} failed`);
  if (notes.length) console.error('notes:', notes);
  process.exit(1);
}
console.log('\nall lab-371 trial checks passed');
console.log('shots:', SHOTS);
if (notes.length) console.log('notes:', notes.join('\n'));
