/**
 * Build 404 — hormone, labs, settings, muscle photos and knowledge redesign.
 * Mock data only. Chromium + WebKit, 390x844 and 430x932, light and dark.
 *
 *   node scripts/test-redesign-404.mjs
 *   ONLY=chromium | ONLY=webkit
 *   QUICK=1 — first viewport/theme only
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '.tmp-artifacts/redesign-404');
fs.mkdirSync(OUT, { recursive: true });
process.env.PNOTE_SHOTS_DIR = '.tmp-artifacts/redesign-404';

const F = await import('./muscle-376-fixture.mjs');
const L = await import('../frontend/js/logbook.js');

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
  const at = Date.parse('2026-11-30T03:00:00Z');
  const data = F.exampleLocalData();
  let lb = { v: 1, types: {}, entries: {} };
  lb = L.upsertLogbookType(lb, L.createMedType({ id: 't_inj', name: 'Testoviron', doseMg: 250, ampMg: 250, every: 7, at: 1 }));
  lb = L.upsertLogbookType(lb, L.createMedType({ id: 't_vit', name: 'วิตามิน D', doseMg: 1, every: 1, form: 'oral', order: 1, at: 1 }));
  lb = L.upsertStockEntry(lb, { typeId: 't_inj', dateKey: '2026-11-01', amps: 10, recount: true, at: 2 });
  for (const [i, d] of ['2026-11-09', '2026-11-16', '2026-11-23'].entries()) {
    lb = L.upsertDoseEntry(lb, { typeId: 't_inj', dateKey: d, time: '08:30', dose: 250, site: i % 2 ? 'glute-R' : 'glute-L', note: i === 2 ? 'ไม่มีอาการ' : '', at: at - 1000 + i });
  }
  lb = L.upsertPlanEntry(lb, { typeId: 't_inj', dateKey: '2026-11-30', dose: 250, entryId: 'pl1', at });
  lb = L.upsertPlanEntry(lb, { typeId: 't_inj', dateKey: '2026-12-07', dose: 250, entryId: 'pl2', at });
  lb = L.upsertPlanEntry(lb, { typeId: 't_inj', dateKey: '2026-12-14', dose: 250, entryId: 'pl3', at });
  lb = L.upsertLogbookType(lb, L.createLabType({
    id: 't_lab', name: 'ตรวจเลือด', linkType: 't_inj', at: 1, sched: { every: 56 },
    markers: [
      { k: 'tt', label: 'Total T', unit: 'ng/dL', lo: 300, hi: 1000, cat: 'horm' },
      { k: 'e2', label: 'E2', unit: 'pg/mL', lo: 20, hi: 50, cat: 'horm' },
      { k: 'hct', label: 'Hct', unit: '%', lo: 40, hi: 52, cat: 'cbc' },
      { k: 'hdl', label: 'HDL', unit: 'mg/dL', lo: 40, hi: null, cat: 'lipid' },
      { k: 'psa', label: 'PSA', unit: 'ng/mL', lo: null, hi: null, cat: 'other' },
    ],
  }));
  lb = L.upsertLabEntry(lb, { typeId: 't_lab', dateKey: '2026-10-05', time: '07:45', values: { tt: 620, e2: 28, hct: 48, hdl: 45, psa: 0.8 }, entryId: 'l1', at: 10 });
  lb = L.upsertLabEntry(lb, { typeId: 't_lab', dateKey: '2026-11-29', time: '08:00', values: { tt: 780, e2: 56, hct: 49.5, hdl: 36, psa: 0.9 }, note: 'อดอาหาร', entryId: 'l2', at: 11 });
  data.calorie.logbook = lb;
  return data;
}

function runStatic() {
  group = 'static';
  const metas = [];
  const stale = [];
  let versions = 0;
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = path.join(dir, ent.name);
      if (ent.isDirectory()) { walk(fp); continue; }
      if (!/\.(html|js|css)$/.test(ent.name)) continue;
      const s = fs.readFileSync(fp, 'utf8');
      const meta = s.match(/<meta name="pnote-build" content="(\d+)"/)?.[1];
      if (meta) metas.push(meta);
      for (const m of s.matchAll(/\?v=(\d+)/g)) {
        versions += 1;
        if (m[1] !== '406') stale.push(`${path.relative(ROOT, fp)}:${m[0]}`);
      }
    }
  };
  walk(path.join(ROOT, 'frontend'));
  check(metas.length >= 4 && metas.every((m) => m === '406'), 'all HTML build metadata is 406', metas);
  check(versions > 0 && stale.length === 0, 'all frontend asset versions are 406', stale);
}

let baseUrl = '';

async function openApp(browser, data, { width, height, scheme }) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: scheme,
    timezoneId: 'Asia/Bangkok',
    serviceWorkers: 'block',
  });
  await F.installSyncHook(context, data);
  await context.addInitScript((photos) => {
    const hook = window.__PNOTE_SYNC_TEST__;
    const list = JSON.parse(JSON.stringify(photos));
    window.__photos404 = { list, uploads: 0 };
    const original = hook.filesFetchJson;
    hook.filesFetchJson = async (url, opts) => {
      const u = String(url || '');
      if (u.includes('upload-url')) {
        const body = JSON.parse(opts?.body || '{}');
        window.__photos404.uploads += 1;
        const storagePath = `spaces/test/mphoto/${body.rowId}/${body.date}-new${window.__photos404.uploads}.jpg`;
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
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()} ${msg.location()?.url || ''}`);
  });
  page.on('dialog', (d) => d.accept());
  await page.route('**/*', async (route) => {
    const u = route.request().url();
    if (u.includes('/__fake-upload/')) return route.fulfill({ status: 200, body: '' });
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
  return { context, page, errors };
}

