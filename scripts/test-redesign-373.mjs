/**
 * Build 373 — redesign phase 1–2 Playwright checks @ 390×844.
 * Fake remote only. Clock pinned to 30 Nov 2026 11:00 Asia/Bangkok.
 * Screenshots → .tmp-artifacts/b373-plan/shots/44x-*.png
 * (keeps 43x-before-today.png as the before image when present)
 *
 *   node scripts/test-redesign-373.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { pinDateInit, repinPageDate } from './pin-page-clock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const SHOTS = path.join(ROOT, '.tmp-artifacts/b373-plan/shots');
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
  .match(/pnote-build" content="(\d+)"/) || [])[1] || '373';

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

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
      waist: 91.4 + ((i % 4) - 1) * 0.3,
      waistAt: isoAt(key, 7, 22),
      neck: 40.3,
      neckAt: isoAt(key, 7, 23),
      bodyFat: 22.4 - (28 - i) * 0.02,
    });
  }
  add(YDAY, {
    weight: 84.8,
    weightAt: isoAt(YDAY, 7, 15),
    waist: 91.5,
    waistAt: isoAt(YDAY, 7, 16),
    neck: 40.3,
    neckAt: isoAt(YDAY, 7, 17),
    bodyFat: 22.1,
    meals: ['680,44', '540,36', '500,40'],
    mealsAt: [isoAt(YDAY, 8, 5), isoAt(YDAY, 12, 40), isoAt(YDAY, 19, 20)],
  });
  add(DATE_KEY, {
    weight: 84.8,
    weightAt: isoAt(YDAY, 7, 15), // carried
    waist: 92,
    waistAt: isoAt(DATE_KEY, 8, 51),
    neck: 40.3,
    neckAt: '1970-01-01T00:00:00.001Z',
    bodyFat: 22.1,
    meals: ['450,38'],
    mealsAt: [isoAt(DATE_KEY, 8, 20)],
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
      freqMeals: [
        { text: '650,42', label: 'ข้าวไก่', count: 18, lastAt: isoAt(YDAY, 12, 30) },
        { text: '320,28', label: 'โปรตีนเชค', count: 12, lastAt: isoAt(YDAY, 16, 0) },
      ],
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

async function waitReady(page) {
  await repinPageDate(page, PINNED_ISO);
  await page.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 });
}

async function openLogPane(page) {
  await page.click('#dock-calorie-log-btn');
  await page.waitForSelector('#calorie-today-card:not([hidden])', { timeout: 8000 });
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

async function boot(browser, localData) {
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
  return { context, page };
}

function composePair(beforePath, afterPath, outPath) {
  // Side-by-side via sharp if available; otherwise skip quietly.
  try {
    const { createRequire: cr } = require('module');
    // Prefer raw PNG concat with pure Node — skip if ImageMagick missing.
  } catch { /* */ }
  try {
    const { execSync } = require('child_process');
    execSync(
      `magick "${beforePath}" "${afterPath}" +append "${outPath}"`,
      { stdio: 'ignore' },
    );
    console.log('shot:', outPath);
    return true;
  } catch {
    try {
      const { execSync } = require('child_process');
      execSync(
        `convert "${beforePath}" "${afterPath}" +append "${outPath}"`,
        { stdio: 'ignore' },
      );
      console.log('shot:', outPath);
      return true;
    } catch {
      console.log('skip: 44x-pair-today.png (no ImageMagick)');
      return false;
    }
  }
}

const { server, base } = await startServer();
const browser = await chromium.launch({ headless: true });

