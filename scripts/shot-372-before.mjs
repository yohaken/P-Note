/**
 * Before-screenshots for Build 372 (current 371 UI, no measurement times shown).
 * Fake remote only. Clock pinned to 30 Nov 2026 Asia/Bangkok.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { pinDateInit, repinPageDate } from './pin-page-clock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const SHOTS = path.join(ROOT, '.tmp-artifacts/b372-plan/shots');
fs.mkdirSync(SHOTS, { recursive: true });

const PINNED_ISO = '2026-11-30T01:00:00.000Z'; // 08:00 ICT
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

function exampleLocalData() {
  const days = [];
  const add = (date, extra) => {
    days.push({
      id: `day-${date}`,
      date,
      updatedAt: `${date}T01:00:00.000Z`,
      meals: date === DATE_KEY ? ['900,20'] : ['2000,50'],
      mealsAt: date === DATE_KEY ? ['2026-11-30T00:10:00.000Z'] : ['2026-11-29T10:00:00.000Z'],
      mealsPrev: ['1'],
      ...extra,
    });
  };
  for (let i = 20; i >= 2; i -= 1) {
    const d = new Date(Date.UTC(2026, 10, 30 - i));
    const key = d.toISOString().slice(0, 10);
    add(key, {
      weight: 84.5 + (i % 4) * 0.1,
      weightAt: `${key}T00:20:00.000Z`,
      waist: 91 + (i % 3) * 0.2,
      waistAt: `${key}T00:21:00.000Z`,
    });
  }
  add(YDAY, {
    weight: 84.8,
    weightAt: '2026-11-29T00:15:00.000Z', // 07:15 ICT
    waist: 91.5,
    waistAt: '2026-11-29T00:16:00.000Z',
    neck: 40.3,
    neckAt: '2026-11-29T00:17:00.000Z',
    bodyFat: 22.1,
    // unstamped bodyFat — legacy
  });
  add(DATE_KEY, {
    // carried-over weight from yesterday (original stamp)
    weight: 84.8,
    weightAt: '2026-11-29T00:15:00.000Z',
    // no waist today
    neck: 40.3,
    neckAt: '1970-01-01T00:00:00.001Z', // sentinel carried
    bodyFat: 22.1, // unstamped legacy
  });
  return {
    version: 9,
    updatedAt: `${DATE_KEY}T01:00:00.000Z`,
    tags: [],
    notes: [],
    workspaces: [],
    notepads: [],
    homePins: [],
    homePinsAt: '',
    deletions: { notes: {}, notepads: {}, updatedAt: '' },
    calorie: {
      version: 1,
      updatedAt: `${DATE_KEY}T01:00:00.000Z`,
      goalMode: 'fixed',
      fixedKcal: 2450,
      fixedProtG: 150,
      defaultBase: 1800,
      heightCm: 183,
      birthDate: '1990-01-01',
      sex: 'male',
      proteinFactor: 1.8,
      days,
      bodyFatEst: { rfmMult: 1, navyMult: 1, calibrations: [] },
      logbook: {
        v: 1,
        types: {
          lab_demo: {
            id: 'lab_demo',
            name: 'ตรวจเลือด',
            kind: 'lab',
            tpl: 'lab',
            updatedAt: `${DATE_KEY}T01:00:00.000Z`,
            lab: {
              trough: 'dayBefore',
              markers: [
                { k: 'tt', label: 'Total T', unit: 'ng/dL' },
                { k: 'wt', label: 'น้ำหนัก', unit: 'กก.' },
                { k: 'sys', label: 'SYS', unit: 'mmHg' },
                { k: 'dia', label: 'DIA', unit: 'mmHg' },
              ],
            },
          },
        },
        entries: {},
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
      const { port } = server.address();
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
    server.on('error', reject);
  });
}

async function installSyncHook(context, localData) {
  await context.addInitScript(pinDateInit, { pinnedIso: PINNED_ISO });
  await context.addInitScript((defaults) => {
    const remoteStore = { payload: null, settingsSync: null };
    const watchers = [];
    let deliverTimer = null;
    window.__PNOTE_SYNC_TEST__ = {
      skipAuth: true,
      online: true,
      getUser: () => ({ uid: 'sync-test-user', isAnonymous: true }),
      getRemote: () => {
        const base = remoteStore.payload || {
          version: 9, updatedAt: '', tags: [], notes: [], workspaces: [], notepads: [],
          calorie: null, homePins: [], homePinsAt: '',
          deletions: { notes: {}, notepads: {}, updatedAt: '' },
        };
        if (remoteStore.settingsSync) return { ...base, settingsSync: remoteStore.settingsSync };
        return base;
      },
      commitRemote: (_id, payload, settingsSync) => {
        remoteStore.payload = JSON.parse(JSON.stringify(payload));
        if (settingsSync) remoteStore.settingsSync = JSON.parse(JSON.stringify(settingsSync));
      },
      setRemote: (payload, settingsSync) => {
        remoteStore.payload = JSON.parse(JSON.stringify(payload));
        if (settingsSync !== undefined) {
          remoteStore.settingsSync = settingsSync ? JSON.parse(JSON.stringify(settingsSync)) : null;
        }
      },
      deliverNow: () => {
        if (deliverTimer) clearTimeout(deliverTimer);
        const payload = window.__PNOTE_SYNC_TEST__.getRemote();
        watchers.slice().forEach((fn) => {
          try { fn(JSON.parse(JSON.stringify(payload))); } catch { /* ignore */ }
        });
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
        window.__PNOTE_SYNC_TEST__.commitRemote(spaceId, payload, decision.settingsSync);
        return { written: true, data: payload, remote, flushedIds: null };
      },
    };
    try {
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        get() { return window.__PNOTE_SYNC_TEST__?.online !== false; },
      });
    } catch { /* ignore */ }
    try {
      localStorage.setItem('pnote_gate', 'v2:ok');
      localStorage.setItem('pnote_active_build',
        document.querySelector('meta[name="pnote-build"]')?.content || defaults.build);
      sessionStorage.removeItem('pnote_just_locked');
      localStorage.setItem('pnote_local_data', JSON.stringify(defaults.localData));
      localStorage.removeItem('pnote_pending_writes');
      localStorage.removeItem('pnote_cloud_pending');
      localStorage.removeItem('pnote_logbook_shadow');
      localStorage.removeItem('pnote_hormone_remind');
    } catch { /* ignore */ }
  }, { localData, build: BUILD });
}

