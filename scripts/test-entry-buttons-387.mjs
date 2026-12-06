/**
 * Meal button quick-add pad (Build 387) — default mode, taps, typing, save, toggle.
 * Fake remote only (no Firestore / Storage / live PIN). Clock via pin-page-clock.
 *
 *   node scripts/test-entry-buttons-387.mjs
 *
 * Shots → .tmp-artifacts/entry-387/shots/
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinDateInit, repinPageDate } from './pin-page-clock.mjs';
import {
  chromium,
  exampleLocalData,
  PHOTO_INDEX,
  FAKE_PNG_DATA_URL,
  FOLDABLE_GROUP_IDS,
  PINNED_ISO,
  DATE_KEY,
} from './muscle-376-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = process.env.PNOTE_FRONTEND
  ? path.resolve(process.env.PNOTE_FRONTEND)
  : path.join(ROOT, 'frontend');
const OUT = path.join(ROOT, '.tmp-artifacts/entry-387');
const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || '?';

let okCount = 0;
let failCount = 0;
function assert(cond, msg) {
  if (cond) { okCount += 1; console.log('ok:', msg); } else { failCount += 1; console.error('FAIL:', msg); }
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
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
    server.on('error', reject);
  });
}

const FAKE_OWNER = {
  uid: 'google-owner',
  email: 'yohaken@gmail.com',
  emailVerified: true,
  isAnonymous: false,
  providerId: 'google.com',
  providerData: [{ providerId: 'google.com', email: 'yohaken@gmail.com' }],
};

/** Fake remote — never seeds pnote-entry-mode (default buttons must apply). */
async function installHook(context, localData) {
  await context.addInitScript(pinDateInit, { pinnedIso: PINNED_ISO });
  await context.addInitScript((defaults) => {
    const remoteStore = { payload: JSON.parse(JSON.stringify(defaults.localData)) };
    const watchers = [];
    const photos = JSON.parse(JSON.stringify(defaults.photos));
    const stats = { uploadUrls: 0, deletes: 0 };
    window.__PNOTE_SYNC_TEST__ = {
      skipAuth: true,
      online: true,
      filesStats: stats,
      getUser: () => defaults.user,
      getRemote: () => remoteStore.payload,
      commitRemote: (_id, payload) => { remoteStore.payload = JSON.parse(JSON.stringify(payload)); },
      setRemote: (payload) => { remoteStore.payload = JSON.parse(JSON.stringify(payload)); },
      watchRemoteNotes: (_spaceId, onData) => {
        watchers.push(onData);
        const t = setTimeout(() => onData(JSON.parse(JSON.stringify(remoteStore.payload))), 60);
        return () => clearTimeout(t);
      },
      pushRemoteNotesMerged: async (spaceId, resolveMerged) => {
        const remote = remoteStore.payload;
        const decision = resolveMerged(remote);
        if (!decision || decision.write === false) {
          return { written: false, data: decision?.data != null ? decision.data : remote, remote, flushedIds: null };
        }
        const payload = JSON.parse(JSON.stringify(decision.data));
        window.__PNOTE_SYNC_TEST__.commitRemote(spaceId, payload);
        return { written: true, data: payload, remote, flushedIds: null };
      },
      filesFetchJson: async (url, opts) => {
        const u = String(url || '');
        const method = String(opts?.method || 'GET').toUpperCase();
        if (u.includes('upload-url')) {
          stats.uploadUrls += 1;
          const body = JSON.parse(opts?.body || '{}');
          const storagePath = `spaces/test/mphoto/${body.rowId}/${body.date}-t${stats.uploadUrls}.jpg`;
          photos.unshift({ storagePath, rowId: body.rowId, date: body.date, at: Date.now(), size: body.size || 1 });
          return { uploadUrl: `${location.origin}/__fake-upload/${stats.uploadUrls}`, storagePath, at: Date.now(), maxBytes: 5000000 };
        }
        if (u.includes('files/delete') || method === 'DELETE') {
          stats.deletes += 1;
          throw new Error('delete_blocked_in_test');
        }
        if (u.includes('muscle-photos')) return { photos: JSON.parse(JSON.stringify(photos)) };
        if (u.includes('download-url')) return { downloadUrl: defaults.fakePng, expiresInSec: 600 };
        throw new Error(`files_blocked_in_test:${u.slice(0, 80)}`);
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
      localStorage.setItem('pnote_active_space', 'sp-pnote-shared');
      localStorage.setItem('pnote_auth_provider', 'google');
      localStorage.setItem('pnote_active_build',
        document.querySelector('meta[name="pnote-build"]')?.content || defaults.build);
      sessionStorage.removeItem('pnote_just_locked');
      localStorage.setItem('pnote_local_data', JSON.stringify(defaults.localData));
      localStorage.removeItem('pnote_pending_writes');
      localStorage.removeItem('pnote_meal_batch');
      localStorage.setItem('pnote_mode', 'calorie');
      localStorage.setItem('pnote_muscle_collapsed', JSON.stringify(defaults.collapsed));
      localStorage.setItem('pnote_mphoto_index', JSON.stringify(defaults.photos));
      // Do NOT touch pnote-entry-mode — default buttons; persistence tested across reload.
    } catch { /* */ }
  }, {
    localData, build: BUILD, photos: PHOTO_INDEX, collapsed: FOLDABLE_GROUP_IDS, fakePng: FAKE_PNG_DATA_URL, user: FAKE_OWNER,
  });
}

const external = { blocked: 0 };
const pageErrors = [];

async function newApp(browser, { width, height, scheme }) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: scheme,
    timezoneId: 'Asia/Bangkok',
  });
  await installHook(context, exampleLocalData());
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${width}x${height}-${scheme}: ${e?.message || e}`));
  await page.route(/firebasestorage|storage\.googleapis|firestore\.googleapis/, (route) => {
    external.blocked += 1;
    return route.abort();
  });
  const base = await baseUrl;
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await repinPageDate(page, PINNED_ISO);
  await page.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    null,
    { timeout: 20000 },
  );
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), null, { timeout: 15000 });
  if (scheme === 'dark') await page.evaluate(() => document.body.classList.remove('light'));
  return { context, page };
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
  const dest = path.join(SHOTS, `${name}.png`);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('shot:', dest);
}

async function openMealSheet(page) {
  await page.waitForSelector('#calorie-fab-meal', { state: 'visible', timeout: 10000 });
  await page.locator('#calorie-fab-meal').tap();
  await page.waitForSelector('#calorie-meal-pads:not([hidden])', { timeout: 5000 });
  await page.waitForTimeout(150);
}

async function closeSheet(page) {
  await page.locator('#calorie-quick-cancel').tap();
  await page.waitForFunction(() => document.getElementById('calorie-quick-overlay')?.hidden === true, null, { timeout: 5000 });
  await page.waitForTimeout(500);
}

const readout = (page) => page.evaluate(() => document.getElementById('cq-drum-readout-val')?.textContent || '');

async function padInputVal(page, hostId) {
  return page.evaluate((id) => document.querySelector(`#${id} .qa-total-input`)?.value || '', hostId);
}

