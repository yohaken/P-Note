/**
 * Build 407 — hormone stock alerts and manual adjuster.
 * Mock data only. Chromium + WebKit where available, 390x844 and 430x932.
 *
 *   node scripts/test-stock-alert-407.mjs
 *   ONLY=chromium | ONLY=webkit
 *   QUICK=1 — first viewport only
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '.tmp-artifacts/stock-alert-407');
const ARTIFACTS = '/opt/cursor/artifacts';
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(ARTIFACTS, { recursive: true });
process.env.PNOTE_SHOTS_DIR = '.tmp-artifacts/stock-alert-407';

const F = await import('./muscle-376-fixture.mjs');
const L = await import('../frontend/js/logbook.js');
const S = await import('../frontend/js/hormone-schedule.js');
const C = await import('../frontend/js/hormone-calendar.js');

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

function seed({ amps = 3, doses = [] } = {}) {
  const data = F.exampleLocalData();
  let lb = { v: 1, types: {}, entries: {} };
  lb = L.upsertLogbookType(lb, L.createMedType({
    id: 't_inj', name: 'Testoviron', doseMg: 250, ampMg: 250, every: 7, at: 1,
  }));
  lb = L.upsertStockEntry(lb, {
    typeId: 't_inj', dateKey: '2026-11-01', amps, recount: true, at: 2, entryId: 'k_base',
  });
  for (const [i, d] of doses.entries()) {
    lb = L.upsertDoseEntry(lb, {
      typeId: 't_inj', dateKey: d, time: '08:30', dose: 250, site: 'glute-L', at: 10 + i,
    });
  }
  lb = L.upsertPlanEntry(lb, {
    typeId: 't_inj', dateKey: F.DATE_KEY, dose: 250, entryId: 'pl1', at: 20,
  });
  data.calorie.logbook = lb;
  return data;
}

function runStatic() {
  group = 'static';
  const html = fs.readFileSync(path.join(ROOT, 'frontend/note.html'), 'utf8');
  check(html.includes('pnote-build" content="407"'), 'note.html build is 407');
  check(C.stockAlertMessage('Testoviron', 3) === '', 'no copy at 3 items');
  check(C.stockAlertMessage('Testoviron', 2).includes('เหลือ 2 ชิ้น'), 'copy at 2 items');
  check(C.stockAlertMessage('Testoviron', 1).includes('เหลือ 1 ชิ้น'), 'copy at 1 item');
  check(C.stockAlertMessage('Testoviron', 0).includes('หมดสต๊อก'), 'copy at 0 items');

  const lb3 = seed({ amps: 3 }).calorie.logbook;
  check(C.listStockAlerts(lb3).length === 0, 'no alert at 3 items');
  check(C.listStockAlerts(seed({ amps: 2 }).calorie.logbook)[0]?.text.includes('ใกล้หมด'), 'alert at 2');
  check(S.stockStatus(lb3, lb3.types.t_inj).ampsLeft === 3, 'ledger starts at 3');

  // Two devices each add a unique +1; merge keeps both and does not double-count either id.
  let a = seed({ amps: 5 }).calorie.logbook;
  let b = seed({ amps: 5 }).calorie.logbook;
  a = L.upsertStockEntry(a, { typeId: 't_inj', dateKey: F.DATE_KEY, amps: 1, at: 100, entryId: 'k_dev_a' });
  b = L.upsertStockEntry(b, { typeId: 't_inj', dateKey: F.DATE_KEY, amps: 1, at: 101, entryId: 'k_dev_b' });
  const merged = L.mergeLogbook(a, b);
  const twice = L.mergeLogbook(merged, a);
  check(S.stockStatus(merged, merged.types.t_inj).ampsLeft === 7, 'merge applies each device once',
    S.stockStatus(merged, merged.types.t_inj).ampsLeft);
  check(S.stockStatus(twice, twice.types.t_inj).ampsLeft === 7, 're-merge does not count an adjustment twice',
    S.stockStatus(twice, twice.types.t_inj).ampsLeft);
}

let baseUrl = '';

async function openApp(browser, data, { width, height, scheme = 'light' }) {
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
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  page.on('dialog', (d) => d.accept());
  await page.route('**/*', async (route) => {
    const u = route.request().url();
    if (u === `${baseUrl}/__/firebase/init.json`) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    if (u.startsWith(baseUrl) || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    if (u.includes('gstatic.com/firebasejs')) return route.continue();
    return route.fulfill({ status: 204, body: '' });
  });
  await page.goto(`${baseUrl}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await F.waitReady(page);
  await page.evaluate((s) => document.body.classList.toggle('light', s === 'light'), scheme);
  await page.waitForTimeout(300);
  return { context, page, errors };
}

async function tap(page, selector) {
  const loc = page.locator(selector).first();
  await loc.scrollIntoViewIfNeeded();
  await loc.tap();
  await page.waitForTimeout(120);
}

async function openHormone(page) {
  await tap(page, '#dock-calorie-hormone-btn');
  await page.waitForSelector('#calorie-hormone-sheet .hormone-hero', { state: 'visible' });
}

const stockLeft = (page) => page.evaluate(() => {
  const lb = window.__PNOTE_SYNC_TEST__.app.getCalorie().logbook;
  const t = lb.types.t_inj;
  return window.__PNOTE_SYNC_TEST__.app.stockStatus(lb, t).ampsLeft;
});

async function bannerState(page) {
  return page.evaluate(() => {
    const tab = [...document.querySelectorAll('[data-stock-banner-where="tab"] .hormone-stock-banner')]
      .map((el) => el.textContent.trim());
    const hero = [...document.querySelectorAll('[data-stock-banner-where="hero"] .hormone-stock-banner')]
      .map((el) => el.textContent.trim());
    const dock = Boolean(document.querySelector('#dock-calorie-hormone-btn .hormone-stock-badge'));
    const sub = Boolean(document.querySelector('[data-hormone-seg="stock"] .hormone-stock-badge'));
    const banner = document.querySelector('.hormone-stock-banner');
    const cs = banner ? getComputedStyle(banner) : null;
    return {
      tab, hero, dock, sub,
      color: cs?.color || '',
      bg: cs?.backgroundColor || '',
      font: cs ? parseFloat(cs.fontSize) : 0,
    };
  });
}

function rgb(s) {
  const m = String(s).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return m ? m.slice(1).map(Number) : [0, 0, 0];
}
function luminance([r, g, b]) {
  const f = (c) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a, b) {
  const [l1, l2] = [luminance(rgb(a)), luminance(rgb(b))].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

async function saveShot(page, name) {
  await F.hideToasts(page);
  const tmp = path.join(OUT, name);
  await page.screenshot({ path: tmp, fullPage: false });
  const dest = path.join(ARTIFACTS, name);
  for (let i = 0; i < 5; i += 1) {
    try {
      fs.copyFileSync(tmp, dest);
      break;
    } catch (err) {
      if (i === 4) throw err;
      await new Promise((r) => setTimeout(r, 200 * (i + 1)));
    }
  }
  console.log('shot:', dest);
}

async function runAlerts(browser, browserName, vp) {
  const label = `${browserName} ${vp.width}`;

  // 3 items: no banner, no badges
  {
    const env = await openApp(browser, seed({ amps: 3 }), vp);
    try {
      await openHormone(env.page);
      const st = await bannerState(env.page);
      check(st.tab.length === 0 && st.hero.length === 0, `${label}: no banner at 3 items`, st);
      check(!st.dock && !st.sub, `${label}: no badges at 3 items`, st);
      check(!env.errors.length, `${label}: no console errors at 3`, env.errors);
    } catch (err) {
      check(false, `${label}: 3-item flow crashed`, String(err?.stack || err));
    } finally {
      await env.context.close();
    }
  }

  for (const amps of [2, 1, 0]) {
    const env = await openApp(browser, seed({ amps }), { ...vp, scheme: 'light' });
    try {
      await openHormone(env.page);
      const st = await bannerState(env.page);
      const needle = amps === 0 ? 'หมดสต๊อก' : `เหลือ ${amps} ชิ้น`;
      check(st.tab.some((t) => t.includes(needle) && t.includes('Testoviron')),
        `${label}: tab banner at ${amps}`, st.tab);
      check(st.hero.some((t) => t.includes(needle)), `${label}: hero banner at ${amps}`, st.hero);
      check(st.dock && st.sub, `${label}: badges at ${amps}`, st);
      check(st.font >= 12, `${label}: banner text ≥ 12px at ${amps}`, st.font);
      if (amps === 2) {
        check(contrast(st.color, st.bg) >= 4.5, `${label}: light banner contrast`, st);
        if (browserName === 'chromium' && vp.width === 390) {
          await saveShot(env.page, 'stock-banner-390-light.png');
        }
        await tap(env.page, '[data-stock-banner-where="tab"] .hormone-stock-banner');
        await env.page.waitForSelector('#hormone-stock-form', { state: 'visible' });
        check(await env.page.locator('#hormone-stock-plus').isVisible(), `${label}: banner opens adjuster`);
      }
      check(!env.errors.length, `${label}: no console errors at ${amps}`, env.errors);
    } catch (err) {
      check(false, `${label}: ${amps}-item flow crashed`, String(err?.stack || err));
    } finally {
      await env.context.close();
    }
  }

  // Dark-mode banner readability
  {
    const env = await openApp(browser, seed({ amps: 2 }), { ...vp, scheme: 'dark' });
    try {
      await openHormone(env.page);
      const st = await bannerState(env.page);
      check(st.tab.some((t) => t.includes('เหลือ 2 ชิ้น')), `${label}: dark banner visible`, st.tab);
      check(contrast(st.color, st.bg) >= 4.5, `${label}: dark banner contrast`, st);
      if (browserName === 'chromium' && vp.width === 390) {
        await saveShot(env.page, 'stock-banner-390-dark.png');
      }
      check(!env.errors.length, `${label}: no console errors dark`, env.errors);
    } catch (err) {
      check(false, `${label}: dark banner crashed`, String(err?.stack || err));
    } finally {
      await env.context.close();
    }
  }
}

async function runAdjuster(browser, browserName, vp) {
  const label = `${browserName} ${vp.width}`;
  const env = await openApp(browser, seed({ amps: 5 }), vp);
  const { page } = env;
  try {
    await openHormone(page);
    await tap(page, '[data-hormone-seg="stock"]');
    await tap(page, '[data-hormone-stock="t_inj"]');
    await page.waitForSelector('#hormone-stock-plus', { state: 'visible' });
    if (browserName === 'chromium' && vp.width === 390) {
      await saveShot(page, 'stock-adjuster-390.png');
    }

    await tap(page, '#hormone-stock-plus');
    await page.waitForFunction(() => document.getElementById('hormone-stock-left')?.textContent.includes('6'));
    check(await stockLeft(page) === 6, `${label}: +1 raises stock`, await stockLeft(page));
    const toastPlus = await page.evaluate(() => {
      const t = document.getElementById('action-toast');
      return { hidden: t?.hidden, text: t?.textContent || '' };
    });
    check(!toastPlus.hidden && toastPlus.text.trim().length > 0, `${label}: +1 shows instant toast`, toastPlus);

    await tap(page, '#hormone-stock-minus');
    await page.waitForFunction(() => document.getElementById('hormone-stock-left')?.textContent.includes('5'));
    check(await stockLeft(page) === 5, `${label}: −1 lowers stock`, await stockLeft(page));

    await page.locator('#hormone-stock-set').fill('8');
    await tap(page, '#hormone-stock-recount');
    await page.waitForFunction(() => document.getElementById('hormone-stock-left')?.textContent.includes('8'));
    check(await stockLeft(page) === 8, `${label}: set exact count`, await stockLeft(page));

    await page.locator('#hormone-stock-amps').fill('3');
    await page.locator('#hormone-stock-note').fill('กล่องใหม่');
    await tap(page, '#hormone-stock-form button[type="submit"]');
    await page.waitForFunction(() => document.getElementById('hormone-stock-left')?.textContent.includes('11'));
    check(await stockLeft(page) === 11, `${label}: add received stock`, await stockLeft(page));
    check(await page.locator('.hormone-stock-hist-row').count() >= 1, `${label}: adjustment history shown`);

    await tap(page, '#hormone-stock-undo-last');
    await page.waitForFunction(() => document.getElementById('hormone-stock-left')?.textContent.includes('8'));
    check(await stockLeft(page) === 8, `${label}: undo restores previous count`, await stockLeft(page));

    const overflow = await page.evaluate(() => ({
      doc: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      vw: window.innerWidth,
    }));
    check(overflow.doc <= overflow.vw + 1 && overflow.body <= overflow.vw + 1,
      `${label}: no horizontal scroll on adjuster`, overflow);
    check(!env.errors.length, `${label}: no console errors adjuster`, env.errors);
  } catch (err) {
    check(false, `${label}: adjuster crashed`, String(err?.stack || err));
  } finally {
    await env.context.close();
  }
}

async function runInjection(browser, browserName, vp) {
  const label = `${browserName} ${vp.width}`;
  const env = await openApp(browser, seed({ amps: 3 }), vp);
  const { page } = env;
  try {
    await openHormone(page);
    check((await bannerState(page)).tab.length === 0, `${label}: injection seed has no banner`);
    await tap(page, '[data-hormone-hero-log]');
    await page.waitForSelector('[data-hormone-choice="today"]', { state: 'visible' });
    await tap(page, '[data-hormone-choice="today"]');
    await page.waitForSelector('#hormone-symptom-form, #hormone-sym-skip', { state: 'visible' });
    if (await page.locator('#hormone-sym-skip').count()) await tap(page, '#hormone-sym-skip');
    await page.waitForSelector('.hormone-hero', { state: 'visible' });
    const left = await stockLeft(page);
    check(left === 2, `${label}: logging injection lowers stock to 2`, left);
    const st = await bannerState(page);
    check(st.tab.some((t) => t.includes('เหลือ 2 ชิ้น')), `${label}: banner appears after injection`, st);
    check(st.dock && st.sub, `${label}: badges appear after injection`, st);
    check(!env.errors.length, `${label}: no console errors injection`, env.errors);
  } catch (err) {
    check(false, `${label}: injection flow crashed`, String(err?.stack || err));
  } finally {
    await env.context.close();
  }
}

async function main() {
  const only = process.env.ONLY || '';
  if (!only || only === 'static') runStatic();
  if (only !== 'static') {
    const { server, base } = await F.startServer();
    baseUrl = base;
    try {
      for (const [name, engine] of [['chromium', F.chromium], ['webkit', F.webkit]]) {
        if (only && only !== name) continue;
        if (!engine) {
          console.log(`skip: ${name} unavailable`);
          continue;
        }
        group = name;
        let browser;
        try {
          browser = await engine.launch({ headless: true });
        } catch (err) {
          console.log(`skip: ${name} failed to launch — ${err.message}`);
          continue;
        }
        try {
          const matrix = [{ width: 390, height: 844 }, { width: 430, height: 932 }];
          for (const vp of process.env.QUICK ? matrix.slice(0, 1) : matrix) {
            await runAlerts(browser, name, vp);
            await runAdjuster(browser, name, vp);
            await runInjection(browser, name, vp);
          }
        } finally {
          await browser.close();
        }
      }
    } finally {
      server.close();
    }
  }
  console.log('');
  for (const [name, r] of Object.entries(results)) console.log(`${name}: ${r.pass} passed, ${r.fail} failed`);
  if (Object.values(results).some((r) => r.fail)) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
