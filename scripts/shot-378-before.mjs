/**
 * Before-screenshots for Build 378 Phase 3 (clean 377 UI).
 * Fake remote only. Clock pinned via pin-page-clock (never page.clock).
 * Do not touch frontend/ until this passes.
 *
 *   node scripts/shot-378-before.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT,
  SHOTS,
  BUILD,
  ALLOW_X_SCROLL,
  FOLDABLE_GROUP_IDS,
  exampleLocalData378,
  startServer,
  boot378,
  waitReady,
  openMuscle,
  scrollTableIntoView,
  tapNameBtn,
  shot,
  applyDarkBody,
  auditOverflowAndType,
  chromium,
} from './muscle-378-fixture.mjs';

const PLAN = path.join(ROOT, '.tmp-artifacts/b378-plan');
fs.mkdirSync(SHOTS, { recursive: true });

async function expandAllGroups(page) {
  await page.evaluate((ids) => {
    const btn = document.getElementById('muscle-expand-all');
    if (btn?.getAttribute('aria-expanded') !== 'true') btn?.click();
  }, FOLDABLE_GROUP_IDS);
  await page.waitForTimeout(200);
}

async function scrollPageAndHostEnd(page) {
  await page.evaluate(() => {
    const host = document.getElementById('muscle-scroll');
    if (host) host.scrollTop = host.scrollHeight;
    const scroller = document.scrollingElement || document.documentElement;
    scroller.scrollTop = scroller.scrollHeight;
  });
  await page.waitForTimeout(120);
}

async function collectCardMetrics(page) {
  return page.evaluate((allow) => {
    const card = document.getElementById('muscle-suggest');
    const wait = card?.querySelector('.ms-wait');
    const cardR = card?.getBoundingClientRect();
    const tiny = [];
    const smallTargets = [];
    const walk = (el) => {
      if (!(el instanceof Element) || el.hidden || el.closest('[hidden]')) return;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
      if (!el.getClientRects().length) return;
      const fs = parseFloat(cs.fontSize);
      if (Number.isFinite(fs) && fs > 0 && fs < 11.95) {
        const text = (el.innerText || el.textContent || '').trim();
        if (text) tiny.push({ tag: el.tagName, cls: String(el.className).slice(0, 48), fs, text: text.slice(0, 40) });
      }
      if (el.matches('button, a, [role=switch], input, td[data-day-sum]')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && (r.width < 43.5 || r.height < 43.5)) {
          smallTargets.push({
            tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 48),
            w: r.width, h: r.height,
          });
        }
      }
      for (const c of el.children) walk(c);
    };
    const sheet = document.getElementById('calorie-muscle-sheet');
    const topnav = document.getElementById('calorie-topnav');
    if (sheet) walk(sheet);
    if (topnav) walk(topnav);
    return {
      card: cardR ? { top: cardR.top, height: cardR.height, width: cardR.width, bottom: cardR.bottom } : null,
      wait: wait ? { clientWidth: wait.clientWidth, scrollWidth: wait.scrollWidth } : null,
      waitTexts: [...(card?.querySelectorAll('.ms-wait > span[title]') || [])].map((s) =>
        (s.textContent || '').replace(/\s+/g, ' ').trim()),
      tiny,
      smallTargets,
      docScrollW: document.documentElement.scrollWidth,
      vw: window.innerWidth,
      allowlist: allow,
    };
  }, JSON.stringify(ALLOW_X_SCROLL));
}

async function main() {
  console.log('build:', BUILD, 'shots →', SHOTS);
  const { server, base } = await startServer();
  const browser = await chromium.launch({ headless: true });
  const metricsOut = {
    allowlist: JSON.stringify(ALLOW_X_SCROLL),
    treeExports: null,
    states: {},
  };

  // Record treeExports for A18
  {
    const { pathToFileURL } = await import('node:url');
    const tree = await import(pathToFileURL(path.join(ROOT, 'frontend/js/muscle-tree.js')).href + `?v=${BUILD}`);
    metricsOut.treeExports = Object.keys(tree).length;
  }

  try {
    // 390 light — top + sheet + countdown + end + fab + photo + metrics
    {
      const { context, page } = await boot378(browser, exampleLocalData378(), {
        width: 390, height: 844, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);

      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      await shot(page, '53x-muscle-p3-before-top.png');
      metricsOut.states.top = await collectCardMetrics(page);

      // sheet
      await page.locator('#muscle-suggest [data-suggest-why]').tap();
      await page.waitForSelector('#muscle-suggest-overlay:not([hidden])', { timeout: 8000 });
      await page.waitForTimeout(120);
      await shot(page, '53x-muscle-p3-before-sheet.png');

      // countdown: scroll so .ms-waits is in view
      await page.evaluate(() => {
        document.querySelector('#muscle-suggest-overlay .ms-waits')?.scrollIntoView({ block: 'center' });
      });
      await page.waitForTimeout(100);
      await shot(page, '53x-muscle-p3-before-countdown.png');
      await page.evaluate(() => {
        document.querySelector('#muscle-suggest-overlay .muscle-manage-head [data-close-overlay="muscle-suggest-overlay"]')?.click();
      });
      await page.waitForFunction(() => document.getElementById('muscle-suggest-overlay')?.hidden === true, { timeout: 5000 });

      // photo
      await scrollTableIntoView(page);
      await tapNameBtn(page, 'bg-chest');
      await page.waitForTimeout(150);
      await page.evaluate(() => {
        document.querySelector('.mt-photo-btn[data-photo-row="r-chest-upper"]')?.click();
      });
      await page.waitForSelector('#mphoto-overlay:not([hidden])', { timeout: 8000 });
      await page.waitForTimeout(400);
      await shot(page, '53x-muscle-p3-before-photo.png');
      await page.evaluate(() => {
        document.querySelector('#mphoto-overlay .muscle-manage-head [data-close-overlay="mphoto-overlay"]')?.click();
      });
      await page.waitForFunction(() => document.getElementById('mphoto-overlay')?.hidden === true, { timeout: 5000 });

      // end collapsed
      await page.evaluate(() => {
        const btn = document.getElementById('muscle-expand-all');
        if (btn?.getAttribute('aria-expanded') === 'true') btn.click();
      });
      await page.waitForTimeout(100);
      await scrollPageAndHostEnd(page);
      await shot(page, '53x-muscle-p3-before-end.png');
      metricsOut.states.end = await collectCardMetrics(page);

      // fab-expanded-end
      await expandAllGroups(page);
      await scrollPageAndHostEnd(page);
      await shot(page, '53x-muscle-p3-before-fab-expanded-end.png');
      metricsOut.states['fab-expanded-end'] = await collectCardMetrics(page);

      const audit = await auditOverflowAndType(page, ['#board-topbar', '#calorie-muscle-sheet', '#calorie-topnav'], 390);
      metricsOut.audit = audit;
      const badOverflow = (audit.overflow || []).filter((o) => {
        const id = String(o.id || '');
        const cls = String(o.cls || '');
        return !ALLOW_X_SCROLL.some((a) => {
          const bare = a.replace(/^[.#]/, '');
          return cls.includes(bare) || id.includes(bare);
        });
      });
      metricsOut.sheetOverflow = badOverflow;
      if (badOverflow.length) {
        console.error('STOP: overflow outside allowlist', badOverflow);
        fs.writeFileSync(path.join(PLAN, 'before-metrics.json'), JSON.stringify(metricsOut, null, 2));
        throw new Error('baseline overflow outside allowlist');
      }
      const paneTiny = (metricsOut.states.top?.tiny || []).filter((t) => {
        // only pane-relevant
        return true;
      });
      if (paneTiny.length) {
        console.warn('warn: sub-12px text on pane', paneTiny.slice(0, 5));
      }

      await context.close();
    }

    // 390 dark top + sheet
    {
      const { context, page } = await boot378(browser, exampleLocalData378(), {
        width: 390, height: 844, colorScheme: 'dark',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await applyDarkBody(page);
      await openMuscle(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      await shot(page, '53x-muscle-p3-before-top-dark.png');
      metricsOut.states['top-dark'] = await collectCardMetrics(page);

      await page.locator('#muscle-suggest [data-suggest-why]').tap();
      await page.waitForSelector('#muscle-suggest-overlay:not([hidden])', { timeout: 8000 });
      await page.waitForTimeout(120);
      await shot(page, '53x-muscle-p3-before-sheet-dark.png');
      await context.close();
    }

    // 430 light top + sheet
    {
      const { context, page } = await boot378(browser, exampleLocalData378(), {
        width: 430, height: 932, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      await shot(page, '53x-muscle-p3-before-top-430.png');
      metricsOut.states['top-430'] = await collectCardMetrics(page);

      await page.locator('#muscle-suggest [data-suggest-why]').tap();
      await page.waitForSelector('#muscle-suggest-overlay:not([hidden])', { timeout: 8000 });
      await page.waitForTimeout(120);
      await shot(page, '53x-muscle-p3-before-sheet-430.png');
      await context.close();
    }

    // noready
    {
      const { context, page } = await boot378(browser, exampleLocalData378({ variant: 'noready' }), {
        width: 390, height: 844, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      await shot(page, '53x-muscle-p3-before-noready.png');
      metricsOut.states.noready = await collectCardMetrics(page);
      await context.close();
    }

    fs.writeFileSync(path.join(PLAN, 'before-metrics.json'), JSON.stringify(metricsOut, null, 2));
    console.log('before-metrics written; treeExports=', metricsOut.treeExports);
    console.log('before shots done');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
