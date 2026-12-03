/**
 * Build 384 — user-managed injection plan (no forced auto schedule table).
 * Playwright 390×844, light + dark. Fake in-page remote only; every non-local
 * request is aborted and counted (no Firestore / Storage / live API writes).
 * Clock via pin-page-clock (never page.clock).
 *
 *   node scripts/test-inject-plan-384.mjs
 *
 * Shots → .tmp-artifacts/inject/shots
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinDateInit, repinPageDate } from './pin-page-clock.mjs';
import { chromium, exampleLocalData, PINNED_ISO, DATE_KEY } from './muscle-376-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const OUT = path.join(ROOT, '.tmp-artifacts/inject');
const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || '?';

let okCount = 0;
let failCount = 0;
function assert(cond, msg) {
  if (cond) { okCount += 1; console.log('ok:', msg); } else { failCount += 1; console.error('FAIL:', msg); }
}

const MED_ID = 't_mx1uffq7_qiq3m9';
/** Live-shaped Testoviron (every 6 → the old ~4–5 auto dates/month) + real-shaped history. */
function seededLogbook() {
  return {
    v: 1,
    types: {
      [MED_ID]: {
        at: 1795957307905,
        fields: [
          { k: 'dose', label: 'โดส', step: 25, type: 'number', unit: 'mg' },
          { k: 'site', label: 'ที่ฉีด', options: ['glute-L', 'glute-R'], type: 'select' },
          { k: 'note', label: 'โน้ต', type: 'text' },
        ],
        icon: 'syringe',
        id: MED_ID,
        med: {
          ampMg: 250, doseMg: 250, every: 6, form: 'inject', phases: [], qtyOptional: true,
          rotate: 'alternate', route: 'IM', sites: ['glute-L', 'glute-R'],
        },
        name: 'Testoviron',
        order: 0,
        tpl: 'med',
      },
    },
    entries: {
      [`d_${MED_ID}_20260920`]: {
        at: 1795957004553, d: '2026-09-20', id: `d_${MED_ID}_20260920`, t: MED_ID, tm: '10:00',
        v: { dose: 250, note: 'คลินิก', site: 'glute-L' },
      },
      [`d_${MED_ID}_20261127`]: {
        at: 1795957007972, d: '2026-11-27', id: `d_${MED_ID}_20261127`, t: MED_ID, tm: '18:00',
        v: { dose: 250, site: 'glute-R' },
      },
      s_mx1ufl8u_fw36nn: {
        at: 1795957009449, d: '2026-11-27', id: 's_mx1ufl8u_fw36nn', kind: 'symptom',
        ref: `d_${MED_ID}_20261127`, t: MED_ID, v: { note: 'ทดสอบ', sev: 1, tags: ['injection_pain'] },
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

async function installHook(context, localData) {
  await context.addInitScript(pinDateInit, { pinnedIso: PINNED_ISO });
  await context.addInitScript((defaults) => {
    const remoteStore = { payload: JSON.parse(JSON.stringify(defaults.localData)) };
    window.__PNOTE_SYNC_TEST__ = {
      skipAuth: true,
      online: true,
      getUser: () => defaults.user,
      getRemote: () => remoteStore.payload,
      commitRemote: (_id, payload) => { remoteStore.payload = JSON.parse(JSON.stringify(payload)); },
      setRemote: (payload) => { remoteStore.payload = JSON.parse(JSON.stringify(payload)); },
      watchRemoteNotes: (_spaceId, onData) => {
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
      filesFetchJson: async (url) => { throw new Error(`files_blocked_in_test:${String(url).slice(0, 80)}`); },
    };
    try {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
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
      localStorage.removeItem('pnote_logbook_shadow');
      localStorage.setItem('pnote_mode', 'calorie');
    } catch { /* */ }
  }, { localData, build: BUILD, user: FAKE_OWNER });
}

const external = { aborted: 0, writes: 0, urls: [] };
const pageErrors = [];
const { server, base } = await startServer();

async function newApp(browser, scheme) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: scheme,
    timezoneId: 'Asia/Bangkok',
  });
  const local = exampleLocalData();
  local.calorie.logbook = seededLogbook();
  await installHook(context, local);
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${scheme}: ${e?.message || e}`));
  page.on('dialog', async (d) => {
    const msg = d.message();
    if (/เพิ่มแผน|ลบแผน/.test(msg)) await d.accept();
    else await d.dismiss();
  });
  await page.route('**/*', (route) => {
    const req = route.request();
    if (req.url().startsWith(base) || req.url().startsWith('data:')) return route.continue();
    if (req.method() === 'GET' && /^https:\/\/www\.gstatic\.com\/firebasejs\//.test(req.url())) return route.continue();
    external.aborted += 1;
    if (req.method() !== 'GET' && req.method() !== 'HEAD') external.writes += 1;
    if (external.urls.length < 12) external.urls.push(`${req.method()} ${req.url().slice(0, 90)}`);
    return route.abort();
  });
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await repinPageDate(page, PINNED_ISO);
  await page.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    null,
    { timeout: 20000 },
  );
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), null, { timeout: 15000 });
  if (scheme === 'dark') {
    // applyTheme() re-adds body.light on repaint; keep the dark palette pinned for this pass.
    await page.evaluate(() => {
      const b = document.body;
      b.classList.remove('light');
      new MutationObserver(() => { if (b.classList.contains('light')) b.classList.remove('light'); })
        .observe(b, { attributes: true, attributeFilter: ['class'] });
    });
  } else {
    await page.evaluate(() => document.body.classList.add('light'));
  }
  return { context, page };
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

async function shot(page, name) {
  await hideToasts(page);
  await page.waitForTimeout(120);
  const dest = path.join(SHOTS, `${name}.png`);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('shot:', dest);
}

const lbRead = (page) => page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.getLogbook());
const plansOf = (lb) => Object.values(lb.entries || {}).filter((e) => e && !e.del && e.kind === 'plan');
const historyOf = (lb) => Object.fromEntries(Object.entries(lb.entries || {})
  .filter(([, e]) => e && e.kind !== 'plan'));

async function seg(page, id) {
  await page.locator(`[data-hormone-seg="${id}"]`).click();
  await page.waitForTimeout(150);
}

async function scheme(browser, sch) {
  const L = `390x844-${sch}`;
  const { context, page } = await newApp(browser, sch);
  try {
    const before = await lbRead(page);
    const histBefore = JSON.stringify(historyOf(before));
    assert(plansOf(before).length === 0, `${L}: starts with zero plans`);

    await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
    await page.waitForSelector('#calorie-hormone-sheet:not([hidden]) .hormone-med-card', { timeout: 8000 });
    const card0 = await page.textContent('.hormone-med-card');
    assert(/ยังไม่มีแผนฉีด/.test(card0) && !/ครั้งถัดไป/.test(card0), `${L}: med card has no forced auto schedule`);
    assert(await page.locator('.hormone-med-card [data-hormone-tick]').count() === 1, `${L}: can still log a shot with empty plan`);
    assert(!/ทุก 6 วัน/.test(card0), `${L}: med card no longer shows "ทุก 6 วัน" rule`);
    await shot(page, `${sch}-01-meds-empty-plan`);

    await seg(page, 'calendar');
    await page.waitForSelector('.hcal-grid');
    assert(await page.locator('.hcal-grid .hcal-dot-due').count() === 0, `${L}: calendar has zero auto due marks`);
    assert(await page.locator('.hcal-grid .hcal-dot-done').count() >= 1, `${L}: logged history still shows on calendar`);
    assert(/ยังไม่มีแผน/.test(await page.textContent('.hormone-plan-card')), `${L}: plan card shows empty state`);
    await shot(page, `${sch}-02-calendar-empty`);

    // Tap a day → + แผนฉีด → save with blank dose.
    await page.locator('[data-cal-day="2026-12-03"]').click();
    await page.waitForSelector('.hcal-day-sheet [data-plan-add="2026-12-03"]');
    await shot(page, `${sch}-03-day-sheet-empty`);
    await page.locator('.hcal-day-sheet [data-plan-add]').click();
    await page.waitForSelector('#hormone-plan-form');
    const formDefaults = await page.evaluate(() => ({
      date: document.getElementById('hormone-plan-date').value,
      med: document.getElementById('hormone-plan-med').value,
      dose: document.getElementById('hormone-plan-dose').value,
    }));
    assert(formDefaults.date === '2026-12-03' && formDefaults.dose === '',
      `${L}: plan form prefilled date, dose blank (${JSON.stringify(formDefaults)})`);
    assert(formDefaults.med === MED_ID, `${L}: plan form defaults to Testoviron`);
    await shot(page, `${sch}-04-plan-form`);
    await page.locator('#hormone-plan-form button[type="submit"]').click();
    await page.waitForSelector('#hormone-plan-form', { state: 'detached' });
    let lb = await lbRead(page);
    const p1 = plansOf(lb).find((p) => p.d === '2026-12-03');
    assert(p1 && p1.t === MED_ID && !('dose' in (p1.v || {})), `${L}: tap-day plan saved with blank dose`);
    await page.waitForSelector('.hcal-grid');
    assert(await page.locator('[data-cal-day="2026-12-03"] .hcal-dot-due').count() === 1, `${L}: 3 Dec now marked`);

    // Plan list → + เพิ่มแผน with blank medication.
    await page.locator('[data-plan-list]').first().click();
    await page.waitForSelector('.hormone-plan-helper');
    await page.locator('[data-plan-add=""]').click();
    await page.waitForSelector('#hormone-plan-form');
    await page.fill('#hormone-plan-date', '2026-12-05');
    await page.selectOption('#hormone-plan-med', '');
    await page.locator('#hormone-plan-form button[type="submit"]').click();
    await page.waitForSelector('.hormone-plan-helper');
    lb = await lbRead(page);
    const pBlank = plansOf(lb).find((p) => p.d === '2026-12-05');
    assert(pBlank && pBlank.t === '' && !('dose' in (pBlank.v || {})), `${L}: plan with blank med + dose saved`);

    // Optional helper: 2 shots/week Tue+Fri, 250 mg, 4 weeks from today.
    await page.locator('.hormone-plan-helper > summary').click();
    const helperDefaults = await page.evaluate(() => ({
      med: document.getElementById('hormone-plan-fill-med').value,
      dose: document.getElementById('hormone-plan-fill-dose').value,
      days: [...document.querySelectorAll('#hormone-plan-fill-days [data-weekday].is-on')].map((b) => b.dataset.weekday),
      weeks: document.getElementById('hormone-plan-fill-weeks').value,
    }));
    assert(helperDefaults.med === MED_ID && helperDefaults.dose === '250'
      && helperDefaults.days.join(',') === '2,5' && helperDefaults.weeks === '4',
    `${L}: helper defaults Testoviron 250 mg Tue+Fri 4 wk (${JSON.stringify(helperDefaults)})`);
    await shot(page, `${sch}-05-plan-helper`);
    await page.locator('#hormone-plan-fill').click();
    await page.waitForTimeout(300);
    lb = await lbRead(page);
    const filled = plansOf(lb).filter((p) => p.t === MED_ID && p.v?.dose === 250).map((p) => p.d).sort();
    const want = ['2026-12-01', '2026-12-04', '2026-12-08', '2026-12-11', '2026-12-15', '2026-12-18', '2026-12-22', '2026-12-25'];
    assert(JSON.stringify(filled) === JSON.stringify(want), `${L}: helper added 8 editable rows (${filled.join(' ')})`);
    assert(plansOf(lb).length === 10, `${L}: 10 plans total (unlimited) (got ${plansOf(lb).length})`);
    await page.evaluate(() => { document.querySelector('.hormone-plan-sec')?.scrollIntoView({ block: 'start' }); });
    await shot(page, `${sch}-06-plan-list`);

    // Edit one row's dose; delete another.
    const p8 = plansOf(lb).find((p) => p.d === '2026-12-08');
    await page.locator(`[data-plan-edit="${p8.id}"]`).first().click();
    await page.waitForSelector('#hormone-plan-form');
    await page.fill('#hormone-plan-dose', '300');
    await page.locator('#hormone-plan-form button[type="submit"]').click();
    await page.waitForSelector('.hormone-plan-helper');
    const p11 = plansOf(lb).find((p) => p.d === '2026-12-11');
    await page.locator(`[data-plan-edit="${p11.id}"]`).first().click();
    await page.waitForSelector('#hormone-plan-delete');
    await page.locator('#hormone-plan-delete').click();
    await page.waitForSelector('.hormone-plan-helper');
    lb = await lbRead(page);
    assert(lb.entries[p8.id]?.v?.dose === 300, `${L}: edited plan dose → 300`);
    assert(lb.entries[p11.id]?.del === 1, `${L}: deleted plan tombstoned`);

    // Calendar shows the user's plans; day sheet row has แก้แผน.
    await page.locator('#hormone-form-back').click();
    await page.waitForTimeout(300);
    await seg(page, 'meds');
    await seg(page, 'calendar');
    await page.locator('[data-cal-nav="1"]').click();
    await page.waitForFunction(() => /ธันวาคม/.test(document.querySelector('.hcal-title')?.textContent || ''));
    const decDue = await page.$$eval('.hcal-grid .hcal-cell:not(.is-out)', (els) => els
      .filter((el) => el.querySelector('.hcal-dot-due')).map((el) => el.dataset.calDay));
    const wantDec = ['2026-12-01', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-08', '2026-12-15', '2026-12-18', '2026-12-22', '2026-12-25'];
    assert(JSON.stringify(decDue) === JSON.stringify(wantDec), `${L}: Dec marks = user plan only (${decDue.length})`);
    await shot(page, `${sch}-07-calendar-plans`);
    await page.locator('[data-cal-day="2026-12-08"]').click();
    await page.waitForSelector('.hcal-day-sheet [data-plan-edit]');
    const sheetTxt = await page.textContent('.hcal-day-sheet');
    assert(/Testoviron/.test(sheetTxt) && /300 mg/.test(sheetTxt) && /แผนฉีด/.test(sheetTxt), `${L}: day sheet lists plan row`);
    assert(await page.locator('.hcal-day-sheet [data-cal-log]').count() === 0, `${L}: future plan has no log button`);
    await shot(page, `${sch}-08-day-sheet-plan`);
    await page.locator('#hormone-day-close').click();
    await page.waitForTimeout(250);

    // Today plan → due badge; log from day sheet → plan done; history only grows.
    await page.locator('#hormone-cal-today').click().catch(() => {});
    await page.waitForTimeout(200);
    await page.locator(`[data-cal-day="${DATE_KEY}"]`).click();
    await page.locator('.hcal-day-sheet [data-plan-add]').click();
    await page.waitForSelector('#hormone-plan-form');
    await page.locator('#hormone-plan-form button[type="submit"]').click();
    await page.waitForSelector('#hormone-plan-form', { state: 'detached' });
    await page.waitForTimeout(300);
    const badge = await page.evaluate(() => document.querySelector('.hormone-due-badge')?.textContent || '');
    assert(badge === '1', `${L}: today's plan raises due badge (${badge || 'none'})`);
    await page.locator(`[data-cal-day="${DATE_KEY}"]`).click();
    await page.waitForSelector('.hcal-day-sheet [data-cal-log]');
    await page.locator('.hcal-day-sheet [data-cal-log]').click();
    await page.waitForTimeout(400);
    lb = await lbRead(page);
    assert(Object.values(lb.entries).some((e) => !e.del && !e.kind && e.t === MED_ID && e.d === DATE_KEY),
      `${L}: shot logged from plan`);
    const sheet2 = await page.textContent('.hcal-day-sheet').catch(() => '');
    assert(/ฉีดแล้ว/.test(sheet2), `${L}: plan row shows ✓ ฉีดแล้ว`);
    await shot(page, `${sch}-09-day-sheet-done`);
    const histAfter = historyOf(lb);
    const origHist = JSON.parse(histBefore);
    const kept = Object.keys(origHist).every((k) => JSON.stringify(histAfter[k]) === JSON.stringify(origHist[k]));
    assert(kept, `${L}: every pre-existing history entry unchanged`);
    await page.locator('#hormone-day-close').click().catch(() => {});
    await page.waitForTimeout(250);

    // Med card follows the plan.
    await seg(page, 'meds');
    const card1 = await page.textContent('.hormone-med-card');
    assert(/ครั้งถัดไปตามแผน/.test(card1) && /แผนฉีด \d+ ครั้ง/.test(card1), `${L}: med card shows next planned shot`);
    assert(await page.locator('.hormone-med-card .hormone-date-chip').count() === 5, `${L}: 5 upcoming planned chips`);
    await shot(page, `${sch}-10-meds-with-plan`);

    // Drug form: schedule fieldset hidden for injectables, visible for oral.
    await page.locator('[data-hormone-edit]').first().click();
    await page.waitForSelector('#hormone-drug-form');
    const injHidden = await page.evaluate(() => ({
      sched: document.querySelector('#hormone-drug-form .hormone-sched-wrap').hidden,
      hint: document.querySelector('#hormone-drug-form .hormone-plan-hint').hidden,
    }));
    await page.locator('[data-form-mode="oral"]').click();
    const oralShown = await page.evaluate(() => !document.querySelector('#hormone-drug-form .hormone-sched-wrap').hidden);
    assert(injHidden.sched && !injHidden.hint && oralShown, `${L}: drug form hides auto schedule for injectables`);
    await page.locator('#hormone-form-back').click();
    await page.waitForSelector('.hormone-med-card');

    // Clear all open plans → zero plans is fine.
    await page.locator('[data-plan-list]').first().click();
    await page.waitForSelector('#hormone-plan-clear-open');
    await page.locator('#hormone-plan-clear-open').click();
    await page.waitForTimeout(300);
    lb = await lbRead(page);
    const openLeft = plansOf(lb).filter((p) => p.d > DATE_KEY).length;
    assert(openLeft === 0, `${L}: cleared future plans (${openLeft} left)`);
    await page.locator('#hormone-form-back').click();
    await page.waitForSelector('.hormone-med-card');
    const card2 = await page.textContent('.hormone-med-card');
    assert(/ยังไม่มีแผนฉีด/.test(card2), `${L}: empty plan state again`);
    const histFinal = historyOf(await lbRead(page));
    assert(Object.keys(origHist).every((k) => JSON.stringify(histFinal[k]) === JSON.stringify(origHist[k])),
      `${L}: history intact after clearing plans`);

    // Other tabs still render.
    for (const id of ['labs', 'stock', 'overview', 'other']) {
      await seg(page, id);
      assert(await page.locator('.hormone-pane').count() > 0, `${L}: ${id} tab renders`);
    }
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({ headless: true });
try {
  for (const sch of ['light', 'dark']) {
    try {
      await scheme(browser, sch);
    } catch (err) {
      failCount += 1;
      console.error(`FAIL: ${sch} suite threw`, err?.message || err);
    }
  }
  assert(pageErrors.length === 0, `no page errors (${pageErrors.join(' | ').slice(0, 200)})`);
  assert(external.writes === 0, `0 non-local write requests (${external.writes})`);
  console.log('external aborted (all non-local, incl. GET):', external.aborted, external.urls);
} finally {
  await browser.close();
  server.close();
}
console.log(`\n${okCount} ok / ${failCount} fail`);
fs.writeFileSync(path.join(OUT, 'e2e-result.json'), JSON.stringify({
  build: BUILD, ok: okCount, fail: failCount, external, pageErrors,
}, null, 2));
process.exit(failCount ? 1 : 0);