async function waitToastsGone(page, timeout = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const visible = await page.evaluate(() => {
      const action = document.getElementById('action-toast');
      const sync = document.getElementById('sync-saved-overlay');
      const actionOn = action && !action.hidden && action.classList.contains('visible');
      const syncOn = sync && !sync.hidden;
      return Boolean(actionOn || syncOn);
    });
    if (!visible) {
      await page.waitForTimeout(200);
      return;
    }
    await page.waitForTimeout(150);
  }
}

async function shot(page, name) {
  const dest = path.join(SHOTS, name);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('SHOT', dest);
}

const { server, base } = await startServer();
const localData = exampleLocalData();
const browser = await chromium.launch({ headless: true });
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
try {
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await repinPageDate(page, PINNED_ISO);
  await page.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await page.evaluate((data) => {
    window.__PNOTE_SYNC_TEST__.setRemote({
      ...data,
      updatedAt: `${data.calorie.updatedAt}`,
    }, { updatedAt: data.calorie.updatedAt, sortMode: 'updated' });
    window.__PNOTE_SYNC_TEST__.deliverNow();
  }, localData);
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 });

  const build = await page.evaluate(() => document.querySelector('meta[name="pnote-build"]')?.content);
  const todayKey = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.toDateKey?.()
    || document.querySelector('.cal-row-today')?.getAttribute('data-date'));
  console.log('build', build, 'todayKey', todayKey);

  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  await page.click('#dock-calorie-log-btn');
  await page.waitForSelector('#calorie-today-card:not([hidden])', { timeout: 8000 });
  await waitToastsGone(page);
  await shot(page, '40x-before-today-card.png');

  const table = page.locator('#calorie-table');
  if (await table.count()) {
    await table.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
  }
  await shot(page, '40x-before-table.png');

  await page.click('#dock-calorie-health-btn');
  await page.waitForSelector('#calorie-health-sheet:not([hidden])', { timeout: 10000 });
  await waitToastsGone(page);
  await shot(page, '40x-before-health.png');

  // Lab form if เลือด tab / add result is reachable
  await page.click('#dock-calorie-hormone-btn');
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  const labTab = page.locator('[data-hormone-tab="lab"], #hormone-tab-lab, button:has-text("เลือด")').first();
  if (await labTab.count()) {
    await labTab.click();
    await page.waitForTimeout(300);
    await waitToastsGone(page);
    await shot(page, '40x-before-lab-tab.png');
    const add = page.locator('[data-lab-add-result], button:has-text("บันทึกผลตรวจ")').first();
    if (await add.count()) {
      await add.click();
      await page.waitForTimeout(400);
      await waitToastsGone(page);
      await shot(page, '40x-before-lab-form.png');
    }
  }
} catch (err) {
  console.error(err);
  try { await page.screenshot({ path: path.join(SHOTS, '40x-before-error.png'), fullPage: false }); } catch { /* */ }
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