async function tap(page, selector) {
  const loc = page.locator(selector).first();
  await loc.scrollIntoViewIfNeeded();
  await loc.tap();
  await page.waitForTimeout(120);
}

const entries = (page) => page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.getCalorie().logbook?.entries || {});
const doses = async (page) => Object.values(await entries(page))
  .filter((e) => e.t === 't_inj' && !e.kind && !e.del && e.v?.dose != null);

async function runMain(browser, browserName, vp, scheme) {
  const label = `${vp.width} ${scheme}`;
  const env = await openApp(browser, seed(), { ...vp, scheme });
  const { page, context } = env;
  const primary = browserName === 'chromium' && vp.width === 390;

  const theme = async () => {
    await page.evaluate((s) => document.body.classList.toggle('light', s === 'light'), scheme);
    await page.waitForTimeout(80);
  };
  const shot = async (name, selector) => {
    if (!primary) return;
    await theme();
    await F.hideToasts(page);
    await page.evaluate((sel) => {
      if (!sel) {
        window.scrollTo(0, 0);
        const sheet = document.getElementById('calorie-hormone-sheet');
        if (sheet) sheet.scrollTop = 0;
      } else {
        document.querySelector(sel)?.scrollIntoView({ block: 'start' });
      }
    }, selector || null);
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(OUT, name) });
  };

  const audit = async (name, selector) => {
    await theme();
    const r = await page.evaluate(({ selector, allow }) => {
      const root = document.querySelector(selector);
      if (!root) return { missing: selector };
      const vw = window.innerWidth;
      const tiny = [], small = [], overflow = [];
      for (const el of [root, ...root.querySelectorAll('*')]) {
        if (el.closest('[hidden]')) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
        const rect = el.getBoundingClientRect();
        if (!rect.width && !rect.height) continue;
        if (el.checkVisibility && !el.checkVisibility({ checkVisibilityCSS: true })) continue;
        const id = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}.${String(el.className?.baseVal ?? el.className).trim().replace(/\s+/g, '.')}`;
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        const control = el.matches('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=color]),select,textarea');
        if ((own || control) && !el.closest('.hormone-disclaimer, .lab-summary-disc, .sr-only')) {
          let size = parseFloat(cs.fontSize);
          if (el instanceof SVGElement && el.ownerSVGElement) {
            const svg = el.ownerSVGElement;
            if (svg.viewBox?.baseVal?.width) size *= svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
          }
          if (size < 11.95) tiny.push(`${id} ${Math.round(size * 10) / 10}px ${el.textContent.trim().slice(0, 24)}`);
        }
        if (el.matches('button,input:not([type=hidden]):not([type=file]),select,textarea,a,summary,[role=button]')) {
          let target = rect;
          // Native checkboxes and radios use their surrounding label as the tap target.
          if (el.matches('input[type=checkbox],input[type=radio]')) {
            const lab = el.closest('label') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`));
            if (lab) target = lab.getBoundingClientRect();
          }
          if (target.width < 43.95 || target.height < 43.95) {
            small.push(`${id} ${Math.round(target.width * 10) / 10}x${Math.round(target.height * 10) / 10} ${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}`);
          }
        }
        const allowed = el.parentElement?.closest(allow.join(','));
        if (!allowed && !(el instanceof SVGElement) && (rect.right > vw + 0.5 || rect.left < -0.5)) {
          overflow.push(`${id} ${Math.round(rect.left)}..${Math.round(rect.right)}`);
        }
      }
      const rootOverflow = root.scrollWidth - root.clientWidth;
      return {
        tiny: [...new Set(tiny)], small: [...new Set(small)], overflow: [...new Set(overflow)],
        doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, vw, rootOverflow,
        light: document.body.classList.contains('light'),
        bg: getComputedStyle(document.body).backgroundColor,
      };
    }, { selector, allow: F.ALLOW_X_SCROLL });
    if (r.missing) {
      check(false, `${label} ${name}: screen exists`, r.missing);
      return;
    }
    check(r.tiny.length === 0, `${label} ${name}: text >= 12px`, r.tiny.slice(0, 15));
    check(r.small.length === 0, `${label} ${name}: tap targets >= 44px`, r.small.slice(0, 15));
    check(r.overflow.length === 0 && r.doc <= r.vw && r.body <= r.vw && r.rootOverflow <= 1,
      `${label} ${name}: no horizontal overflow`,
      { overflow: r.overflow.slice(0, 10), doc: r.doc, body: r.body, vw: r.vw, root: r.rootOverflow });
    check(r.light === (scheme === 'light'), `${label} ${name}: ${scheme} theme active`);
  };

  const step = async (name, fn) => {
    try {
      await fn();
    } catch (err) {
      check(false, `${label} ${name}: unexpected error`, err.stack || String(err));
      await page.screenshot({ path: path.join(OUT, `failure-${browserName}-${vp.width}-${scheme}-${name}.png`) }).catch(() => {});
    }
  };

  try {
    await step('hormone', async () => {
      await tap(page, '#dock-calorie-hormone-btn');
      await page.waitForSelector('#calorie-hormone-sheet .hormone-hero', { state: 'visible' });
      const hero = await page.locator('.hormone-hero').innerText();
      check(['Testoviron', '30 พ.ย.', '250 mg', 'ก้นขวา', '7 วัน', '23 พ.ย.', 'ก้นซ้าย'].every((s) => hero.includes(s)),
        `${label}: hero shows next and last injection, dose, site and interval`, hero);
      await audit('hormone hero', '#calorie-hormone-sheet');
      await shot(`shot-404-hormone-${scheme}.png`);

      const history = page.locator('.hormone-med-hist .hormone-hist-dose');
      check(await history.count() === 3, `${label}: history lists three injections`, await history.count());
      const first = await history.first().innerText();
      check(first.includes('250 mg') && first.includes('ก้นซ้าย') && first.includes('08:30')
        && await history.first().locator('.hormone-pill-dose').count() === 1
        && await history.first().locator('.hormone-pill-site').count() === 1,
      `${label}: history shows dose and site pills`, first);
      await history.first().scrollIntoViewIfNeeded();
      await shot(`extra-404-history-${scheme}.png`, '.hormone-med-hist');
      await history.first().tap();
      await page.waitForSelector('#hormone-dose-form', { state: 'visible' });
      check(await page.locator('#hormone-dose-date').inputValue() === '2026-11-23'
        && await page.locator('#hormone-dose-mg').inputValue() === '250',
      `${label}: history opens existing dose`);
      await audit('dose edit form', '#calorie-hormone-sheet');
      await tap(page, '#hormone-form-back');
      await page.waitForSelector('.hormone-hero', { state: 'visible' });

      await tap(page, '[data-hormone-hero-detail]');
      await page.waitForSelector('#hormone-dose-form', { state: 'visible' });
      check(await page.locator('#hormone-dose-date').inputValue() === F.DATE_KEY, `${label}: hero opens new dose form`);
      await audit('new dose form', '#calorie-hormone-sheet');
      await tap(page, '#hormone-form-back');
      await page.waitForSelector('.hormone-hero', { state: 'visible' });
      check((await doses(page)).length === 3, `${label}: closing dose form saves nothing`);

      await tap(page, '[data-hormone-hero-log]');
      await page.waitForSelector('#hormone-choice-dlg', { state: 'visible' });
      check(true, `${label}: hero log opens confirmation`);
      await audit('log confirmation', '#hormone-choice-dlg .hormone-choice-card');
      await tap(page, '[data-hormone-choice="cancel"]');
      await page.waitForSelector('#hormone-choice-dlg', { state: 'detached' });
      check((await doses(page)).length === 3, `${label}: cancelling log confirmation saves nothing`);
    });

    await step('calendar', async () => {
      await tap(page, '[data-hormone-seg="calendar"]');
      await page.waitForSelector('.hcal-grid', { state: 'visible' });
      check((await page.locator('.hcal-title').innerText()).includes('พฤศจิกายน'), `${label}: calendar shows current month`);
      check(await page.locator('[data-cal-day="2026-11-23"] .hcal-dot-done').count() > 0, `${label}: calendar marks logged injection`);
      check(await page.locator('.hormone-plan-row').count() >= 3
        && (await page.locator('.hormone-plan-row').first().innerText()).includes('250 mg'),
      `${label}: calendar lists planned injections with doses`);
      await audit('calendar', '#calorie-hormone-sheet');
      await shot(`extra-404-calendar-${scheme}.png`);

      await tap(page, '[data-cal-nav="1"]');
      check((await page.locator('.hcal-title').innerText()).includes('ธันวาคม'), `${label}: calendar next month`);
      await tap(page, '[data-cal-nav="-1"]');
      check((await page.locator('.hcal-title').innerText()).includes('พฤศจิกายน'), `${label}: calendar previous month`);

      await tap(page, '[data-cal-day="2026-11-23"]');
      await page.waitForSelector('.hcal-day-sheet', { state: 'visible' });
      const day = await page.locator('.hcal-day-sheet').innerText();
      check(day.includes('Testoviron') && day.includes('250 mg') && day.includes('ก้นซ้าย'),
        `${label}: calendar day shows injection details`, day);
      await audit('calendar day', '#calorie-hormone-sheet');
      await shot(`extra-404-calendar-day-${scheme}.png`, '.hcal-day-sheet');
      await tap(page, '.hcal-day-sheet [data-cal-edit]');
      await page.waitForSelector('#hormone-dose-form', { state: 'visible' });
      check(await page.locator('#hormone-dose-date').inputValue() === '2026-11-23', `${label}: calendar edit opens dose`);
      await tap(page, '#hormone-form-back');
      if (await page.locator('#hormone-day-close').isVisible()) await tap(page, '#hormone-day-close');
      check(await page.locator('.hcal-day-sheet').count() === 0 || !(await page.locator('.hcal-day-sheet').isVisible()),
        `${label}: calendar day closes`);
    });

    await step('labs', async () => {
      await tap(page, '[data-hormone-seg="labs"]');
      await page.waitForSelector('.lab-latest-grid', { state: 'visible' });
      const card = (k) => page.locator(`.lab-latest-card[data-lab-card-mk="${k}"]`);
      check(await page.locator('.lab-latest-card').count() === 5, `${label}: latest lab cards rendered`);
      check((await card('tt').innerText()).includes('780') && await card('tt').locator('.lab-range-pill.is-in').count() === 1,
        `${label}: in-range lab indicator`);
      check(await card('e2').locator('.lab-range-pill.is-hi').count() === 1
        && await card('hdl').locator('.lab-range-pill.is-lo').count() === 1,
      `${label}: high and low lab indicators`);
      check(await card('psa').locator('.lab-range-pill').count() === 0, `${label}: lab without user range has no indicator`);
      await audit('labs', '#calorie-hormone-sheet');
      await shot(`extra-404-labs-${scheme}.png`);

      await tap(page, '[data-lab-add-result]');
      await page.waitForSelector('#hormone-lab-result-form', { state: 'visible' });
      check((await page.locator('.lab-result-wrap .hormone-title').innerText()) === 'บันทึกผลตรวจ'
        && await page.locator('#hormone-lab-result-date').inputValue() === F.DATE_KEY
        && await page.locator('.hormone-lab-val[data-mk="tt"]').inputValue() === '',
      `${label}: add lab form opens empty for today`);
      await audit('lab add form', '#calorie-hormone-sheet');
      await shot(`extra-404-lab-form-${scheme}.png`);
      await tap(page, '#hormone-form-back');
      await page.waitForSelector('.lab-pane', { state: 'visible' });

      await tap(page, '[data-lab-card-mk="e2"]');
      await page.waitForSelector('#hormone-lab-result-form', { state: 'visible' });
      check((await page.locator('.lab-result-wrap .hormone-title').innerText()) === 'แก้ไขผลตรวจ'
        && await page.locator('#hormone-lab-result-date').inputValue() === '2026-11-29'
        && await page.locator('.hormone-lab-val[data-mk="e2"]').inputValue() === '56'
        && await page.locator('#hormone-lab-result-note').inputValue() === 'อดอาหาร',
      `${label}: lab card opens populated edit form`);
      await audit('lab edit form', '#calorie-hormone-sheet');
      await page.locator('.hormone-lab-val[data-mk="e2"]').fill('45');
      await tap(page, '.lab-save-bar button[type="submit"]');
      await page.waitForSelector('.lab-pane', { state: 'visible' });
      check(Number((await entries(page)).l2?.v?.e2) === 45
        && await card('e2').locator('.lab-range-pill.is-in').count() === 1,
      `${label}: edited lab value saves and updates indicator`, (await entries(page)).l2);

      await tap(page, '.lab-table [data-lab-col="l1"]');
      await page.waitForSelector('#hormone-lab-result-form', { state: 'visible' });
      check(await page.locator('#hormone-lab-result-date').inputValue() === '2026-10-05', `${label}: lab table opens older result`);
      await tap(page, '#hormone-form-back');
      await page.waitForSelector('.lab-pane', { state: 'visible' });

      await tap(page, '[data-lab-add-result]');
      await page.waitForSelector('#hormone-lab-result-form', { state: 'visible' });
      await page.locator('.hormone-lab-val[data-mk="tt"]').fill('800');
      await tap(page, '.lab-save-bar button[type="submit"]');
      await page.waitForSelector('.lab-pane', { state: 'visible' });
      const added = Object.values(await entries(page)).find((e) => e.t === 't_lab' && e.d === F.DATE_KEY && !e.del);
      check(Number(added?.v?.tt) === 800 && (await card('tt').innerText()).includes('800'),
        `${label}: new lab result saves`, added || null);
    });

    await step('other-hormone', async () => {
      for (const seg of ['stock', 'overview', 'other']) {
        await tap(page, `[data-hormone-seg="${seg}"]`);
        check(await page.locator(`[data-hormone-seg="${seg}"]`).getAttribute('aria-selected') === 'true',
          `${label}: ${seg} pane opens`);
        await audit(seg, '#calorie-hormone-sheet');
      }
      await tap(page, '[data-hormone-seg="meds"]');
      await tap(page, '[data-hormone-hero-log]');
      await tap(page, '[data-hormone-choice="today"]');
      await page.waitForFunction(() => Object.values(window.__PNOTE_SYNC_TEST__.app.getCalorie().logbook.entries)
        .some((e) => e.t === 't_inj' && e.d === '2026-11-30' && !e.kind && !e.del));
      check((await doses(page)).length === 4, `${label}: hero one-tap log saves injection`);
      await F.hideToasts(page);
    });

    await step('settings', async () => {
      await tap(page, '#settings-btn');
      await page.waitForSelector('#settings-overlay .settings-panel', { state: 'visible' });
      const labels = await page.locator('#settings-overlay .settings-section-label').allInnerTexts();
      check(['เป้าหมาย', 'บัญชีและการซิงค์', 'สำรองและส่งออก', 'การแสดงผล'].every((s) => labels.includes(s)),
        `${label}: settings are grouped`, labels);
      check(await page.locator('#calorie-fixed-kcal').inputValue() === '2000'
        && await page.locator('#calorie-fixed-prot').inputValue() === '170',
      `${label}: settings show calorie and protein targets`);
      for (const id of ['account-settings-group', 'csv-settings-row', 'tone-settings-row', 'app-icon-settings-row']) {
        check(await page.locator(`#${id}`).isVisible(), `${label}: settings ${id} visible`);
      }
      await audit('settings', '#settings-overlay .settings-panel');
      await shot(`shot-404-settings-${scheme}.png`.replace(/^shot-404-settings-dark/, 'extra-404-settings-dark'));
      await shot(`extra-404-settings-account-${scheme}.png`, '#account-settings-group');
      await shot(`extra-404-settings-display-${scheme}.png`, '#tone-settings-row');

      await tap(page, '#app-icon-settings-row > summary');
      check(!(await page.locator('#app-icon-settings-row').evaluate((el) => el.open)), `${label}: settings group collapses`);
      await tap(page, '#app-icon-settings-row > summary');
      check(await page.locator('#app-icon-settings-row').evaluate((el) => el.open), `${label}: settings group expands`);

      await page.locator('#calorie-fixed-kcal').fill('2100');
      await page.locator('#calorie-fixed-kcal').dispatchEvent('change');
      await page.locator('#calorie-fixed-kcal').blur();
      await page.waitForTimeout(300);
      await tap(page, '#close-settings-btn');
      await page.waitForSelector('#settings-overlay', { state: 'hidden' });
      check(await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.getCalorie().fixedKcal) === 2100,
        `${label}: settings change saves`);
      await tap(page, '#settings-btn');
      check(await page.locator('#calorie-fixed-kcal').inputValue() === '2100', `${label}: reopened settings retain value`);
      await tap(page, '#close-settings-btn');
    });

    await step('muscle', async () => {
      await F.openMuscle(page);
      check(await page.locator('#muscle-table').isVisible(), `${label}: muscle table visible`);
      await audit('muscle', '#calorie-muscle-sheet');
      await shot(`extra-404-muscle-${scheme}.png`);

      await page.evaluate((d) => window.__PNOTE_SYNC_TEST__.app.openMuscleDaySheet('r-chest-upper', d), F.DATE_KEY);
      await page.waitForSelector('[data-sets-photo="album"]', { state: 'visible' });
      await audit('muscle day sheet', '#muscle-sets-overlay .muscle-manage-sheet');

      const chooserPromise = page.waitForEvent('filechooser');
      await tap(page, '[data-sets-photo="album"]');
      const chooser = await chooserPromise;
      await chooser.setFiles({
        name: 'photo.png',
        mimeType: 'image/png',
        buffer: Buffer.from(F.FAKE_PNG_DATA_URL.split(',')[1], 'base64'),
      });
      await page.waitForSelector('[data-mphoto-up="upload"]', { state: 'visible' });
      check(true, `${label}: adding photo opens preview`);
      const uploadRoot = await page.locator('[data-mphoto-up="upload"]').evaluate((el) => {
        const sheet = el.closest('.muscle-manage-sheet, [role="dialog"]') || el.parentElement;
        if (sheet.id) return `#${sheet.id}`;
        sheet.setAttribute('data-audit-404', 'upload');
        return '[data-audit-404="upload"]';
      });
      await audit('photo upload', uploadRoot);
      await shot(`extra-404-photo-upload-${scheme}.png`);
      await tap(page, '[data-mphoto-up="upload"]');
      await page.waitForSelector('[data-mphoto-up="view"]', { state: 'visible' });
      const saved = await page.evaluate(() => ({
        uploads: window.__photos404.uploads,
        index: JSON.parse(localStorage.getItem('pnote_mphoto_index') || '[]'),
      }));
      check(saved.uploads === 1 && saved.index.some((p) => p.storagePath.includes('-new1')), `${label}: photo saved`, saved);
      await tap(page, '[data-mphoto-up="close"]');

      await page.waitForSelector('.sets-photo-thumb', { state: 'visible' });
      await tap(page, '.sets-photo-thumb');
      await page.waitForSelector('#mphoto-overlay:not([hidden]) #mphoto-img', { state: 'visible' });
      await page.waitForFunction(() => {
        const img = document.getElementById('mphoto-img');
        return img && img.complete && img.naturalWidth > 0;
      });
      check(true, `${label}: tapping photo opens viewer`);
      await audit('photo viewer', '#mphoto-overlay .muscle-manage-sheet');
      await shot(`extra-404-photo-${scheme}.png`);
      await tap(page, '#mphoto-overlay button[data-close-overlay]');
      await page.waitForSelector('#mphoto-overlay', { state: 'hidden' });
      await tap(page, '#muscle-sets-close');
      await page.waitForSelector('#muscle-sets-overlay', { state: 'hidden' });
      check(true, `${label}: photo viewer and muscle sheet close`);
    });

    await step('knowledge', async () => {
      await tap(page, '#dock-knowledge > summary');
      await page.waitForSelector('#dock-knowledge .ctn-know-menu', { state: 'visible' });
      check(await page.locator('#knowledge-anatomy-link').getAttribute('href') === 'anatomy.html',
        `${label}: knowledge menu links to anatomy`);
      await audit('knowledge', '#dock-knowledge .ctn-know-menu');
      await shot(`extra-404-knowledge-${scheme}.png`);
      await tap(page, '#dock-knowledge > summary');

      await tap(page, '#dock-calorie-health-btn');
      await tap(page, '[data-tr-tab="trends"]');
      check(await page.locator('#tr-panel').isVisible(), `${label}: trends view opens`);
      await tap(page, '[data-tr-tab="overload"]');
      check(await page.locator('#tr-panel').isVisible()
        && await page.locator('[data-tr-tab="overload"]').getAttribute('aria-pressed') !== 'false',
      `${label}: overload view opens`);
    });

    check(env.errors.length === 0, `${label}: zero console errors`, env.errors);
  } finally {
    await context.close();
  }
}

