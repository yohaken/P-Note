/**
 * Shared seed + helpers for Build 377 Phase 2/3 before/after scripts.
 * Re-exports 376 harness; own SHOTS dir; boot377 adds jsdelivr thumb route.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  ROOT,
  FRONTEND,
  BUILD,
  PINNED_ISO,
  DATE_KEY,
  YDAY,
  ALLOW_X_SCROLL,
  FAKE_PNG_DATA_URL,
  FOLDABLE_GROUP_IDS,
  PHOTO_INDEX,
  exampleLocalData,
  startServer,
  installSyncHook,
  waitReady,
  hideToasts,
  openMuscle,
  scrollTableIntoView,
  tapNameBtn,
  boot,
  applyDarkBody,
  composePair,
  auditOverflowAndType,
  collectBeforeMetrics,
  chromium,
  webkit,
  devices,
} from './muscle-376-fixture.mjs';

export {
  ROOT,
  FRONTEND,
  BUILD,
  PINNED_ISO,
  DATE_KEY,
  YDAY,
  ALLOW_X_SCROLL,
  FAKE_PNG_DATA_URL,
  FOLDABLE_GROUP_IDS,
  PHOTO_INDEX,
  exampleLocalData,
  startServer,
  installSyncHook,
  waitReady,
  hideToasts,
  openMuscle,
  scrollTableIntoView,
  tapNameBtn,
  applyDarkBody,
  composePair,
  auditOverflowAndType,
  collectBeforeMetrics,
  chromium,
  webkit,
  devices,
};

export const SHOTS = process.env.PNOTE_SHOTS_DIR
  ? path.resolve(ROOT, process.env.PNOTE_SHOTS_DIR)
  : path.join(ROOT, '.tmp-artifacts/b377-plan/shots');
fs.mkdirSync(SHOTS, { recursive: true });

function daysAgo(n) {
  const [y, m, d] = DATE_KEY.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - n));
  return dt.toISOString().slice(0, 10);
}

/** 376 seed + moveLog (quads history) and optional plan strip. */
export function exampleLocalData377({ plan = false } = {}) {
  const base = exampleLocalData();
  const at = Date.parse(`${DATE_KEY}T04:00:00.000Z`);
  const tree = base.calorie.muscleTree;
  tree.moveLog = {
    [daysAgo(5)]: { names: ['เครื่องเลกเพรส'], at },
  };
  if (plan) {
    tree.movePlan = {
      [DATE_KEY]: { ids: ['bench-press'], at },
    };
  }
  return base;
}

export async function expectedSuggest() {
  const { suggestToday } = await import(
    pathToFileURL(path.join(FRONTEND, 'js/muscle-suggest.js')).href + `?v=${BUILD}`
  );
  return suggestToday(exampleLocalData377().calorie.muscleTree, DATE_KEY);
}

export async function shot(page, name) {
  await hideToasts(page);
  const dest = path.join(SHOTS, name);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('shot:', dest);
  return dest;
}

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** boot() + route cdn.jsdelivr.net exercise thumbs to inline PNG. */
export async function boot377(browserEngine, localData, opts = {}) {
  const result = await boot(browserEngine, localData, opts);
  const { page, context } = result;
  // Seed retired collapse pref so tests prove it is cleared.
  await context.addInitScript(() => {
    try { localStorage.setItem('pnote_muscle_body_collapsed', '1'); } catch { /* */ }
  });
  await page.route(/cdn\.jsdelivr\.net/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: TINY_PNG,
    });
  });
  return result;
}

/** Richer before-metrics for 377 baseline. */
export async function collectBeforeMetrics377(page) {
  return page.evaluate(() => {
    const sheet = document.getElementById('calorie-muscle-sheet');
    const topnav = document.getElementById('calorie-topnav');
    const order = [
      '#muscle-suggest',
      '#muscle-plan-today',
      '.muscle-toolbar',
      '#muscle-body-card',
      '#muscle-scroll',
      '#muscle-map-tile',
      '.muscle-legend-card',
      '.muscle-range-row',
      '#muscle-range',
    ].map((sel) => {
      const el = document.querySelector(sel);
      if (!el || el.hidden) return { sel, top: null, hidden: true };
      const r = el.getBoundingClientRect();
      return { sel, top: r.top, height: r.height, hidden: false };
    });
    const dateThs = [...document.querySelectorAll('thead th.mt-col-date')].map((th) => th.getBoundingClientRect().width);
    const nameTh = document.querySelector('#muscle-table th.mt-row-name, #muscle-table thead th.mt-corner');
    const nameBlock = document.querySelector('#muscle-table tbody tr.mt-row th.mt-row-name');
    const host = document.getElementById('muscle-scroll');
    const nameW = nameBlock ? nameBlock.getBoundingClientRect().width : 0;
    const hostR = host?.getBoundingClientRect();
    const nameRight = nameBlock ? nameBlock.getBoundingClientRect().right : 0;
    const fullCols = dateThs.filter((w) => {
      // approximate: count th that fully fit between nameRight and host right
      return true;
    }).length;
    let visibleFullCols = 0;
    if (hostR && nameRight) {
      [...document.querySelectorAll('thead th.mt-col-date')].forEach((th) => {
        const r = th.getBoundingClientRect();
        if (r.left >= nameRight - 0.5 && r.right <= hostR.right + 0.5) visibleFullCols += 1;
      });
    }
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
      if (el.matches('button, a, [role=switch], input')) {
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
    if (sheet) walk(sheet);
    if (topnav) walk(topnav);
    return {
      order,
      dateColWidths: dateThs.slice(0, 8),
      nameBlockWidth: nameW,
      visibleFullCols,
      tiny: tiny.slice(0, 40),
      smallTargets: smallTargets.slice(0, 40),
      docScrollW: document.documentElement.scrollWidth,
      vw: window.innerWidth,
    };
  });
}