try {
  const localData = exampleLocalData();
  const { context, page } = await boot(browser, localData);
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await waitReady(page);
  await openLogPane(page);
  await page.waitForTimeout(400);

  assert(BUILD === '373', `build meta is 373 (got ${BUILD})`);

  // Carried weight tile
  const weightTileClass = await page.locator('#ctc-tile-weight').getAttribute('class');
  assert(weightTileClass?.includes('is-carried'), `weight tile is-carried (got ${weightTileClass})`);
  const weightAt = await page.locator('#calorie-today-weight-at').innerText();
  assert(weightAt.includes('ยกมา') && weightAt.includes('29/11'), `carried stamp (got '${weightAt}')`);

  // Chip row clears floating FABs on light first paint @ 390×844
  const chipDock = await page.evaluate(() => {
    const chips = document.getElementById('calorie-today-chips');
    const actions = document.querySelector('.ctn-actions');
    if (!chips || chips.hidden || chips.getClientRects().length === 0) {
      return { ok: false, reason: 'chips missing/hidden' };
    }
    if (!actions || actions.hidden || actions.getClientRects().length === 0) {
      return { ok: false, reason: 'dock missing/hidden' };
    }
    const cr = chips.getBoundingClientRect();
    const fabs = [...actions.querySelectorAll('.ctn-btn')].filter((el) => !el.hidden);
    const boxes = fabs.length
      ? fabs.map((el) => el.getBoundingClientRect())
      : [actions.getBoundingClientRect()];
    const dockTop = Math.min(...boxes.map((r) => r.top));
    const fabBox = {
      top: dockTop,
      left: Math.min(...boxes.map((r) => r.left)),
      right: Math.max(...boxes.map((r) => r.right)),
      bottom: Math.max(...boxes.map((r) => r.bottom)),
    };
    const gap = dockTop - cr.bottom;
    const intersects = !(cr.bottom <= fabBox.top || cr.top >= fabBox.bottom
      || cr.right <= fabBox.left || cr.left >= fabBox.right);
    return {
      ok: gap >= 4 && !intersects,
      gap,
      chipBottom: cr.bottom,
      dockTop,
      intersects,
    };
  });
  assert(
    chipDock.ok,
    `chip row above dock FABs (gap=${chipDock.gap?.toFixed?.(1) ?? chipDock.reason}, intersects=${chipDock.intersects})`,
  );

  // Neck carried label: full ยกมา, no ellipsis clip
  const neckAt = await page.evaluate(() => {
    const btn = document.getElementById('calorie-today-neck-at');
    if (!btn || btn.hidden) return null;
    const text = (btn.textContent || '').trim();
    return {
      text,
      scrollW: btn.scrollWidth,
      clientW: btn.clientWidth,
      visible: btn.getClientRects().length > 0,
    };
  });
  assert(neckAt?.visible, 'neck -at visible');
  assert(
    neckAt?.text.includes('ยกมา') && !/^[^ย]*กมา/.test(neckAt?.text || ''),
    `neck -at full ยกมา (got '${neckAt?.text}')`,
  );
  assert(
    (neckAt?.scrollW || 0) <= (neckAt?.clientW || 0) + 1,
    `neck -at no ellipsis overflow (scroll=${neckAt?.scrollW} client=${neckAt?.clientW})`,
  );

  // Month totals strip ≥ 12px
  const totalsFs = await page.evaluate(() => {
    const el = document.querySelector('.calorie-totals');
    if (!el || el.hidden || el.getClientRects().length === 0) return null;
    return parseFloat(getComputedStyle(el).fontSize);
  });
  if (totalsFs != null) {
    assert(totalsFs >= 12, `.calorie-totals font-size ≥ 12 (got ${totalsFs})`);
  } else {
    console.log('ok: .calorie-totals not visible (skip fs check)');
  }

  // Hero remain kcal: no redundant เหลือ when remaining (positive)
  const remainKcal = await page.locator('#calorie-today-remain-kcal').innerText();
  const remainIsOver = await page.locator('#calorie-today-remain-kcal').evaluate(
    (el) => el.classList.contains('is-over'),
  );
  if (!remainIsOver && remainKcal && remainKcal !== '—') {
    assert(
      !remainKcal.includes('เหลือ'),
      `remain kcal omits เหลือ (got '${remainKcal}')`,
    );
  }

  // Tap targets ≥ 44
  const sizes = await page.evaluate(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el || el.hidden) return null;
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    };
    return {
      settings: rect('#settings-btn'),
      log: rect('#dock-calorie-log-btn'),
      muscle: rect('#dock-calorie-muscle-btn'),
      health: rect('#dock-calorie-health-btn'),
      hormone: rect('#dock-calorie-hormone-btn'),
      meal: rect('#calorie-fab-meal'),
      mus: rect('#calorie-fab-mus'),
      weightTile: rect('#ctc-tile-weight'),
      waistTile: rect('#ctc-tile-waist'),
      weightAt: rect('#calorie-today-weight-at'),
      waistAt: rect('#calorie-today-waist-at'),
    };
  });
  for (const [k, r] of Object.entries(sizes)) {
    assert(r && r.w >= 44 && r.h >= 44, `44px ${k} (got ${r?.w}×${r?.h})`);
  }

  // Tiny text / overflow scoped to redesign surfaces (table/dash are out of scope §8)
  const layout = await page.evaluate(() => {
    const roots = [
      document.getElementById('board-topbar'),
      document.getElementById('calorie-today-card'),
      document.getElementById('calorie-topnav'),
    ].filter(Boolean);
    const allowScroll = (el) => el.matches?.('[data-allow-x-scroll], .ctc-chips, .chips-x, .ctc-body-avgs, .ctc-meals, .ctn-actions')
      || el.closest?.('[data-allow-x-scroll], .ctc-chips, .chips-x, .ctc-body-avgs, .ctc-meals, .ctn-actions');
    const tiny = [];
    for (const root of roots) {
      root.querySelectorAll('*').forEach((el) => {
        if (!(el instanceof HTMLElement)) return;
        if (el.closest('.legal, .settings-hint, .hormone-disclaimer, .title-version')) return;
        if (el.hidden || el.getClientRects().length === 0) return;
        const text = (el.childNodes.length === 1 && el.childNodes[0].nodeType === 3)
          ? el.textContent.trim()
          : '';
        const isInput = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA';
        if (!text && !isInput) return;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (Number.isFinite(fs) && fs < 12) {
          tiny.push({
            tag: el.tagName,
            cls: String(el.className).slice(0, 40),
            fs,
            text: (text || el.value || el.getAttribute('aria-label') || '').slice(0, 40),
          });
        }
      });
    }
    let overflow = false;
    for (const root of roots) {
      root.querySelectorAll('*').forEach((el) => {
        if (!(el instanceof HTMLElement) || el.hidden) return;
        if (allowScroll(el)) return;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > 390.5) overflow = true;
      });
    }
    const ch = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const tileInputs = [...document.querySelectorAll('.ctc-body-tile input')].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        id: el.id,
        w: r.width,
        ch: r.width / (ch * 0.5), // approx; real check uses getBoundingClientRect vs 3ch below
        px: r.width,
      };
    }).filter((t) => t.px > 0);
    // Measure 3ch against the tile input's own font
    const miniWidths = [...document.querySelectorAll('.ctc-body-tile input')].map((el) => {
      if (el.hidden || el.getClientRects().length === 0) return null;
      const probe = document.createElement('span');
      probe.textContent = '000';
      probe.style.cssText = `position:absolute;visibility:hidden;font:${getComputedStyle(el).font}`;
      document.body.appendChild(probe);
      const threeCh = probe.getBoundingClientRect().width;
      probe.remove();
      return { id: el.id, w: el.getBoundingClientRect().width, min: threeCh };
    }).filter(Boolean);
    return { tiny: tiny.slice(0, 12), overflow, miniWidths, tileInputs };
  });
  assert(layout.tiny.length === 0, `no text < 12px on chrome/card/nav (got ${JSON.stringify(layout.tiny)})`);
  assert(!layout.overflow, 'no overflow past 390.5px on chrome/card/nav');
  for (const t of layout.miniWidths || []) {
    assert(t.w + 0.5 >= t.min, `tile input ${t.id} width ≥ 3ch (got ${t.w.toFixed(1)} vs ${t.min.toFixed(1)})`);
  }

  const mealFab = await page.locator('#calorie-fab-meal span').innerText();
  assert(mealFab.trim() === 'มื้อ', `meal FAB span is มื้อ (got '${mealFab}')`);

  const chipTexts = await page.locator('#calorie-today-chips .ctc-chip').allTextContents();
  assert(
    chipTexts.some((t) => t.includes('ข้าวไก่') || t.includes('โปรตีน')),
    `freq meal chip shows name (got ${JSON.stringify(chipTexts)})`,
  );

  await shot(page, '44x-today.png');
  await shot(page, '44x-nav-dock.png');

  // Dark
  await page.evaluate(() => document.body.classList.remove('light'));
  await page.waitForTimeout(200);
  await shot(page, '44x-today-dark.png');
  await page.evaluate(() => document.body.classList.add('light'));

  // Open body entry via tile label — H1: prefill + main button must not wipe
  await page.click('#ctc-tile-weight .ctc-tile-label');
  await page.waitForSelector('#body-entry-overlay:not([hidden])', { timeout: 5000 });
  const carryVisible = await page.locator('#body-entry-carry').isVisible();
  assert(carryVisible, 'body-entry shows carried banner');
  const prefill = await page.locator('#body-entry-value').inputValue();
  assert(prefill === '84.8', `carried weight prefill 84.8 (got '${prefill}')`);
  const saveLabel = await page.locator('#body-entry-save').innerText();
  assert(!saveLabel.includes('เคลียร์'), `save label is not เคลียร์ (got '${saveLabel}')`);
  assert(saveLabel.includes('84.8'), `save label shows 84.8 (got '${saveLabel}')`);

  const keySizes = await page.evaluate(() => {
    const keys = [...document.querySelectorAll('.body-entry-key, #body-entry-save')];
    return keys.map((el) => {
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), t: el.textContent.trim().slice(0, 12) };
    });
  });
  for (const k of keySizes) {
    assert(k.w >= 44 && k.h >= 44, `44px body-entry ${k.t || 'key'} (got ${k.w}×${k.h})`);
  }
  await shot(page, '44x-body-entry.png');

  // Default sheet time follows nowMs() AND sits near pinned 11:00 (catches broken pin)
  const defaultHm = await page.locator('#body-entry-time').inputValue();
  const expectedHm = await page.evaluate(() => {
    const ms = window.__PNOTE_SYNC_TEST__.app.nowMs();
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Bangkok',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(ms));
  });
  assert(/^\d{2}:\d{2}$/.test(defaultHm), `default sheet time HH:MM (got '${defaultHm}')`);
  assert(defaultHm === expectedHm, `default sheet time matches nowMs (${expectedHm}) (got '${defaultHm}')`);
  const hmParts = defaultHm.split(':').map(Number);
  const minsFrom11 = Math.abs((hmParts[0] * 60 + hmParts[1]) - (11 * 60));
  assert(minsFrom11 <= 5, `default sheet time within 5m of 11:00 pin (got '${defaultHm}')`);

  // Tap main button without confirm — must keep 84.8 (not wipe)
  await page.click('#body-entry-save');
  await page.waitForFunction(
    () => document.getElementById('body-entry-overlay')?.hidden === true,
    { timeout: 5000 },
  );
  await page.waitForTimeout(300);
  const afterSaveKeep = await page.evaluate(() => {
    const d = window.__PNOTE_SYNC_TEST__.app.getDay?.('2026-11-30');
    return { w: d?.weight, mt: d?.weightMt || '' };
  });
  assert(Number(afterSaveKeep.w) === 84.8, `main save keeps weight 84.8 (got ${afterSaveKeep.w})`);

  // Clear then ใช้ค่าเดิม (restore carried path)
  await page.click('#ctc-tile-weight .ctc-tile-label');
  await page.waitForSelector('#body-entry-overlay:not([hidden])');
  for (let i = 0; i < 6; i += 1) {
    await page.click('.body-entry-key[data-key="back"]');
  }
  const clearLabel = await page.locator('#body-entry-save').innerText();
  assert(clearLabel.includes('ลบค่า'), `cleared value shows ลบค่า (got '${clearLabel}')`);
  await page.click('#body-entry-save');
  await page.waitForSelector('#note-confirm-overlay:not([hidden])', { timeout: 5000 });
  await page.click('#note-confirm-ok');
  await page.waitForFunction(
    () => document.getElementById('body-entry-overlay')?.hidden === true,
    { timeout: 5000 },
  );
  await page.waitForTimeout(200);

  await page.click('#ctc-tile-weight .ctc-tile-label');
  await page.waitForSelector('#body-entry-overlay:not([hidden])');
  const carryAgain = await page.locator('#body-entry-carry').isVisible();
  assert(carryAgain, 'empty weight shows carried banner again');
  await page.fill('#body-entry-time', '11:00');
  await page.click('#body-entry-reuse');
  await page.waitForFunction(
    () => document.getElementById('body-entry-overlay')?.hidden === true,
    { timeout: 5000 },
  );
  await page.waitForTimeout(300);
  const afterReuse = await page.evaluate(() => {
    const d = window.__PNOTE_SYNC_TEST__.app.getDay?.('2026-11-30');
    const btn = document.getElementById('calorie-today-weight-at');
    const tile = document.getElementById('ctc-tile-weight');
    return {
      w: d?.weight,
      mt: d?.weightMt || '',
      btn: btn?.textContent || '',
      carried: tile?.classList.contains('is-carried'),
      logged: tile?.classList.contains('is-logged'),
    };
  });
  assert(Number(afterReuse.w) === 84.8, `reuse keeps 84.8 (got ${afterReuse.w})`);
  assert(afterReuse.btn.trim() === '11:00', `reuse flips to today clock (got '${afterReuse.btn}')`);
  assert(!afterReuse.carried && afterReuse.logged, 'reuse tile is-logged not is-carried');
  assert(afterReuse.mt.includes('T04:00') || afterReuse.mt.includes('11:00'),
    `reuse wrote weightMt (got ${afterReuse.mt})`);

  // Waist: first keypad digit replaces prefill (92 → 1), then save 91.2
  await page.click('#ctc-tile-waist .ctc-tile-label');
  await page.waitForSelector('#body-entry-overlay:not([hidden])');
  const waistPrefill = await page.locator('#body-entry-value').inputValue();
  assert(waistPrefill === '92', `waist prefill 92 (got '${waistPrefill}')`);
  await page.click('.body-entry-key[data-key="1"]');
  const afterReplace = await page.locator('#body-entry-value').inputValue();
  assert(afterReplace === '1', `first keypad digit replaces (got '${afterReplace}')`);
  await page.fill('#body-entry-value', '91.2');
  await page.fill('#body-entry-time', '10:30');
  await page.click('#body-entry-save');
  await page.waitForFunction(
    () => document.getElementById('body-entry-overlay')?.hidden === true,
    { timeout: 5000 },
  );
  await page.waitForTimeout(300);
  const waistState = await page.evaluate(() => {
    const d = window.__PNOTE_SYNC_TEST__.app.getDay?.('2026-11-30');
    return {
      waist: d?.waist,
      mt: d?.waistMt || '',
      btn: document.getElementById('calorie-today-waist-at')?.textContent || '',
      input: document.getElementById('calorie-today-waist')?.value || '',
    };
  });
  assert(Number(waistState.waist) === 91.2, `save waist 91.2 (got ${waistState.waist})`);
  assert(waistState.input === '91.2', `input shows 91.2 (got ${waistState.input})`);
  assert(waistState.btn.trim() === '10:30', `waist btn 10:30 (got '${waistState.btn}')`);
  assert(waistState.mt.includes('T03:30') || waistState.mt.includes('10:30'),
    `waistMt set (got ${waistState.mt})`);

  // #calorie-today-weight still fillable (372 path)
  await page.locator('#calorie-today-weight').fill('80.5');
  await page.locator('#calorie-today-weight').dispatchEvent('change');
  await page.waitForTimeout(400);
  const typed = await page.evaluate(() => {
    const d = window.__PNOTE_SYNC_TEST__.app.getDay?.('2026-11-30');
    return { w: d?.weight, btn: document.getElementById('calorie-today-weight-at')?.textContent || '' };
  });
  assert(Number(typed.w) === 80.5, `direct fill weight 80.5 (got ${typed.w})`);
  assert(/^\d{2}:\d{2}$/.test(typed.btn.trim()) && !typed.btn.includes('ยกมา'),
    `direct fill stamps today HM (got '${typed.btn}')`);

  // -at still opens measure-time overlay
  await page.click('#calorie-today-weight-at');
  await page.waitForSelector('#measure-time-overlay:not([hidden])', { timeout: 5000 });
  const bodyHidden = await page.locator('#body-entry-overlay').isHidden();
  assert(bodyHidden, '-at opens measure-time only (body-entry stays closed)');
  await page.click('#measure-time-cancel');

  // Pair shot if possible (before image stays 43x-before-today.png)
  const before = path.join(SHOTS, '43x-before-today.png');
  const after = path.join(SHOTS, '44x-today.png');
  if (fs.existsSync(before) && fs.existsSync(after)) {
    composePair(before, after, path.join(SHOTS, '44x-pair-today.png'));
  }

  await context.close();
} finally {
  await browser.close();
  server.close();
}

if (failed) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nAll redesign-373 checks passed');
