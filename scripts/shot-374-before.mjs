/**
 * Before-screenshots for Build 374 (current 373 UI).
 * Fake remote only. Clock pinned via pin-page-clock (never page.clock).
 * PINNED_ISO 2026-11-30T04:00:00.000Z → 11:00 ICT.
 *
 *   node scripts/shot-374-before.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { pinDateInit, repinPageDate } from './pin-page-clock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const SHOTS = path.join(ROOT, '.tmp-artifacts/b374-plan/shots');
fs.mkdirSync(SHOTS, { recursive: true });

const PINNED_ISO = '2026-11-30T04:00:00.000Z'; // 11:00 ICT
const DATE_KEY = '2026-11-30';
const YDAY = '2026-11-29';

const require = createRequire(path.join(ROOT, 'package.json'));
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = await import(pathToFileURL(
    '/Users/peerapongyohaken/inews_local/node_modules/playwright/index.js',
  ).href));
}

const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || '?';

function isoAt(dateKey, hh, mm = 0) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh - 7, mm, 0)).toISOString();
}

function exampleLocalData() {
  const days = [];
  const add = (date, extra) => {
    days.push({
      id: `day-${date}`,
      date,
      updatedAt: `${date}T04:00:00.000Z`,
      meals: ['650,42', '520,35', '480,28'],
      mealsAt: [isoAt(date, 8, 10), isoAt(date, 12, 30), isoAt(date, 19, 5)],
      ...extra,
    });
  };
  for (let i = 28; i >= 2; i -= 1) {
    const d = new Date(Date.UTC(2026, 10, 30 - i));
    const key = d.toISOString().slice(0, 10);
    const wiggle = (i % 5) * 0.15;
    add(key, {
      weight: 85.2 - (28 - i) * 0.015 + wiggle,
      weightAt: isoAt(key, 7, 20),
      weightMt: isoAt(key, 7, 20),
      waist: 91.4 + ((i % 4) - 1) * 0.3,
      waistAt: isoAt(key, 7, 22),
      waistMt: isoAt(key, 7, 22),
      neck: 40.3,
      neckAt: isoAt(key, 7, 23),
      neckMt: isoAt(key, 7, 23),
      bodyFat: 22.4 - (28 - i) * 0.02,
      mus: (i % 3 === 0) ? 280 : 0,
    });
  }
  add(YDAY, {
    weight: 84.8,
    weightAt: isoAt(YDAY, 7, 15),
    weightMt: isoAt(YDAY, 7, 15),
    waist: 91.5,
    waistAt: isoAt(YDAY, 7, 16),
    waistMt: isoAt(YDAY, 7, 16),
    neck: 40.3,
    neckAt: isoAt(YDAY, 7, 17),
    neckMt: isoAt(YDAY, 7, 17),
    bodyFat: 22.1,
    meals: ['680,44', '540,36', '500,40', '320,28'],
    mealsAt: [isoAt(YDAY, 8, 5), isoAt(YDAY, 12, 40), isoAt(YDAY, 19, 20), isoAt(YDAY, 16, 0)],
    mus: 350,
  });
  add(DATE_KEY, {
    weight: 84.8,
    weightAt: isoAt(YDAY, 7, 15),
    waist: 92,
    waistAt: isoAt(DATE_KEY, 8, 51),
    waistMt: isoAt(DATE_KEY, 8, 51),
    neck: 40.3,
    neckAt: '1970-01-01T00:00:00.001Z',
    bodyFat: 22.1,
    meals: ['450,38', '11280,80'],
    mealsAt: [isoAt(DATE_KEY, 8, 20), isoAt(DATE_KEY, 12, 0)],
    mus: 0,
  });

  return {
    version: 9,
    updatedAt: `${DATE_KEY}T04:00:00.000Z`,
    tags: [],
    notes: [],
    workspaces: [],
    notepads: [],
    homePins: [],
    homePinsAt: '',
    deletions: { notes: {}, notepads: {}, updatedAt: '' },
    calorie: {
      version: 1,
      updatedAt: `${DATE_KEY}T04:00:00.000Z`,
      goalMode: 'fixed',
      fixedKcal: 2000,
      fixedProtG: 170,
      defaultBase: 1800,
      heightCm: 184,
      birthDate: '1990-01-01',
      sex: 'male',
      proteinFactor: 1.8,
      goalWaistCm: 80,
      goalWeightKg: 78,
      freqMeals: [
        { text: '650,42', label: 'ข้าวไก่', count: 18, lastAt: isoAt(YDAY, 12, 30) },
        { text: '320,28', label: 'โปรตีนเชค', count: 12, lastAt: isoAt(YDAY, 16, 0) },
      ],
      days,
      bodyFatEst: { rfmMult: 1, navyMult: 1, calibrations: [] },
      logbook: {
        v: 1,
        types: {
          enanthate: {
            id: 'enanthate',
            name: 'Test E',
            kind: 'med',
            tpl: 'trte',
            unit: 'mg',
            doseMg: 125,
            everyDays: 3.5,
            vialMg: 250,
            vialMl: 1,
            ampsLeft: 6,
            lowAt: 2,
            updatedAt: `${DATE_KEY}T04:00:00.000Z`,
            sched: { every: 3.5, dose: 125 },
          },
          lab_demo: {
            id: 'lab_demo',
            name: 'ตรวจเลือด',
            kind: 'lab',
            tpl: 'lab',
            updatedAt: `${DATE_KEY}T04:00:00.000Z`,
            lab: {
              trough: 'dayBefore',
              markers: [
                { k: 'tt', label: 'Total T', unit: 'ng/dL', lo: 300, hi: 1000 },
                { k: 'e2', label: 'E2', unit: 'pg/mL', lo: 10, hi: 40 },
                { k: 'hct', label: 'Hct', unit: '%', lo: 38, hi: 50 },
                { k: 'psa', label: 'PSA', unit: 'ng/mL', lo: 0, hi: 4 },
              ],
              linkedMedId: 'enanthate',
              every: 84,
            },
          },
        },
        entries: {
          e1: {
            id: 'e1', typeId: 'enanthate', kind: 'dose',
            at: isoAt(YDAY, 9, 0), doseMg: 125, ampsUsed: 0.5,
            updatedAt: isoAt(YDAY, 9, 0),
          },
          e2: {
            id: 'e2', typeId: 'enanthate', kind: 'dose',
            at: isoAt('2026-11-26', 9, 0), doseMg: 125, ampsUsed: 0.5,
            updatedAt: isoAt('2026-11-26', 9, 0),
          },
          lab1: {
            id: 'lab1', typeId: 'lab_demo', kind: 'lab',
            at: isoAt('2026-11-15', 8, 0),
            tm: isoAt('2026-11-15', 8, 0),
            markers: { tt: 720, e2: 28, hct: 46.5, psa: 0.8 },
            updatedAt: isoAt('2026-11-15', 8, 0),
          },
          lab2: {
            id: 'lab2', typeId: 'lab_demo', kind: 'lab',
            at: isoAt('2026-09-01', 8, 0),
            markers: { tt: 680, e2: 32, hct: 47.1, psa: 0.9 },
            updatedAt: isoAt('2026-09-01', 8, 0),
          },
        },
      },
    },
  };
}

function contentType(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'text/javascript; charset=utf-8';
  if (p.endsWith('.css')) return 'text/css; charset=utf-8';
  if (p.endsWith('.json')) return 'application/json';
  if (p.endsWith('.png')) return 'image/png';
  if (p.endsWith('.svg')) return 'image/svg+xml';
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
          res.writeHead(404); res.end('missing'); return;
        }
        res.writeHead(200, { 'Content-Type': contentType(fp), 'Cache-Control': 'no-store' });
        fs.createReadStream(fp).pipe(res);
      } catch (err) {
        res.writeHead(500); res.end(String(err));
      }
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, base: `http://127.0.0.1:${server.address().port}` });
    });
    server.on('error', reject);
  });
}

async function installSyncHook(context, localData) {
  await context.addInitScript(pinDateInit, { pinnedIso: PINNED_ISO });
  await context.addInitScript((defaults) => {
    const remoteStore = { payload: JSON.parse(JSON.stringify(defaults.localData)) };
    const watchers = [];
    let deliverTimer = null;
    window.__PNOTE_SYNC_TEST__ = {
      skipAuth: true,
      online: true,
      getUser: () => ({ uid: 'sync-test-user', isAnonymous: true }),
      getRemote: () => remoteStore.payload,
      commitRemote: (_id, payload) => {
        remoteStore.payload = JSON.parse(JSON.stringify(payload));
      },
      setRemote: (payload) => {
        remoteStore.payload = JSON.parse(JSON.stringify(payload));
      },
      deliverNow: () => {
        const data = JSON.parse(JSON.stringify(window.__PNOTE_SYNC_TEST__.getRemote()));
        watchers.slice().forEach((fn) => { try { fn(data); } catch { /* */ } });
        return true;
      },
      watchRemoteNotes: (_spaceId, onData) => {
        watchers.push(onData);
        deliverTimer = setTimeout(() => {
          onData(JSON.parse(JSON.stringify(window.__PNOTE_SYNC_TEST__.getRemote())));
        }, 60);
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
        get() { return window.__PNOTE_SYNC_TEST__?.online !== false; },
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
    } catch { /* */ }
  }, { localData, build: BUILD });
}

