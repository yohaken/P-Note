/**
 * BUILD 367 — health sheet rolling avgs + body-fat card (Playwright 390×844).
 * Fake remote only. Never PIN / live doc / sp-pnote-shared.
 *
 * Usage: TEST_URL=http://localhost:5000/note.html node scripts/test-body-stats-e2e.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const OUT = path.join(ROOT, '.tmp-artifacts/b367');
const SHOTS = path.join(OUT, 'shots');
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

function bangkokDateKey(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function addDaysKey(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

const DATE_KEY = bangkokDateKey();
const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || '367';

function exampleLocalData() {
  const days = [];
  for (let i = 45; i >= 0; i -= 1) {
    const key = addDaysKey(DATE_KEY, -i);
    const isToday = key === DATE_KEY;
    days.push({
      id: `day-${key}`,
      date: key,
      updatedAt: `${key}T06:00:00.000Z`,
      meals: isToday ? ['900,20'] : ['2000,50'],
      weight: 80 + (i % 5) * 0.15,
      waist: 91.2 + (i % 4) * 0.05,
      bodyFat: i % 3 === 0 ? 22 + (i % 2) * 0.3 : null,
      neck: i % 5 === 0 ? 40.3 : null,
    });
  }
  return {
    version: 9,
    updatedAt: `${DATE_KEY}T06:00:00.000Z`,
    tags: [],
    notes: [],
    workspaces: [],
    notepads: [],
    homePins: [],
    homePinsAt: '',
    deletions: { notes: {}, notepads: {}, updatedAt: '' },
    calorie: {
      version: 1,
      updatedAt: `${DATE_KEY}T06:00:00.000Z`,
      goalMode: 'fixed',
      fixedKcal: 2450,
      fixedProtG: 150,
      defaultBase: 1800,
      heightCm: 184,
      birthDate: '1990-01-01',
      sex: 'male',
      proteinFactor: 1.8,
      days,
      bodyFatEst: { rfmMult: 1, navyMult: 1, calibrations: [] },
      logbook: { v: 1, types: {}, entries: {} },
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
  await context.addInitScript((defaults) => {
    const remoteStore = { payload: null, settingsSync: null };
    const watchers = [];
    let deliverTimer = null;
    let commitCount = 0;
    const delayMs = 60;

    window.__PNOTE_SYNC_TEST__ = {
      skipAuth: true,
      online: true,
      commitCount: () => commitCount,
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
        commitCount += 1;
        remoteStore.payload = JSON.parse(JSON.stringify(payload));
        if (settingsSync) remoteStore.settingsSync = JSON.parse(JSON.stringify(settingsSync));
      },
      setRemote: (payload, settingsSync) => {
        remoteStore.payload = JSON.parse(JSON.stringify(payload));
        if (settingsSync !== undefined) {
          remoteStore.settingsSync = settingsSync ? JSON.parse(JSON.stringify(settingsSync)) : null;
        }
      },
      setOnline: (value) => {
        window.__PNOTE_SYNC_TEST__.online = Boolean(value);
        window.dispatchEvent(new Event(value ? 'online' : 'offline'));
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
        if (window.__PNOTE_SYNC_TEST__.online === false) return () => {};
        deliverTimer = setTimeout(() => {
          onData(JSON.parse(JSON.stringify(window.__PNOTE_SYNC_TEST__.getRemote())));
        }, delayMs);
        return () => { if (deliverTimer) clearTimeout(deliverTimer); };
      },
      pushRemoteNotesMerged: async (spaceId, resolveMerged) => {
        const remote = window.__PNOTE_SYNC_TEST__.getRemote(spaceId);
        const decision = resolveMerged(remote);
        if (!decision || decision.write === false) {
          return {
            written: false,
            data: decision?.data != null ? decision.data : remote,
            remote,
            flushedIds: null,
          };
        }
        const payload = JSON.parse(JSON.stringify(decision.data));
        window.__PNOTE_SYNC_TEST__.commitRemote(spaceId, payload, decision.settingsSync);
        return {
          written: true,
          data: payload,
          remote,
          flushedIds: Array.isArray(decision._flushedIds) ? decision._flushedIds.slice() : null,
        };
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

const results = {
  build: Number(BUILD),
  viewport: '390x844',
  cases: {},
  screenshots: [],
  ok: true,
};

function record(id, ok, detail = {}) {
  results.cases[id] = { ok, ...detail };
  if (!ok) results.ok = false;
  console.log(ok ? 'PASS' : 'FAIL', id, detail);
}

async function waitToastsGone(page, timeout = 10000) {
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
      await page.waitForTimeout(150);
      return;
    }
    await page.waitForTimeout(200);
  }
  await page.evaluate(() => {
    const action = document.getElementById('action-toast');
    if (action) {
      action.hidden = true;
      action.classList.remove('visible');
    }
    const sync = document.getElementById('sync-saved-overlay');
    if (sync) sync.hidden = true;
  });
}

async function shot(page, name) {
  await waitToastsGone(page);
  const fp = path.join(SHOTS, name);
  await page.screenshot({ path: fp, fullPage: false });
  results.screenshots.push(name);
}

const envUrl = process.env.TEST_URL;
let server = null;
let base = envUrl ? envUrl.replace(/\/note\.html\/?$/, '').replace(/\/$/, '') : null;

if (!base) {
  ({ server, base } = await startServer());
}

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

const localData = exampleLocalData();
await installSyncHook(context, localData);
const page = await context.newPage();

try {
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await page.evaluate((data) => {
    window.__PNOTE_SYNC_TEST__.setRemote({
      ...data,
      updatedAt: `${data.calorie.days[0].date}T07:00:00.000Z`,
    }, { updatedAt: `${data.calorie.days[0].date}T05:00:00.000Z`, sortMode: 'updated' });
    window.__PNOTE_SYNC_TEST__.deliverNow();
  }, localData);
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 });

  const build = await page.evaluate(() => document.querySelector('meta[name="pnote-build"]')?.content);
  record('build-367-plus', Number(build) >= 367, { build });

  // Enter calorie mode via hormone helper, then สรุป
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  await page.click('#dock-calorie-health-btn');
  await page.waitForSelector('#calorie-health-sheet:not([hidden])', { timeout: 10000 });
  await waitToastsGone(page);

  const sheetInfo = await page.evaluate(() => {
    const sheet = document.getElementById('calorie-health-sheet');
    const text = sheet?.innerText || '';
    const chips7 = [...sheet.querySelectorAll('.chs-avg-chip[data-avg-days="7"]')];
    const chips30 = [...sheet.querySelectorAll('.chs-avg-chip[data-avg-days="30"]')];
    const chips15 = sheet.querySelectorAll('.chs-avg-chip[data-avg-days="15"]').length;
    const expand = sheet.querySelector('[data-avg-expand]');
    const bf = sheet.querySelector('[data-pin-id="card-bodyFatEst"]');
    const bfText = bf?.innerText || '';
    const overflow = sheet.scrollWidth > sheet.clientWidth + 2;
    const smallHit = [...sheet.querySelectorAll('.chs-avg-expand, .chs-avg-chip, .chs-bf-cal-btn')]
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { h: Math.round(r.height), w: Math.round(r.width), ok: r.height >= 44 && r.width >= 44 };
      });
    return {
      text,
      n7: chips7.length,
      n30: chips30.length,
      n15: chips15,
      hasExpand: Boolean(expand),
      hasBf: Boolean(bf),
      bfText,
      hasRfm: /RFM/i.test(bfText),
      hasNavy: /Navy/i.test(bfText),
      hasDisclaimer: /±3–4%|ประมาณ/.test(bfText),
      hasArrow: Boolean(sheet.querySelector('.chs-avg-arrow')),
      hasCount: /ครั้ง/.test(text),
      overflow,
      smallHit,
    };
  });
  record('summary-7-30-chips', sheetInfo.n7 >= 2 && sheetInfo.n30 >= 2, {
    n7: sheetInfo.n7, n30: sheetInfo.n30,
  });
  record('summary-default-hides-15', sheetInfo.n15 === 0, { n15: sheetInfo.n15 });
  record('summary-n-and-arrows', sheetInfo.hasCount && sheetInfo.hasArrow, {
    hasCount: sheetInfo.hasCount, hasArrow: sheetInfo.hasArrow,
  });
  record('bf-card-rfm-navy', sheetInfo.hasBf && sheetInfo.hasRfm && sheetInfo.hasNavy && sheetInfo.hasDisclaimer, {
    bf: sheetInfo.hasBf, rfm: sheetInfo.hasRfm, navy: sheetInfo.hasNavy, note: sheetInfo.hasDisclaimer,
  });
  record('hit-targets-44', sheetInfo.smallHit.every((x) => x.ok), { samples: sheetInfo.smallHit.slice(0, 6) });
  record('no-h-overflow', !sheetInfo.overflow, { overflow: sheetInfo.overflow });

  await waitToastsGone(page);
  await shot(page, '28x-summary-7-30.png');

  // Expand all windows
  await page.locator('#calorie-health-sheet [data-avg-expand]').first().click();
  await page.waitForTimeout(250);
  const expanded = await page.evaluate(() => {
    const sheet = document.getElementById('calorie-health-sheet');
    const days = [...new Set([...sheet.querySelectorAll('.chs-avg-chip')].map((c) => c.dataset.avgDays))];
    return { days: days.sort((a, b) => Number(a) - Number(b)), n: days.length };
  });
  record('expand-all-windows', expanded.n >= 6, expanded);
  await waitToastsGone(page);
  await shot(page, '28x-summary-expanded.png');

  // BF card close-up
  await page.locator('#calorie-health-sheet [data-pin-id="card-bodyFatEst"]').scrollIntoViewIfNeeded();
  await waitToastsGone(page);
  await shot(page, '28x-bodyfat-card.png');

  // Sanity-ish numbers on BF card (height 184 / waist ~91)
  const bfNums = await page.evaluate(() => {
    const bf = document.querySelector('#calorie-health-sheet [data-pin-id="card-bodyFatEst"]');
    const t = bf?.innerText || '';
    const rfmM = t.match(/RFM[^\d]*(\d+\.?\d*)%/);
    const navyM = t.match(/Navy[^\d]*(\d+\.?\d*)%/);
    return { rfm: rfmM ? Number(rfmM[1]) : null, navy: navyM ? Number(navyM[1]) : null, t };
  });
  record('bf-sanity-range',
    bfNums.rfm != null && bfNums.rfm > 20 && bfNums.rfm < 28
    && bfNums.navy != null && bfNums.navy > 15 && bfNums.navy < 25,
    bfNums,
  );

  // Today card neck field (log pane)
  await page.click('#dock-calorie-log-btn');
  await page.waitForSelector('#calorie-today-card:not([hidden])', { timeout: 8000 });
  const neckOk = await page.evaluate(() => {
    const input = document.getElementById('calorie-today-neck');
    const card = document.getElementById('calorie-today-card');
    return Boolean(input && card && !card.hidden);
  });
  record('today-neck-field', neckOk, { neckOk });

  // Pane regression: hormone → log shows meals / fabs
  await page.click('#dock-calorie-hormone-btn');
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  await page.click('#dock-calorie-log-btn');
  await page.waitForSelector('#calorie-today-card:not([hidden])', { timeout: 8000 });
  const logVisible = await page.evaluate(() => {
    const meals = document.getElementById('calorie-today-meals');
    const burn = document.getElementById('calorie-today-burn');
    const mealFab = document.getElementById('calorie-fab-meal');
    const musFab = document.getElementById('calorie-fab-mus');
    const card = document.getElementById('calorie-today-card');
    return {
      meals: Boolean(meals && !card?.hidden),
      burn: Boolean(burn && !card?.hidden),
      mealFab: mealFab && !mealFab.hidden && mealFab.offsetParent !== null,
      musFab: musFab && !musFab.hidden && musFab.offsetParent !== null,
    };
  });
  record('meals-after-hormone', logVisible.meals && logVisible.burn && logVisible.mealFab && logVisible.musFab, logVisible);

  // Muscle / hormone panes still open
  await page.click('#dock-calorie-muscle-btn');
  await page.waitForSelector('#calorie-muscle-sheet:not([hidden])', { timeout: 8000 });
  record('muscle-pane', true);
  await page.click('#dock-calorie-hormone-btn');
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  record('hormone-pane', true);

} catch (err) {
  results.ok = false;
  results.error = String(err?.stack || err);
  console.error(err);
  try {
    await waitToastsGone(page);
    await page.screenshot({ path: path.join(SHOTS, '299-error.png'), fullPage: false });
    results.screenshots.push('299-error.png');
  } catch { /* ignore */ }
} finally {
  await browser.close();
  if (server) server.close();
}

fs.writeFileSync(path.join(OUT, 'e2e-results.json'), JSON.stringify(results, null, 2));
console.log(results.ok ? '\nE2E OK' : '\nE2E FAILED');
process.exit(results.ok ? 0 : 1);