async function runEmpty(browser, browserName) {
  const scheme = browserName === 'webkit' ? 'dark' : 'light';
  const label = `empty ${scheme}`;
  const data = F.exampleLocalData();
  const env = await openApp(browser, data, { width: 390, height: 844, scheme });
  const { page } = env;
  try {
    await tap(page, '#dock-calorie-hormone-btn');
    await page.waitForSelector('#hormone-add-btn', { state: 'visible' });
    check(await page.locator('.hormone-hero').count() === 0, `${label}: no hero without medications`);
    await tap(page, '[data-hormone-seg="labs"]');
    check(await page.locator('#hormone-add-lab-btn').isVisible(), `${label}: empty labs state`);
    check(env.errors.length === 0, `${label}: zero console errors`, env.errors);
  } catch (err) {
    check(false, `${label}: unexpected error`, err.stack || String(err));
  } finally {
    await env.context.close();
  }

  // Injectable without plans must not project dates from legacy interval settings.
  const unplanned = seed();
  for (const [id, e] of Object.entries(unplanned.calorie.logbook.entries)) {
    if (e.kind === 'plan') delete unplanned.calorie.logbook.entries[id];
  }
  const env2 = await openApp(browser, unplanned, { width: 390, height: 844, scheme });
  try {
    await tap(env2.page, '#dock-calorie-hormone-btn');
    await env2.page.waitForSelector('.hormone-hero', { state: 'visible' });
    const hero = await env2.page.locator('.hormone-hero').innerText();
    check(hero.includes('ยังไม่มีแผนฉีด') && hero.includes('23 พ.ย.') && !hero.includes('ครั้งถัดไป'),
      `${browserName}: injectable without plans shows last injection only`, hero);
    check(env2.errors.length === 0, `${browserName} unplanned: zero console errors`, env2.errors);
  } catch (err) {
    check(false, `${browserName} unplanned: unexpected error`, err.stack || String(err));
  } finally {
    await env2.context.close();
  }
}

