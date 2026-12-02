/**
 * Before-screenshots + before-metrics for Build 380 (clean 379 UI).
 * Fake remote only. Clock via pin-page-clock (never page.clock).
 * Do not touch frontend/ until this passes.
 *
 *   node scripts/shot-380-before.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ROOT,
  FRONTEND,
  SHOTS,
  PLAN_DIR,
  BEFORE_METRICS,
  BUILD,
  DATE_KEY,
  ALLOW_X_SCROLL,
  exampleLocalData380,
  startServer,
  boot380,
  waitReady,
  openMuscle,
  scrollTableIntoView,
  tapNameBtn,
  shot,
  applyDarkBody,
  auditOverflowAndType,
  chromium,
} from './muscle-380-fixture.mjs';

fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(PLAN_DIR, { recursive: true });

const P = '55x-muscle-p5';
const AUDIT_ROOTS = ['#board-topbar', '#calorie-muscle-sheet', '#calorie-topnav'];

async function expandGroup(page, groupId) {
  await scrollTableIntoView(page);
  const expanded = await page.evaluate((id) => {
    const btn = document.querySelector(`.mt-name-btn[data-node-id="${CSS.escape(id)}"]`);
    return btn?.getAttribute('aria-expanded') === 'true';
  }, groupId);
  if (!expanded) {
    await tapNameBtn(page, groupId);
    await page.waitForTimeout(150);
  }
}

async function expandAllGroups(page) {
  await page.evaluate(() => {
    const btn = document.getElementById('muscle-expand-all');
    if (btn?.getAttribute('aria-expanded') !== 'true') btn?.click();
  });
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

async function normalizePhotoSetsHtml(page) {
  return page.evaluate(() => {
    const block = document.querySelector('#mphoto-overlay .sets-block');
    if (!block) return null;
    const clone = block.cloneNode(true);
    clone.querySelectorAll('[src]').forEach((el) => el.removeAttribute('src'));
    clone.querySelectorAll('img').forEach((el) => {
      el.removeAttribute('src');
      el.removeAttribute('srcset');
    });
    return clone.outerHTML.replace(/\s+/g, ' ').trim();
  });
}

async function collectRowMetrics(page) {
  return page.evaluate(() => {
    const table = document.querySelector('#muscle-table');
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    };
    const corner = document.querySelector('#muscle-table thead th.mt-corner');
    const rows = [...document.querySelectorAll('#muscle-table tbody tr.mt-row')].map((tr) => ({
      id: tr.dataset.nodeId || '',
      cls: String(tr.className || ''),
      h: tr.getBoundingClientRect().height,
      btn: rect(tr.querySelector('.mt-name-btn')),
      name: rect(tr.querySelector('.mt-name-text')),
      side: rect(tr.querySelector('.mt-row-side')),
      pill: rect(tr.querySelector('.mt-rest-pill, .mt-cardio-tag')),
    }));
    return {
      sideW: table?.style.getPropertyValue('--mt-side-w') || '',
      nameW: table?.style.getPropertyValue('--mt-name-w') || '',
      corner: {
        text: (corner?.textContent || '').replace(/\s+/g, ' ').trim(),
        rect: rect(corner),
        scrollWidth: corner?.scrollWidth || 0,
        clientWidth: corner?.clientWidth || 0,
      },
      rows,
    };
  });
}

async function collectPageMetrics(page) {
  return page.evaluate(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, left: r.left, width: r.width, height: r.height, bottom: r.bottom };
    };
    return {
      suggest: rect('#muscle-suggest'),
      mapTile: rect('#muscle-map-tile'),
      legend: rect('.muscle-legend-card'),
      range: rect('.muscle-range-row'),
      docHeight: document.documentElement.scrollHeight,
    };
  });
}

async function runLsDiffBaseline(page) {
  const snap = async () => page.evaluate(() => {
    const skip = ['pnote_active_build'];
    return Object.keys(localStorage).filter((k) => !skip.includes(k)).sort()
      .map((k) => [k, localStorage.getItem(k)]);
  });
  const S0 = await snap();
  await page.setViewportSize({ width: 430, height: 932 });
  await page.waitForTimeout(80);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(80);

  // group toggles (collapse pref may change)
  await expandGroup(page, 'bg-chest');
  await tapNameBtn(page, 'bg-chest');
  await page.waitForTimeout(80);

  // map / suggest / sets sheets
  await page.evaluate(() => document.getElementById('muscle-map-tile')?.click());
  await page.waitForSelector('#muscle-map-overlay:not([hidden])', { timeout: 5000 });
  await page.evaluate(() => {
    document.querySelector('[data-close-overlay="muscle-map-overlay"]')?.click();
  });
  await page.waitForFunction(() => document.getElementById('muscle-map-overlay')?.hidden === true, { timeout: 5000 });

  await page.evaluate(() => document.getElementById('muscle-suggest')?.click());
  await page.waitForSelector('#muscle-suggest-overlay:not([hidden])', { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => {
    document.querySelector('[data-close-overlay="muscle-suggest-overlay"]')?.click();
  });
  await page.waitForTimeout(80);

  await expandGroup(page, 'bg-back');
  await page.evaluate(() => {
    const el = document.querySelector('.mt-photo-dot[data-photo-row="r-lats"][data-photo-date="2026-11-27"]');
    if (el) el.click();
  });
  await page.waitForSelector('#muscle-sets-overlay:not([hidden])', { timeout: 8000 }).catch(() => {});
  await page.evaluate(() => document.getElementById('muscle-sets-close')?.click());
  await page.waitForTimeout(80);

  // rollover-ish: no date pin change here; just paint
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__?.app?.paintMuscle?.());
  await page.waitForTimeout(80);

  const S1 = await snap();
  const keys0 = new Map(S0);
  const keys1 = new Map(S1);
  return [...new Set([...keys0.keys(), ...keys1.keys()])]
    .filter((k) => keys0.get(k) !== keys1.get(k));
}

async function main() {
  console.log('build:', BUILD, 'shots →', SHOTS);
  if (BUILD !== '379') {
    console.error('shot-380-before expects clean 379 tree; got build', BUILD);
    process.exit(1);
  }
  const { server, base } = await startServer();
  const browser = await chromium.launch({ headless: true });
  const metricsOut = {
    allowlist: JSON.stringify(ALLOW_X_SCROLL),
    treeExports: null,
    rows: {},
    page: {},
    photoSetsHtml: null,
    tableHtml379: {},
    lsDiffBaseline: [],
    audit: {},
  };

  {
    const treeMod = await import(pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + `?v=${BUILD}`);
    metricsOut.treeExports = Object.keys(treeMod).length;
    const dates = [];
    for (let i = 0; i < 7; i += 1) {
      const [y, m, d] = DATE_KEY.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d - i));
      dates.push(dt.toISOString().slice(0, 10));
    }
    for (const variant of ['default', 'targets']) {
      const local = exampleLocalData380({ variant });
      const tree = treeMod.normalizeMuscleTree(local.calorie.muscleTree);
      metricsOut.tableHtml379[variant] = treeMod.renderMuscleLogTableHtml(tree, {
        dates,
        selectedId: '',
        todayKey: DATE_KEY,
        expandAll: false,
        expandedIds: new Set(),
      });
    }
  }

  try {
    // ── top shots (default) ──
    {
      const { context, page } = await boot380(browser, exampleLocalData380({ variant: 'default' }), {
        width: 390, height: 844, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      await shot(page, `${P}-before-top.png`);
      metricsOut.page['390'] = await collectPageMetrics(page);
      metricsOut.rows['default-390'] = await collectRowMetrics(page);
      metricsOut.audit['default-390'] = await auditOverflowAndType(page, AUDIT_ROOTS, 390);
      metricsOut.lsDiffBaseline = await runLsDiffBaseline(page);
      await context.close();
    }

    {
      const { context, page } = await boot380(browser, exampleLocalData380({ variant: 'default' }), {
        width: 390, height: 844, colorScheme: 'dark',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await applyDarkBody(page);
      await openMuscle(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      await shot(page, `${P}-before-top-dark.png`);
      await context.close();
    }

    {
      const { context, page } = await boot380(browser, exampleLocalData380({ variant: 'default' }), {
        width: 430, height: 932, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      await shot(page, `${P}-before-top-430.png`);
      metricsOut.page['430'] = await collectPageMetrics(page);
      metricsOut.rows['default-430'] = await collectRowMetrics(page);
      metricsOut.audit['default-430'] = await auditOverflowAndType(page, AUDIT_ROOTS, 430);
      await context.close();
    }

    // ── rows (targets + blank) ──
    for (const [label, variant, w, h, scheme, shotName] of [
      ['targets-390', 'targets', 390, 844, 'light', 'rows'],
      ['targets-390-dark', 'targets', 390, 844, 'dark', 'rows-dark'],
      ['targets-430', 'targets', 430, 932, 'light', 'rows-430'],
      ['default-rows-blank', 'default', 390, 844, 'light', 'rows-blank'],
    ]) {
      const { context, page } = await boot380(browser, exampleLocalData380({ variant }), {
        width: w, height: h, colorScheme: scheme,
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      if (scheme === 'dark') await applyDarkBody(page);
      await openMuscle(page);
      await scrollTableIntoView(page);
      await page.waitForTimeout(100);
      await shot(page, `${P}-before-${shotName}.png`);
      if (label === 'targets-390') metricsOut.rows['targets-390'] = await collectRowMetrics(page);
      if (label === 'targets-430') metricsOut.rows['targets-430'] = await collectRowMetrics(page);
      await context.close();
    }

    // ── tiles ──
    for (const [scheme, shotName] of [['light', 'tiles'], ['dark', 'tiles-dark']]) {
      const { context, page } = await boot380(browser, exampleLocalData380({ variant: 'default' }), {
        width: 390, height: 844, colorScheme: scheme,
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      if (scheme === 'dark') await applyDarkBody(page);
      await openMuscle(page);
      await page.evaluate(() => {
        document.getElementById('muscle-map-tile')?.scrollIntoView({ block: 'center' });
      });
      await page.waitForTimeout(100);
      await shot(page, `${P}-before-${shotName}.png`);
      await context.close();
    }

    // ── photo 2/2 + end + fab ──
    {
      const { context, page } = await boot380(browser, exampleLocalData380({ variant: 'default' }), {
        width: 390, height: 844, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      await scrollTableIntoView(page);
      await expandGroup(page, 'bg-chest');
      await page.evaluate(() => {
        document.querySelector('.mt-photo-btn[data-photo-row="r-chest-upper"]')?.click();
      });
      await page.waitForSelector('#mphoto-overlay:not([hidden])', { timeout: 8000 });
      await page.waitForTimeout(400);
      await page.evaluate(() => document.querySelector('[data-mphoto-step="1"]')?.click());
      await page.waitForFunction(() => {
        const cap = document.querySelector('#mphoto-overlay figcaption')?.textContent || '';
        return /2\s*\/\s*2/.test(cap);
      }, { timeout: 5000 });
      await page.waitForTimeout(200);
      await shot(page, `${P}-before-photo.png`);
      metricsOut.photoSetsHtml = await normalizePhotoSetsHtml(page);
      await page.evaluate(() => {
        document.querySelector('#mphoto-overlay .muscle-manage-head [data-close-overlay="mphoto-overlay"]')?.click();
      });
      await page.waitForFunction(() => document.getElementById('mphoto-overlay')?.hidden === true, { timeout: 5000 });

      await page.evaluate(() => {
        const btn = document.getElementById('muscle-expand-all');
        if (btn?.getAttribute('aria-expanded') === 'true') btn.click();
      });
      await page.waitForTimeout(100);
      await scrollPageAndHostEnd(page);
      await shot(page, `${P}-before-end.png`);
      await expandAllGroups(page);
      await scrollPageAndHostEnd(page);
      await shot(page, `${P}-before-fab-expanded-end.png`);
      await context.close();
    }

    // Write to fixed BEFORE_METRICS path (and PLAN_DIR for convenience)
    const json = JSON.stringify(metricsOut, null, 2);
    fs.writeFileSync(BEFORE_METRICS, json);
    if (path.resolve(PLAN_DIR) !== path.dirname(BEFORE_METRICS)) {
      fs.writeFileSync(path.join(PLAN_DIR, 'before-metrics.json'), json);
    }
    console.log('before-metrics written; treeExports=', metricsOut.treeExports);
    console.log('lsDiffBaseline=', metricsOut.lsDiffBaseline);
    console.log('corner=', metricsOut.rows['default-390']?.corner?.text);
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
