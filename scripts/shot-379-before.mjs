/**
 * Before-screenshots + before-metrics for Build 379 (clean 378 UI).
 * Fake remote only. Clock via pin-page-clock (never page.clock).
 * Do not touch frontend/ until this passes.
 *
 *   node scripts/shot-379-before.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ROOT,
  FRONTEND,
  SHOTS,
  PLAN_DIR,
  BUILD,
  ALLOW_X_SCROLL,
  FOLDABLE_GROUP_IDS,
  MIXED_LEAF,
  CALVES_MAIN,
  exampleLocalData379,
  startServer,
  boot379,
  waitReady,
  openMuscle,
  scrollTableIntoView,
  tapNameBtn,
  shot,
  applyDarkBody,
  auditOverflowAndType,
  chromium,
} from './muscle-379-fixture.mjs';

fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(PLAN_DIR, { recursive: true });

const P = '54x-muscle-p4';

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

async function openSetsDot(page, rowId, date) {
  await page.evaluate(({ rowId: r, date: d }) => {
    const el = document.querySelector(`.mt-photo-dot[data-photo-row="${r}"][data-photo-date="${d}"]`);
    if (el) el.click();
  }, { rowId, date });
  await page.waitForSelector('#muscle-sets-overlay:not([hidden])', { timeout: 8000 });
  await page.waitForTimeout(120);
}

async function closeSets(page) {
  await page.evaluate(() => document.getElementById('muscle-sets-close')?.click());
  await page.waitForFunction(() => document.getElementById('muscle-sets-overlay')?.hidden === true, { timeout: 8000 });
}

async function collectSetsSheetMetrics(page) {
  return page.evaluate(() => {
    const sheet = document.querySelector('#muscle-sets-overlay .muscle-manage-sheet');
    const rowsRoot = document.querySelector('#muscle-sets-overlay .sets-rows');
    const rootR = rowsRoot?.getBoundingClientRect();
    const rows = [...(rowsRoot?.querySelectorAll('.sets-row') || [])].map((row) => {
      const r = row.getBoundingClientRect();
      const inputs = [...row.querySelectorAll('input')].map((inp) => inp.value);
      return {
        x: rootR ? r.x - rootR.x : r.x,
        y: rootR ? r.y - rootR.y : r.y,
        w: r.width,
        h: r.height,
        inputs,
      };
    });
    const last = document.querySelector('#muscle-sets-overlay .sets-block-head .sets-last');
    const headBtns = [...document.querySelectorAll('#muscle-sets-overlay .sets-block-head button')]
      .map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim());
    const tiny = [];
    const under44 = [];
    const overflow = [];
    const walk = (el) => {
      if (!(el instanceof Element) || el.hidden || el.closest('[hidden]')) return;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
      if (!el.getClientRects().length) return;
      const fs = parseFloat(cs.fontSize);
      const text = (el.innerText || el.textContent || '').trim();
      if (Number.isFinite(fs) && fs > 0 && fs < 11.95 && text) {
        tiny.push({ tag: el.tagName, cls: String(el.className).slice(0, 48), fs, text: text.slice(0, 40) });
      }
      if (el.matches('button, a, [role=switch], input, td[data-day-sum]')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && (r.width < 43.5 || r.height < 43.5)) {
          under44.push({
            tag: el.tagName, cls: String(el.className).slice(0, 48),
            w: r.width, h: r.height, text: text.slice(0, 40),
          });
        }
      }
      if (el.scrollWidth > el.clientWidth + 1) {
        overflow.push({
          tag: el.tagName, cls: String(el.className).slice(0, 48),
          sw: el.scrollWidth, cw: el.clientWidth, text: text.slice(0, 40),
        });
      }
      for (const c of el.children) walk(c);
    };
    if (sheet) walk(sheet);
    return {
      rows,
      setsLast: last ? (last.textContent || '').replace(/\s+/g, ' ').trim() : null,
      headBtns,
      scrollWidth: sheet?.scrollWidth ?? 0,
      clientWidth: sheet?.clientWidth ?? 0,
      tiny,
      under44,
      overflow,
    };
  });
}

async function collectPickerMetrics(page) {
  return page.evaluate(() => {
    const body = document.getElementById('muscle-picker-body');
    const order = [...(body?.querySelectorAll('.xp-row-main[data-xp-detail]') || [])]
      .map((b) => b.getAttribute('data-xp-detail'));
    const heights = [...(body?.querySelectorAll('.xp-row') || [])].map((r) => r.getBoundingClientRect().height);
    const tiny = [];
    const under44 = [];
    const walk = (el) => {
      if (!(el instanceof Element) || el.hidden || el.closest('[hidden]')) return;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
      if (!el.getClientRects().length) return;
      const fs = parseFloat(cs.fontSize);
      const text = (el.innerText || el.textContent || '').trim();
      if (Number.isFinite(fs) && fs > 0 && fs < 11.95 && text) {
        tiny.push({ tag: el.tagName, cls: String(el.className).slice(0, 48), fs, text: text.slice(0, 40) });
      }
      if (el.matches('button, a, [role=switch], input')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && (r.width < 43.5 || r.height < 43.5)) {
          under44.push({
            tag: el.tagName, cls: String(el.className).slice(0, 48),
            w: r.width, h: r.height, text: text.slice(0, 40),
          });
        }
      }
      for (const c of el.children) walk(c);
    };
    if (body) walk(body);
    return { order, heights, tiny, under44 };
  });
}

async function collectCardRect(page) {
  return page.evaluate(() => {
    const card = document.getElementById('muscle-suggest');
    const r = card?.getBoundingClientRect();
    return r ? { top: r.top, height: r.height, width: r.width, bottom: r.bottom } : null;
  });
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

async function openPickerChest(page) {
  await page.locator('#muscle-add-exercise').tap();
  await page.waitForSelector('#muscle-picker-overlay:not([hidden])', { timeout: 8000 });
  await page.waitForTimeout(100);
  await page.evaluate(() => {
    document.querySelector('[data-xp-group="bg-chest"]')?.click();
  });
  await page.waitForTimeout(150);
}

async function closePicker(page) {
  await page.click('#muscle-picker-overlay [data-close-overlay="muscle-picker-overlay"].muscle-tool-btn');
  await page.waitForFunction(() => document.getElementById('muscle-picker-overlay')?.hidden === true, { timeout: 5000 });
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

async function runLsDiffBaseline(page) {
  const snap = async () => page.evaluate(() => {
    const skip = ['pnote_active_build'];
    return Object.keys(localStorage).filter((k) => !skip.includes(k)).sort()
      .map((k) => [k, localStorage.getItem(k)]);
  });
  const S0 = await snap();
  // paint / resize
  await page.setViewportSize({ width: 430, height: 932 });
  await page.waitForTimeout(80);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(80);
  // open/close sets
  await expandGroup(page, 'bg-back');
  await openSetsDot(page, 'r-lats', '2026-11-27');
  await closeSets(page);
  // picker browse
  await openPickerChest(page);
  await closePicker(page);
  const S1 = await snap();
  const keys0 = new Map(S0);
  const keys1 = new Map(S1);
  const changed = [...new Set([...keys0.keys(), ...keys1.keys()])]
    .filter((k) => keys0.get(k) !== keys1.get(k));
  return changed;
}

async function main() {
  console.log('build:', BUILD, 'shots →', SHOTS, 'MIXED_LEAF=', MIXED_LEAF, 'CALVES_MAIN=', CALVES_MAIN);
  const { server, base } = await startServer();
  const browser = await chromium.launch({ headless: true });
  const metricsOut = {
    allowlist: JSON.stringify(ALLOW_X_SCROLL),
    treeExports: null,
    states: {},
    setsSheets: {},
    picker: {},
    photoSetsHtml: null,
    lsDiffBaseline: [],
  };

  {
    const tree = await import(pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + `?v=${BUILD}`);
    metricsOut.treeExports = Object.keys(tree).length;
  }

  try {
    // ── 390 light: top + sets sheets + guide + photo + end ──
    {
      const { context, page } = await boot379(browser, exampleLocalData379({ variant: 'progress' }), {
        width: 390, height: 844, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      await shot(page, `${P}-before-top.png`);
      metricsOut.states.top = { card: await collectCardRect(page) };

      // sets: r-lats 11-27
      await expandGroup(page, 'bg-back');
      await openSetsDot(page, 'r-lats', '2026-11-27');
      await shot(page, `${P}-before-sets.png`);
      metricsOut.setsSheets['sets-390'] = await collectSetsSheetMetrics(page);
      await closeSets(page);

      // sets-empty: 11-02
      await openSetsDot(page, 'r-lats', '2026-11-02');
      await shot(page, `${P}-before-sets-empty.png`);
      metricsOut.setsSheets['sets-empty-390'] = await collectSetsSheetMetrics(page);
      await closeSets(page);

      // sets-mixed
      await expandGroup(page, 'bg-quads');
      await openSetsDot(page, MIXED_LEAF, '2026-11-28');
      await shot(page, `${P}-before-sets-mixed.png`);
      metricsOut.setsSheets['sets-mixed-390'] = await collectSetsSheetMetrics(page);
      await closeSets(page);

      // guide
      await openPickerChest(page);
      await shot(page, `${P}-before-guide.png`);
      metricsOut.picker['bg-chest-390'] = await collectPickerMetrics(page);
      // back then calves via pick chip path later; also record calves list
      await page.click('#muscle-picker-back');
      await page.waitForTimeout(80);
      await page.evaluate(() => {
        document.querySelector('[data-xp-group="bg-calves"]')?.click();
      });
      await page.waitForTimeout(120);
      metricsOut.picker['bg-calves-390'] = await collectPickerMetrics(page);
      await closePicker(page);

      // LS diff baseline on this page (progress seed)
      metricsOut.lsDiffBaseline = await runLsDiffBaseline(page);

      await context.close();
    }

    // photo at 2/2 on default seed
    {
      const { context, page } = await boot379(browser, exampleLocalData379({ variant: 'default' }), {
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

      // end + fab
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

    // noready
    {
      const { context, page } = await boot379(browser, exampleLocalData379({ variant: 'noready' }), {
        width: 390, height: 844, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      await shot(page, `${P}-before-noready.png`);
      metricsOut.states.noready = { card: await collectCardRect(page) };
      await context.close();
    }

    // dark top + sets + guide
    {
      const { context, page } = await boot379(browser, exampleLocalData379({ variant: 'progress' }), {
        width: 390, height: 844, colorScheme: 'dark',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await applyDarkBody(page);
      await openMuscle(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      await shot(page, `${P}-before-top-dark.png`);
      metricsOut.states['top-dark'] = { card: await collectCardRect(page) };

      await expandGroup(page, 'bg-back');
      await openSetsDot(page, 'r-lats', '2026-11-27');
      await shot(page, `${P}-before-sets-dark.png`);
      await closeSets(page);

      await openPickerChest(page);
      await shot(page, `${P}-before-guide-dark.png`);
      await closePicker(page);
      await context.close();
    }

    // 430 light
    {
      const { context, page } = await boot379(browser, exampleLocalData379({ variant: 'progress' }), {
        width: 430, height: 932, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      await shot(page, `${P}-before-top-430.png`);
      metricsOut.states['top-430'] = { card: await collectCardRect(page) };

      await expandGroup(page, 'bg-back');
      await openSetsDot(page, 'r-lats', '2026-11-27');
      await shot(page, `${P}-before-sets-430.png`);
      metricsOut.setsSheets['sets-430'] = await collectSetsSheetMetrics(page);
      await closeSets(page);

      await openSetsDot(page, 'r-lats', '2026-11-02');
      metricsOut.setsSheets['sets-empty-430'] = await collectSetsSheetMetrics(page);
      await closeSets(page);

      await expandGroup(page, 'bg-quads');
      await openSetsDot(page, MIXED_LEAF, '2026-11-28');
      metricsOut.setsSheets['sets-mixed-430'] = await collectSetsSheetMetrics(page);
      await closeSets(page);

      await openPickerChest(page);
      await shot(page, `${P}-before-guide-430.png`);
      metricsOut.picker['bg-chest-430'] = await collectPickerMetrics(page);
      await closePicker(page);
      await context.close();
    }

    fs.writeFileSync(path.join(PLAN_DIR, 'before-metrics.json'), JSON.stringify(metricsOut, null, 2));
    console.log('before-metrics written; treeExports=', metricsOut.treeExports);
    console.log('lsDiffBaseline=', metricsOut.lsDiffBaseline);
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
