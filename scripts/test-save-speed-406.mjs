/**
 * Build 406 — local-first saves. Feedback and UI updates land from the local
 * write while the mocked cloud push is delayed by 3 s.
 * Chromium + WebKit, 390x844 and 430x932. Mock data only.
 *
 *   node scripts/test-save-speed-406.mjs
 *   ONLY=chromium | ONLY=webkit
 *   QUICK=1 — first viewport only
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The fixture creates a shots folder on import; keep it out of the repo.
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pnote-406-'));
process.env.PNOTE_SHOTS_DIR = TMP;

const F = await import('./muscle-376-fixture.mjs');
const L = await import('../frontend/js/logbook.js');
const { normalizeCalorie, appendQuickMeal, patchDay, ensureDay } = await import('../frontend/js/calorie.js');

const { DATE_KEY } = F;
const PUSH_DELAY_MS = 3000;
const LIMIT_MS = 300;
const ROW = 'r-chest-upper';

const results = {};
let group = 'static';
function check(cond, msg, detail = '') {
  results[group] ||= { pass: 0, fail: 0 };
  if (cond) {
    results[group].pass += 1;
    console.log(`ok: [${group}] ${msg}`);
  } else {
    results[group].fail += 1;
    console.log(`FAIL: [${group}] ${msg}${detail !== '' ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
  }
}

function seed() {
  const at = Date.parse(`${DATE_KEY}T03:00:00Z`);
  const data = F.exampleLocalData();
  let lb = { v: 1, types: {}, entries: {} };
  lb = L.upsertLogbookType(lb, L.createMedType({ id: 't_inj', name: 'Testoviron', doseMg: 250, ampMg: 250, every: 7, at: 1 }));
  lb = L.upsertStockEntry(lb, { typeId: 't_inj', dateKey: '2026-11-01', amps: 10, recount: true, at: 2 });
  lb = L.upsertDoseEntry(lb, { typeId: 't_inj', dateKey: '2026-11-23', time: '08:30', dose: 250, site: 'glute-L', at: at - 1000 });
  lb = L.upsertPlanEntry(lb, { typeId: 't_inj', dateKey: DATE_KEY, dose: 250, entryId: 'pl1', at });
  lb = L.upsertLogbookType(lb, L.createLabType({
    id: 't_lab', name: 'ตรวจเลือด', linkType: 't_inj', at: 1,
    markers: [{ k: 'e2', label: 'E2', unit: 'pg/mL', lo: 20, hi: 50, cat: 'horm' }],
  }));
  lb = L.upsertLabEntry(lb, { typeId: 't_lab', dateKey: '2026-11-29', time: '08:00', values: { e2: 56 }, entryId: 'l2', at: 11 });
  data.calorie.logbook = lb;
  return data;
}

let baseUrl = '';

async function openApp(browser, { width, height }) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    timezoneId: 'Asia/Bangkok',
    serviceWorkers: 'block',
  });
  await F.installSyncHook(context, seed());
  await context.addInitScript((photos) => {
    const hook = window.__PNOTE_SYNC_TEST__;
    const list = JSON.parse(JSON.stringify(photos));
    const t = window.__t406 = { pushes: 0, commits: 0, failPush: false, photos: list, uploads: 0 };
    const commit = hook.commitRemote;
    hook.commitRemote = (id, payload) => {
      if (t.failPush) throw new Error('mock_push_failed');
      t.commits += 1;
      commit(id, payload);
    };
    hook.__afterResolve = () => { t.pushes += 1; };
    const original = hook.filesFetchJson;
    hook.filesFetchJson = async (url, opts) => {
      const u = String(url || '');
      if (u.includes('upload-url')) {
        const body = JSON.parse(opts?.body || '{}');
        t.uploads += 1;
        const storagePath = `spaces/test/mphoto/${body.rowId}/${body.date}-new${t.uploads}.jpg`;
        list.unshift({ storagePath, rowId: body.rowId, date: body.date, at: Date.now(), size: body.size || 1 });
        return { uploadUrl: `${location.origin}/__fake-upload/1`, storagePath, at: Date.now(), maxBytes: 5000000 };
      }
      if (u.includes('muscle-photos') && String(opts?.method || 'GET').toUpperCase() === 'GET') {
        return { photos: JSON.parse(JSON.stringify(list)) };
      }
      return original(url, opts);
    };
  }, F.PHOTO_INDEX);

  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  const env = { context, page, errors, uploadHold: null };
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('dialog', (d) => d.accept());
  await page.route('**/*', async (route) => {
    const u = route.request().url();
    if (u.includes('/__fake-upload/')) {
      if (env.uploadHold) await env.uploadHold;
      return route.fulfill({ status: 200, body: '' });
    }
    if (u === `${baseUrl}/__/firebase/init.json`) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    if (u.startsWith(baseUrl) || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    if (u.includes('gstatic.com/firebasejs')) return route.continue();
    return route.fulfill({ status: 204, body: '' });
  });
  await page.goto(`${baseUrl}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await F.waitReady(page);
  await page.waitForTimeout(400);

  // Watch every overlay change for blocking states.
  await page.evaluate(() => {
    const ov = document.getElementById('sync-saved-overlay');
    const watch = window.__ov406 = { shown: 0, bad: [] };
    const sample = () => {
      if (ov.hidden) return;
      watch.shown += 1;
      const msg = ov.textContent.trim();
      const pe = getComputedStyle(ov).pointerEvents;
      const hit = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      if (pe !== 'none' || ov.classList.contains('is-busy') || ov.contains(hit) || /กำลังบันทึก|ไม่สำเร็จ/.test(msg)) {
        watch.bad.push({ pe, msg });
      }
    };
    new MutationObserver(sample).observe(ov, { attributes: true, childList: true, subtree: true, characterData: true });
    const toast = document.getElementById('action-toast');
    new MutationObserver(() => {
      if (!toast.hidden && /ซิงค์ไม่สำเร็จ/.test(toast.textContent)) watch.bad.push({ toast: toast.textContent.trim() });
    }).observe(toast, { attributes: true, childList: true, subtree: true, characterData: true });
  });
  return env;
}

async function tap(page, selector) {
  const loc = page.locator(selector).first();
  await loc.scrollIntoViewIfNeeded();
  await loc.tap();
  await page.waitForTimeout(80);
}

const clearFeedback = (page) => page.evaluate(() => {
  const a = document.getElementById('action-toast');
  a.hidden = true;
  a.classList.remove('visible');
  document.getElementById('sync-saved-overlay').hidden = true;
});

/** Tap `selector` and time from the click until feedback + `updated()` are true. */
async function timedSave(page, label, selector, updated, arg = {}) {
  await clearFeedback(page);
  const loc = page.locator(selector).first();
  await loc.scrollIntoViewIfNeeded();
  await page.evaluate(({ src, arg, selector }) => {
    const isUpdated = new Function('arg', `return (${src})(arg);`);
    window.__m406 = new Promise((resolve) => {
      const onClick = (e) => {
        if (!e.target.closest?.(selector)) return;
        document.removeEventListener('click', onClick, true);
        const t0 = performance.now();
        const commits0 = window.__t406.commits;
        const poll = () => {
          const pop = document.getElementById('sync-saved-overlay');
          const toast = document.getElementById('action-toast');
          const popOk = !pop.hidden && /อัปเดตแล้ว/.test(pop.textContent);
          const toastOk = !toast.hidden && toast.textContent.trim().length > 0;
          const ui = Boolean(isUpdated(arg));
          const ms = performance.now() - t0;
          const feedback = (popOk || toastOk) && !/ไม่สำเร็จ/.test(toastOk ? toast.textContent : '');
          if ((feedback && ui) || ms > 1500) {
            const hit = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
            resolve({
              ms,
              feedback,
              popOk,
              toastOk,
              ui,
              clickThrough: !pop.contains(hit),
              commits: window.__t406.commits - commits0,
              text: (popOk ? pop.textContent : toast.textContent).trim(),
            });
            return;
          }
          setTimeout(poll, 0);
        };
        queueMicrotask(poll);
      };
      document.addEventListener('click', onClick, true);
    });
  }, { src: updated.toString(), arg, selector });
  await loc.tap();
  const m = await page.evaluate(() => window.__m406);
  check(m.feedback && m.ui && m.ms < LIMIT_MS,
    `${label}: feedback + UI in ${Math.round(m.ms)} ms`, m);
  check(m.clickThrough, `${label}: confirmation lets taps through`);
  return m;
}

const setDelay = (page, ms) => page.evaluate((v) => { window.__PNOTE_SYNC_TEST__.pushDelayMs = v; }, ms);
const remote = (page) => page.evaluate(() => window.__PNOTE_SYNC_TEST__.getRemote());
const remoteMeals = (r, dk = DATE_KEY) => (r.calorie.days.find((d) => d.date === dk)?.meals || []).filter(Boolean);
const doseToday = (lb) => Object.values(lb?.entries || {})
  .some((e) => e.t === 't_inj' && e.d === DATE_KEY && !e.kind && !e.del);

async function settleSync(page) {
  await page.waitForFunction(() => {
    const s = window.__PNOTE_SYNC_TEST__.app.syncStatus().state;
    const t = window.__t406;
    return s !== 'busy' && t.commits === t.pushes && window.__PNOTE_SYNC_TEST__.app.pendingCount() === 0;
  }, null, { timeout: 20000 });
}

async function openMeal(page) {
  await page.waitForTimeout(250);
  await tap(page, '#calorie-fab-meal');
  await page.waitForSelector('#calorie-quick-overlay:not([hidden]) #cq-pad-kcal .qa-step[data-step="100"]');
  await tap(page, '#cq-pad-kcal .qa-step[data-step="100"]');
  await tap(page, '#cq-pad-prot .qa-step[data-step="10"]');
}

async function saveMeal(page, label) {
  await openMeal(page);
  const before = await page.evaluate(() => document.getElementById('calorie-today-bal-value').textContent);
  return timedSave(page, `${label} meal`, '#calorie-quick-ok', ({ before, dk }) => {
    const meals = window.__PNOTE_SYNC_TEST__.app.getDay(dk)?.meals || [];
    return document.getElementById('calorie-quick-overlay').hidden
      && meals.includes('100,10')
      && document.getElementById('calorie-today-bal-value').textContent !== before;
  }, { before, dk: DATE_KEY });
}

async function runMain(browser, vp) {
  const L_ = `${vp.width}`;
  const env = await openApp(browser, vp);
  const { page } = env;
  try {
    // Let one-time muscle layout migration finish before slowing the network.
    await F.openMuscle(page);
    await settleSync(page);
    await tap(page, '#dock-calorie-log-btn');
    await page.waitForSelector('#calorie-fab-meal', { state: 'visible' });

    await setDelay(page, PUSH_DELAY_MS);
    const c0 = await page.evaluate(() => window.__t406.commits);

    const meal = await saveMeal(page, L_);
    check(meal.commits === 0 && !remoteMeals(await remote(page)).includes('100,10'),
      `${L_}: meal feedback shown before cloud commit`);

    await tap(page, '#ctc-tile-weight .ctc-tile-label');
    await page.waitForSelector('#body-entry-overlay:not([hidden])');
    await page.fill('#body-entry-time', '07:30');
    for (const k of ['7', '9', '.', '5']) await tap(page, `.body-entry-key[data-key="${k}"]`);
    await timedSave(page, `${L_} body`, '#body-entry-save', ({ dk }) => (
      document.getElementById('body-entry-overlay').hidden
      && Number(window.__PNOTE_SYNC_TEST__.app.getDay(dk)?.weight) === 79.5
      && document.getElementById('calorie-today-weight').value === '79.5'
    ), { dk: DATE_KEY });

    await tap(page, '#calorie-fab-mus');
    await page.waitForSelector('#calorie-quick-overlay:not([hidden]) #cq-life-sex');
    await tap(page, '#cq-life-sex');
    await timedSave(page, `${L_} exercise`, '#calorie-quick-ok', ({ dk }) => (
      document.getElementById('calorie-quick-overlay').hidden
      && (window.__PNOTE_SYNC_TEST__.app.getDay(dk)?.exercises || []).some((e) => e.includes('❤️'))
    ), { dk: DATE_KEY });

    await F.openMuscle(page);
    await page.evaluate(({ row, dk }) => window.__PNOTE_SYNC_TEST__.app.openMuscleDaySheet(row, dk), { row: ROW, dk: DATE_KEY });
    await page.waitForSelector('#muscle-sets-overlay:not([hidden]) [data-sets-add]');
    await tap(page, '#muscle-sets-overlay [data-sets-add]');
    const setSpec = await page.evaluate(({ row, dk }) => window.__PNOTE_SYNC_TEST__.app.setsDraftSpec(row, dk), { row: ROW, dk: DATE_KEY });
    await timedSave(page, `${L_} workout set`, '#muscle-sets-overlay [data-sets-save]', ({ key }) => {
      const st = document.querySelector('#muscle-sets-overlay .sets-status');
      return st.classList.contains('is-ok')
        && Boolean(window.__PNOTE_SYNC_TEST__.app.getCalorie().muscleTree.sets?.[key]?.v);
    }, { key: `${ROW}|${DATE_KEY}` });
    check(Boolean(setSpec), `${L_}: workout set draft (${setSpec})`);

    // Photo: local preview appears at once and upload continues in background.
    let release;
    env.uploadHold = new Promise((r) => { release = r; });
    const chooserP = page.waitForEvent('filechooser');
    await tap(page, '[data-sets-photo="album"]');
    await (await chooserP).setFiles({
      name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(F.FAKE_PNG_DATA_URL.split(',')[1], 'base64'),
    });
    await page.waitForSelector('[data-mphoto-up="upload"]', { state: 'visible' });
    await tap(page, '[data-mphoto-up="upload"]');
    await tap(page, '[data-mphoto-up="background"]');
    const preview = '.sets-photo-thumb img[data-mphoto-path="local-upload"]';
    await page.waitForSelector(preview, { state: 'attached' });
    check(await page.locator('#mphoto-up-overlay').isHidden()
      && await page.locator(preview).evaluate((img) => img.src.startsWith('blob:')),
    `${L_}: photo preview shown while upload runs in background`);
    await tap(page, `.sets-photo-thumb:has(img[data-mphoto-path="local-upload"])`);
    await page.waitForFunction(() => document.getElementById('mphoto-img')?.naturalWidth > 0);
    check(await page.locator('[data-mphoto-del]').count() === 0, `${L_}: local photo preview opens in viewer`);
    await tap(page, '#mphoto-overlay button[data-close-overlay]');
    release();
    env.uploadHold = null;
    const uploaded = '.sets-photo-thumb img[data-mphoto-path$="-new1.jpg"]';
    await page.waitForSelector(uploaded, { state: 'attached' });
    await page.waitForFunction(() => !window.__PNOTE_SYNC_TEST__.app.mphotoUp());
    const idx = await page.evaluate(() => JSON.parse(localStorage.getItem('pnote_mphoto_index') || '[]'));
    check(idx.some((p) => p.storagePath.endsWith('-new1.jpg')) && !idx.some((p) => p.storagePath === 'local-upload'),
      `${L_}: background photo upload is stored`);
    await tap(page, '.sets-photo-thumb:has(img[data-mphoto-path$="-new1.jpg"])');
    await page.waitForFunction(() => !document.getElementById('mphoto-overlay').hidden
      && document.getElementById('mphoto-img')?.naturalWidth > 0);
    check(await page.locator('[data-mphoto-del]').count() === 1, `${L_}: uploaded photo opens in viewer`);
    await tap(page, '#mphoto-overlay button[data-close-overlay]');
    await tap(page, '#muscle-sets-close');
    await page.waitForSelector('#muscle-sets-overlay', { state: 'hidden' });

    await tap(page, '#dock-calorie-hormone-btn');
    await page.waitForSelector('[data-hormone-hero-log]', { state: 'visible' });
    await tap(page, '[data-hormone-hero-log]');
    await timedSave(page, `${L_} hormone log`, '[data-hormone-choice="today"]', ({ dk }) => (
      Boolean(document.getElementById('hormone-symptom-form'))
      && Object.values(window.__PNOTE_SYNC_TEST__.app.getCalorie().logbook.entries)
        .some((e) => e.t === 't_inj' && e.d === dk && !e.kind && !e.del)
    ), { dk: DATE_KEY });

    await tap(page, '#hormone-sym-skip');
    await page.waitForSelector('.hormone-hero', { state: 'visible' });
    check(await page.locator('.hormone-med-hist .hormone-hist-dose').count() === 2, `${L_}: hormone history shows the new log`);
    await tap(page, '[data-hormone-seg="labs"]');
    await tap(page, '[data-lab-card-mk="e2"]');
    await page.locator('.hormone-lab-val[data-mk="e2"]').fill('45');
    await timedSave(page, `${L_} lab`, '.lab-save-bar button[type="submit"]', () => (
      Boolean(document.querySelector('.lab-pane'))
      && (document.querySelector('[data-lab-card-mk="e2"]')?.textContent || '').includes('45')
    ));

    const noteUi = await page.evaluate(() => Boolean(document.getElementById('ai-note-modal')));
    check(!noteUi, `${L_}: note editor is retired in the calorie-only app (local-first path in code only)`);

    // Everything reaches the mocked remote after the delay.
    await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.getRemote().calorie.logbook?.entries?.l2?.v?.e2 == 45,
      null, { timeout: PUSH_DELAY_MS * 4 + 2000 });
    await settleSync(page);
    const r = await remote(page);
    const day = r.calorie.days.find((d) => d.date === DATE_KEY);
    check(remoteMeals(r).includes('100,10'), `${L_}: meal reached remote`);
    check(Number(day.weight) === 79.5, `${L_}: body measurement reached remote`, day.weight);
    check((day.exercises || []).some((e) => e.includes('❤️')), `${L_}: exercise reached remote`);
    check(Boolean(r.calorie.muscleTree.sets?.[`${ROW}|${DATE_KEY}`]?.v), `${L_}: workout set reached remote`);
    check(doseToday(r.calorie.logbook), `${L_}: hormone log reached remote`);
    check(Number(r.calorie.logbook.entries.l2.v.e2) === 45, `${L_}: lab reached remote`);
    const pushes = (await page.evaluate(() => window.__t406.commits)) - c0;
    check(pushes >= 1 && pushes <= 6, `${L_}: cloud pushes for the six saves: ${pushes}`);

    const c1 = await page.evaluate(() => window.__t406.commits);
    await page.evaluate(async () => {
      const app = window.__PNOTE_SYNC_TEST__.app;
      for (const n of [11, 12, 13, 14]) {
        app.addMeal('2026-11-27', n, 1);
        await new Promise((r) => setTimeout(r, 50));
      }
    });
    await page.waitForTimeout(100);
    await settleSync(page);
    const burst = (await page.evaluate(() => window.__t406.commits)) - c1;
    check(burst === 2 && remoteMeals(await remote(page), '2026-11-27').length === 4,
      `${L_}: four rapid saves merge into ${burst} pushes`);

    check((await page.evaluate(() => window.__ov406.bad)).length === 0, `${L_}: overlay never blocks`,
      await page.evaluate(() => window.__ov406.bad));
    check(!env.errors.length, `${L_}: no page errors`, env.errors);
  } catch (err) {
    check(false, `${L_}: main flow crashed`, String(err?.message || err));
  } finally {
    await env.context.close();
  }
}

async function runOffline(browser, vp) {
  const L_ = `${vp.width}`;
  const env = await openApp(browser, vp);
  const { page } = env;
  try {
    await page.evaluate(() => {
      window.__PNOTE_SYNC_TEST__.online = false;
      window.dispatchEvent(new Event('offline'));
    });
    await saveMeal(page, `${L_} offline`);
    const off = await page.evaluate((dk) => {
      const local = JSON.parse(localStorage.getItem('pnote_local_data'));
      return {
        stored: local.calorie.days.find((d) => d.date === dk).meals.includes('100,10'),
        pending: window.__PNOTE_SYNC_TEST__.app.pendingCount(),
        status: window.__PNOTE_SYNC_TEST__.app.syncStatus().state,
        remote: window.__PNOTE_SYNC_TEST__.getRemote().calorie.days.find((d) => d.date === dk).meals.includes('100,10'),
      };
    }, DATE_KEY);
    check(off.stored && off.pending > 0 && !off.remote && off.status === 'pending', `${L_}: offline save stored and queued`, off);

    await setDelay(page, PUSH_DELAY_MS);
    await page.evaluate(() => {
      window.__PNOTE_SYNC_TEST__.online = true;
      window.dispatchEvent(new Event('online'));
    });
    await page.waitForFunction((dk) => window.__PNOTE_SYNC_TEST__.app.pendingCount() === 0
      && window.__PNOTE_SYNC_TEST__.getRemote().calorie.days.find((d) => d.date === dk).meals.includes('100,10'),
    DATE_KEY, { timeout: PUSH_DELAY_MS + 6000 });
    const flushed = await page.evaluate((dk) => ({
      local: window.__PNOTE_SYNC_TEST__.app.getDay(dk).meals.filter((m) => m === '100,10').length,
      remote: window.__PNOTE_SYNC_TEST__.getRemote().calorie.days.find((d) => d.date === dk).meals.filter((m) => m === '100,10').length,
    }), DATE_KEY);
    check(flushed.local === 1 && flushed.remote === 1, `${L_}: offline save flushed once on reconnect`, flushed);

    // Cloud failure is reported only by the quiet sync dot.
    await setDelay(page, 0);
    await page.evaluate(() => {
      window.__t406.failPush = true;
      window.__PNOTE_SYNC_TEST__.app.setDayMeals('2026-11-28', ['50,5']);
    });
    await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.syncStatus().state === 'offline', null, { timeout: 5000 });
    const failed = await page.evaluate(() => ({
      pending: localStorage.getItem('pnote_cloud_pending'),
      label: window.__PNOTE_SYNC_TEST__.app.syncStatus().label,
      visible: getComputedStyle(document.getElementById('sync-status-btn')).visibility,
    }));
    check(failed.pending === '1' && failed.label.includes('ซิงค์ไม่สำเร็จ') && failed.visible === 'visible',
      `${L_}: failed push shows on sync dot`, failed);
    await page.evaluate(() => { window.__t406.failPush = false; window.__t406.pushes = window.__t406.commits; });
    await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.getRemote().calorie.days
      .some((d) => d.date === '2026-11-28' && (d.meals || []).includes('50,5')), null, { timeout: 12000 });
    check(true, `${L_}: failed push retried`);
    const bad = await page.evaluate(() => window.__ov406.bad);
    check(!bad.length, `${L_}: no blocking or failure popup offline`, bad);
    check(!env.errors.length, `${L_}: no page errors (offline)`, env.errors);
  } catch (err) {
    check(false, `${L_}: offline flow crashed`, String(err?.message || err));
  } finally {
    await env.context.close();
  }
}

async function runMerge(browser, vp) {
  const L_ = `${vp.width}`;
  const env = await openApp(browser, vp);
  const { page } = env;
  try {
    const OTHER = '2026-11-20';
    const base = await remote(page);
    const now = await page.evaluate(() => Date.now());
    const stamp = new Date(now - 1000).toISOString();
    // Other device adds a new day with a meal and a meal on yesterday.
    let cal = normalizeCalorie(base.calorie);
    const made = ensureDay(cal, OTHER);
    cal = patchDay(made.sheet, made.day.id, { meals: ['321,21'] });
    cal = appendQuickMeal(cal, '222,22', F.YDAY).sheet;
    cal = normalizeCalorie({ ...cal, updatedAt: stamp });
    cal.days = cal.days.map((d) => ([OTHER, F.YDAY].includes(d.date)
      ? { ...d, updatedAt: stamp, mealsAt: d.mealsAt.map((s) => (s && s > stamp ? stamp : s)) }
      : d));
    await page.evaluate((payload) => {
      window.__PNOTE_SYNC_TEST__.setRemote(payload);
      window.__PNOTE_SYNC_TEST__.deliverNow();
    }, { ...base, calorie: cal, updatedAt: stamp });
    await page.waitForFunction((dk) => Boolean(window.__PNOTE_SYNC_TEST__.app.getDay(dk)), OTHER);

    await setDelay(page, PUSH_DELAY_MS);
    await saveMeal(page, `${L_} merge`);
    await page.waitForFunction((dk) => window.__PNOTE_SYNC_TEST__.getRemote().calorie.days
      .find((d) => d.date === dk).meals.includes('100,10'), DATE_KEY, { timeout: PUSH_DELAY_MS + 6000 });
    const r = await remote(page);
    check(remoteMeals(r, OTHER).includes('321,21') && remoteMeals(r, F.YDAY).includes('222,22'),
      `${L_}: both devices' changes survive in remote`, { other: remoteMeals(r, OTHER), y: remoteMeals(r, F.YDAY) });
    const local = await page.evaluate(({ o, y }) => [
      window.__PNOTE_SYNC_TEST__.app.getDay(o)?.meals || [],
      window.__PNOTE_SYNC_TEST__.app.getDay(y)?.meals || [],
    ], { o: OTHER, y: F.YDAY });
    check(local[0].includes('321,21') && local[1].includes('222,22'), `${L_}: merged changes kept locally`);

    // A change that is only in remote (no snapshot yet) also survives the next push.
    const r2 = await remote(page);
    let cal2 = normalizeCalorie(r2.calorie);
    const made2 = ensureDay(cal2, '2026-11-19');
    cal2 = patchDay(made2.sheet, made2.day.id, { meals: ['111,11'] });
    cal2 = normalizeCalorie({ ...cal2, updatedAt: stamp });
    cal2.days = cal2.days.map((d) => (d.date === '2026-11-19'
      ? { ...d, updatedAt: stamp, mealsAt: d.mealsAt.map((s) => (s && s > stamp ? stamp : s)) }
      : d));
    await page.evaluate((payload) => window.__PNOTE_SYNC_TEST__.setRemote(payload), { ...r2, calorie: cal2 });
    await setDelay(page, 0);
    await page.evaluate((dk) => window.__PNOTE_SYNC_TEST__.app.addMeal(dk, 70, 7), DATE_KEY);
    await page.waitForFunction((dk) => window.__PNOTE_SYNC_TEST__.getRemote().calorie.days
      .find((d) => d.date === dk).meals.includes('70,7'), DATE_KEY, { timeout: 6000 });
    const r3 = await remote(page);
    check(remoteMeals(r3, '2026-11-19').includes('111,11') && remoteMeals(r3).includes('100,10'),
      `${L_}: undelivered remote change survives local push`);
    check(!env.errors.length, `${L_}: no page errors (merge)`, env.errors);
  } catch (err) {
    check(false, `${L_}: merge flow crashed`, String(err?.message || err));
  } finally {
    await env.context.close();
  }
}

async function main() {
  const only = process.env.ONLY || '';
  const { server, base } = await F.startServer();
  baseUrl = base;
  try {
    for (const [name, engine] of [['chromium', F.chromium], ['webkit', F.webkit]]) {
      if (only && only !== name) continue;
      group = name;
      const browser = await engine.launch({ headless: true });
      try {
        const matrix = [{ width: 390, height: 844 }, { width: 430, height: 932 }];
        for (const vp of process.env.QUICK ? matrix.slice(0, 1) : matrix) {
          await runMain(browser, vp);
          await runOffline(browser, vp);
          await runMerge(browser, vp);
        }
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.close();
    fs.rmSync(TMP, { recursive: true, force: true });
  }
  console.log('');
  for (const [name, r] of Object.entries(results)) console.log(`${name}: ${r.pass} passed, ${r.fail} failed`);
  if (Object.values(results).some((r) => r.fail)) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