async function hideToasts(page) {
  await page.evaluate(() => {
    const action = document.getElementById('action-toast');
    if (action) { action.hidden = true; action.classList.remove('visible'); }
    const sync = document.getElementById('sync-saved-overlay');
    if (sync) sync.hidden = true;
  });
}

async function shot(page, name) {
  await hideToasts(page);
  const dest = path.join(SHOTS, name);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('shot:', dest);
}

async function clickHormoneSeg(page, seg) {
  const btn = page.locator(`[data-hormone-seg="${seg}"], [data-hormone-tab="${seg}"], button:has-text("${({
    calendar: 'ปฏิทิน',
    labs: 'เลือด',
    stock: 'สต็อก',
    overview: 'ภาพรวม',
  })[seg] || seg}")`).first();
  if (await btn.count()) {
    await btn.click();
    await page.waitForTimeout(350);
  }
}

const { server, base } = await startServer();
const browser = await chromium.launch({ headless: true });
const localData = exampleLocalData();

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: 'light',
    timezoneId: 'Asia/Bangkok',
  });
  await installSyncHook(context, localData);
  const page = await context.newPage();
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await repinPageDate(page, PINNED_ISO);
  await page.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 });
  console.log('build', BUILD);

  // Today
  await page.click('#dock-calorie-log-btn');
  await page.waitForSelector('#calorie-today-card:not([hidden])', { timeout: 8000 });
  await page.waitForTimeout(400);
  await shot(page, '45x-before-today.png');

  // Month totals — scroll totals into view if needed
  await page.evaluate(() => {
    document.getElementById('calorie-totals')?.scrollIntoView({ block: 'nearest' });
  });
  await page.waitForTimeout(150);
  await shot(page, '45x-before-month-totals.png');

  // Day table
  const table = page.locator('#calorie-table, .calorie-table').first();
  if (await table.count()) {
    await table.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
  }
  await shot(page, '45x-before-day-table.png');

  // Body entry
  await page.click('#ctc-tile-waist .ctc-tile-label');
  await page.waitForSelector('#body-entry-overlay:not([hidden])', { timeout: 5000 });
  await shot(page, '45x-before-body-entry.png');
  await page.click('#body-entry-cancel, .body-entry-close, #body-entry-overlay .overlay-close').catch(() => {});
  // force close if still open
  await page.evaluate(() => {
    const o = document.getElementById('body-entry-overlay');
    if (o) o.hidden = true;
  });

  // Health / graphs
  await page.click('#dock-calorie-health-btn');
  await page.waitForSelector('#calorie-health-sheet:not([hidden])', { timeout: 10000 });
  await page.waitForTimeout(300);
  await shot(page, '45x-before-health.png');

  // Hormone calendar
  await page.click('#dock-calorie-hormone-btn');
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  await clickHormoneSeg(page, 'calendar');
  await shot(page, '45x-before-hormone-calendar.png');

  // Lab table
  await clickHormoneSeg(page, 'labs');
  await page.waitForTimeout(300);
  await shot(page, '45x-before-lab-table.png');

  // Stock
  await clickHormoneSeg(page, 'stock');
  await page.waitForTimeout(300);
  await shot(page, '45x-before-stock.png');

  // Overview
  await clickHormoneSeg(page, 'overview');
  await page.waitForTimeout(300);
  await shot(page, '45x-before-overview.png');

  // Muscle / gallery
  await page.click('#dock-calorie-muscle-btn');
  await page.waitForSelector('#calorie-muscle-sheet:not([hidden])', { timeout: 8000 });
  await page.waitForTimeout(300);
  await shot(page, '45x-before-muscle.png');

  // Settings
  await page.click('#settings-btn');
  await page.waitForSelector('#settings-overlay:not([hidden]), #settings-panel:not([hidden]), .settings-sheet:not([hidden])', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(300);
  // Prefer calorie settings section if present
  const calSet = page.locator('button:has-text("แคล"), [data-settings-section="calorie"], #settings-calorie-btn').first();
  if (await calSet.count()) {
    await calSet.click().catch(() => {});
    await page.waitForTimeout(200);
  }
  await shot(page, '45x-before-settings.png');
  await page.keyboard.press('Escape').catch(() => {});
  await page.evaluate(() => {
    const o = document.getElementById('settings-overlay');
    if (o) o.hidden = true;
  });

  // Dark today
  await page.click('#dock-calorie-log-btn');
  await page.waitForSelector('#calorie-today-card:not([hidden])', { timeout: 8000 });
  await page.evaluate(() => document.body.classList.remove('light'));
  await page.waitForTimeout(250);
  await shot(page, '45x-before-today-dark.png');

  await context.close();
  console.log('before shots done');
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