async function tapStep(page, hostId, step) {
  await page.locator(`#${hostId} .qa-step[data-step="${step}"]`).tap();
  await page.waitForTimeout(40);
}

async function tapQa(page, hostId, qa) {
  await page.locator(`#${hostId} .qa-fn[data-qa="${qa}"]`).tap();
  await page.waitForTimeout(40);
}

async function waitMealStored(page, pair) {
  return page.waitForFunction((args) => {
    const { dk, pair: p } = args;
    const re = new RegExp(`^${p}$`);
    const day = window.__PNOTE_SYNC_TEST__.app.getDay(dk);
    const remote = (window.__PNOTE_SYNC_TEST__.getRemote()?.calorie?.days || []).find((d) => d.date === dk);
    const has = (meals) => (meals || []).some((m) => re.test(String(m).trim()));
    return has(day?.meals) && has(remote?.meals) ? { local: day.meals, remote: remote.meals } : null;
  }, { dk: DATE_KEY, pair }, { timeout: 8000 }).then((h) => h.jsonValue()).catch(() => null);
}

async function suite(browser, { width, height, scheme }) {
  const L = `${width}x${height}-${scheme}`;
  console.log(`\n=== entry buttons ${L} ===`);
  const { context, page } = await newApp(browser, { width, height, scheme });
  try {
    // a. default buttons chrome
    await openMealSheet(page);
    const chrome = await page.evaluate(() => {
      const pads = document.getElementById('calorie-meal-pads');
      const drums = document.getElementById('calorie-meal-drums');
      const mode = document.getElementById('cq-entry-mode');
      const btn = mode?.querySelector('[data-entry-mode="buttons"]');
      const slider = mode?.querySelector('[data-entry-mode="slider"]');
      return {
        padsHidden: pads?.hidden === true,
        drumsHidden: drums?.hidden === true,
        modeHidden: mode?.hidden === true,
        buttonsActive: btn?.classList.contains('is-active') && btn?.getAttribute('aria-checked') === 'true',
        sliderActive: slider?.classList.contains('is-active'),
        entryKey: localStorage.getItem('pnote-entry-mode'),
      };
    });
    assert(!chrome.padsHidden && chrome.drumsHidden && !chrome.modeHidden, `${L}: pads visible, drums hidden, mode shown`);
    assert(chrome.buttonsActive && !chrome.sliderActive, `${L}: ปุ่มบวก active`);
    assert(chrome.entryKey == null || chrome.entryKey === '', `${L}: no entry-mode key yet (default buttons) (${chrome.entryKey})`);

    // b. step taps + undo
    await tapStep(page, 'cq-pad-kcal', 100);
    await tapStep(page, 'cq-pad-kcal', 100);
    await tapStep(page, 'cq-pad-kcal', 50);
    await tapStep(page, 'cq-pad-kcal', 10);
    await tapStep(page, 'cq-pad-kcal', 1);
    assert((await padInputVal(page, 'cq-pad-kcal')) === '261', `${L}: kcal 261 after steps (${await padInputVal(page, 'cq-pad-kcal')})`);
    await tapQa(page, 'cq-pad-kcal', 'undo');
    assert((await padInputVal(page, 'cq-pad-kcal')) === '260', `${L}: undo → 260`);
    await tapStep(page, 'cq-pad-prot', 20);
    await tapStep(page, 'cq-pad-prot', 5);
    await tapStep(page, 'cq-pad-prot', 1);
    assert((await padInputVal(page, 'cq-pad-prot')) === '26', `${L}: protein 26`);
    assert((await readout(page)) === '260 kcal · โปรตีน 26 ก', `${L}: readout 260 / 26 (${await readout(page)})`);

    // c. no childList mutations inside pads on +10 taps
    const muts = await page.evaluate(async () => {
      const sheet = document.querySelector('.calorie-quick-sheet');
      const pads = document.getElementById('calorie-meal-pads');
      let childList = 0;
      const obs = new MutationObserver((list) => {
        for (const m of list) {
          if (m.type !== 'childList') continue;
          if (pads.contains(m.target) || [...m.addedNodes, ...m.removedNodes].some((n) => n.nodeType === 1 && pads.contains(n))) {
            childList += 1;
          }
        }
      });
      obs.observe(sheet, { subtree: true, childList: true, attributes: true, characterData: true });
      const btn = pads.querySelector('#cq-pad-kcal .qa-step[data-step="10"]');
      for (let i = 0; i < 5; i += 1) btn.click();
      await new Promise((r) => setTimeout(r, 80));
      obs.disconnect();
      return { childList, kcal: pads.querySelector('#cq-pad-kcal .qa-total-input')?.value };
    });
    assert(muts.childList === 0, `${L}: zero childList mutations in pads (${muts.childList})`);
    assert(muts.kcal === '310', `${L}: +10×5 → 310 (${muts.kcal})`);
    // undo the five +10 so save path uses 260,26
    for (let i = 0; i < 5; i += 1) await tapQa(page, 'cq-pad-kcal', 'undo');
    assert((await padInputVal(page, 'cq-pad-kcal')) === '260', `${L}: restored 260 after mutation probe`);

    // d. layout audit
    const a = await page.evaluate(() => {
      const sheet = document.querySelector('.calorie-quick-sheet');
      const tiny = [];
      const smallBtn = [];
      document.querySelectorAll('.calorie-quick-sheet').forEach((root) => {
        root.querySelectorAll('*').forEach((el) => {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) return;
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') return;
          const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
          if (hasText) {
            const fs = parseFloat(style.fontSize);
            if (fs < 12) tiny.push(`${el.className || el.tagName}:${fs}`);
          }
        });
      });
      const targets = [
        ...document.querySelectorAll('#cq-entry-mode button, #calorie-meal-pads button, #calorie-meal-pads .qa-total-input'),
      ];
      targets.forEach((el) => {
        const cs = getComputedStyle(el);
        // Prefer laid-out CSS size (ignores transient :active scale transforms).
        const w = parseFloat(cs.width) || el.getBoundingClientRect().width;
        const h = parseFloat(cs.height) || el.getBoundingClientRect().height;
        if (!w || !h) return;
        if (w < 44 || h < 44) smallBtn.push(`${el.className || el.tagName}:${Math.round(w)}x${Math.round(h)}`);
      });
      const touch = [...document.querySelectorAll('#calorie-meal-pads .qa-step')].map((el) => getComputedStyle(el).touchAction);
      return {
        docSW: document.documentElement.scrollWidth,
        iw: window.innerWidth,
        sheetSW: sheet.scrollWidth,
        sheetCW: sheet.clientWidth,
        tiny,
        smallBtn,
        touchOk: touch.length > 0 && touch.every((t) => t === 'manipulation'),
      };
    });
    assert(a.docSW <= a.iw, `${L}: no page overflow (${a.docSW} ≤ ${a.iw})`);
    assert(a.sheetSW <= a.sheetCW, `${L}: no sheet overflow (${a.sheetSW} ≤ ${a.sheetCW})`);
    assert(a.tiny.length === 0, `${L}: text ≥ 12px (${a.tiny.slice(0, 4).join(', ')})`);
    assert(a.smallBtn.length === 0, `${L}: targets ≥ 44px (${a.smallBtn.slice(0, 4).join(', ')})`);
    assert(a.touchOk, `${L}: qa-step touch-action manipulation`);
    await shot(page, `${L}-pads`);

    // e. save 260,26
    await page.locator('#calorie-quick-ok').tap();
    await page.waitForFunction(() => document.getElementById('calorie-quick-overlay')?.hidden === true, null, { timeout: 5000 });
    const saved = await waitMealStored(page, '260,26');
    assert(!!saved, `${L}: meal 260,26 saved (${JSON.stringify(saved)})`);
    await page.waitForTimeout(500);

    // f. manual typing kcal-only 345,0
    await openMealSheet(page);
    await page.locator('#cq-pad-kcal .qa-total-input').tap();
    await page.evaluate(() => {
      const el = document.querySelector('#cq-pad-kcal .qa-total-input');
      el.focus();
      el.select();
    });
    await page.keyboard.type('345');
    await page.locator('#cq-pad-kcal .qa-total-input').evaluate((el) => el.blur());
    assert((await padInputVal(page, 'cq-pad-kcal')) === '345', `${L}: typed kcal 345`);
    // Protein starts at 0 on a fresh add sheet — clear is disabled; force 0 via click if enabled.
    const protClearEnabled = await page.evaluate(() => {
      const btn = document.querySelector('#cq-pad-prot .qa-fn[data-qa="clear"]');
      if (!btn || btn.disabled) return false;
      btn.click();
      return true;
    });
    assert((await padInputVal(page, 'cq-pad-prot')) === '0', `${L}: protein cleared/0 (clearEnabled=${protClearEnabled})`);
    await page.locator('#calorie-quick-ok').tap();
    await page.waitForFunction(() => document.getElementById('calorie-quick-overlay')?.hidden === true, null, { timeout: 5000 });
    const kcalOnly = await waitMealStored(page, '345,0');
    assert(!!kcalOnly, `${L}: meal 345,0 saved (${JSON.stringify(kcalOnly)})`);
    await page.waitForTimeout(500);

    // g. protein-only 0,30
    await openMealSheet(page);
    await tapStep(page, 'cq-pad-prot', 20);
    await tapStep(page, 'cq-pad-prot', 10);
    assert((await padInputVal(page, 'cq-pad-prot')) === '30', `${L}: protein 30`);
    await page.locator('#calorie-quick-ok').tap();
    await page.waitForFunction(() => document.getElementById('calorie-quick-overlay')?.hidden === true, null, { timeout: 5000 });
    const protOnly = await waitMealStored(page, '0,30');
    assert(!!protOnly, `${L}: meal 0,30 saved (${JSON.stringify(protOnly)})`);
    await page.waitForTimeout(500);

    // h. clear + undo
    await openMealSheet(page);
    await tapStep(page, 'cq-pad-kcal', 100);
    assert((await padInputVal(page, 'cq-pad-kcal')) === '100', `${L}: +100 → 100`);
    await tapQa(page, 'cq-pad-kcal', 'clear');
    assert((await padInputVal(page, 'cq-pad-kcal')) === '0', `${L}: clear → 0`);
    await tapQa(page, 'cq-pad-kcal', 'undo');
    assert((await padInputVal(page, 'cq-pad-kcal')) === '100', `${L}: undo clear → 100`);

    // i. toggle to slider, persist across reload
    await page.locator('#cq-entry-mode [data-entry-mode="slider"]').tap();
    await page.waitForSelector('#calorie-meal-drums:not([hidden])', { timeout: 5000 });
    const toggled = await page.evaluate(() => {
      const pads = document.getElementById('calorie-meal-pads');
      const drums = document.getElementById('calorie-meal-drums');
      const val = document.getElementById('cq-drum-readout-val')?.textContent || '';
      return {
        padsHidden: pads?.hidden === true,
        drumsHidden: drums?.hidden === true,
        readout: val,
        mode: localStorage.getItem('pnote-entry-mode'),
        windows: document.querySelectorAll('#calorie-meal-drums .drum-window').length,
      };
    });
    assert(toggled.padsHidden && !toggled.drumsHidden, `${L}: slider shows drums`);
    assert(toggled.readout.startsWith('100 kcal'), `${L}: value carried (${toggled.readout})`);
    assert(toggled.mode === 'slider', `${L}: entry-mode=slider persisted`);
    assert(toggled.windows === 2, `${L}: 2 drum windows`);
    await closeSheet(page);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await repinPageDate(page, PINNED_ISO);
    await page.waitForFunction(
      () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
      null,
      { timeout: 20000 },
    );
    await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), null, { timeout: 15000 });
    if (scheme === 'dark') await page.evaluate(() => document.body.classList.remove('light'));

    await page.waitForSelector('#calorie-fab-meal', { state: 'visible', timeout: 10000 });
    await page.locator('#calorie-fab-meal').tap();
    await page.waitForSelector('#calorie-meal-drums:not([hidden])', { timeout: 5000 });
    const afterReload = await page.evaluate(() => ({
      padsHidden: document.getElementById('calorie-meal-pads')?.hidden === true,
      drumsHidden: document.getElementById('calorie-meal-drums')?.hidden === true,
      mode: localStorage.getItem('pnote-entry-mode'),
      windows: document.querySelectorAll('#calorie-meal-drums .drum-window').length,
    }));
    assert(afterReload.padsHidden && !afterReload.drumsHidden && afterReload.mode === 'slider' && afterReload.windows === 2,
      `${L}: slider persisted after reload`);

    await page.locator('#cq-entry-mode [data-entry-mode="buttons"]').tap();
    await page.waitForSelector('#calorie-meal-pads:not([hidden])', { timeout: 5000 });
    await closeSheet(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await repinPageDate(page, PINNED_ISO);
    await page.waitForFunction(
      () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
      null,
      { timeout: 20000 },
    );
    await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), null, { timeout: 15000 });
    if (scheme === 'dark') await page.evaluate(() => document.body.classList.remove('light'));
    await openMealSheet(page);
    const backButtons = await page.evaluate(() => ({
      padsHidden: document.getElementById('calorie-meal-pads')?.hidden === true,
      drumsHidden: document.getElementById('calorie-meal-drums')?.hidden === true,
      mode: localStorage.getItem('pnote-entry-mode'),
    }));
    assert(!backButtons.padsHidden && backButtons.drumsHidden && backButtons.mode === 'buttons',
      `${L}: buttons persisted after reload`);
    await closeSheet(page);

    // j. edit existing meal 580,3
    await page.evaluate(() => document.querySelector('input[data-ctc-meal="0"]')?.focus());
    await page.waitForSelector('#calorie-meal-pads:not([hidden])', { timeout: 5000 });
    await page.waitForTimeout(200);
    const editVals = await page.evaluate(() => ({
      kcal: document.querySelector('#cq-pad-kcal .qa-total-input')?.value,
      prot: document.querySelector('#cq-pad-prot .qa-total-input')?.value,
      readout: document.getElementById('cq-drum-readout-val')?.textContent || '',
    }));
    assert(editVals.kcal === '580' && editVals.prot === '3', `${L}: edit opens 580 / 3 (${editVals.kcal}/${editVals.prot})`);
    assert(editVals.readout === '580 kcal · โปรตีน 3 ก', `${L}: edit readout (${editVals.readout})`);
    await shot(page, `${L}-edit`);
    await closeSheet(page);
  } finally {
    await context.close();
  }
}

const started = startServer();
const baseUrl = started.then((s) => s.base);
const { server } = await started;
const browser = await chromium.launch({ headless: true });
console.log('FRONTEND', FRONTEND, 'BUILD', BUILD);

try {
  const wrap = async (label, fn) => {
    try { await fn(); } catch (err) { assert(false, `${label} threw ${String(err?.message || err).split('\n')[0]}`); }
  };
  for (const [width, height] of [[390, 844], [430, 932]]) {
    for (const scheme of ['light', 'dark']) {
      await wrap(`entry ${width}x${height}-${scheme}`, () => suite(browser, { width, height, scheme }));
    }
  }
  assert(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 3).join(' | ')})`);
  assert(external.blocked === 0, `0 live Storage / Firestore requests (${external.blocked})`);
} finally {
  await browser.close();
  server.close();
}

console.log(`\n${okCount} ok / ${failCount} fail`);
process.exit(failCount ? 1 : 0);
