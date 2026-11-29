/**
 * Build 360 — hormone pane Playwright (390×844). Fake remote only.
 * Never puts a PIN in the script; never writes sp-pnote-shared.
 *
 * Usage: TEST_URL=http://localhost:5000/note.html node scripts/test-hormone-tab.mjs
 * Or: node scripts/test-hormone-tab.mjs  (starts its own static server)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const OUT = path.join(ROOT, '.tmp-artifacts/b360');
const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const EXPECT_BUILD = process.env.EXPECT_BUILD
  || (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8').match(/pnote-build" content="(\d+)"/) || [])[1]
  || '363';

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

const DATE_KEY = bangkokDateKey();

function exampleLocalData() {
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
      heightCm: 170,
      birthDate: '1990-01-01',
      sex: 'male',
      proteinFactor: 1.8,
      days: [{
        id: `day-${DATE_KEY}`,
        date: DATE_KEY,
        updatedAt: `${DATE_KEY}T06:00:00.000Z`,
        meals: ['2000,40'],
        weight: 70,
        waist: 80,
      }],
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

    // Gate flag only — never a real PIN.
    try {
      localStorage.setItem('pnote_gate', 'v2:ok');
      localStorage.setItem('pnote_active_build',
        document.querySelector('meta[name="pnote-build"]')?.content || '363');
      sessionStorage.removeItem('pnote_just_locked');
      localStorage.setItem('pnote_local_data', JSON.stringify(defaults.localData));
      localStorage.removeItem('pnote_pending_writes');
      localStorage.removeItem('pnote_cloud_pending');
      localStorage.removeItem('pnote_logbook_shadow');
    } catch { /* ignore */ }
  }, { localData });
}

