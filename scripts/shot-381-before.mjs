/**
 * Before-screenshots + before-metrics for Build 381 (clean 380 UI).
 * Fake remote only. Clock via pin-page-clock (never page.clock).
 * Do not touch frontend/ until this passes.
 *
 *   node scripts/shot-381-before.mjs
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
  P,
  exampleLocalData381,
  startServer,
  boot381,
  waitReady,
  openMuscle,
  scrollTableIntoView,
  tapNameBtn,
  shot,
  applyDarkBody,
  chromium,
} from './muscle-381-fixture.mjs';

fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(PLAN_DIR, { recursive: true });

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

async function openManage(page) {
  await page.evaluate(() => document.getElementById('muscle-manage-btn')?.click());
  await page.waitForSelector('#muscle-manage-overlay:not([hidden])', { timeout: 5000 });
  await page.waitForTimeout(80);
}

async function closeManage(page) {
  await page.evaluate(() => document.getElementById('muscle-manage-close')?.click());
  await page.waitForFunction(() => document.getElementById('muscle-manage-overlay')?.hidden === true, { timeout: 5000 });
}

async function openBackGroup(page) {
  await page.evaluate(() => {
    const pick = document.querySelector('[data-muscle-pick="bg-back"]');
    if (pick?.getAttribute('aria-expanded') !== 'true') pick?.click();
  });
  await page.waitForTimeout(80);
}

async function sheetRect(page) {
  return page.evaluate(() => {
    const sh = document.querySelector('#muscle-name-overlay .mn-sheet');
    if (!sh) return null;
    const r = sh.getBoundingClientRect();
    const count = document.getElementById('muscle-name-count');
    return {
      top: r.top,
      left: r.left,
      width: r.width,
      height: r.height,
      bottom: r.bottom,
      countFs: count ? parseFloat(getComputedStyle(count).fontSize) : null,
    };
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
    const rows = [...document.querySelectorAll('#muscle-table tbody tr.mt-row')].map((tr) => ({
      id: tr.dataset.nodeId || '',
      cls: String(tr.className || ''),
      h: tr.getBoundingClientRect().height,
      name: rect(tr.querySelector('.mt-name-text')),
    }));
    return {
      sideW: table?.style.getPropertyValue('--mt-side-w') || '',
      nameW: table?.style.getPropertyValue('--mt-name-w') || '',
      rows,
    };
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

async function collectManageMetrics(page) {
  return page.evaluate(() => {
    const root = document.getElementById('muscle-manage-overlay');
    const tiny = [];
    const under44 = [];
    const walk = (el) => {
      if (!(el instanceof Element) || el.hidden || el.closest('[hidden]')) return;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
      if (!el.getClientRects().length) return;
      const fsz = parseFloat(cs.fontSize);
      const text = (el.innerText || el.textContent || '').trim();
      if (fsz > 0 && fsz < 11.95 && text) {
        tiny.push(`${el.tagName}.${String(el.className).slice(0, 40)} ${fsz} ${text.slice(0, 24)}`);
      }
      if (el.matches('button, a, [role=switch], [role=tab], input, select')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && (r.width < 43.5 || r.height < 43.5)) {
          under44.push(`${el.tagName}.${String(el.className).slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)} ${text.slice(0, 16)}`);
        }
      }
      for (const c of el.children) walk(c);
    };
    if (root) walk(root);
    const add = document.querySelector('[data-muscle-add-in="bg-back"]');
    const rename = document.querySelector('[data-muscle-rename="r-lats"]')
      || document.querySelector('.muscle-settings-row.is-child [data-muscle-rename]');
    const del = document.querySelector('.muscle-settings-row.is-child [data-muscle-del]');
    const row = add?.closest('.muscle-settings-row') || rename?.closest('.muscle-settings-row');
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { w: r.width, h: r.height, fs: parseFloat(getComputedStyle(el).fontSize) };
    };
    return {
      rowH: row ? row.getBoundingClientRect().height : null,
      add: rect(add),
      rename: rect(rename),
      del: rect(del),
      tiny,
      under44,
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
  await expandGroup(page, 'bg-chest');
  await tapNameBtn(page, 'bg-chest');
  await page.waitForTimeout(80);
  const S1 = await snap();
  const keys0 = new Map(S0);
  const keys1 = new Map(S1);
  return [...new Set([...keys0.keys(), ...keys1.keys()])]
    .filter((k) => keys0.get(k) !== keys1.get(k));
}

async function main() {
  console.log('build:', BUILD, 'shots →', SHOTS);
  if (BUILD !== '380') {
    console.error('shot-381-before expects clean 380 tree; got build', BUILD);
    process.exit(1);
  }
  const { server, base } = await startServer();
  const browser = await chromium.launch({ headless: true });
  const metricsOut = {
    allowlist: JSON.stringify(ALLOW_X_SCROLL),
    treeExports: null,
    lsDiffBaseline: [],
    photoSetsHtml: null,
    tableHtml380: {},
    rows: {},
    plainSheet: {},
    manage: null,
    nameOnlyNode: null,
    customTap: null,
    customPhoto: null,
    customMark: null,
    pickerSearch: {},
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
    for (const variant of ['default', 'custom']) {
      const local = exampleLocalData381({ variant });
      const tree = treeMod.normalizeMuscleTree(local.calorie.muscleTree);
      metricsOut.tableHtml380[variant] = treeMod.renderMuscleLogTableHtml(tree, {
        dates,
        selectedId: '',
        todayKey: DATE_KEY,
        expandAll: false,
        expandedIds: new Set(variant === 'custom' ? ['bg-back'] : []),
      });
    }
  }

  try {
    // ── name sheet (default) ──
    {
      const { context, page } = await boot381(browser, exampleLocalData381({ variant: 'default' }), {
        width: 390, height: 844, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      await openManage(page);
      await openBackGroup(page);
      await page.evaluate(() => document.querySelector('[data-muscle-add-in="bg-back"]')?.click());
      await page.waitForSelector('#muscle-name-overlay:not([hidden])', { timeout: 5000 });
      await page.waitForTimeout(120);
      await shot(page, `${P}-before-name`);
      metricsOut.plainSheet.addMuscleEmpty = await sheetRect(page);
      metricsOut.lsDiffBaseline = await runLsDiffBaseline(page);

      await page.locator('#muscle-name-input').fill('ไหล่หลัง');
      await page.waitForTimeout(80);
      await shot(page, `${P}-before-name-typed`);
      await page.evaluate(() => document.getElementById('muscle-name-cancel')?.click());
      await page.waitForFunction(() => document.getElementById('muscle-name-overlay')?.hidden === true);

      // name-only node via UI
      await page.evaluate(() => document.querySelector('[data-muscle-add-in="bg-back"]')?.click());
      await page.waitForSelector('#muscle-name-overlay:not([hidden])');
      await page.locator('#muscle-name-input').fill('คอบ่า');
      await page.locator('#muscle-name-save').click();
      await page.waitForFunction(() => document.getElementById('muscle-name-overlay')?.hidden === true);
      await page.waitForTimeout(400);
      const nameOnly = await page.evaluate(() => {
        const toast = document.getElementById('action-toast')?.textContent?.trim() || '';
        const local = JSON.parse(localStorage.getItem('pnote_local_data') || 'null');
        const node = (local?.calorie?.muscleTree?.nodes || []).find((n) => n.name === 'คอบ่า' && /^um-/.test(n.id));
        return {
          toast,
          keys: node ? Object.keys(node).sort() : null,
          id: node?.id || null,
        };
      });
      metricsOut.nameOnlyNode = nameOnly;
      await closeManage(page);
      await context.close();
    }

    {
      const { context, page } = await boot381(browser, exampleLocalData381({ variant: 'default' }), {
        width: 390, height: 844, colorScheme: 'dark',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await applyDarkBody(page);
      await openMuscle(page);
      await openManage(page);
      await openBackGroup(page);
      await page.evaluate(() => document.querySelector('[data-muscle-add-in="bg-back"]')?.click());
      await page.waitForSelector('#muscle-name-overlay:not([hidden])');
      await page.waitForTimeout(120);
      await shot(page, `${P}-before-name-dark`);
      await context.close();
    }

    {
      const { context, page } = await boot381(browser, exampleLocalData381({ variant: 'default' }), {
        width: 430, height: 932, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      await openManage(page);
      await openBackGroup(page);
      await page.evaluate(() => document.querySelector('[data-muscle-add-in="bg-back"]')?.click());
      await page.waitForSelector('#muscle-name-overlay:not([hidden])');
      await page.waitForTimeout(120);
      await shot(page, `${P}-before-name-430`);
      await context.close();
    }

    // ── manage / rename / table (custom) ──
    {
      const { context, page } = await boot381(browser, exampleLocalData381({ variant: 'custom' }), {
        width: 390, height: 844, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      await openManage(page);
      await openBackGroup(page);
      await page.waitForTimeout(80);
      await shot(page, `${P}-before-manage`);
      metricsOut.manage = await collectManageMetrics(page);

      await page.evaluate(() => document.querySelector('[data-muscle-rename="um-rear381"]')?.click());
      await page.waitForSelector('#muscle-name-overlay:not([hidden])');
      await page.waitForTimeout(120);
      await shot(page, `${P}-before-rename`);
      await page.evaluate(() => document.getElementById('muscle-name-cancel')?.click());
      await page.waitForFunction(() => document.getElementById('muscle-name-overlay')?.hidden === true);
      await closeManage(page);

      await expandGroup(page, 'bg-back');
      await scrollTableIntoView(page);
      await page.waitForTimeout(100);
      await shot(page, `${P}-before-table`);
      metricsOut.rows['custom-390'] = await collectRowMetrics(page);

      // customTap: tap um-plain381 name
      const beforeOv = await page.evaluate(() => [...document.querySelectorAll('.muscle-manage-overlay, #mphoto-overlay, #muscle-sets-overlay')]
        .filter((el) => !el.hidden).map((el) => el.id));
      await tapNameBtn(page, 'um-plain381');
      await page.waitForTimeout(150);
      const afterOv = await page.evaluate(() => [...document.querySelectorAll('.muscle-manage-overlay, #mphoto-overlay, #muscle-sets-overlay')]
        .filter((el) => !el.hidden).map((el) => el.id));
      metricsOut.customTap = { before: beforeOv, after: afterOv, opened: afterOv.filter((id) => !beforeOv.includes(id)) };

      // customPhoto: 📷 on um-rear381
      const photoOpen = await page.evaluate(() => {
        document.querySelector('.mt-photo-btn[data-photo-row="um-rear381"]')?.click();
        return true;
      });
      await page.waitForTimeout(300);
      metricsOut.customPhoto = await page.evaluate(() => {
        const open = [...document.querySelectorAll('.muscle-manage-overlay, #mphoto-overlay, #muscle-sets-overlay')]
          .filter((el) => !el.hidden).map((el) => el.id);
        return { photoOpen: true, overlays: open, primary: open[0] || null };
      });
      await page.evaluate(() => {
        document.querySelector('#mphoto-overlay .muscle-manage-head [data-close-overlay="mphoto-overlay"]')?.click();
        document.getElementById('muscle-sets-close')?.click();
      });
      await page.waitForTimeout(100);

      // customMark: tap today's cell of um-plain381
      const markKeys = await page.evaluate((dk) => {
        const snap = () => {
          const hook = window.__PNOTE_SYNC_TEST__;
          const t = hook?.app?.getCalorie?.()?.muscleTree;
          return {
            cells: JSON.stringify(t?.cells || {}),
            selected: hook?.app?.muscleSelectedId || '',
          };
        };
        const before = snap();
        const cell = document.querySelector(`tr[data-node-id="um-plain381"] .mt-cell[data-date="${dk}"], tr[data-node-id="um-plain381"] button[data-date="${dk}"]`);
        cell?.click();
        const after = snap();
        const changed = [];
        if (before.cells !== after.cells) changed.push('cells');
        if (before.selected !== after.selected) changed.push('selected');
        return { changed, before, after };
      }, DATE_KEY);
      await page.waitForTimeout(200);
      const markKeys2 = await page.evaluate(() => {
        const hook = window.__PNOTE_SYNC_TEST__;
        const local = JSON.parse(localStorage.getItem('pnote_local_data') || 'null');
        return {
          cellKeys: Object.keys(local?.calorie?.muscleTree?.cells || {}).sort(),
          overlays: [...document.querySelectorAll('.muscle-manage-overlay')]
            .filter((el) => !el.hidden).map((el) => el.id),
        };
      });
      metricsOut.customMark = { tap: markKeys, after: markKeys2 };
      void photoOpen;
      await context.close();
    }

    for (const [scheme, shotName, w, h] of [
      ['dark', 'manage-dark', 390, 844],
      ['light', 'manage-430', 430, 932],
      ['dark', 'table-dark', 390, 844],
    ]) {
      const { context, page } = await boot381(browser, exampleLocalData381({ variant: 'custom' }), {
        width: w, height: h, colorScheme: scheme === 'dark' ? 'dark' : 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      if (scheme === 'dark') await applyDarkBody(page);
      await openMuscle(page);
      if (shotName.startsWith('manage')) {
        await openManage(page);
        await openBackGroup(page);
        await page.waitForTimeout(80);
        await shot(page, `${P}-before-${shotName}`);
      } else {
        await expandGroup(page, 'bg-back');
        await scrollTableIntoView(page);
        await page.waitForTimeout(100);
        await shot(page, `${P}-before-${shotName}`);
      }
      await context.close();
    }

    // ── default rows + plain sheets + picker + photo ──
    {
      const { context, page } = await boot381(browser, exampleLocalData381({ variant: 'default' }), {
        width: 390, height: 844, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      metricsOut.rows['default-390'] = await collectRowMetrics(page);

      // cardio sheet
      await openManage(page);
      await page.evaluate(() => document.getElementById('muscle-add-child')?.click());
      await page.waitForSelector('#muscle-name-overlay:not([hidden])', { timeout: 5000 });
      await page.waitForTimeout(120);
      await shot(page, `${P}-before-cardio`);
      metricsOut.plainSheet.cardio = await sheetRect(page);
      await page.evaluate(() => document.getElementById('muscle-name-cancel')?.click());
      await page.waitForFunction(() => document.getElementById('muscle-name-overlay')?.hidden === true);

      // rename fixed row
      await openBackGroup(page);
      await page.evaluate(() => document.querySelector('[data-muscle-rename="r-lats"]')?.click());
      await page.waitForSelector('#muscle-name-overlay:not([hidden])');
      await page.waitForTimeout(80);
      metricsOut.plainSheet.renameRow = await sheetRect(page);
      await page.evaluate(() => document.getElementById('muscle-name-cancel')?.click());
      await page.waitForFunction(() => document.getElementById('muscle-name-overlay')?.hidden === true);

      // rename fixed group
      await page.evaluate(() => document.querySelector('[data-muscle-rename="bg-back"]')?.click());
      await page.waitForSelector('#muscle-name-overlay:not([hidden])');
      await page.waitForTimeout(80);
      metricsOut.plainSheet.renameGroup = await sheetRect(page);
      await page.evaluate(() => document.getElementById('muscle-name-cancel')?.click());
      await page.waitForFunction(() => document.getElementById('muscle-name-overlay')?.hidden === true);

      // add group
      await page.evaluate(() => document.getElementById('muscle-add-group')?.click());
      await page.waitForSelector('#muscle-name-overlay:not([hidden])');
      await page.waitForTimeout(80);
      metricsOut.plainSheet.addGroup = await sheetRect(page);
      await page.evaluate(() => document.getElementById('muscle-name-cancel')?.click());
      await page.waitForFunction(() => document.getElementById('muscle-name-overlay')?.hidden === true);
      await closeManage(page);

      // picker search parity
      await page.locator('#muscle-add-exercise').tap();
      await page.waitForSelector('#muscle-picker-overlay:not([hidden])', { timeout: 8000 });
      const queries = ['ไหล่หลัง', 'สควอช', 'สควอท', 'bench', 'เฟซ', 'อก', 'ดัมเบลล์', 'rear delt', 'ก้น', 'zzzz', 'Pull-up', 'ค'];
      for (const q of queries) {
        await page.fill('#muscle-picker-search', q);
        await page.waitForTimeout(250);
        metricsOut.pickerSearch[q] = await page.evaluate(() => [...document.querySelectorAll('#muscle-picker-body [data-xp-detail]')]
          .map((el) => el.getAttribute('data-xp-detail')));
      }
      await page.evaluate(() => document.querySelector('[data-close-overlay="muscle-picker-overlay"]')?.click());
      await page.waitForFunction(() => document.getElementById('muscle-picker-overlay')?.hidden === true);

      // photo 2/2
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
      await shot(page, `${P}-before-photo`);
      metricsOut.photoSetsHtml = await normalizePhotoSetsHtml(page);
      await context.close();
    }

    {
      const { context, page } = await boot381(browser, exampleLocalData381({ variant: 'default' }), {
        width: 430, height: 932, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      metricsOut.rows['default-430'] = await collectRowMetrics(page);

      await openManage(page);
      await page.evaluate(() => document.getElementById('muscle-add-child')?.click());
      await page.waitForSelector('#muscle-name-overlay:not([hidden])');
      await page.waitForTimeout(80);
      metricsOut.plainSheet.cardio430 = await sheetRect(page);
      await page.evaluate(() => document.getElementById('muscle-name-cancel')?.click());
      await openBackGroup(page);
      await page.evaluate(() => document.querySelector('[data-muscle-rename="r-lats"]')?.click());
      await page.waitForSelector('#muscle-name-overlay:not([hidden])');
      metricsOut.plainSheet.renameRow430 = await sheetRect(page);
      await page.evaluate(() => document.getElementById('muscle-name-cancel')?.click());
      await page.evaluate(() => document.querySelector('[data-muscle-rename="bg-back"]')?.click());
      await page.waitForSelector('#muscle-name-overlay:not([hidden])');
      metricsOut.plainSheet.renameGroup430 = await sheetRect(page);
      await page.evaluate(() => document.getElementById('muscle-name-cancel')?.click());
      await page.evaluate(() => document.getElementById('muscle-add-group')?.click());
      await page.waitForSelector('#muscle-name-overlay:not([hidden])');
      metricsOut.plainSheet.addGroup430 = await sheetRect(page);
      await context.close();
    }

    const json = JSON.stringify(metricsOut, null, 2);
    fs.writeFileSync(BEFORE_METRICS, json);
    if (path.resolve(PLAN_DIR) !== path.dirname(BEFORE_METRICS)) {
      fs.writeFileSync(path.join(PLAN_DIR, 'before-metrics.json'), json);
    }
    console.log('before-metrics written; treeExports=', metricsOut.treeExports);
    console.log('nameOnlyNode=', metricsOut.nameOnlyNode);
    console.log('plainSheet.cardio.h=', metricsOut.plainSheet.cardio?.height);
    console.log('pickerSearch keys=', Object.keys(metricsOut.pickerSearch).length);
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