async function main() {
  const only = process.env.ONLY || '';
  if (!only || only === 'static') runStatic();
  if (only !== 'static') {
    const { server, base } = await startServerSafe();
    baseUrl = base;
    try {
      for (const [name, engine] of [['chromium', F.chromium], ['webkit', F.webkit]]) {
        if (only && only !== name) continue;
        group = name;
        const browser = await engine.launch({ headless: true });
        try {
          const matrix = [];
          for (const vp of [{ width: 390, height: 844 }, { width: 430, height: 932 }]) {
            for (const scheme of ['light', 'dark']) matrix.push([vp, scheme]);
          }
          for (const [vp, scheme] of process.env.QUICK ? matrix.slice(0, 1) : matrix) {
            await runMain(browser, name, vp, scheme);
          }
          if (!process.env.QUICK) await runEmpty(browser, name);
        } finally {
          await browser.close();
        }
      }
    } finally {
      server.close();
    }
  }
  console.log('\nResults:', JSON.stringify(results));
  fs.writeFileSync(path.join(OUT, `results${only ? `-${only}` : ''}${process.env.QUICK ? '-quick' : ''}.json`), JSON.stringify(results, null, 2));
  if (Object.values(results).some((r) => r.fail)) process.exitCode = 1;
}

const startServerSafe = () => F.startServer();

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