const results = {
  build: Number(EXPECT_BUILD) || 363,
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

async function shot(page, name) {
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

  // Open แคล → ฮอร์โมน
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  const emptyText = await page.locator('.hormone-empty').textContent();
  record('empty-state', /ยังไม่มีรายการยา/.test(emptyText || ''), { emptyText });
  await shot(page, '25x-empty.png');

  // BLOCKER: leaving ฮอร์โมน for บันทึก must show มื้อ / ออกกำลัง again (≥44px).
  await page.click('#dock-calorie-log-btn');
  await page.waitForSelector('#calorie-scroll:not([hidden]), #calorie-today-card:not([hidden])', { timeout: 8000 });
  const fabsAfterLog = await page.evaluate(() => {
    const meal = document.getElementById('calorie-fab-meal');
    const mus = document.getElementById('calorie-fab-mus');
    const mealR = meal?.getBoundingClientRect();
    const musR = mus?.getBoundingClientRect();
    return {
      mealHidden: meal?.hidden === true || meal?.offsetParent === null,
      musHidden: mus?.hidden === true || mus?.offsetParent === null,
      meal: mealR ? { w: mealR.width, h: mealR.height } : null,
      mus: musR ? { w: musR.width, h: musR.height } : null,
    };
  });
  record(
    'fabs-visible-after-hormone',
    !fabsAfterLog.mealHidden
      && !fabsAfterLog.musHidden
      && fabsAfterLog.meal
      && fabsAfterLog.mus
      && fabsAfterLog.meal.w >= 44
      && fabsAfterLog.meal.h >= 44
      && fabsAfterLog.mus.w >= 44
      && fabsAfterLog.mus.h >= 44,
    fabsAfterLog,
  );
  record('pane-log', true);
  await page.click('#dock-calorie-muscle-btn');
  await page.waitForSelector('#calorie-muscle-sheet:not([hidden])', { timeout: 8000 });
  record('pane-muscle', true);
  await page.click('#dock-calorie-health-btn');
  await page.waitForSelector('#calorie-health-sheet:not([hidden])', { timeout: 8000 });
  record('pane-health', true);
  await page.click('#dock-calorie-hormone-btn');
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });

  // Add drug
  await page.click('#hormone-add-btn');
  await page.waitForSelector('#hormone-drug-form', { timeout: 5000 });
  await shot(page, '25x-add-sheet.png');
  await page.fill('#hormone-name', 'FakeTesto');
  await page.fill('#hormone-dose', '250');
  await page.fill('#hormone-every', '6');
  // ensure sites on
  await page.evaluate(() => {
    document.querySelectorAll('[data-site]').forEach((b) => {
      if (!b.classList.contains('is-on')) b.click();
    });
  });
  await page.click('#hormone-save-btn');
  await page.waitForSelector('[data-hormone-edit]', { timeout: 8000 });
  const afterAdd = await page.evaluate(() => {
    const types = window.__PNOTE_SYNC_TEST__.app.getLogbook()?.types || {};
    const live = Object.values(types).filter((t) => !t.del);
    return { n: live.length, name: live[0]?.name, dose: live[0]?.med?.doseMg };
  });
  record('add-drug', afterAdd.n === 1 && afterAdd.name === 'FakeTesto' && afterAdd.dose === 250, afterAdd);
  await shot(page, '25x-after-add.png');
  await shot(page, '25x-list.png');

  // Edit
  await page.click('[data-hormone-edit]');
  await page.waitForSelector('#hormone-drug-form', { timeout: 5000 });
  await page.fill('#hormone-name', 'FakeTesto-Edit');
  await page.fill('#hormone-dose', '200');
  await page.click('#hormone-save-btn');
  await page.waitForSelector('[data-hormone-edit]', { timeout: 8000 });
  const afterEdit = await page.evaluate(() => {
    const live = Object.values(window.__PNOTE_SYNC_TEST__.app.getLogbook()?.types || {}).filter((t) => !t.del);
    return { n: live.length, name: live[0]?.name, dose: live[0]?.med?.doseMg };
  });
  record('edit-drug', afterEdit.n === 1 && afterEdit.name === 'FakeTesto-Edit' && afterEdit.dose === 200, afterEdit);
  await shot(page, '25x-after-edit.png');

  // Offline then online — one persist, no duplicate
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.setOnline(false));
  await page.click('[data-hormone-edit]');
  await page.waitForSelector('#hormone-drug-form');
  await page.fill('#hormone-name', 'OfflineDrug');
  await page.click('#hormone-save-btn');
  await page.waitForSelector('[data-hormone-edit]');
  const pendingBefore = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.pendingCount());
  const commitsBefore = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.commitCount());
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.setOnline(true));
  await page.waitForFunction(
    (before) => window.__PNOTE_SYNC_TEST__.app.pendingCount() === 0
      || window.__PNOTE_SYNC_TEST__.commitCount() > before,
    commitsBefore,
    { timeout: 15000 },
  ).catch(() => {});
  await page.waitForTimeout(500);
  const afterOnline = await page.evaluate(() => {
    const live = Object.values(window.__PNOTE_SYNC_TEST__.app.getLogbook()?.types || {}).filter((t) => !t.del);
    const remoteTypes = window.__PNOTE_SYNC_TEST__.getRemote()?.calorie?.logbook?.types || {};
    const remoteLive = Object.values(remoteTypes).filter((t) => !t.del);
    return {
      localN: live.length,
      remoteN: remoteLive.length,
      pending: window.__PNOTE_SYNC_TEST__.app.pendingCount(),
      names: live.map((t) => t.name),
    };
  });
  record(
    'offline-online-no-dup',
    afterOnline.localN === 1 && afterOnline.remoteN === 1 && afterOnline.names[0] === 'OfflineDrug',
    { ...afterOnline, pendingBefore },
  );

  // Delete
  await page.click('[data-hormone-edit]');
  await page.waitForSelector('#hormone-delete-btn');
  page.once('dialog', (d) => d.accept());
  await page.click('#hormone-delete-btn');
  await page.waitForSelector('.hormone-empty', { timeout: 8000 });
  const afterDel = await page.evaluate(() => {
    const types = window.__PNOTE_SYNC_TEST__.app.getLogbook()?.types || {};
    const live = Object.values(types).filter((t) => !t.del);
    const tombs = Object.values(types).filter((t) => t.del);
    return { live: live.length, tombs: tombs.length };
  });
  record('delete-drug', afterDel.live === 0 && afterDel.tombs >= 1, afterDel);

  // Reload persistence — re-seed a drug, reload, check
  await page.click('#hormone-add-btn');
  await page.fill('#hormone-name', 'PersistDrug');
  await page.fill('#hormone-dose', '250');
  await page.click('#hormone-save-btn');
  await page.waitForSelector('[data-hormone-edit]');
  await page.waitForTimeout(400);
  const snap = await page.evaluate(() => ({
    local: localStorage.getItem('pnote_local_data'),
    shadow: localStorage.getItem('pnote_logbook_shadow'),
    pending: localStorage.getItem('pnote_pending_writes'),
    remote: window.__PNOTE_SYNC_TEST__.getRemote(),
  }));

  const ctx2 = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: 'light',
    timezoneId: 'Asia/Bangkok',
  });
  await installSyncHook(ctx2, JSON.parse(snap.local));
  await ctx2.addInitScript((s) => {
    try {
      if (s.shadow) localStorage.setItem('pnote_logbook_shadow', s.shadow);
      if (s.pending) localStorage.setItem('pnote_pending_writes', s.pending);
    } catch { /* ignore */ }
  }, snap);
  const page2 = await ctx2.newPage();
  await page2.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded' });
  await page2.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await page2.evaluate((remote) => {
    window.__PNOTE_SYNC_TEST__.setRemote(remote);
    window.__PNOTE_SYNC_TEST__.deliverNow();
  }, snap.remote);
  await page2.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 }).catch(() => {});
  await page2.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await page2.waitForSelector('#calorie-hormone-sheet:not([hidden])');
  const persisted = await page2.evaluate(() => {
    const live = Object.values(window.__PNOTE_SYNC_TEST__.app.getLogbook()?.types || {}).filter((t) => !t.del);
    return { n: live.length, name: live[0]?.name };
  });
  record('reload-persist', persisted.n === 1 && persisted.name === 'PersistDrug', persisted);

  // Shadow heal: simulate 359 strip
  const heal = await page2.evaluate(() => {
    const cal = window.__PNOTE_SYNC_TEST__.app.getCalorie();
    const shadow = localStorage.getItem('pnote_logbook_shadow');
    const stripped = { ...cal };
    delete stripped.logbook;
    // Use heal via persist path: set state calorie without logbook then deliver remote without logbook
    const remote = window.__PNOTE_SYNC_TEST__.getRemote();
    const remoteStripped = JSON.parse(JSON.stringify(remote));
    if (remoteStripped.calorie) delete remoteStripped.calorie.logbook;
    window.__PNOTE_SYNC_TEST__.setRemote(remoteStripped);
    // Force local to stripped then heal on snapshot
    const localRaw = JSON.parse(localStorage.getItem('pnote_local_data') || '{}');
    if (localRaw.calorie) delete localRaw.calorie.logbook;
    localStorage.setItem('pnote_local_data', JSON.stringify(localRaw));
    return { shadowLen: shadow?.length || 0, hadTypes: Object.keys(cal?.logbook?.types || {}).length };
  });
  // Soft assertion: shadow was written
  record('shadow-written', heal.shadowLen > 0 && heal.hadTypes > 0, heal);

  // Re-open fresh with shadow + stripped remote → heal
  const ctx3 = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: 'light',
    timezoneId: 'Asia/Bangkok',
  });
  const strippedLocal = JSON.parse(snap.local);
  if (strippedLocal.calorie) delete strippedLocal.calorie.logbook;
  const strippedRemote = JSON.parse(JSON.stringify(snap.remote));
  if (strippedRemote.calorie) delete strippedRemote.calorie.logbook;
  await installSyncHook(ctx3, strippedLocal);
  await ctx3.addInitScript((s) => {
    try {
      if (s.shadow) localStorage.setItem('pnote_logbook_shadow', s.shadow);
    } catch { /* ignore */ }
  }, snap);
  const page3 = await ctx3.newPage();
  await page3.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded' });
  await page3.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await page3.evaluate((remote) => {
    window.__PNOTE_SYNC_TEST__.setRemote(remote);
    window.__PNOTE_SYNC_TEST__.deliverNow();
  }, strippedRemote);
  await page3.waitForTimeout(800);
  // Allow pending flush / heal push a moment.
  await page3.waitForFunction(
    () => {
      const remoteTypes = window.__PNOTE_SYNC_TEST__.getRemote()?.calorie?.logbook?.types || {};
      const remoteLive = Object.values(remoteTypes).filter((t) => !t.del);
      const pending = (window.__PNOTE_SYNC_TEST__.app.pendingOps?.() || [])
        .filter((o) => o.kind === 'logbookPut');
      return remoteLive.length >= 1 || pending.length >= 1 || window.__PNOTE_SYNC_TEST__.commitCount() >= 1;
    },
    { timeout: 10000 },
  ).catch(() => {});
  const healed = await page3.evaluate(() => {
    const live = Object.values(window.__PNOTE_SYNC_TEST__.app.getLogbook()?.types || {}).filter((t) => !t.del);
    const remoteTypes = window.__PNOTE_SYNC_TEST__.getRemote()?.calorie?.logbook?.types || {};
    const remoteLive = Object.values(remoteTypes).filter((t) => !t.del);
    const pending = (window.__PNOTE_SYNC_TEST__.app.pendingOps?.() || [])
      .filter((o) => o.kind === 'logbookPut');
    return {
      n: live.length,
      name: live[0]?.name,
      remoteN: remoteLive.length,
      pendingLogbook: pending.length,
      commits: window.__PNOTE_SYNC_TEST__.commitCount(),
    };
  });
  record('shadow-heal', healed.n === 1 && healed.name === 'PersistDrug', healed);
  record(
    'shadow-heal-push',
    healed.remoteN >= 1 || healed.pendingLogbook >= 1 || healed.commits >= 1,
    healed,
  );
  await ctx3.close();
  await ctx2.close();

  // Hit targets ≥44 and no horizontal overflow
  await page.bringToFront();
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await page.click('#hormone-add-btn');
  await page.waitForSelector('#hormone-drug-form');
  const metrics = await page.evaluate(() => {
    const sheet = document.getElementById('calorie-hormone-sheet');
    const buttons = [...sheet.querySelectorAll('button')];
    const small = buttons
      .filter((b) => b.offsetParent !== null && !b.disabled && getComputedStyle(b).visibility !== 'hidden')
      .map((b) => {
        const r = b.getBoundingClientRect();
        return { text: (b.textContent || '').trim().slice(0, 20), w: r.width, h: r.height };
      })
      .filter((b) => b.w < 44 || b.h < 44);
    const dock = document.getElementById('dock-calorie-hormone-btn')?.getBoundingClientRect();
    return {
      overflow: sheet.scrollWidth > 390 + 1,
      scrollWidth: sheet.scrollWidth,
      small,
      dock: dock ? { w: dock.width, h: dock.height } : null,
      bodyOverflow: document.documentElement.scrollWidth > 390 + 1,
    };
  });
  record(
    'hit-targets-44',
    metrics.small.length === 0 && metrics.dock && metrics.dock.w >= 44 && metrics.dock.h >= 44,
    metrics,
  );
  record('no-h-overflow', !metrics.overflow && !metrics.bodyOverflow, {
    scrollWidth: metrics.scrollWidth,
  });

  const build = await page.evaluate(() => document.querySelector('meta[name="pnote-build"]')?.content);
  record('build-meta', build === EXPECT_BUILD, { build, EXPECT_BUILD });
} catch (err) {
  results.ok = false;
  results.error = String(err?.stack || err);
  console.error(results.error);
  try { await shot(page, '25x-error.png'); } catch { /* ignore */ }
} finally {
  await browser.close();
  if (server) server.close();
}

fs.writeFileSync(path.join(OUT, 'e2e-results.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify({ ok: results.ok, cases: Object.keys(results.cases).length }, null, 2));
process.exit(results.ok ? 0 : 1);
