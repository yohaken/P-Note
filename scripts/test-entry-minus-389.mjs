/**
 * Meal button pad subtract mode (Build 389) — sign toggle, clamp, independent pads, save.
 * Fake remote only (no Firestore / Storage / live PIN). Clock via pin-page-clock.
 *
 *   node scripts/test-entry-minus-389.mjs
 *
 * Shots → .tmp-artifacts/entry-389/shots/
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
const OUT = path.join(ROOT, '.tmp-artifacts/entry-389');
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

async function padInputVal(page, hostId) {
  return page.evaluate((id) => document.querySelector(`#${id} .qa-total-input`)?.value || '', hostId);
}

async function stepTexts(page, hostId) {
  return page.evaluate((id) => [...document.querySelectorAll(`#${id} .qa-step`)].map((el) => el.textContent), hostId);
}

async function signState(page, hostId) {
  return page.evaluate((id) => {
    const sign = document.querySelector(`#${id} [data-qa="sign"]`);
    const pad = document.querySelector(`#${id} .qa-pad`);
    return {
      exists: !!sign,
      pressed: sign?.getAttribute('aria-pressed') || null,
      minus: pad?.classList.contains('qa-pad--minus') === true,
    };
  }, hostId);
}

async function tapStep(page, hostId, step) {
  await page.locator(`#${hostId} .qa-step[data-step="${step}"]`).tap();
  await page.waitForTimeout(40);
}

async function tapSign(page, hostId) {
  await page.locator(`#${hostId} [data-qa="sign"]`).tap();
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
  console.log(`\n=== entry minus ${L} ===`);
  const { context, page } = await newApp(browser, { width, height, scheme });
  try {
    // a. open meal sheet; assert toggle + default plus step labels
    await openMealSheet(page);
    const kcalSign = await signState(page, 'cq-pad-kcal');
    const protSign = await signState(page, 'cq-pad-prot');
    assert(kcalSign.exists && protSign.exists, `${L}: sign toggle in each pad`);
    assert(kcalSign.pressed === 'false' && protSign.pressed === 'false', `${L}: aria-pressed false default`);
    assert(!kcalSign.minus && !protSign.minus, `${L}: no qa-pad--minus default`);
    assert((await stepTexts(page, 'cq-pad-kcal')).join(',') === '+1,+10,+50,+100',
      `${L}: kcal steps +1,+10,+50,+100 (${(await stepTexts(page, 'cq-pad-kcal')).join(',')})`);
    assert((await stepTexts(page, 'cq-pad-prot')).join(',') === '+1,+5,+10,+20',
      `${L}: prot steps +1,+5,+10,+20 (${(await stepTexts(page, 'cq-pad-prot')).join(',')})`);

    // b. kcal subtract path + clamp + no-op at 0
    await tapStep(page, 'cq-pad-kcal', 100);
    await tapStep(page, 'cq-pad-kcal', 100);
    await tapStep(page, 'cq-pad-kcal', 50);
    assert((await padInputVal(page, 'cq-pad-kcal')) === '250', `${L}: kcal 250 after +100+100+50`);

    await tapSign(page, 'cq-pad-kcal');
    const afterSign = await signState(page, 'cq-pad-kcal');
    assert(afterSign.pressed === 'true' && afterSign.minus, `${L}: kcal minus mode on`);
    assert((await stepTexts(page, 'cq-pad-kcal')).join(',') === '−1,−10,−50,−100',
      `${L}: kcal steps −1,−10,−50,−100 (${(await stepTexts(page, 'cq-pad-kcal')).join(',')})`);

    await tapStep(page, 'cq-pad-kcal', 10);
    assert((await padInputVal(page, 'cq-pad-kcal')) === '240', `${L}: −10 → 240`);
    await tapStep(page, 'cq-pad-kcal', 100);
    await tapStep(page, 'cq-pad-kcal', 100);
    assert((await padInputVal(page, 'cq-pad-kcal')) === '40', `${L}: −100−100 → 40`);
    await tapStep(page, 'cq-pad-kcal', 50);
    assert((await padInputVal(page, 'cq-pad-kcal')) === '0', `${L}: −50 → 0 clamped`);

    await tapStep(page, 'cq-pad-kcal', 10);
    assert((await padInputVal(page, 'cq-pad-kcal')) === '0', `${L}: −10 at 0 stays 0`);
    await tapQa(page, 'cq-pad-kcal', 'undo');
    assert((await padInputVal(page, 'cq-pad-kcal')) === '40', `${L}: undo after no-op → 40 (not 0)`);

    // re-apply to a known value for later independence / plus checks
    await tapStep(page, 'cq-pad-kcal', 10); // still minus → 30
    assert((await padInputVal(page, 'cq-pad-kcal')) === '30', `${L}: re-apply −10 → 30`);

    // c. protein stays plus while kcal is minus; then protein subtract
    const protWhileKcalMinus = await signState(page, 'cq-pad-prot');
    assert(protWhileKcalMinus.pressed === 'false' && !protWhileKcalMinus.minus,
      `${L}: protein still plus while kcal minus`);
    assert((await stepTexts(page, 'cq-pad-prot')).join(',') === '+1,+5,+10,+20',
      `${L}: protein step texts still +`);
    await tapStep(page, 'cq-pad-prot', 20);
    assert((await padInputVal(page, 'cq-pad-prot')) === '20', `${L}: protein +20`);
    await tapSign(page, 'cq-pad-prot');
    assert((await signState(page, 'cq-pad-prot')).minus, `${L}: protein minus on`);
    await tapStep(page, 'cq-pad-prot', 5);
    assert((await padInputVal(page, 'cq-pad-prot')) === '15', `${L}: protein −5 → 15`);

    // d. toggle kcal back to plus → +10 adds
    await tapSign(page, 'cq-pad-kcal');
    const kcalPlusAgain = await signState(page, 'cq-pad-kcal');
    assert(kcalPlusAgain.pressed === 'false' && !kcalPlusAgain.minus, `${L}: kcal back to plus`);
    assert((await stepTexts(page, 'cq-pad-kcal')).join(',') === '+1,+10,+50,+100',
      `${L}: kcal steps + again`);
    await tapStep(page, 'cq-pad-kcal', 10);
    assert((await padInputVal(page, 'cq-pad-kcal')) === '40', `${L}: +10 adds → 40`);

    // e. zero childList mutations during 5 step clicks in minus mode
    await tapSign(page, 'cq-pad-kcal'); // back to minus at 40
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
    assert(muts.childList === 0, `${L}: zero childList mutations in pads on step taps (${muts.childList})`);
    assert(muts.kcal === '0', `${L}: −10×5 from 40 → 0 (${muts.kcal})`);

    // f. layout audit in minus mode + screenshot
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
        ...document.querySelectorAll('#calorie-meal-pads button, #calorie-meal-pads .qa-total-input'),
      ];
      targets.forEach((el) => {
        const cs = getComputedStyle(el);
        const w = parseFloat(cs.width) || el.getBoundingClientRect().width;
        const h = parseFloat(cs.height) || el.getBoundingClientRect().height;
        if (!w || !h) return;
        if (w < 44 || h < 44) smallBtn.push(`${el.className || el.tagName}:${Math.round(w)}x${Math.round(h)}`);
      });
      const touchEls = [...document.querySelectorAll('#calorie-meal-pads .qa-step, #calorie-meal-pads .qa-sign')];
      const touch = touchEls.map((el) => getComputedStyle(el).touchAction);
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
    assert(a.touchOk, `${L}: qa-step/qa-sign touch-action manipulation`);
    await shot(page, `${L}-minus`);

    // g. save meal produced with subtraction: kcal 300−50→250, protein 20−5→15
    await closeSheet(page);
    await openMealSheet(page);
    await tapStep(page, 'cq-pad-kcal', 100);
    await tapStep(page, 'cq-pad-kcal', 100);
    await tapStep(page, 'cq-pad-kcal', 100);
    await tapSign(page, 'cq-pad-kcal');
    await tapStep(page, 'cq-pad-kcal', 50);
    assert((await padInputVal(page, 'cq-pad-kcal')) === '250', `${L}: save path kcal 250`);
    await tapStep(page, 'cq-pad-prot', 20);
    await tapSign(page, 'cq-pad-prot');
    await tapStep(page, 'cq-pad-prot', 5);
    assert((await padInputVal(page, 'cq-pad-prot')) === '15', `${L}: save path prot 15`);
    await page.locator('#calorie-quick-ok').tap();
    await page.waitForFunction(() => document.getElementById('calorie-quick-overlay')?.hidden === true, null, { timeout: 5000 });
    const saved = await waitMealStored(page, '250,15');
    assert(!!saved, `${L}: meal 250,15 saved (${JSON.stringify(saved)})`);
    await page.waitForTimeout(500);

    // h. reopen → both pads back to plus
    await openMealSheet(page);
    const reopenK = await signState(page, 'cq-pad-kcal');
    const reopenP = await signState(page, 'cq-pad-prot');
    assert(reopenK.pressed === 'false' && !reopenK.minus, `${L}: reopen kcal plus`);
    assert(reopenP.pressed === 'false' && !reopenP.minus, `${L}: reopen prot plus`);
    assert((await stepTexts(page, 'cq-pad-kcal')).join(',') === '+1,+10,+50,+100',
      `${L}: reopen kcal step texts +`);
    assert((await stepTexts(page, 'cq-pad-prot')).join(',') === '+1,+5,+10,+20',
      `${L}: reopen prot step texts +`);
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
      await wrap(`entry minus ${width}x${height}-${scheme}`, () => suite(browser, { width, height, scheme }));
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
