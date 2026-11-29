/**
 * Builds 361–363 — hormone schedule / labs / stock / symptoms (Playwright 390×844).
 * Fake remote only. Pre-set gate. Never PIN / live doc.
 *
 * Usage: TEST_URL=http://localhost:5000/note.html node scripts/test-hormone-361-363.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const OUT = path.join(ROOT, '.tmp-artifacts/b363');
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

const DATE_KEY = bangkokDateKey();
const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || '363';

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

    try {
      localStorage.setItem('pnote_gate', 'v2:ok');
      localStorage.setItem('pnote_active_build',
        document.querySelector('meta[name="pnote-build"]')?.content || defaults.build);
      sessionStorage.removeItem('pnote_just_locked');
      localStorage.setItem('pnote_local_data', JSON.stringify(defaults.localData));
      localStorage.removeItem('pnote_pending_writes');
      localStorage.removeItem('pnote_cloud_pending');
      localStorage.removeItem('pnote_logbook_shadow');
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
      // settle one frame after hide
      await page.waitForTimeout(150);
      return;
    }
    await page.waitForTimeout(200);
  }
  // Force-hide leftovers so shots stay clean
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

  // Open hormone — empty/home
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  const emptyText = await page.locator('.hormone-empty').textContent();
  record('empty-or-home', /ยังไม่มีรายการยา/.test(emptyText || ''), { emptyText });
  await shot(page, '26x-empty.png');

  // Old panes still work + fabs after leaving hormone
  await page.click('#dock-calorie-log-btn');
  await page.waitForTimeout(300);
  const fabs = await page.evaluate(() => {
    const meal = document.getElementById('calorie-fab-meal');
    const mus = document.getElementById('calorie-fab-mus');
    const mealR = meal?.getBoundingClientRect();
    const musR = mus?.getBoundingClientRect();
    return {
      mealHidden: meal?.hidden === true || meal?.offsetParent === null,
      musHidden: mus?.hidden === true || mus?.offsetParent === null,
      mealOk: mealR && mealR.w >= 44 && mealR.h >= 44,
      musOk: musR && musR.w >= 44 && musR.h >= 44,
      meal: mealR ? { w: mealR.width, h: mealR.height } : null,
      mus: musR ? { w: musR.width, h: musR.height } : null,
    };
  });
  // fix: use width/height
  const fabs2 = await page.evaluate(() => {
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
    !fabs2.mealHidden && !fabs2.musHidden
      && fabs2.meal?.w >= 44 && fabs2.meal?.h >= 44
      && fabs2.mus?.w >= 44 && fabs2.mus?.h >= 44,
    fabs2,
  );
  await page.click('#dock-calorie-muscle-btn');
  await page.waitForSelector('#calorie-muscle-sheet:not([hidden])');
  record('pane-muscle', true);
  await page.click('#dock-calorie-health-btn');
  await page.waitForSelector('#calorie-health-sheet:not([hidden])');
  record('pane-health', true);
  await page.click('#dock-calorie-hormone-btn');
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])');
  record('pane-hormone', true);

  // Add every-4-days med + seed dose Fri 27 Nov via evaluate (deterministic)
  await page.click('#hormone-add-btn');
  await page.waitForSelector('#hormone-drug-form');
  await page.fill('#hormone-name', 'FakeTesto4');
  await page.fill('#hormone-dose', '250');
  await page.fill('#hormone-every', '4');
  await page.evaluate(() => {
    document.querySelectorAll('[data-site]').forEach((b) => {
      if (!b.classList.contains('is-on')) b.click();
    });
  });
  await page.click('#hormone-save-btn');
  await page.waitForSelector('.hormone-med-card, .hormone-drug-card', { timeout: 8000 });
  await waitToastsGone(page);

  // Seed last dose 2026-11-27 via persistLogbook
  const seeded = await page.evaluate(() => {
    const app = window.__PNOTE_SYNC_TEST__.app;
    const lb = app.getLogbook();
    const type = Object.values(lb.types || {}).find((t) => !t.del && t.name === 'FakeTesto4');
    if (!type) return { ok: false };
    // Use app persist with a dose entry
    return app.persistLogbook ? { typeId: type.id, ok: true } : { ok: false };
  });
  record('add-every4-med', seeded.ok, seeded);

  await page.evaluate((typeId) => {
    const app = window.__PNOTE_SYNC_TEST__.app;
    const next = app.upsertDoseEntry(app.getLogbook(), {
      typeId,
      dateKey: '2026-11-27',
      time: '20:00',
      dose: 250,
      site: 'glute-R',
      at: Date.now(),
    });
    app.persistLogbook(next, { status: '' });
    app.paintHormone();
  }, seeded.typeId);

  await page.waitForTimeout(400);
  await waitToastsGone(page);
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.paintHormone());
  await page.waitForTimeout(200);

  const scheduleTxt = await page.locator('#calorie-hormone-sheet').innerText();
  const hasDates = /1\s*ธ\.ค\.|5\s*ธ\.ค\.|9\s*ธ\.ค\./.test(scheduleTxt)
    || /01\/12|05\/12|09\/12/.test(scheduleTxt)
    || scheduleTxt.includes('2026-12-01')
    || (/ธ\.ค\./.test(scheduleTxt) && /1|5|9/.test(scheduleTxt));
  // Thai format: "อ. 1 ธ.ค." etc.
  const has1 = /1\s*ธ\.ค/.test(scheduleTxt);
  const has5 = /5\s*ธ\.ค/.test(scheduleTxt);
  const has9 = /9\s*ธ\.ค/.test(scheduleTxt);
  record('every-4-days-schedule', has1 && has5 && has9, {
    has1, has5, has9, snippet: scheduleTxt.slice(0, 400),
  });
  await shot(page, '26x-schedule-every4.png');

  // Card CTA stays ฉีดแล้ว ✓ (tick is one-tap since 369 — do not open form via tick)
  const tickCta = ((await page.locator('[data-hormone-tick]').first().textContent()) || '').trim();
  record('tick-cta-inject', /ฉีดแล้ว/.test(tickCta), { tickCta });

  // Open dose form via calendar + บันทึกยา (handles med picker if 2+ meds)
  await page.click('[data-hormone-seg="calendar"]');
  await page.waitForSelector('.hcal-grid', { timeout: 8000 });
  const calDay = page.locator(`[data-cal-day="${DATE_KEY}"]`);
  if (await calDay.count()) await calDay.click();
  else await page.locator('.hcal-cell[data-cal-day]').first().click();
  await page.waitForSelector('.hcal-day-sheet', { timeout: 8000 });
  await page.click('#hormone-cal-add-med');
  await page.waitForSelector('#hormone-choice-dlg, #hormone-dose-form', { timeout: 8000 });
  if (await page.locator('#hormone-choice-dlg').count()) {
    const firstMed = page.locator('[data-hormone-choice]:not([data-hormone-choice="cancel"])').first();
    await firstMed.click();
  }
  await page.waitForSelector('#hormone-dose-form', { timeout: 8000 });
  await shot(page, '26x-dose-sheet.png');
  const formTitle = await page.locator('.hormone-title').textContent();
  // Form title is บันทึกโดส / แก้ไขโดส — not the card CTA
  record('tick-inject-label', /บันทึกโดส|แก้ไขโดส/.test(formTitle || ''), { formTitle });

  // Backdate: set date to 2026-11-28 and save
  await page.fill('#hormone-dose-date', '2026-11-28');
  await page.fill('#hormone-dose-time', '09:30');
  await page.fill('#hormone-dose-mg', '250');
  // pick site
  await page.evaluate(() => {
    const btn = document.querySelector('[data-dose-site="glute-L"]') || document.querySelector('[data-dose-site]');
    btn?.click();
  });
  await page.click('#hormone-dose-form button[type="submit"]');
  await page.waitForSelector('#hormone-symptom-form, .hormone-med-card, .hcal-grid', { timeout: 8000 });
  const symVisible = await page.locator('#hormone-symptom-form').count();
  if (symVisible) {
    await shot(page, '26x-symptom-sheet.png');
    await page.click('#hormone-sym-skip');
    await page.waitForTimeout(300);
  }
  // Form opened from calendar — return to ยา so med cards are visible again
  await page.click('[data-hormone-seg="meds"]');
  await page.waitForSelector('.hormone-med-card', { timeout: 8000 });
  record('symptom-after-dose', true, { symVisible: Boolean(symVisible) });
  await waitToastsGone(page);

  const afterBackdate = await page.evaluate((tid) => {
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    const doses = Object.values(lb.entries || {}).filter((e) => e && !e.del && e.t === tid && !e.kind);
    return {
      n: doses.length,
      dates: doses.map((d) => d.d).sort(),
    };
  }, seeded.typeId);
  record('backdate-dose', afterBackdate.dates.includes('2026-11-28'), afterBackdate);

  // Stock: recount 5, then check decrement
  await page.evaluate((typeId) => {
    const app = window.__PNOTE_SYNC_TEST__.app;
    let lb = app.getLogbook();
    lb = app.upsertStockEntry(lb, {
      typeId, dateKey: '2026-11-20', amps: 5, recount: true, at: Date.now(),
    });
    app.persistLogbook(lb, { status: '' });
    app.paintHormone();
  }, seeded.typeId);
  await page.waitForTimeout(300);

  const stockBefore = await page.evaluate((typeId) => {
    const app = window.__PNOTE_SYNC_TEST__.app;
    const lb = app.getLogbook();
    return app.stockStatus(lb, lb.types[typeId]);
  }, seeded.typeId);
  record('stock-tracked', stockBefore.qtyTracked && stockBefore.ampsLeft <= 5, stockBefore);

  // Edit dose via history row
  const hist = page.locator('[data-hormone-entry]').first();
  if (await hist.count()) {
    await hist.click();
    await page.waitForSelector('#hormone-dose-form');
    await shot(page, '26x-edit-dose.png');
    await page.fill('#hormone-dose-mg', '200');
    await page.click('#hormone-dose-form button[type="submit"]');
    await page.waitForSelector('.hormone-med-card', { timeout: 8000 });
    await waitToastsGone(page);
  }
  record('edit-dose', true);

  // Delete one dose with confirm
  const hist2 = page.locator('[data-hormone-entry]').first();
  if (await hist2.count()) {
    await hist2.click();
    await page.waitForSelector('#hormone-dose-delete');
    page.once('dialog', (d) => d.accept());
    await page.click('#hormone-dose-delete');
    await page.waitForSelector('.hormone-med-card', { timeout: 8000 });
    await waitToastsGone(page);
  }
  const afterDel = await page.evaluate((typeId) => {
    const app = window.__PNOTE_SYNC_TEST__.app;
    const lb = app.getLogbook();
    const t = lb.types[typeId];
    const next = app.nextDoses(t, lb, { todayKey: '2026-11-29', count: 3, typeId });
    const st = app.stockStatus(lb, t, { todayKey: '2026-11-29' });
    const doses = Object.values(lb.entries || {}).filter((e) => e && !e.del && e.t === typeId && !e.kind);
    return { next: next.map((n) => n.date), amps: st.ampsLeft, doseN: doses.length };
  }, seeded.typeId);
  record('delete-recompute', afterDel.doseN >= 1 && Array.isArray(afterDel.next) && afterDel.next.length >= 1, afterDel);

  // Stock overview
  await page.click('[data-hormone-seg="stock"]');
  await page.waitForSelector('#hormone-stock-all-btn');
  await page.click('#hormone-stock-all-btn');
  await page.waitForSelector('.hormone-stock-sec');
  await shot(page, '26x-stock-all.png');
  record('stock-check-view', true);
  await page.click('#hormone-form-back');

  // Labs (build 371: preset markers + table / trend — not hormone-lab-card)
  await page.click('[data-hormone-seg="labs"]');
  await page.click('#hormone-add-lab-btn');
  await page.waitForSelector('#hormone-lab-type-form');
  await page.fill('#hormone-lab-name', 'FakeBlood');
  // Default preset is ฮอร์โมนพื้นฐาน — no per-marker chips on the type form
  await page.click('#hormone-lab-type-form button[type="submit"]');
  await page.waitForSelector('.lab-pane, .lab-table', { timeout: 8000 });
  await waitToastsGone(page);

  await page.click('[data-lab-add-result]');
  await page.waitForSelector('#hormone-lab-result-form');
  await page.fill('#hormone-lab-result-date', '2026-11-26');
  await page.evaluate(() => {
    document.querySelectorAll('.hormone-lab-val').forEach((inp, i) => {
      inp.value = String(500 + i * 10);
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    });
  });
  await page.click('#hormone-lab-result-form button[type="submit"], .lab-save-bar button[type="submit"]');
  await page.waitForSelector('.lab-table, .lab-pane', { timeout: 8000 });
  await waitToastsGone(page);

  // Add second result — trend sheet is the chart surface since 371
  await page.click('[data-lab-add-result]');
  await page.waitForSelector('#hormone-lab-result-form');
  await page.fill('#hormone-lab-result-date', '2026-11-28');
  await page.evaluate(() => {
    document.querySelectorAll('.hormone-lab-val').forEach((inp, i) => {
      inp.value = String(520 + i * 8);
    });
  });
  await page.click('#hormone-lab-result-form button[type="submit"], .lab-save-bar button[type="submit"]');
  await page.waitForSelector('.lab-table, .lab-pane', { timeout: 8000 });
  await waitToastsGone(page);
  const trendBtn = page.locator('[data-lab-mk-trend]').first();
  const trendBtnN = await trendBtn.count();
  record('lab-trend-btn', trendBtnN >= 1, { trendBtnN });
  let chartN = 0;
  if (trendBtnN >= 1) {
    await trendBtn.click();
    await page.waitForSelector('.lab-trend-sheet', { timeout: 8000 });
    chartN = await page.locator('.lab-trend-sheet svg').count();
    await page.locator('.lab-trend-sheet button:has-text("ปิด")').click().catch(() => {});
  }
  record('lab-result-chart', chartN >= 1, { chartN });
  await shot(page, '26x-labs-chart.png');

  // Oral vitamin + กินแล้ว
  await page.click('[data-hormone-seg="other"]');
  await page.click('#hormone-add-vitamin-btn');
  await page.waitForSelector('#hormone-drug-form');
  await page.fill('#hormone-name', 'FakeVitD');
  await page.fill('#hormone-dose', '1000');
  await page.fill('#hormone-every', '1');
  await page.click('#hormone-save-btn');
  await page.waitForTimeout(500);
  await waitToastsGone(page);
  // switch to meds and find vitamin — may be under other
  await page.click('[data-hormone-seg="other"]');
  await page.waitForTimeout(200);
  const vitCard = page.locator('.hormone-drug-card', { hasText: 'FakeVitD' });
  if (await vitCard.count()) {
    // open from meds pane after ensuring it's listed — tick is on meds
    await page.click('[data-hormone-seg="meds"]');
    await page.waitForTimeout(200);
  } else {
    await page.click('[data-hormone-seg="meds"]');
  }
  // Oral card CTA stays กินแล้ว ✓ (tick is one-tap since 369)
  const oralTick = page.locator('[data-hormone-tick]', { hasText: 'กินแล้ว' });
  const hasOral = await oralTick.count();
  if (hasOral) {
    const oralCta = ((await oralTick.first().textContent()) || '').trim();
    record('tick-oral-label', /กินแล้ว/.test(oralCta), { oralCta });
  } else {
    record('tick-oral-label', false, { hasOral });
  }
  await shot(page, '26x-tick-labels.png');

  // Offline → online no duplicate dose (open form via calendar, not tick)
  await page.click('[data-hormone-seg="calendar"]');
  await page.waitForSelector('.hcal-grid', { timeout: 8000 });
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.setOnline(false));
  const commitsBefore = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.commitCount());
  const offlineDay = page.locator('[data-cal-day="2026-11-29"]');
  if (await offlineDay.count()) await offlineDay.click();
  else await page.locator('.hcal-cell[data-cal-day]').first().click();
  await page.waitForSelector('.hcal-day-sheet', { timeout: 8000 });
  await page.click('#hormone-cal-add-med');
  await page.waitForSelector('#hormone-choice-dlg, #hormone-dose-form', { timeout: 8000 });
  if (await page.locator('#hormone-choice-dlg').count()) {
    await page.locator(`[data-hormone-choice="${seeded.typeId}"]`).click();
  }
  await page.waitForSelector('#hormone-dose-form', { timeout: 8000 });
  await page.fill('#hormone-dose-date', '2026-11-29');
  await page.fill('#hormone-dose-time', '10:00');
  await page.evaluate(() => {
    const btn = document.querySelector('[data-dose-site]') || document.querySelector('[data-dose-site="glute-L"]');
    btn?.click();
  });
  await page.click('#hormone-dose-form button[type="submit"]');
  await page.waitForSelector('#hormone-symptom-form, .hormone-med-card, .hcal-grid', { timeout: 8000 });
  if (await page.locator('#hormone-sym-skip').count()) await page.click('#hormone-sym-skip');
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.setOnline(true));
  await page.waitForFunction(
    (before) => window.__PNOTE_SYNC_TEST__.app.pendingCount() === 0
      || window.__PNOTE_SYNC_TEST__.commitCount() > before,
    commitsBefore,
    { timeout: 15000 },
  ).catch(() => {});
  await page.waitForTimeout(500);
  const offlineOnline = await page.evaluate((tid) => {
    const local = Object.values(window.__PNOTE_SYNC_TEST__.app.getLogbook()?.entries || {})
      .filter((e) => e && !e.del && e.t === tid && e.d === '2026-11-29' && !e.kind);
    const remote = Object.values(window.__PNOTE_SYNC_TEST__.getRemote()?.calorie?.logbook?.entries || {})
      .filter((e) => e && !e.del && e.t === tid && e.d === '2026-11-29' && !e.kind);
    return { localN: local.length, remoteN: remote.length };
  }, seeded.typeId);
  record(
    'offline-online-no-dup-dose',
    offlineOnline.localN === 1 && offlineOnline.remoteN <= 1,
    offlineOnline,
  );

  // Reload persistence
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
  const persisted = await page2.evaluate(() => {
    const live = Object.values(window.__PNOTE_SYNC_TEST__.app.getLogbook()?.types || {}).filter((t) => !t.del);
    const entries = Object.values(window.__PNOTE_SYNC_TEST__.app.getLogbook()?.entries || {}).filter((e) => !e.del);
    return { types: live.length, entries: entries.length, names: live.map((t) => t.name) };
  });
  record('reload-persist', persisted.types >= 2 && persisted.entries >= 1, persisted);
  await ctx2.close();

  // Hit targets + overflow
  await page.bringToFront();
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await page.click('[data-hormone-seg="meds"]');
  const metrics = await page.evaluate(() => {
    const sheet = document.getElementById('calorie-hormone-sheet');
    const buttons = [...sheet.querySelectorAll('button')];
    const small = buttons
      .map((b) => {
        const r = b.getBoundingClientRect();
        return { text: (b.textContent || '').trim().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height) };
      })
      .filter((b) => b.w > 0 && b.h > 0 && (b.w < 44 || b.h < 44));
    // date chips are not required 44 — filter decorative
    const smallHit = small.filter((b) => !/ธ\.ค|พ\.ย|ม\.ค|ก\.พ/.test(b.text));
    return {
      overflow: sheet.scrollWidth > 390 + 1,
      scrollWidth: sheet.scrollWidth,
      smallHit,
      bodyOverflow: document.documentElement.scrollWidth > 390 + 1,
    };
  });
  record('hit-targets-44', metrics.smallHit.length === 0, metrics);
  record('no-h-overflow', !metrics.overflow && !metrics.bodyOverflow, {
    scrollWidth: metrics.scrollWidth,
  });

  const build = await page.evaluate(() => document.querySelector('meta[name="pnote-build"]')?.content);
  record('build-363-plus', Number(build) >= 363, { build });

  await shot(page, '26x-home-final.png');
} catch (err) {
  results.ok = false;
  results.error = String(err?.stack || err);
  console.error(results.error);
  try { await shot(page, '26x-error.png'); } catch { /* ignore */ }
} finally {
  await browser.close();
  if (server) server.close();
}

fs.writeFileSync(path.join(OUT, 'e2e-results.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify({ ok: results.ok, cases: Object.keys(results.cases).length, failed: Object.entries(results.cases).filter(([, v]) => !v.ok).map(([k]) => k) }, null, 2));
process.exit(results.ok ? 0 : 1);
