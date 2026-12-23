/**
 * Build 380 Phase 5 — 7-day volume per group vs optional targets.
 * Plan: .tmp-artifacts/b380-plan/plan.md §6.5 B–M, §6.7 shots.
 * Fake remote only (skipAuth). Clock via pin-page-clock (never page.clock).
 *
 *   node scripts/test-muscle-380.mjs
 *
 * Iteration knobs (full run uses neither):
 *   PNOTE_380_ONLY=390x844-light   run only the listed Chromium suites (comma list)
 *   PNOTE_380_SKIP_WEBKIT=1        skip WebKit M (webkit-note records the skip)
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
  PINNED_ISO,
  DATE_KEY,
  ALLOW_X_SCROLL,
  FOLDABLE_GROUP_IDS,
  exampleLocalData380,
  expectedVolume,
  expectedSuggest,
  startServer,
  boot380,
  waitReady,
  openMuscle,
  scrollTableIntoView,
  tapNameBtn,
  shot,
  applyDarkBody,
  auditOverflowAndType,
  composePair,
  chromium,
  webkit,
  devices,
} from './muscle-380-fixture.mjs';
import { repinPageDate } from './pin-page-clock.mjs';

const P = '55x-muscle-p5';
const AUDIT_ROOTS = ['#board-topbar', '#calorie-muscle-sheet', '#calorie-topnav'];
const LS_VOLATILE = ['pnote_active_build'];
const LOG_PANE_DAY_PATH = 'pnote_local_data.calorie.days';
const WORDING = /ต้อง|ห้าม|ควร|ลอง|ขาด|ไม่ถึง|เตือน|น้อยไป/;
const ROLL6_ISO = '2026-12-06T04:00:00.000Z';
const ROLL6_KEY = '2026-12-06';
const ROLL7_ISO = '2026-12-07T04:00:00.000Z';
const ROLL7_KEY = '2026-12-07';
const ONLY = (process.env.PNOTE_380_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const SKIP_WEBKIT = process.env.PNOTE_380_SKIP_WEBKIT === '1';

let failed = 0;
let passed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    passed += 1;
    console.log('ok:', msg);
  }
}

async function guarded(name, fn) {
  try {
    await fn();
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name} threw`, err?.stack || err);
  }
}

const external = {
  firebasestorage: 0, storageGoogleapis: 0, firestoreGoogleapis: 0, musclePhotos: 0, filesApi: 0, other: 0,
  uploadThrows: 0, deleteThrows: 0, pages: 0,
};

let beforeMetrics = null;
try {
  beforeMetrics = JSON.parse(fs.readFileSync(BEFORE_METRICS, 'utf8'));
} catch (err) {
  console.error('before-metrics.json unreadable:', err?.message || err);
}

const lsExclude = new Set([
  ...LS_VOLATILE,
  ...(beforeMetrics?.lsDiffBaseline || []),
]);

const treeMod = await import(pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + `?v=${BUILD}`);
const volMod = await import(pathToFileURL(path.join(FRONTEND, 'js/muscle-volume.js')).href + `?v=${BUILD}`);
const suggestMod = await import(pathToFileURL(path.join(FRONTEND, 'js/muscle-suggest.js')).href + `?v=${BUILD}`);

function stableStr(v) {
  return JSON.stringify(v, (_k, x) => (
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.keys(x).sort().map((kk) => [kk, x[kk]]))
      : x
  ));
}

function omit(o, key) {
  const c = { ...(o || {}) };
  delete c[key];
  return c;
}

function expectedFromTree(tree, todayKey = DATE_KEY, mode = '7d') {
  return volMod.groupVolumes(treeMod.normalizeMuscleTree(tree), todayKey, { mode });
}

function suffixFor(vw, dark) {
  if (vw >= 430 && dark) return '-430-dark';
  if (vw >= 430) return '-430';
  if (dark) return '-dark';
  return '';
}

/* ───────────────────────── app lifecycle ───────────────────────── */

async function gotoApp(page, base, scheme) {
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await waitReady(page);
  if (scheme === 'dark') await applyDarkBody(page);
}

/** Registered after the sync hook: restores local + remote saved by carryAcrossReload(). */
function carryInit() {
  try {
    const local = sessionStorage.getItem('__p380_local');
    if (!local) return;
    localStorage.setItem('pnote_local_data', local);
    const remote = sessionStorage.getItem('__p380_remote');
    if (remote) window.__PNOTE_SYNC_TEST__?.setRemote(JSON.parse(remote));
  } catch { /* */ }
}

async function newApp(engine, base, localData, { width = 390, height = 844, scheme = 'light', device } = {}) {
  const booted = await boot380(engine, localData, { width, height, colorScheme: scheme, device });
  try {
    await booted.context.addInitScript(carryInit);
    await gotoApp(booted.page, base, scheme);
    await openMuscle(booted.page);
  } catch (err) {
    await closeApp(booted);
    throw err;
  }
  return booted;
}

async function closeApp({ context, page }) {
  try {
    const b = page.__pnoteBlockedExternal?.() || {};
    Object.keys(b).forEach((k) => { external[k] = (external[k] || 0) + (b[k] || 0); });
    const fsStats = await page.evaluate(() => window.__PNOTE_SYNC_TEST__?.filesStats || {}).catch(() => ({}));
    external.uploadThrows += fsStats.uploadThrows || 0;
    external.deleteThrows += fsStats.deleteThrows || 0;
    external.pages += 1;
  } finally {
    await context.close();
  }
}

/** The sync hook re-seeds local + remote on every navigation; carry the saved state through one reload. */
async function reloadKeepingData(page, scheme) {
  await page.evaluate(() => {
    sessionStorage.setItem('__p380_local', localStorage.getItem('pnote_local_data') || '');
    sessionStorage.setItem('__p380_remote', JSON.stringify(window.__PNOTE_SYNC_TEST__.getRemote()));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitReady(page);
  if (scheme === 'dark') await applyDarkBody(page);
  await openMuscle(page);
  await page.evaluate(() => {
    sessionStorage.removeItem('__p380_local');
    sessionStorage.removeItem('__p380_remote');
  });
}

/* ───────────────────────── generic helpers (from 379) ───────────────────────── */

async function scrollTop0(page) {
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    const host = document.getElementById('muscle-scroll');
    if (host) { host.scrollTop = 0; host.scrollLeft = 0; }
  });
  await page.waitForTimeout(80);
}

async function scrollPageEnd(page) {
  await page.evaluate(() => {
    const el = document.getElementById('muscle-scroll');
    if (el) el.scrollTop = el.scrollHeight;
    const scroller = document.scrollingElement || document.documentElement;
    scroller.scrollTop = scroller.scrollHeight;
  });
  await page.waitForTimeout(100);
}

async function collapseAll(page) {
  await page.evaluate(() => {
    const btn = document.getElementById('muscle-expand-all');
    if (btn?.getAttribute('aria-expanded') === 'true') btn.click();
  });
  await page.waitForTimeout(120);
}

async function expandAll(page) {
  await collapseAll(page);
  await page.evaluate(() => document.getElementById('muscle-expand-all')?.click());
  await page.waitForTimeout(180);
}

async function waitHidden(page, id, timeout = 5000) {
  await page.waitForFunction((i) => document.getElementById(i)?.hidden === true, id, { timeout });
}

async function waitShown(page, id, timeout = 5000) {
  await page.waitForSelector(`#${id}:not([hidden])`, { timeout });
}

async function expandGroup(page, groupId) {
  await scrollTableIntoView(page);
  const expanded = await page.evaluate((id) => (
    document.querySelector(`.mt-name-btn[data-node-id="${CSS.escape(id)}"]`)?.getAttribute('aria-expanded') === 'true'
  ), groupId);
  if (!expanded) {
    await tapNameBtn(page, groupId);
    await page.waitForTimeout(150);
  }
}

async function collapseGroup(page, groupId) {
  const expanded = await page.evaluate((id) => (
    document.querySelector(`.mt-name-btn[data-node-id="${CSS.escape(id)}"]`)?.getAttribute('aria-expanded') === 'true'
  ), groupId);
  if (expanded) {
    await tapNameBtn(page, groupId);
    await page.waitForTimeout(150);
  }
}

async function openSetsDot(page, rowId, date) {
  await page.evaluate(({ rowId: r, date: d }) => {
    document.querySelector(`.mt-photo-dot[data-photo-row="${r}"][data-photo-date="${d}"]`)?.click();
  }, { rowId, date });
  await waitShown(page, 'muscle-sets-overlay');
  await page.waitForTimeout(120);
}

async function closeSetsBtn(page) {
  await page.evaluate(() => document.getElementById('muscle-sets-close')?.click());
  await waitHidden(page, 'muscle-sets-overlay');
}

async function settle(page) {
  await page.waitForFunction(
    () => (window.__PNOTE_SYNC_TEST__?.app?.pendingCount?.() ?? 0) === 0,
    null,
    { timeout: 8000 },
  ).catch(() => null);
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.deliverNow());
  await page.waitForTimeout(500);
}

const STATE_KEYS = ['cells', 'sets', 'moveLog', 'movePlan', 'cellNotes', 'targets', 'suggest'];

async function snapState(page) {
  return page.evaluate(() => {
    const stable = (v) => JSON.stringify(v, (_k, x) => (
      x && typeof x === 'object' && !Array.isArray(x)
        ? Object.fromEntries(Object.keys(x).sort().map((kk) => [kk, x[kk]]))
        : x
    ));
    const sub = (t) => {
      const x = t || {};
      return {
        cells: stable(x.cells || {}),
        sets: stable(x.sets || {}),
        moveLog: stable(x.moveLog || {}),
        movePlan: stable(x.movePlan || {}),
        cellNotes: stable(x.cellNotes || {}),
        targets: stable(x.targets || {}),
        suggest: stable(x.suggest || null),
      };
    };
    let local = null;
    try { local = JSON.parse(localStorage.getItem('pnote_local_data') || 'null'); } catch { /* */ }
    const hook = window.__PNOTE_SYNC_TEST__;
    const memTree = hook.app.getCalorie()?.muscleTree;
    const remote = hook.getRemote();
    const remoteTree = remote?.calorie?.muscleTree;
    const has = (t) => !!t && Object.prototype.hasOwnProperty.call(t, 'targets');
    return {
      local: sub(local?.calorie?.muscleTree),
      mem: sub(memTree),
      remoteTree: sub(remoteTree),
      pending: localStorage.getItem('pnote_pending_writes') || '',
      remote: stable(remote),
      tLocal: local?.calorie?.muscleTree?.targets ?? null,
      tMem: memTree?.targets ?? null,
      tRemote: remoteTree?.targets ?? null,
      hasTargets: { local: has(local?.calorie?.muscleTree), mem: has(memTree), remote: has(remoteTree) },
    };
  });
}

function diffState(a, b, { keys = STATE_KEYS, pending = true, remote = true } = {}) {
  const out = [];
  keys.forEach((k) => {
    if (a.local[k] !== b.local[k]) out.push(`local.${k}`);
    if (a.mem[k] !== b.mem[k]) out.push(`mem.${k}`);
  });
  if (pending && a.pending !== b.pending) out.push('pending_writes');
  if (remote && a.remote !== b.remote) out.push('remote');
  return out;
}

async function snapLS(page) {
  return page.evaluate((skip) => Object.keys(localStorage)
    .filter((k) => !skip.includes(k))
    .sort()
    .map((k) => [k, localStorage.getItem(k)]), [...lsExclude]);
}

function withoutCalorieDays(raw) {
  try {
    const x = JSON.parse(raw);
    if (x?.calorie) delete x.calorie.days;
    return JSON.stringify(x);
  } catch {
    return raw;
  }
}

function diffLS(a, b, { ignoreLogDays = false } = {}) {
  const view = (entries) => new Map(entries.map(([k, v]) => [
    k, ignoreLogDays && k === 'pnote_local_data' ? withoutCalorieDays(v) : v,
  ]));
  const ma = view(a);
  const mb = view(b);
  const keys = new Set([...ma.keys(), ...mb.keys()]);
  return [...keys].filter((k) => ma.get(k) !== mb.get(k)).sort();
}

function makeSame(page, L, S0, LS0) {
  return async (step, { ignoreLogDays = false } = {}) => {
    const d = diffState(S0, await snapState(page));
    assert(d.length === 0, `${L}: state = S0 after ${step} (diff ${d.join(',')})`);
    const dl = diffLS(LS0, await snapLS(page), { ignoreLogDays });
    const note = ignoreLogDays ? ` (ignoring ${LOG_PANE_DAY_PATH})` : '';
    assert(dl.length === 0, `${L}: localStorage = LS0 after ${step}${note} (changed ${dl.join(',')})`);
  };
}

/** Snapshot → fn → assert S and LS unchanged. */
async function noWrite(page, L, step, fn) {
  const S = await snapState(page);
  const LS = await snapLS(page);
  await fn();
  await page.waitForTimeout(200);
  const d = diffState(S, await snapState(page));
  assert(d.length === 0, `${L}: no write after ${step} (diff ${d.join(',')})`);
  const dl = diffLS(LS, await snapLS(page));
  assert(dl.length === 0, `${L}: localStorage unchanged after ${step} (changed ${dl.join(',')})`);
}

async function confirmVisible(page) {
  return page.evaluate(() => {
    const el = document.getElementById('note-confirm-overlay');
    if (!el || el.hidden) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  });
}

async function collectSheetAudit(page, rootSel) {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel);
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
      if (el.matches('button, a, [role=switch], [role=tab], input')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && (r.width < 43.5 || r.height < 43.5)) {
          under44.push({ tag: el.tagName, cls: String(el.className).slice(0, 48), w: r.width, h: r.height, text: text.slice(0, 40) });
        }
      }
      if (el.scrollWidth > el.clientWidth + 1) {
        overflow.push({ tag: el.tagName, cls: String(el.className).slice(0, 48), sw: el.scrollWidth, cw: el.clientWidth, text: text.slice(0, 40) });
      }
      for (const c of el.children) walk(c);
    };
    if (root) walk(root);
    return { tiny, under44, overflow };
  }, rootSel);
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

async function openSuggestSheet(page) {
  await scrollTop0(page);
  await page.locator('#muscle-suggest [data-suggest-why]').tap();
  await waitShown(page, 'muscle-suggest-overlay');
  await page.waitForTimeout(100);
}

async function closeSuggestSheet(page) {
  await page.click('#muscle-suggest-overlay [data-close-overlay="muscle-suggest-overlay"].muscle-tool-btn');
  await waitHidden(page, 'muscle-suggest-overlay');
}

async function installPendingSpy(page) {
  await page.evaluate(() => {
    if (window.__p380Spy) return;
    window.__p380Spy = { pending: [] };
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItemSpy(k, v) {
      if (this === window.localStorage && k === 'pnote_pending_writes') {
        try { window.__p380Spy.pending.push(JSON.parse(v)); } catch { /* */ }
      }
      return orig.call(this, k, v);
    };
  });
}

async function pendingSpyReset(page) {
  return page.evaluate(() => {
    window.__p380Spy.pending = [];
    try {
      const cur = JSON.parse(localStorage.getItem('pnote_pending_writes') || '[]');
      return Array.isArray(cur) ? cur.map((o) => o?.id).filter(Boolean) : [];
    } catch { return []; }
  });
}

async function pendingSpyNewOps(page, baselineIds) {
  const lists = await page.evaluate(() => window.__p380Spy.pending.slice());
  const seen = new Map();
  lists.forEach((list) => (Array.isArray(list) ? list : []).forEach((op) => {
    if (op?.id && !baselineIds.includes(op.id)) seen.set(op.id, op);
  }));
  return [...seen.values()];
}

/* ───────────────────────── B. build ───────────────────────── */

async function checkBuild(page, label) {
  const buildMeta = await page.evaluate(() => document.querySelector('meta[name="pnote-build"]')?.content);
  assert(buildMeta === BUILD, `${label}: build meta ${BUILD} (got ${buildMeta})`);
  const iconOk = await page.evaluate(async (b) => {
    const res = await fetch(`/js/app-icons.js?v=${b}`);
    return /ICON_ASSET_V = '\d+'/.test(await res.text());
  }, BUILD);
  assert(iconOk, `${label}: ICON_ASSET_V is set`);
  const res = await page.evaluate(() => performance.getEntriesByType('resource')
    .map((e) => e.name)
    .filter((u) => {
      try {
        const x = new URL(u);
        return x.origin === location.origin && /^\/(js|css)\//.test(x.pathname);
      } catch { return false; }
    })
    .map((u) => { const x = new URL(u); return { p: x.pathname, v: x.searchParams.get('v') }; }));
  const stale = res.filter((r) => r.v !== BUILD);
  assert(res.length > 5, `${label}: /js + /css resources loaded (${res.length})`);
  assert(stale.length === 0, `${label}: every /js /css URL carries ?v=${BUILD} (stale ${JSON.stringify(stale.slice(0, 5))})`);
  assert(res.some((r) => r.p === '/js/muscle-volume.js' && r.v === BUILD), `${label}: muscle-volume.js?v=${BUILD} loaded`);
}

/* ───────────────────────── readers ───────────────────────── */

async function readRows(page) {
  return page.evaluate(() => {
    const table = document.querySelector('#muscle-table');
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    };
    const corner = table?.querySelector('thead th.mt-corner');
    const cornerSpan = corner?.querySelector(':scope > span');
    const spanCs = cornerSpan ? getComputedStyle(cornerSpan) : null;
    const rows = [...document.querySelectorAll('#muscle-table tbody tr.mt-row')].map((tr) => {
      const btn = tr.querySelector('.mt-name-btn');
      const side = tr.querySelector('.mt-row-side');
      const vol = tr.querySelector('.mt-vol');
      const t = vol?.querySelector('.mt-vol-t');
      const ring = vol?.querySelector('.mt-ring');
      const br = btn?.getBoundingClientRect();
      const vr = vol?.getBoundingClientRect();
      const nameEl = tr.querySelector('.mt-name-text');
      const words = [...tr.querySelectorAll('.mt-name-text .mt-w')];
      return {
        id: tr.dataset.nodeId || '',
        cls: String(tr.className || ''),
        h: tr.getBoundingClientRect().height,
        btn: rect(btn),
        name: rect(nameEl),
        wordsSingle: words.every((w) => w.getClientRects().length === 1),
        side: rect(side),
        aria: btn?.getAttribute('aria-label') || '',
        expanded: btn?.getAttribute('aria-expanded'),
        hasVolCls: side?.classList.contains('has-vol') || false,
        volCount: tr.querySelectorAll('.mt-vol').length,
        vol: vol ? {
          text: (t?.textContent || '').replace(/\s+/g, ' ').trim(),
          ring: ring ? ring.style.getPropertyValue('--p').trim() : null,
          met: vol.classList.contains('is-met'),
          group: vol.getAttribute('data-vol-group'),
          ariaHidden: vol.getAttribute('aria-hidden'),
          lastChild: side?.lastElementChild === vol,
          prevIsPill: !!vol.previousElementSibling?.classList?.contains('mt-rest-pill'),
          insideBtn: vol.closest('.mt-name-btn') === btn && !!btn,
          topGap: br && vr ? vr.top - br.top : -1,
          bottomGap: br && vr ? br.bottom - vr.bottom : -1,
          inBtnX: !!(br && vr && vr.left >= br.left - 0.5 && vr.right <= br.right + 0.5),
          sw: vol.scrollWidth,
          cw: vol.clientWidth,
          tH: t ? t.getBoundingClientRect().height : 0,
          fs: [vol, t, vol.querySelector('b')].filter(Boolean).map((e) => parseFloat(getComputedStyle(e).fontSize)),
        } : null,
      };
    });
    const lh = spanCs ? (parseFloat(spanCs.lineHeight) || parseFloat(spanCs.fontSize) * 1.4) : 0;
    return {
      sideW: table?.style.getPropertyValue('--mt-side-w') || '',
      nameW: table?.style.getPropertyValue('--mt-name-w') || '',
      corner: {
        text: (corner?.textContent || '').replace(/\s+/g, ' ').trim(),
        spanText: (cornerSpan?.textContent || '').trim(),
        rect: rect(corner),
        sw: corner?.scrollWidth || 0,
        cw: corner?.clientWidth || 0,
        spanSw: cornerSpan?.scrollWidth || 0,
        spanCw: cornerSpan?.clientWidth || 0,
        spanH: cornerSpan?.getBoundingClientRect().height || 0,
        lh,
      },
      rows,
    };
  });
}

async function readTile(page) {
  return page.evaluate(() => {
    const tile = document.getElementById('muscle-week-tile');
    const map = document.getElementById('muscle-map-tile');
    const legend = document.querySelector('.muscle-legend-card');
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, left: r.left, width: r.width, height: r.height, bottom: r.bottom };
    };
    const sub = tile?.querySelector('.mmt-sub');
    const ico = tile?.querySelector('.mwt-ico');
    return {
      exists: !!tile,
      tag: tile?.tagName,
      type: tile?.getAttribute('type'),
      haspopup: tile?.getAttribute('aria-haspopup'),
      controls: tile?.getAttribute('aria-controls'),
      prevId: tile?.previousElementSibling?.id || '',
      legendFollows: !!(tile && legend && (tile.compareDocumentPosition(legend) & Node.DOCUMENT_POSITION_FOLLOWING)),
      nextIsLegend: !!tile?.nextElementSibling?.classList?.contains('muscle-legend-card'),
      rect: rect(tile),
      mapRect: rect(map),
      legendRect: rect(legend),
      title: (tile?.querySelector('.mmt-title')?.textContent || '').trim(),
      sub: (sub?.textContent || '').trim(),
      subSw: sub?.scrollWidth || 0,
      subCw: sub?.clientWidth || 0,
      aria: tile?.getAttribute('aria-label') || '',
      ico: rect(ico),
      icoHidden: ico?.getAttribute('aria-hidden'),
      svgHidden: ico?.querySelector('svg')?.getAttribute('aria-hidden'),
      fs: [tile?.querySelector('.mmt-title'), sub].filter(Boolean).map((e) => parseFloat(getComputedStyle(e).fontSize)),
      mapHtml: map?.outerHTML || '',
    };
  });
}

async function readSheet(page) {
  return page.evaluate(() => {
    const ov = document.getElementById('muscle-week-overlay');
    const sheet = ov?.querySelector('.mw-sheet');
    const txt = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
    const tabs = [...(ov?.querySelectorAll('[data-week-mode]') || [])].map((b) => ({
      mode: b.getAttribute('data-week-mode'),
      sel: b.getAttribute('aria-selected'),
      role: b.getAttribute('role'),
      text: txt(b),
    }));
    const rows = [...(ov?.querySelectorAll('#muscle-week-body .mw-row') || [])].map((row) => {
      const name = row.querySelector('.mw-name');
      const bar = row.querySelector('.mw-bar');
      const fill = bar?.querySelector('i');
      const val = row.querySelector('.mw-val');
      const edit = row.querySelector('.mw-edit');
      const bw = bar?.getBoundingClientRect().width || 0;
      return {
        id: row.getAttribute('data-week-row') || '',
        name: txt(name),
        nameSw: name?.scrollWidth || 0,
        nameCw: name?.clientWidth || 0,
        sub: txt(row.querySelector('.mw-sub')),
        bar: !!bar,
        barStyle: fill?.style.width || null,
        barPct: bar && fill && bw > 0 ? (fill.getBoundingClientRect().width / bw) * 100 : null,
        barH: bar?.getBoundingClientRect().height || 0,
        barMet: bar?.classList.contains('is-met') || false,
        val: txt(val),
        valMet: val?.classList.contains('is-met') || false,
        valAria: val?.getAttribute('aria-label') || '',
        valSw: val?.scrollWidth || 0,
        valCw: val?.clientWidth || 0,
        icon: txt(edit),
        editAria: edit?.getAttribute('aria-label') || '',
        editExp: edit?.getAttribute('aria-expanded'),
        editCtl: edit?.getAttribute('aria-controls'),
      };
    });
    const dlg = ov?.querySelector('[role="dialog"]');
    return {
      open: !!ov && !ov.hidden,
      title: txt(document.getElementById('muscle-week-title')),
      dialog: {
        modal: dlg?.getAttribute('aria-modal'),
        labelledby: dlg?.getAttribute('aria-labelledby'),
      },
      tablist: ov?.querySelector('#muscle-week-tabs')?.getAttribute('role'),
      sub: txt(document.getElementById('muscle-week-sub')),
      kpi: txt(document.getElementById('muscle-week-kpi')),
      tabs,
      rows,
      note: txt(ov?.querySelector('.mw-note')),
      sheetSw: sheet?.scrollWidth || 0,
      sheetCw: sheet?.clientWidth || 0,
    };
  });
}

async function readEditor(page) {
  return page.evaluate(() => {
    const ov = document.getElementById('muscle-week-overlay');
    const ed = ov?.querySelector('.mw-editor');
    const input = ed?.querySelector('.mw-input');
    const err = ed?.querySelector('.mw-err');
    const pressed = (u) => ed?.querySelector(`[data-week-unit="${u}"]`)?.getAttribute('aria-pressed');
    return {
      sheetOpen: !!ov && !ov.hidden,
      open: !!ed,
      count: ov ? ov.querySelectorAll('.mw-editor').length : 0,
      id: ed?.id || '',
      value: input ? input.value : null,
      inputType: input?.getAttribute('type'),
      inputMode: input?.getAttribute('inputmode'),
      maxlength: input?.getAttribute('maxlength'),
      inputFs: input ? parseFloat(getComputedStyle(input).fontSize) : 0,
      sets: pressed('sets'),
      days: pressed('days'),
      clear: !!ed?.querySelector('[data-week-clear]'),
      err: err ? (err.textContent || '').trim() : null,
      errRole: err?.getAttribute('role') || null,
      errColor: err ? getComputedStyle(err).color : null,
      activeEdit: document.activeElement?.getAttribute?.('data-week-edit') || null,
      activeIsInput: document.activeElement === input && !!input,
    };
  });
}

/** Rendered colours of the 380 surfaces must never resolve to --danger / --warn / --accent. */
async function colourAudit(page) {
  return page.evaluate(() => {
    const probe = document.createElement('span');
    document.body.appendChild(probe);
    const base = getComputedStyle(probe).color;
    const resolve = (v) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
    const bad = new Map();
    ['--danger', '--warn', '--accent'].forEach((v) => {
      const c = resolve(v);
      if (c && c !== base) bad.set(c, v);
    });
    probe.remove();
    const els = [...document.querySelectorAll([
      '.mt-vol', '.mt-vol *', '#muscle-week-tile', '#muscle-week-tile *',
      '.mw-tab', '.mw-kpi', '.mw-row', '.mw-row *', '.mw-editor .mw-hint', '.mw-err', '.mw-note',
    ].join(', '))];
    const hits = [];
    const clsHits = [];
    els.forEach((el) => {
      const cs = getComputedStyle(el);
      ['color', 'backgroundColor', 'borderTopColor', 'fill', 'stroke'].forEach((p) => {
        if (bad.has(cs[p])) hits.push({ cls: String(el.className?.baseVal ?? el.className).slice(0, 30), p, v: bad.get(cs[p]) });
      });
      const img = cs.backgroundImage || '';
      bad.forEach((v, c) => { if (img.includes(c)) hits.push({ cls: String(el.className?.baseVal ?? el.className).slice(0, 30), p: 'backgroundImage', v }); });
      const cls = String(el.className?.baseVal ?? el.className ?? '');
      if (/rest-tone-|\bwarn|danger/.test(cls)) clsHits.push(cls.slice(0, 40));
    });
    return { bad: [...bad.values()], n: els.length, hits: hits.slice(0, 5), clsHits: clsHits.slice(0, 5) };
  });
}

/* ───────────────────────── sheet actions ───────────────────────── */

async function openWeek(page) {
  await page.evaluate(() => document.getElementById('muscle-week-tile')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(80);
  await page.locator('#muscle-week-tile').tap();
  await waitShown(page, 'muscle-week-overlay');
  await page.waitForTimeout(100);
}

async function closeWeek(page, how = 'btn') {
  if (how === 'btn') {
    await page.locator('#muscle-week-overlay button.muscle-tool-btn[data-close-overlay="muscle-week-overlay"]').tap();
  } else if (how === 'backdrop') {
    await page.evaluate(() => document.querySelector('#muscle-week-overlay .muscle-manage-backdrop')?.click());
  } else {
    await page.keyboard.press('Escape');
  }
  await waitHidden(page, 'muscle-week-overlay');
}

async function tapTab(page, mode) {
  await page.locator(`#muscle-week-tabs [data-week-mode="${mode}"]`).tap();
  await page.waitForTimeout(100);
}

async function tapEdit(page, gid) {
  await page.locator(`#muscle-week-body [data-week-edit="${gid}"]`).tap();
  await page.waitForTimeout(100);
}

async function tapIn(page, sel) {
  await page.locator(`#muscle-week-body ${sel}`).first().tap();
  await page.waitForTimeout(120);
}

/** Programmatic value + input event (bypasses maxlength so `100` reaches the validator). */
async function setInput(page, v) {
  await page.evaluate((val) => {
    const i = document.querySelector('#muscle-week-body .mw-input');
    if (!i) return;
    i.value = val;
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }, v);
  await page.waitForTimeout(60);
}

/* ───────────────────────── assertions ───────────────────────── */

function checkRowCues(rd, exp, L) {
  const byId = new Map(rd.rows.map((r) => [r.id, r]));
  const want = exp.groups.filter((g) => !g.solo);
  want.forEach((g) => {
    const r = byId.get(g.id);
    if (!r) { assert(false, `${L}: row ${g.id} present`); return; }
    if (g.row) {
      const v = r.vol;
      assert(!!v && r.volCount === 1, `${L}: ${g.id} cue present`);
      if (!v) return;
      assert(v.text === g.text, `${L}: ${g.id} cue text "${v.text}" = "${g.text}"`);
      assert((v.ring != null) === (g.ring != null), `${L}: ${g.id} ring iff defined (${v.ring})`);
      if (g.ring != null) assert(v.ring === String(g.ring), `${L}: ${g.id} --p ${v.ring} = ${g.ring}`);
      assert(v.met === g.met, `${L}: ${g.id} is-met ${v.met} = ${g.met}`);
      assert(v.group === g.id && v.ariaHidden === 'true', `${L}: ${g.id} data-vol-group + aria-hidden`);
      assert(r.aria.endsWith(` · ${g.aria}`), `${L}: ${g.id} aria ends " · ${g.aria}" (got "${r.aria}")`);
      assert(!WORDING.test(v.text) && !WORDING.test(g.aria), `${L}: ${g.id} cue wording`);
    } else {
      assert(r.volCount === 0 && !r.hasVolCls, `${L}: ${g.id} no cue`);
    }
  });
  const expCount = want.filter((g) => g.row).length;
  const gotCount = rd.rows.reduce((n, r) => n + r.volCount, 0);
  assert(gotCount === expCount, `${L}: cue count ${gotCount} = ${expCount}`);
  const metIds = rd.rows.filter((r) => r.vol?.met).map((r) => r.id);
  const expMet = want.filter((g) => g.row && g.met).map((g) => g.id);
  assert(stableStr(metIds) === stableStr(expMet), `${L}: met rows ${metIds.join(',') || '—'} = ${expMet.join(',') || '—'}`);
}

function checkCueAnatomy(rd, L) {
  const withVol = rd.rows.filter((r) => r.vol);
  const bad = [];
  withVol.forEach((r) => {
    const v = r.vol;
    if (!r.hasVolCls) bad.push({ id: r.id, k: 'has-vol' });
    if (!v.lastChild) bad.push({ id: r.id, k: 'lastChild' });
    if (!v.prevIsPill) bad.push({ id: r.id, k: 'after pill' });
    if (!v.insideBtn) bad.push({ id: r.id, k: 'inside btn' });
    if (!v.inBtnX || v.topGap < 2 - 0.01 || v.bottomGap < 2 - 0.01) bad.push({ id: r.id, k: 'in btn rect', top: v.topGap, bottom: v.bottomGap });
    if (v.sw > v.cw + 1) bad.push({ id: r.id, k: 'clipped', sw: v.sw, cw: v.cw });
    if (v.tH > 20) bad.push({ id: r.id, k: 'one line', h: v.tH });
    if (!v.fs.every((f) => f >= 11.95)) bad.push({ id: r.id, k: 'fs', fs: v.fs });
  });
  assert(withVol.length > 0 && bad.length === 0, `${L}: cue anatomy (${withVol.length} cues; bad ${JSON.stringify(bad.slice(0, 3))})`);
  const misplaced = rd.rows.filter((r) => r.volCount > 0
    && (!/\bis-group\b/.test(r.cls) || /\bis-cardio\b|\bis-solo\b|\bis-leaf\b/.test(r.cls)));
  assert(misplaced.length === 0, `${L}: no cue on leaf/solo/cardio (bad ${misplaced.map((r) => r.id).join(',')})`);
  const rows48 = rd.rows.filter((r) => !/mt-day-row/.test(r.cls) && Math.abs(r.h - 48) > 0.5 && !(r.h > 48.5 && r.wordsSingle));
  assert(rows48.length === 0, `${L}: rows 48±0.5 (bad ${JSON.stringify(rows48.slice(0, 3).map((r) => [r.id, r.h]))})`);
}

function checkRowGeometry(rd, before, L) {
  if (!before) { assert(false, `${L}: before rows available`); return; }
  assert(rd.sideW === before.sideW, `${L}: --mt-side-w ${rd.sideW} = ${before.sideW}`);
  assert(rd.nameW === before.nameW, `${L}: --mt-name-w ${rd.nameW} = ${before.nameW}`);
  const idsA = rd.rows.map((r) => r.id).join(',');
  const idsB = before.rows.map((r) => r.id).join(',');
  assert(idsA === idsB, `${L}: row ids = before`);
  const ay = rd.corner.rect?.y ?? 0;
  const by = before.corner?.rect?.y ?? 0;
  const bad = [];
  rd.rows.forEach((r, i) => {
    const b = before.rows[i];
    if (!b) return;
    if (Math.abs(r.h - b.h) > 0.5) bad.push({ id: r.id, k: 'h', a: r.h, b: b.h });
    if (!!b.name !== !!r.name) { bad.push({ id: r.id, k: 'name?' }); return; }
    if (b.name) {
      ['x', 'w', 'h'].forEach((k) => {
        if (Math.abs(r.name[k] - b.name[k]) > 0.5) bad.push({ id: r.id, k: `name.${k}`, a: r.name[k], b: b.name[k] });
      });
      if (Math.abs((r.name.y - ay) - (b.name.y - by)) > 0.5) bad.push({ id: r.id, k: 'name.y', a: r.name.y - ay, b: b.name.y - by });
    }
  });
  assert(bad.length === 0, `${L}: row heights + .mt-name-text rects = before ±0.5 (bad ${JSON.stringify(bad.slice(0, 4))})`);
}

function checkCorner(rd, L) {
  const c = rd.corner;
  console.log(`${L}: corner label = "${c.spanText}"`);
  assert(c.spanText === 'พัก · 7 วัน' || c.spanText === 'พัก', `${L}: corner label is พัก · 7 วัน or พัก (${c.spanText})`);
  assert(c.sw <= c.cw + 1 && c.spanSw <= c.spanCw + 1, `${L}: corner not clipped (${c.sw}/${c.cw}, span ${c.spanSw}/${c.spanCw})`);
  assert(c.spanH <= c.lh + 1, `${L}: corner label one line (h ${c.spanH}, lh ${c.lh})`);
}

function checkTile(t, exp, L) {
  assert(t.exists && t.tag === 'BUTTON' && t.type === 'button', `${L}: tile is a button`);
  assert(t.haspopup === 'dialog' && t.controls === 'muscle-week-overlay', `${L}: tile aria-haspopup/controls`);
  assert(t.prevId === 'muscle-map-tile', `${L}: tile directly after #muscle-map-tile (prev ${t.prevId})`);
  assert(t.nextIsLegend && t.legendFollows, `${L}: tile before .muscle-legend-card`);
  assert(t.rect && Math.abs(t.rect.height - 56) <= 0.5 && t.rect.width >= 44, `${L}: tile 56 tall (${t.rect?.height}×${t.rect?.width})`);
  assert(t.mapRect && t.rect.top >= t.mapRect.bottom + 7.5, `${L}: tile below map tile with gap (${t.rect?.top} vs ${t.mapRect?.bottom})`);
  assert(t.legendRect && t.legendRect.top >= t.rect.bottom - 0.5, `${L}: legend below tile`);
  assert(t.title === '7 วันล่าสุด', `${L}: tile title (${t.title})`);
  assert(t.sub === exp.tileSub, `${L}: tile sub "${t.sub}" = "${exp.tileSub}"`);
  assert(t.aria === exp.tileAria, `${L}: tile aria "${t.aria}" = "${exp.tileAria}"`);
  assert(t.subSw <= t.subCw + 1, `${L}: tile sub not truncated (${t.subSw}/${t.subCw})`);
  assert(t.ico && Math.abs(t.ico.width - 44) <= 0.5 && Math.abs(t.ico.height - 44) <= 0.5 && t.icoHidden === 'true',
    `${L}: tile icon 44×44 aria-hidden`);
  assert(t.fs.every((f) => f >= 11.95), `${L}: tile text ≥12 (${t.fs})`);
  assert(!WORDING.test(t.sub) && !WORDING.test(t.aria), `${L}: tile wording`);
}

function checkSheet(s, exp, mode, L) {
  assert(s.open, `${L}: sheet open`);
  assert(s.title === 'ปริมาณต่อกลุ่ม', `${L}: sheet title (${s.title})`);
  assert(s.dialog.modal === 'true' && s.dialog.labelledby === 'muscle-week-title', `${L}: dialog aria`);
  assert(s.tablist === 'tablist' && s.tabs.length === 2 && s.tabs.every((t) => t.role === 'tab'), `${L}: tablist with 2 tabs`);
  const sel = s.tabs.filter((t) => t.sel === 'true').map((t) => t.mode);
  assert(sel.length === 1 && sel[0] === mode, `${L}: selected tab ${sel.join(',')} = ${mode}`);
  assert(s.sub === exp.sub, `${L}: sheet sub "${s.sub}" = "${exp.sub}"`);
  assert(s.kpi === exp.kpi, `${L}: KPI "${s.kpi}" = "${exp.kpi}"`);
  const ids = s.rows.map((r) => r.id);
  assert(stableStr(ids) === stableStr(exp.groups.map((g) => g.id)), `${L}: sheet rows in table order (${ids.join(',')})`);
  assert(!ids.includes('bg-cardio'), `${L}: no cardio row in sheet`);
  const bad = [];
  exp.groups.forEach((g, i) => {
    const r = s.rows[i];
    if (!r) { bad.push({ id: g.id, k: 'missing' }); return; }
    if (r.name !== g.name) bad.push({ id: g.id, k: 'name', a: r.name, b: g.name });
    if (r.nameSw > r.nameCw + 1) bad.push({ id: g.id, k: 'name clipped' });
    if (r.sub !== g.sheetSub) bad.push({ id: g.id, k: 'sub', a: r.sub, b: g.sheetSub });
    if (r.bar !== (g.ring != null)) bad.push({ id: g.id, k: 'bar?', a: r.bar });
    if (r.bar) {
      if (r.barStyle !== `${g.ring}%`) bad.push({ id: g.id, k: 'bar width', a: r.barStyle, b: g.ring });
      if (r.barPct == null || Math.abs(r.barPct - g.ring) > 1.5) bad.push({ id: g.id, k: 'bar px', a: r.barPct });
      if (Math.abs(r.barH - 6) > 0.5) bad.push({ id: g.id, k: 'bar h', a: r.barH });
      if (r.barMet !== g.met) bad.push({ id: g.id, k: 'bar met' });
    }
    if (r.val !== g.sheetValue) bad.push({ id: g.id, k: 'val', a: r.val, b: g.sheetValue });
    if (r.valMet !== g.met) bad.push({ id: g.id, k: 'val met' });
    if (r.valAria !== g.aria) bad.push({ id: g.id, k: 'val aria', a: r.valAria, b: g.aria });
    if (r.valSw > r.valCw + 1) bad.push({ id: g.id, k: 'val clipped' });
    const wantIcon = g.target ? '✎' : '+';
    const wantAria = g.target ? `แก้หรือล้างเป้าของ ${g.name}` : `ตั้งเป้าให้ ${g.name}`;
    if (r.icon !== wantIcon) bad.push({ id: g.id, k: 'icon', a: r.icon });
    if (r.editAria !== wantAria) bad.push({ id: g.id, k: 'edit aria', a: r.editAria });
    if (r.editCtl !== `mw-ed-${g.id}`) bad.push({ id: g.id, k: 'aria-controls', a: r.editCtl });
    if (r.editExp !== 'false' && r.editExp !== 'true') bad.push({ id: g.id, k: 'aria-expanded', a: r.editExp });
  });
  assert(bad.length === 0, `${L}: sheet rows = expectedVolume(${mode}) (bad ${JSON.stringify(bad.slice(0, 4))})`);
  const allText = [s.sub, s.kpi, s.note, ...s.rows.flatMap((r) => [r.sub, r.val, r.valAria])].join(' ');
  assert(!WORDING.test(allText), `${L}: sheet wording guard`);
  assert(s.sheetSw <= s.sheetCw + 1, `${L}: sheet no horizontal scroll (${s.sheetSw}/${s.sheetCw})`);
}

function checkColours(ca, L) {
  assert(ca.bad.length === 3, `${L}: resolved --danger/--warn/--accent (${ca.bad.join(',')})`);
  assert(ca.n > 0 && ca.hits.length === 0, `${L}: no danger/warn/accent colours on 380 surfaces (${ca.n} els; ${JSON.stringify(ca.hits)})`);
  assert(ca.clsHits.length === 0, `${L}: no rest-tone/warn/danger class on 380 surfaces (${ca.clsHits.join(',')})`);
}

/** After one target save: only targets[gid] moved, on local, mem and remote. */
function checkSingleTargetWrite(Sb, Sa, gid, want, L) {
  const keys = ['cells', 'sets', 'moveLog', 'movePlan', 'cellNotes', 'suggest'];
  const d = diffState(Sb, Sa, { keys, pending: false, remote: false });
  assert(d.length === 0, `${L}: cells/sets/moveLog/movePlan/cellNotes/suggest unchanged local+mem (diff ${d.join(',')})`);
  const dr = keys.filter((k) => Sb.remoteTree[k] !== Sa.remoteTree[k]);
  assert(dr.length === 0, `${L}: same keys unchanged on remote (diff ${dr.join(',')})`);
  const ref = omit(Sb.tMem, gid);
  const prevAt = Sb.tMem?.[gid]?.at || 0;
  [['local', Sa.tLocal], ['mem', Sa.tMem], ['remote', Sa.tRemote]].forEach(([surf, t]) => {
    const e = t?.[gid];
    assert(!!e && e.n === want.n && e.unit === want.unit && e.at > 0 && e.at >= prevAt,
      `${L}: ${surf} targets[${gid}] = {${want.n}, ${want.unit}} (got ${JSON.stringify(e)})`);
    assert(stableStr(omit(t, gid)) === stableStr(ref), `${L}: ${surf} other targets unchanged`);
  });
}

/* ───────────────────────── C / D / E (targets) ───────────────────────── */

async function sectionC(page, L, { vw, wk, exp }) {
  await collapseAll(page);
  await scrollTableIntoView(page);
  const rd = await readRows(page);
  checkRowCues(rd, exp, `${L} C1`);
  checkCueAnatomy(rd, `${L} C2/C3`);
  if (!wk) checkRowGeometry(rd, beforeMetrics?.rows?.[`targets-${vw}`], `${L} C3`);
  checkCorner(rd, `${L} C6`);

  await expandAll(page);
  const rdx = await readRows(page);
  checkRowCues(rdx, exp, `${L} C2 expanded`);
  const leafVol = rdx.rows.filter((r) => r.volCount > 0 && !/\bis-group\b/.test(r.cls));
  assert(leafVol.length === 0, `${L} C2: no cue on leaf rows when all expanded`);
  await collapseAll(page);
  await scrollTableIntoView(page);

  // C4 real tap on the อก cue toggles the group.
  const pt = await page.evaluate(() => {
    const btn = document.querySelector('.mt-name-btn[data-node-id="bg-chest"]');
    const vol = btn?.querySelector('.mt-vol');
    if (!vol) return null;
    const r = vol.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    const chev = btn.querySelector('.mt-chev');
    return {
      x, y,
      hit: top?.closest?.('.mt-name-btn') === btn && !!top?.closest?.('.mt-vol'),
      exp: btn.getAttribute('aria-expanded'),
      chev: chev ? getComputedStyle(chev).transform : '',
    };
  });
  assert(pt?.hit, `${L} C4: อก cue owns its centre inside the name button`);
  if (pt) {
    await page.touchscreen.tap(pt.x, pt.y);
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => {
      const btn = document.querySelector('.mt-name-btn[data-node-id="bg-chest"]');
      const chev = btn?.querySelector('.mt-chev');
      const cs = btn ? getComputedStyle(btn) : null;
      const overlays = [...document.querySelectorAll('.muscle-manage-overlay, #muscle-sets-overlay, #mphoto-overlay')];
      return {
        exp: btn?.getAttribute('aria-expanded'),
        chev: chev ? getComputedStyle(chev).transform : '',
        outline: cs ? `${cs.outlineStyle}/${cs.outlineWidth}` : '',
        focusVis: !!btn?.matches(':focus-visible'),
        anyOpen: overlays.filter((o) => !o.hidden).map((o) => o.id),
      };
    });
    assert(after.exp !== pt.exp && (after.exp === 'true' || after.exp === 'false'),
      `${L} C4: cue tap toggles aria-expanded (${pt.exp} → ${after.exp})`);
    assert(after.chev !== pt.chev, `${L} C4: chevron rotates (${pt.chev} → ${after.chev})`);
    assert(!after.focusVis && (/^none\//.test(after.outline) || /\/0px$/.test(after.outline)),
      `${L} C4: no outline / :focus-visible (${after.outline}, fv ${after.focusVis})`);
    assert(after.anyOpen.length === 0, `${L} C4: cue tap opens no sheet (${after.anyOpen.join(',')})`);
    await collapseGroup(page, 'bg-chest');
  }
}

async function sectionD(page, L, { exp }) {
  await scrollTop0(page);
  const t = await readTile(page);
  checkTile(t, exp, `${L} D`);
  await openWeek(page);
  const open = await page.evaluate(() => !document.getElementById('muscle-week-overlay')?.hidden);
  assert(open, `${L} D: real tap on tile opens #muscle-week-overlay`);
  await closeWeek(page, 'btn');
}

async function sectionE(page, L, { wk, takeShots, sfx, main390 }) {
  const exp7 = await expectedVolume('targets', DATE_KEY, '7d');
  const expW = await expectedVolume('targets', DATE_KEY, 'week');
  await openWeek(page);
  checkSheet(await readSheet(page), exp7, '7d', `${L} E 7d`);
  if (takeShots) await shot(page, `${P}-week${sfx}.png`);
  await tapTab(page, 'week');
  checkSheet(await readSheet(page), expW, 'week', `${L} E week`);
  if (takeShots && main390) await shot(page, `${P}-week-thisweek.png`);
  await tapTab(page, '7d');
  checkSheet(await readSheet(page), exp7, '7d', `${L} E back to 7d`);
  await closeWeek(page, 'btn');
  if (wk) return;

  await openWeek(page);
  await closeWeek(page, 'backdrop');
  assert(true, `${L} E: backdrop closes`);
  await openWeek(page);
  await closeWeek(page, 'escape');
  assert(true, `${L} E: Escape closes`);

  // In-session mode persistence.
  await openWeek(page);
  await tapTab(page, 'week');
  await closeWeek(page, 'btn');
  await openWeek(page);
  const keep = await readSheet(page);
  assert(keep.tabs.find((x) => x.sel === 'true')?.mode === 'week', `${L} E: mode kept across close/reopen`);
  checkSheet(keep, expW, 'week', `${L} E reopened week`);
  await tapTab(page, '7d');

  // Controls ≥44 with the editor open; text ≥12.
  await tapEdit(page, 'bg-chest');
  const audit = await collectSheetAudit(page, '#muscle-week-overlay .mw-sheet');
  assert(audit.tiny.length === 0, `${L} E: sheet text ≥12 (${JSON.stringify(audit.tiny.slice(0, 3))})`);
  assert(audit.under44.length === 0, `${L} E: sheet controls ≥44×44 (${JSON.stringify(audit.under44.slice(0, 4))})`);
  const ed = await readEditor(page);
  assert(ed.inputType === 'text' && ed.inputMode === 'numeric' && ed.maxlength === '2' && ed.inputFs >= 16,
    `${L} E: input text/numeric/maxlength 2/16px (${ed.inputType},${ed.inputMode},${ed.maxlength},${ed.inputFs})`);
  await tapIn(page, '[data-week-cancel]');
  await closeWeek(page, 'btn');
}

/* ───────────────────────── F. edit flow ───────────────────────── */

async function sectionF3(page, L, { takeShots }) {
  await installPendingSpy(page);
  await openWeek(page);
  await tapEdit(page, 'bg-abs');
  await page.locator('#muscle-week-body .mw-input').fill('12');
  await page.waitForTimeout(60);
  await settle(page);
  const Sb = await snapState(page);
  const baseIds = await pendingSpyReset(page);
  await tapIn(page, '[data-week-save]');
  const ed = await readEditor(page);
  assert(!ed.open && ed.sheetOpen, `${L} F3: editor closes, sheet stays`);
  assert(ed.activeEdit === 'bg-abs', `${L} F3: focus on หน้าท้อง edit button (${ed.activeEdit})`);
  await settle(page);
  const Sa = await snapState(page);
  checkSingleTargetWrite(Sb, Sa, 'bg-abs', { n: 12, unit: 'sets' }, `${L} F3`);
  const ops = await pendingSpyNewOps(page, baseIds);
  assert(ops.every((o) => o.kind === 'setMuscleTarget' && o.groupId === 'bg-abs'),
    `${L} F3: new pending ops only setMuscleTarget bg-abs (${ops.map((o) => `${o.kind}:${o.groupId || ''}`).join(',') || 'none queued'})`);
  if (ops.length) {
    assert(ops.every((o) => o.n === 12 && o.unit === 'sets' && typeof o.targetAt === 'number'), `${L} F3: op payload n 12 sets + targetAt`);
  }
  const exp = expectedFromTree(await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.getCalorie().muscleTree));
  const abs = exp.groups.find((g) => g.id === 'bg-abs');
  assert(abs?.text === '0/12 เซ็ต' && abs.ring === 0, `${L} F3: expected หน้าท้อง 0/12 เซ็ต ring 0 (${abs?.text}, ${abs?.ring})`);
  checkSheet(await readSheet(page), exp, '7d', `${L} F3 sheet after save`);
  checkRowCues(await readRows(page), exp, `${L} F3 rows after save`);
  checkTile(await readTile(page), exp, `${L} F3 tile after save`);
  if (takeShots) await shot(page, `${P}-week-saved.png`);
  return exp;
}

async function sectionF(page, L, { takeShots, scheme }) {
  await installPendingSpy(page);
  await settle(page);
  await openWeek(page);

  // F1 open + / type / cancel / Escape.
  await noWrite(page, `${L} F1`, '+ หน้าท้อง → type 12 → ยกเลิก', async () => {
    await tapEdit(page, 'bg-abs');
    const ed = await readEditor(page);
    const exp = await page.evaluate(() => document.querySelector('[data-week-edit="bg-abs"]')?.getAttribute('aria-expanded'));
    assert(ed.open && ed.id === 'mw-ed-bg-abs' && ed.count === 1 && exp === 'true', `${L} F1: editor opens with aria-expanded`);
    assert(ed.value === '' && ed.sets === 'true' && ed.days === 'false' && !ed.clear,
      `${L} F1: empty input, เซ็ต selected, no ล้างเป้า (${ed.value}, ${ed.sets}/${ed.days}, ${ed.clear})`);
    const ink = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--text)';
      document.body.appendChild(probe);
      const text = getComputedStyle(probe).color;
      probe.remove();
      const sels = ['.mw-input', '.mw-step', '.mw-unit button[aria-pressed="false"]'];
      return { text, got: sels.map((s) => [s, getComputedStyle(document.querySelector(`#muscle-week-body ${s}`)).color]) };
    });
    ink.got.forEach(([s, c]) => assert(c === ink.text, `${L} F1: ${s} text uses --text (${c} vs ${ink.text})`));
    if (takeShots) await shot(page, `${P}-week-edit-blank.png`);
    await page.locator('#muscle-week-body .mw-input').fill('12');
    await page.waitForTimeout(60);
    await tapIn(page, '[data-week-cancel]');
    const ed2 = await readEditor(page);
    assert(!ed2.open && ed2.sheetOpen, `${L} F1: ยกเลิก closes editor`);
  });
  await noWrite(page, `${L} F1`, 'reopen → Escape', async () => {
    await tapEdit(page, 'bg-abs');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(120);
    const ed = await readEditor(page);
    assert(!ed.open && ed.sheetOpen, `${L} F1: Escape closes the editor only`);
  });

  // F2 invalid input.
  await noWrite(page, `${L} F2`, 'invalid saves', async () => {
    await tapEdit(page, 'bg-abs');
    for (const v of ['0', '100', 'ab']) {
      await setInput(page, v);
      await tapIn(page, '[data-week-save]');
      const ed = await readEditor(page);
      assert(ed.open && ed.err === 'ใส่ตัวเลข 1–99' && ed.errRole === 'alert', `${L} F2: "${v}" → alert ใส่ตัวเลข 1–99 (${ed.err})`);
    }
    await tapIn(page, '[data-week-unit="days"]');
    await setInput(page, '8');
    await tapIn(page, '[data-week-save]');
    const ed = await readEditor(page);
    assert(ed.open && ed.days === 'true' && ed.err === 'ใส่ตัวเลข 1–7', `${L} F2: days 8 → ใส่ตัวเลข 1–7 (${ed.err})`);
    if (takeShots) await shot(page, `${P}-week-edit-error.png`);
    await tapIn(page, '[data-week-cancel]');
  });
  const ca = await colourAudit(page);
  checkColours(ca, `${L} F2 colours`);
  await closeWeek(page, 'btn');

  // F3 save หน้าท้อง 12.
  await sectionF3(page, L, { takeShots });

  // F4 อก → วัน → 3 (Enter).
  {
    await tapEdit(page, 'bg-chest');
    const ed = await readEditor(page);
    assert(ed.value === '16' && ed.sets === 'true' && ed.clear, `${L} F4: อก editor starts at 16 เซ็ต with ล้างเป้า`);
    if (takeShots) await shot(page, `${P}-week-edit-set.png`);
    await tapIn(page, '[data-week-unit="days"]');
    const ed2 = await readEditor(page);
    assert(ed2.days === 'true' && ed2.value === '7', `${L} F4: unit วัน clamps 16 → 7 (${ed2.value})`);
    await setInput(page, '3');
    const Sb = await snapState(page);
    await page.locator('#muscle-week-body .mw-input').press('Enter');
    await settle(page);
    const Sa = await snapState(page);
    checkSingleTargetWrite(Sb, Sa, 'bg-chest', { n: 3, unit: 'days' }, `${L} F4`);
    const exp = expectedFromTree(await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.getCalorie().muscleTree));
    const chest = exp.groups.find((g) => g.id === 'bg-chest');
    assert(chest?.text === '1/3 วัน', `${L} F4: อก expected 1/3 วัน (${chest?.text})`);
    checkRowCues(await readRows(page), exp, `${L} F4 rows`);
    checkSheet(await readSheet(page), exp, '7d', `${L} F4 sheet`);
  }

  // F5 หลัง → ล้างเป้า.
  {
    await tapEdit(page, 'bg-back');
    const Sb = await snapState(page);
    await tapIn(page, '[data-week-clear]');
    await settle(page);
    const Sa = await snapState(page);
    checkSingleTargetWrite(Sb, Sa, 'bg-back', { n: null, unit: 'sets' }, `${L} F5`);
    const exp = expectedFromTree(await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.getCalorie().muscleTree));
    const back = exp.groups.find((g) => g.id === 'bg-back');
    assert(back?.text === '3 เซ็ต' && back.ring == null && !back.met, `${L} F5: หลัง expected 3 เซ็ต, no ring/met`);
    checkRowCues(await readRows(page), exp, `${L} F5 rows`);
    checkSheet(await readSheet(page), exp, '7d', `${L} F5 sheet`);
    if (takeShots) await shot(page, `${P}-week-cleared.png`);
  }

  // F6 unchanged save, empty-save clear, empty-save without target.
  await noWrite(page, `${L} F6`, 'อก unchanged 3 วัน save', async () => {
    await tapEdit(page, 'bg-chest');
    const ed = await readEditor(page);
    assert(ed.value === '3' && ed.days === 'true', `${L} F6: อก editor shows 3 วัน`);
    await tapIn(page, '[data-week-save]');
    assert(!(await readEditor(page)).open, `${L} F6: unchanged save closes editor`);
  });
  {
    await tapEdit(page, 'bg-glutes');
    await setInput(page, '');
    const Sb = await snapState(page);
    await tapIn(page, '[data-week-save]');
    await settle(page);
    const Sa = await snapState(page);
    checkSingleTargetWrite(Sb, Sa, 'bg-glutes', { n: null, unit: 'sets' }, `${L} F6 ก้น empty save`);
  }
  await noWrite(page, `${L} F6`, 'ต้นขาหน้า (no target) empty save', async () => {
    await tapEdit(page, 'bg-quads');
    const ed = await readEditor(page);
    assert(ed.open && ed.value === '' && !ed.clear, `${L} F6: ต้นขาหน้า editor empty, no ล้างเป้า`);
    await tapIn(page, '[data-week-save]');
    assert(!(await readEditor(page)).open, `${L} F6: empty save without target closes editor`);
  });

  // Leave the sheet in week mode to prove reload resets it.
  await tapTab(page, 'week');
  await closeWeek(page, 'btn');
  if (takeShots) {
    await collapseAll(page);
    await scrollTableIntoView(page);
    await shot(page, `${P}-rows-after-save.png`);
  }

  // F7 reload → targets persisted, mode back to 7d.
  const memBefore = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.getCalorie().muscleTree.targets);
  await reloadKeepingData(page, scheme);
  await settle(page);
  const memAfter = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.getCalorie().muscleTree.targets);
  assert(stableStr(memAfter) === stableStr(memBefore), `${L} F7: targets persisted across reload`);
  const exp = expectedFromTree(await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.getCalorie().muscleTree));
  await collapseAll(page);
  await scrollTableIntoView(page);
  checkRowCues(await readRows(page), exp, `${L} F7 rows after reload`);
  await openWeek(page);
  const s = await readSheet(page);
  checkSheet(s, exp, '7d', `${L} F7 sheet after reload (mode reset to 7d)`);
  await closeWeek(page, 'btn');
}

/* ───────────────────────── G + I. no auto-write, rollover ───────────────────────── */

async function sectionI(page, L, same, { takeShots }) {
  const chestText = (exp) => exp.groups.find((g) => g.id === 'bg-chest')?.text;
  await repinPageDate(page, ROLL6_ISO);
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.paintMuscle());
  await page.waitForTimeout(200);
  const e6 = await expectedVolume('targets', ROLL6_KEY, '7d');
  const e6w = await expectedVolume('targets', ROLL6_KEY, 'week');
  assert(chestText(e6) === '7/16 เซ็ต', `${L} I: 6/12 expected อก 7/16 เซ็ต (${chestText(e6)})`);
  assert(stableStr(e6.groups.map((g) => g.sheetValue)) === stableStr(e6w.groups.map((g) => g.sheetValue)),
    `${L} I: 6/12 week values = 7d values`);
  await collapseAll(page);
  await scrollTableIntoView(page);
  checkRowCues(await readRows(page), e6, `${L} I 6/12 rows`);
  checkTile(await readTile(page), e6, `${L} I 6/12 tile`);
  await openWeek(page);
  checkSheet(await readSheet(page), e6, '7d', `${L} I 6/12 sheet 7d`);
  await tapTab(page, 'week');
  checkSheet(await readSheet(page), e6w, 'week', `${L} I 6/12 sheet week`);
  await tapTab(page, '7d');
  await closeWeek(page, 'btn');
  await same('rollover 6/12', { ignoreLogDays: true });

  await repinPageDate(page, ROLL7_ISO);
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.paintMuscle());
  await page.waitForTimeout(200);
  const e7 = await expectedVolume('targets', ROLL7_KEY, '7d');
  const e7w = await expectedVolume('targets', ROLL7_KEY, 'week');
  assert(chestText(e7) === '3/16 เซ็ต', `${L} I: 7/12 7d expected อก 3/16 เซ็ต (${chestText(e7)})`);
  assert(chestText(e7w) === '0/16 เซ็ต', `${L} I: 7/12 week expected อก 0/16 เซ็ต (${chestText(e7w)})`);
  assert(e7.window?.from === '2026-12-01' && e7w.window?.from === ROLL7_KEY, `${L} I: 7/12 windows (no Monday reset of 7d)`);
  await collapseAll(page);
  await scrollTableIntoView(page);
  checkRowCues(await readRows(page), e7, `${L} I 7/12 rows`);
  await openWeek(page);
  checkSheet(await readSheet(page), e7, '7d', `${L} I 7/12 sheet 7d`);
  await tapTab(page, 'week');
  checkSheet(await readSheet(page), e7w, 'week', `${L} I 7/12 sheet week`);
  if (takeShots) await shot(page, `${P}-rollover-monday.png`);
  await tapTab(page, '7d');
  await closeWeek(page, 'btn');
  await same('rollover 7/12', { ignoreLogDays: true });

  await repinPageDate(page, PINNED_ISO);
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.paintMuscle());
  await page.waitForTimeout(200);
  await collapseAll(page);
  await scrollTableIntoView(page);
  checkRowCues(await readRows(page), await expectedVolume('targets', DATE_KEY, '7d'), `${L} I back to 30/11 rows`);
  await same('rollover back to 30/11', { ignoreLogDays: true });
}

async function sectionG(page, L, { variant, vw, vh, takeShots, withRollover }) {
  await expandGroup(page, 'bg-back');
  await expandGroup(page, 'bg-chest');
  await settle(page);
  const S0 = await snapState(page);
  const LS0 = await snapLS(page);
  const same = makeSame(page, `${L} G`, S0, LS0);

  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.paintMuscle());
  await page.waitForTimeout(150);
  await same('paint');

  for (const [w, h] of [[vw === 390 ? 430 : 390, vw === 390 ? 932 : 844], [360, 780], [vw, vh]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(100);
  }
  await same('resize ×3');

  for (const how of ['btn', 'backdrop', 'escape']) {
    await openWeek(page);
    await closeWeek(page, how);
  }
  await same('tile open/close ×3 ways');

  await openWeek(page);
  await tapTab(page, 'week');
  await tapTab(page, '7d');
  await same('tabs ×2');

  await tapEdit(page, 'bg-abs');
  await tapIn(page, '[data-week-step="1"]');
  const stepped = await readEditor(page);
  assert(stepped.value === '10', `${L} G: + from empty gives 10 (${stepped.value})`);
  await tapIn(page, '[data-week-step="-1"]');
  assert((await readEditor(page)).value === '9', `${L} G: − steps to 9`);
  await tapIn(page, '[data-week-unit="days"]');
  assert((await readEditor(page)).value === '7', `${L} G: unit วัน clamps 9 → 7`);
  await tapIn(page, '[data-week-cancel]');
  await tapEdit(page, 'bg-abs');
  await tapIn(page, '[data-week-step="-1"]');
  assert((await readEditor(page)).value === '', `${L} G: − from empty stays empty`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  assert(!(await readEditor(page)).open, `${L} G: Escape closes editor first`);
  await same('editor open/step/unit/cancel/Escape');

  await tapEdit(page, 'bg-abs');
  await setInput(page, '0');
  await tapIn(page, '[data-week-save]');
  await setInput(page, 'ab');
  await tapIn(page, '[data-week-save]');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  await closeWeek(page, 'escape');
  await same('invalid saves');

  await page.evaluate(() => document.getElementById('muscle-map-tile')?.click());
  await waitShown(page, 'muscle-map-overlay');
  await page.evaluate(() => document.querySelector('#muscle-map-overlay [data-close-overlay="muscle-map-overlay"]')?.click());
  await waitHidden(page, 'muscle-map-overlay');
  await same('map sheet');

  await openSuggestSheet(page);
  await closeSuggestSheet(page);
  await same('suggest sheet');

  await expandGroup(page, 'bg-back');
  await openSetsDot(page, 'r-lats', '2026-11-27');
  await closeSetsBtn(page);
  assert(!(await confirmVisible(page)), `${L} G: no confirm after sets close`);
  await same('sets sheet r-lats|11-27');

  await tapNameBtn(page, 'bg-shoulders');
  await page.waitForTimeout(100);
  await tapNameBtn(page, 'bg-shoulders');
  await page.waitForTimeout(100);
  await same('group toggles');

  await expandGroup(page, 'bg-chest');
  await page.evaluate(() => document.querySelector('.mt-photo-btn[data-photo-row="r-chest-upper"]')?.click());
  await waitShown(page, 'mphoto-overlay');
  await page.waitForTimeout(250);
  await page.evaluate(() => {
    document.querySelector('#mphoto-overlay .muscle-manage-head [data-close-overlay="mphoto-overlay"]')?.click();
  });
  await waitHidden(page, 'mphoto-overlay');
  await same('photo viewer open/close');

  if (withRollover) {
    await sectionI(page, L, same, { takeShots });
  } else {
    await repinPageDate(page, ROLL7_ISO);
    await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.paintMuscle());
    await page.waitForTimeout(150);
    await repinPageDate(page, PINNED_ISO);
    await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.paintMuscle());
    await page.waitForTimeout(150);
    await same('rollover 7/12 and back', { ignoreLogDays: true });
  }

  if (variant === 'default') {
    await settle(page);
    const S = await snapState(page);
    assert(!S.hasTargets.local && !S.hasTargets.mem && !S.hasTargets.remote,
      `${L} G: default never gains a targets key (${JSON.stringify(S.hasTargets)})`);
  }
}

/* ───────────────────────── J. text / targets / overflow ───────────────────────── */

async function sectionJ(page, L, { vw }) {
  await collapseAll(page);
  await scrollTop0(page);
  const a1 = await auditOverflowAndType(page, AUDIT_ROOTS, vw);
  assert((a1.tiny || []).length === 0, `${L} J: pane tiny = 0 collapsed (${JSON.stringify(a1.tiny?.slice(0, 3))})`);
  assert((a1.overflow || []).length === 0, `${L} J: pane overflow = 0 collapsed (${JSON.stringify(a1.overflow?.slice(0, 3))})`);
  await expandAll(page);
  const a2 = await auditOverflowAndType(page, AUDIT_ROOTS, vw);
  assert((a2.tiny || []).length === 0, `${L} J: pane tiny = 0 expanded (${JSON.stringify(a2.tiny?.slice(0, 3))})`);
  await collapseAll(page);
  await openWeek(page);
  await tapEdit(page, 'bg-chest');
  const a3 = await auditOverflowAndType(page, [...AUDIT_ROOTS, '#muscle-week-overlay .mw-sheet'], vw);
  assert((a3.tiny || []).length === 0, `${L} J: tiny = 0 with sheet open (${JSON.stringify(a3.tiny?.slice(0, 3))})`);
  const sa = await collectSheetAudit(page, '#muscle-week-overlay .mw-sheet');
  assert(sa.tiny.length === 0, `${L} J: .mw-sheet tiny = 0`);
  assert(sa.under44.length === 0, `${L} J: .mw-sheet controls ≥44 (${JSON.stringify(sa.under44.slice(0, 3))})`);
  await tapIn(page, '[data-week-cancel]');
  await closeWeek(page, 'btn');

  assert(JSON.stringify(ALLOW_X_SCROLL) === beforeMetrics?.allowlist, `${L} J: ALLOW_X_SCROLL = before`);
  const docW = await page.evaluate(() => document.documentElement.scrollWidth);
  assert(docW <= vw + 0.5, `${L} J: doc scrollWidth ${docW} ≤ ${vw}`);

  const targets = await page.evaluate(() => {
    const bad = [];
    const sheet = document.getElementById('calorie-muscle-sheet');
    const check = (el) => {
      if (!el || el.hidden) return;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && (r.width < 43.5 || r.height < 43.5)) {
        bad.push({ id: el.id, cls: String(el.className).slice(0, 30), w: r.width, h: r.height });
      }
    };
    sheet?.querySelectorAll('button, a, input, [role=switch], td[data-day-sum]').forEach(check);
    check(document.getElementById('calorie-fab-mus'));
    document.querySelectorAll('.ctn-panes .ctn-btn').forEach(check);
    return bad.slice(0, 8);
  });
  assert(targets.length === 0, `${L} J: pane targets ≥44 (${JSON.stringify(targets)})`);
}

/* ───────────────────────── H. blank targets ───────────────────────── */

async function sectionH(page, L, { takeShots, dark, vw }) {
  const exp = await expectedVolume('default', DATE_KEY, '7d');
  await collapseAll(page);
  await scrollTableIntoView(page);
  const rd = await readRows(page);
  checkRowCues(rd, exp, `${L} H`);
  const cues = rd.rows.filter((r) => r.vol).map((r) => `${r.id}:${r.vol.text}`);
  assert(stableStr(cues) === stableStr(['bg-back:3 เซ็ต']), `${L} H: only หลัง 3 เซ็ต (${cues.join(',')})`);
  if (takeShots && vw === 390) await shot(page, dark ? `${P}-rows-blank-dark.png` : `${P}-rows-blank.png`);
  const t = await readTile(page);
  checkTile(t, exp, `${L} H tile`);
  assert(t.sub === '3 เซ็ต', `${L} H: tile sub 3 เซ็ต (${t.sub})`);

  await openWeek(page);
  const s = await readSheet(page);
  checkSheet(s, exp, '7d', `${L} H sheet`);
  assert(s.kpi === 'รวม 3 เซ็ต · ยังไม่ได้ตั้งเป้า', `${L} H: KPI (${s.kpi})`);
  assert(s.rows.every((r) => r.sub.startsWith('ยังไม่ตั้งเป้า')), `${L} H: every sub starts ยังไม่ตั้งเป้า`);
  assert(s.rows.every((r) => r.icon === '+'), `${L} H: every edit button is +`);
  const marks = await page.evaluate(() => document.querySelectorAll('.mt-ring, .mt-vol.is-met, .mw-val.is-met, .mw-bar').length);
  assert(marks === 0, `${L} H: no ring / is-met / bar anywhere (${marks})`);
  checkColours(await colourAudit(page), `${L} H colours`);
  if (takeShots && vw === 390) await shot(page, dark ? `${P}-week-blank-dark.png` : `${P}-week-blank.png`);
  await closeWeek(page, 'btn');
}

/* ───────────────────────── K. 376–379 regression subset ───────────────────────── */

async function sectionK(page, L, { takeShots, dark, vw, wk }) {
  await collapseAll(page);
  await scrollTableIntoView(page);
  const rd = await readRows(page);
  const bad = rd.rows.filter((r) => !/mt-day-row/.test(r.cls) && Math.abs(r.h - 48) > 0.5 && !(r.h > 48.5 && r.wordsSingle));
  assert(bad.length === 0, `${L} K: rows 48±0.5 (bad ${JSON.stringify(bad.slice(0, 3).map((r) => [r.id, r.h]))})`);
  if (!wk) checkRowGeometry(rd, beforeMetrics?.rows?.[`default-${vw}`], `${L} K default`);
  const cardio = rd.rows.find((r) => r.id === 'bg-cardio');
  assert(cardio?.name && cardio.name.h <= 24 && cardio.wordsSingle, `${L} K: คาร์ดิโอ on one line (h ${cardio?.name?.h})`);

  await tapNameBtn(page, 'bg-chest');
  await page.waitForTimeout(150);
  const name = await page.evaluate(() => {
    const btn = document.querySelector('.mt-name-btn[data-node-id="bg-chest"]');
    return { exp: btn?.getAttribute('aria-expanded'), focusVis: !!btn?.matches(':focus-visible') };
  });
  assert(name.exp === 'true' && !name.focusVis, `${L} K: อก name tap expands, no focus-visible`);

  const cols = await page.evaluate(() => {
    const th = document.querySelector('#muscle-table thead th.mt-day, #muscle-table thead th[data-date]');
    const nameW = document.querySelector('#muscle-table .mt-name-btn')?.closest('th')?.getBoundingClientRect().width;
    return { thW: th?.getBoundingClientRect().width, nameW };
  });
  if (cols.thW) assert(Math.abs(cols.thW - 44) <= 0.5, `${L} K: date th 44 (${cols.thW})`);
  if (vw === 390 && cols.nameW) assert(Math.abs(cols.nameW - 206) <= 0.5, `${L} K: name block 206 (${cols.nameW})`);

  await openSetsDot(page, 'r-lats', '2026-11-27').catch(async () => {
    await expandGroup(page, 'bg-back');
    await openSetsDot(page, 'r-lats', '2026-11-27');
  });
  const head = await page.evaluate(() => ({
    title: (document.querySelector('#muscle-sets-overlay .sets-block-head strong')?.textContent || '').trim(),
    cue: !!document.querySelector('#muscle-sets-overlay .sets-cue'),
  }));
  assert(head.title === 'บันทึกเซ็ต' && !head.cue, `${L} K: sets sheet r-lats|11-27 head บันทึกเซ็ต, no cue (default)`);
  await closeSetsBtn(page);

  await collapseAll(page);
  await scrollPageEnd(page);
  if (takeShots && !dark && vw === 390) await shot(page, `${P}-end.png`);
  const fabCollapsed = await page.evaluate(() => {
    const fab = document.getElementById('calorie-fab-mus')?.getBoundingClientRect();
    const rows = [...document.querySelectorAll('#muscle-table tbody tr.mt-row')];
    const last = rows[rows.length - 1]?.getBoundingClientRect();
    const range = document.querySelector('.muscle-range-row')?.getBoundingClientRect();
    return { fabTop: fab?.top, lastBottom: last?.bottom, rangeBottom: range?.bottom };
  });
  assert(fabCollapsed.lastBottom <= fabCollapsed.fabTop - 2, `${L} K: collapsed last row ≤ fab.top-2`);
  assert(fabCollapsed.rangeBottom <= fabCollapsed.fabTop - 2,
    `${L} K: range-row ≤ fab.top-2 with the new tile (${fabCollapsed.rangeBottom} vs ${fabCollapsed.fabTop})`);

  await expandAll(page);
  await scrollPageEnd(page);
  if (takeShots && vw === 390) await shot(page, dark ? `${P}-fab-expanded-end-dark.png` : `${P}-fab-expanded-end.png`);
  const fabExp = await page.evaluate(() => {
    const host = document.getElementById('muscle-scroll');
    const fab = document.getElementById('calorie-fab-mus')?.getBoundingClientRect();
    const leaves = [...document.querySelectorAll('#muscle-table tbody tr.mt-row.is-leaf, #muscle-table tbody tr.mt-row:not(.is-group)')];
    const last = leaves[leaves.length - 1]?.getBoundingClientRect();
    const range = document.querySelector('.muscle-range-row')?.getBoundingClientRect();
    return {
      vscroll: host?.classList.contains('is-vscroll'),
      lastBottom: last?.bottom,
      fabTop: fab?.top,
      hostBottom: host?.getBoundingClientRect().bottom,
      rangeBottom: range?.bottom,
    };
  });
  assert(fabExp.vscroll, `${L} K: is-vscroll when expanded`);
  assert(fabExp.lastBottom <= fabExp.fabTop - 2, `${L} K: expanded leaf ≤ fab.top-2`);
  assert(fabExp.lastBottom <= fabExp.hostBottom + 0.5, `${L} K: leaf ≤ scroller bottom`);
  if (fabExp.rangeBottom != null) assert(fabExp.rangeBottom <= fabExp.fabTop - 2, `${L} K: expanded range-row ≤ fab.top-2`);
  await collapseAll(page);

  const exp = await expectedSuggest('default');
  await scrollTop0(page);
  const card = await page.evaluate(() => {
    const c = document.getElementById('muscle-suggest');
    const r = c.getBoundingClientRect();
    return {
      picks: [...c.querySelectorAll('[data-suggest-group]')].map((b) => b.getAttribute('data-suggest-group')),
      rect: { top: r.top, width: r.width, height: r.height },
    };
  });
  assert(stableStr(card.picks) === stableStr(exp.data.picks.map((p) => p.groupId)), `${L} K: picks = expectedSuggest('default')`);
  const bc = beforeMetrics?.page?.[String(vw)]?.suggest;
  if (!wk && bc) {
    assert(Math.abs(card.rect.top - bc.top) <= 2 && Math.abs(card.rect.height - bc.height) <= 2 && Math.abs(card.rect.width - bc.width) <= 2,
      `${L} K: suggest card rect ±2 of before (${JSON.stringify(card.rect)})`);
  }
  const bm = beforeMetrics?.page?.[String(vw)]?.mapTile;
  if (!wk && bm) {
    const t = await readTile(page);
    assert(Math.abs(t.mapRect.top - bm.top) <= 0.5 && Math.abs(t.mapRect.height - bm.height) <= 0.5 && Math.abs(t.mapRect.width - bm.width) <= 0.5,
      `${L} K: #muscle-map-tile rect = before (${JSON.stringify(t.mapRect)})`);
  }
}

/* ───────────────────────── L. photo regression ───────────────────────── */

async function photoRegression(engine, base, { device, takeShots = true, tag = 'photo', scheme = 'light' } = {}) {
  console.log(`\n=== ${tag} regression ===`);
  const L = tag;
  const app = await newApp(engine, base, exampleLocalData380({ variant: 'default' }), { device, scheme });
  const { page } = app;
  try {
    await scrollTableIntoView(page);
    await tapNameBtn(page, 'bg-chest');
    await page.waitForTimeout(150);
    const before = await page.evaluate(() => ({
      exp: document.querySelector('.mt-name-btn[data-node-id="bg-chest"]')?.getAttribute('aria-expanded'),
      collapsed: localStorage.getItem('pnote_muscle_collapsed'),
    }));
    assert(before.exp === 'true', `${L}: อก expanded before photo tap`);

    const pt = await page.evaluate(() => {
      const host = document.getElementById('muscle-scroll');
      const btn = document.querySelector('.mt-photo-btn[data-photo-row="r-chest-upper"]');
      if (!btn || !host) return null;
      const hr = host.getBoundingClientRect();
      const thead = host.querySelector('thead')?.getBoundingClientRect();
      let r = btn.getBoundingClientRect();
      if (r.top < (thead?.bottom ?? hr.top) + 2 || r.bottom > hr.bottom - 2) {
        host.scrollTop += r.top - ((thead?.bottom ?? hr.top) + 8);
        r = btn.getBoundingClientRect();
      }
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const top = document.elementFromPoint(x, y);
      const prev = btn.previousElementSibling;
      return {
        x, y,
        hit: top?.closest?.('.mt-photo-btn') === btn,
        siblingOfName: !!prev?.classList?.contains('mt-name-btn'),
        nested: !!btn.closest('.mt-name-btn'),
      };
    });
    assert(pt && pt.siblingOfName && !pt.nested, `${L}: .mt-photo-btn sibling after name`);
    assert(pt?.hit, `${L}: photo btn owns centre`);
    await page.touchscreen.tap(pt.x, pt.y);
    await waitShown(page, 'mphoto-overlay');
    const loaded = await page.waitForSelector('.mphoto-frame.is-loaded', { timeout: 3000 }).then(() => true).catch(() => false);
    await page.waitForTimeout(200);
    const viewer = await page.evaluate(() => ({
      title: document.getElementById('mphoto-title')?.textContent || '',
      src: document.getElementById('mphoto-img')?.getAttribute('src') || '',
      cap: document.getElementById('mphoto-body')?.textContent || '',
      take: !!document.querySelector('[data-mphoto-take]'),
      upExists: !!document.getElementById('mphoto-up-overlay'),
      upHidden: document.getElementById('mphoto-up-overlay')?.hidden === true,
      exp: document.querySelector('.mt-name-btn[data-node-id="bg-chest"]')?.getAttribute('aria-expanded'),
      collapsed: localStorage.getItem('pnote_muscle_collapsed'),
      regionHidden: document.getElementById('muscle-region-overlay')?.hidden === true,
      hasCue: !!document.querySelector('#mphoto-overlay .sets-cue'),
    }));
    assert(viewer.title.includes('อกบน'), `${L}: title อกบน`);
    assert(viewer.src.startsWith('data:image/png'), `${L}: src data:image/png`);
    assert(loaded, `${L}: frame loaded`);
    assert(/1\s*\/\s*2/.test(viewer.cap), `${L}: caption 1/2`);
    assert(viewer.exp === before.exp && viewer.collapsed === before.collapsed, `${L}: camera no toggle`);
    assert(viewer.regionHidden, `${L}: region hidden`);
    assert(!viewer.hasCue, `${L}: photo sets block has no cue`);

    await page.evaluate(() => document.querySelector('[data-mphoto-step="1"]')?.click());
    await page.waitForTimeout(200);
    const cap2 = await page.evaluate(() => document.getElementById('mphoto-body')?.textContent || '');
    assert(/2\s*\/\s*2/.test(cap2), `${L}: step → 2/2`);
    const html = await normalizePhotoSetsHtml(page);
    assert(!!beforeMetrics?.photoSetsHtml && html === beforeMetrics.photoSetsHtml, `${L}: photo sets-block HTML = before`);
    if (takeShots) await shot(page, scheme === 'dark' ? `${P}-photo-dark.png` : `${P}-photo.png`);
    assert(viewer.take, `${L}: take exists`);
    assert(viewer.upExists && viewer.upHidden, `${L}: up overlay hidden`);

    await page.evaluate(() => {
      document.querySelector('#mphoto-overlay .muscle-manage-head [data-close-overlay="mphoto-overlay"]')?.click();
    });
    await waitHidden(page, 'mphoto-overlay');

    await page.evaluate(() => {
      document.querySelector('.mt-photo-dot[data-photo-row="r-chest-upper"][data-photo-date="2026-11-30"]')?.click();
    });
    await waitShown(page, 'mphoto-overlay');
    const capDot = await page.evaluate(() => document.getElementById('mphoto-body')?.textContent || '');
    assert(/1\s*\/\s*2/.test(capDot), `${L}: day-dot 1/2`);
    await page.evaluate(() => {
      document.querySelector('#mphoto-overlay .muscle-manage-head [data-close-overlay="mphoto-overlay"]')?.click();
    });
    await waitHidden(page, 'mphoto-overlay');

    await tapNameBtn(page, 'bg-back');
    await page.waitForTimeout(120);
    await page.evaluate(() => {
      document.querySelector('.mt-photo-dot[data-photo-row="r-lats"][data-photo-date="2026-11-27"]')?.click();
    });
    await waitShown(page, 'muscle-sets-overlay');
    const setsCue = await page.evaluate(() => !!document.querySelector('#muscle-sets-overlay .sets-cue'));
    assert(!setsCue, `${L}: sets-only dot opens sets sheet (no cue)`);
    await page.evaluate(() => document.getElementById('muscle-sets-close')?.click());
    await waitHidden(page, 'muscle-sets-overlay');

    const blocked = page.__pnoteBlockedExternal?.() || {};
    const sum = (blocked.firebasestorage || 0) + (blocked.storageGoogleapis || 0)
      + (blocked.firestoreGoogleapis || 0) + (blocked.musclePhotos || 0) + (blocked.filesApi || 0);
    assert(sum === 0, `${L}: 0 storage/firestore/files (${JSON.stringify(blocked)})`);
    const fsStats = await page.evaluate(() => window.__PNOTE_SYNC_TEST__?.filesStats || {});
    assert(!fsStats.uploadThrows && !fsStats.deleteThrows, `${L}: 0 upload/delete calls`);
  } finally {
    await closeApp(app);
  }
}

/* ───────────────────────── Node-side checks ───────────────────────── */

async function nodeChecks() {
  const dTree = treeMod.normalizeMuscleTree(exampleLocalData380({ variant: 'default' }).calorie.muscleTree);
  const tTree = treeMod.normalizeMuscleTree(exampleLocalData380({ variant: 'targets' }).calorie.muscleTree);

  // Strict photo-button markup (379 I6).
  const html = treeMod.renderMuscleLogTableHtml(dTree, {
    todayKey: DATE_KEY,
    expandedIds: ['bg-chest', 'bg-back', 'bg-calves', 'bg-cardio'],
  });
  const strict = /^<button type="button" class="mt-photo-btn( is-empty)?" data-photo-row="[^"]+" aria-label="[^"]+" title="[^"]+">📷<\/button>$/;
  const btns = [...html.matchAll(/<button[^>]*class="mt-photo-btn[^"]*"[^>]*>[\s\S]*?<\/button>/g)];
  assert(btns.length > 0, `node: mt-photo-btn present (${btns.length})`);
  assert(btns.every((x) => strict.test(x[0])), 'node: strict mt-photo-btn shape');
  assert(btns.every((x) => {
    const idx = html.indexOf(x[0]);
    return html.slice(Math.max(0, idx - 10), idx).includes('</button>');
  }), 'node: mt-photo-btn follows </button>');

  // C7 byte identity vs 379 (corner label normalised per the §2.4 gate).
  const dates = [];
  for (let i = 0; i < 7; i += 1) {
    const [y, m, d] = DATE_KEY.split('-').map(Number);
    dates.push(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
  }
  const opts = { dates, selectedId: '', todayKey: DATE_KEY, expandAll: false, expandedIds: new Set() };
  const normCorner = (h) => h.replace('<span>พัก · 7 วัน</span></th>', '<span>พัก</span></th>');
  for (const [variant, tree] of [['default', dTree], ['targets', tTree]]) {
    const base379 = beforeMetrics?.tableHtml379?.[variant];
    const plain = treeMod.renderMuscleLogTableHtml(tree, opts);
    assert(!!base379 && normCorner(plain) === base379, `node C7: ${variant} table without volumeByGroup = 379 (corner label aside)`);

    const vol = volMod.groupVolumes(tree, DATE_KEY, { mode: '7d' });
    const volumeByGroup = new Map(vol.groups.filter((g) => g.row)
      .map((g) => [g.id, { html: `<span class="mt-vol" data-vol-group="${g.id}" aria-hidden="true">${g.text}</span>`, text: g.aria }]));
    const withVol = treeMod.renderMuscleLogTableHtml(tree, { ...opts, volumeByGroup });
    const a = normCorner(withVol).split(/(?=<tr\b)/);
    const b = (base379 || '').split(/(?=<tr\b)/);
    assert(a.length === b.length, `node C7: ${variant} same tr count with volumeByGroup (${a.length}/${b.length})`);
    const changed = a.map((chunk, i) => (chunk === b[i] ? null : i)).filter((i) => i != null);
    const changedAllCue = changed.every((i) => a[i].includes('has-vol') && /\bis-group\b/.test(a[i].slice(0, 200)));
    const expCue = vol.groups.filter((g) => g.row && !g.solo).length;
    assert(changedAllCue && changed.length === expCue,
      `node C7: ${variant} only group rows with a cue differ (${changed.length} changed, ${expCue} cues)`);
  }

  // Fixture expectations (§6.1) that the DOM checks lean on.
  const e = volMod.groupVolumes(tTree, DATE_KEY, { mode: '7d' });
  const t = (id) => e.groups.find((g) => g.id === id);
  assert(t('bg-chest')?.text === '8/16 เซ็ต' && t('bg-chest').ring === 50, 'node: อก 8/16 เซ็ต ring 50');
  assert(t('bg-back')?.text === '3/3 เซ็ต' && t('bg-back').met, 'node: หลัง 3/3 เซ็ต met');
  assert(t('bg-shoulders')?.text === '1/2 วัน', 'node: ไหล่ 1/2 วัน');
  assert(t('bg-glutes')?.text === '1 วัน' && t('bg-glutes').ring == null, 'node: ก้น 1 วัน (no ring)');
  assert(t('bg-abs')?.row === false, 'node: หน้าท้อง no row cue');
  assert(e.tileSub === '17 เซ็ต · ถึงเป้า 1/4 กลุ่ม', `node: tile sub (${e.tileSub})`);
  const ew = volMod.groupVolumes(tTree, DATE_KEY, { mode: 'week' });
  assert(ew.groups.find((g) => g.id === 'bg-chest')?.text === '4/16 เซ็ต', 'node: week อก 4/16 เซ็ต');

  // K: targets don't move the suggest card.
  const sd = suggestMod.suggestToday(exampleLocalData380({ variant: 'default' }).calorie.muscleTree, DATE_KEY);
  const st = suggestMod.suggestToday(exampleLocalData380({ variant: 'targets' }).calorie.muscleTree, DATE_KEY);
  assert(stableStr(sd) === stableStr(st), "node K: expectedSuggest('targets') deep-equals default");
  const fx = await expectedSuggest('default');
  assert(stableStr(fx.data) === stableStr(sd), "node K: expectedSuggest('default') = 380 default suggest");
  assert(FOLDABLE_GROUP_IDS.includes('bg-chest'), 'node: groups start collapsed (fixture pref)');
}

/* ───────────────────────── runSuite ───────────────────────── */

async function runSuite(engine, base, { width, height, scheme, device, takeShots = true }) {
  const wk = !!device;
  const vw = device?.viewport?.width || width;
  const vh = device?.viewport?.height || height;
  const dark = scheme === 'dark';
  const label = device ? `webkit-${vw}x${vh}-${scheme}` : `${width}x${height}-${scheme}`;
  const main390 = vw === 390 && !dark && !wk;
  const sfx = suffixFor(vw, dark);
  console.log(`\n=== ${label} ===`);

  // targets: B, C, D, E, (G + I, J, F) — WebKit: B, C1–C4, D, E subset, F3, J.
  {
    const app = await newApp(engine, base, exampleLocalData380({ variant: 'targets' }), { width, height, scheme, device });
    const { page } = app;
    try {
      const L = `${label} targets`;
      await checkBuild(page, `${L} B`);
      const exp = await expectedVolume('targets', DATE_KEY, '7d');
      await sectionC(page, L, { vw, wk, exp });
      if (!wk) checkColours(await colourAudit(page), `${L} C5 rows`);
      if (takeShots) {
        await collapseAll(page);
        await scrollTableIntoView(page);
        await shot(page, `${P}-rows${sfx}.png`);
      }
      await sectionD(page, L, { exp });
      await sectionE(page, L, { wk, takeShots, sfx, main390 });
      if (!wk) {
        await openWeek(page);
        checkColours(await colourAudit(page), `${L} C5 sheet`);
        await closeWeek(page, 'btn');
        await sectionG(page, L, { variant: 'targets', vw, vh, takeShots: takeShots && main390, withRollover: true });
      }
      await sectionJ(page, L, { vw });
      if (wk) {
        await sectionF3(page, L, { takeShots: false });
        await closeWeek(page, 'btn');
      } else {
        await sectionF(page, L, { takeShots: takeShots && main390, scheme });
      }
    } finally {
      await closeApp(app);
    }
  }

  // default: top / tiles shots, H, G (no targets key), K.
  {
    const app = await newApp(engine, base, exampleLocalData380({ variant: 'default' }), { width, height, scheme, device });
    const { page } = app;
    try {
      const L = `${label} default`;
      if (takeShots) {
        await scrollTop0(page);
        await shot(page, `${P}-top${sfx}.png`);
        if (vw === 390) {
          await page.evaluate(() => document.getElementById('muscle-map-tile')?.scrollIntoView({ block: 'center' }));
          await page.waitForTimeout(100);
          await shot(page, dark ? `${P}-tiles-dark.png` : `${P}-tiles.png`);
        }
      }
      await sectionH(page, L, { takeShots, dark, vw });
      if (!wk) await sectionG(page, L, { variant: 'default', vw, vh, takeShots: false, withRollover: false });
      if (wk) await sectionJ(page, L, { vw });
      await sectionK(page, L, { takeShots, dark, vw, wk });
    } finally {
      await closeApp(app);
    }
  }
}

function writePairs() {
  const keys = [
    'top', 'top-dark', 'top-430', 'rows', 'rows-dark', 'rows-430', 'rows-blank',
    'tiles', 'tiles-dark', 'photo', 'end', 'fab-expanded-end',
  ];
  keys.forEach((k) => {
    const bp = path.join(SHOTS, `${P}-before-${k}.png`);
    const ap = path.join(SHOTS, `${P}-${k}.png`);
    const out = path.join(SHOTS, `${P}-pair-${k}.png`);
    if (fs.existsSync(bp) && fs.existsSync(ap)) composePair(bp, ap, out);
    else console.log('skip pair missing', path.basename(out));
  });
}

async function main() {
  console.log('build:', BUILD, 'PINNED_ISO', PINNED_ISO, 'shots →', SHOTS);
  assert(Number(BUILD) >= 381, `build meta is 381+ (got ${BUILD})`);
  assert(!!beforeMetrics, 'before-metrics.json readable');
  assert(JSON.stringify(ALLOW_X_SCROLL) === beforeMetrics?.allowlist, 'ALLOW_X_SCROLL = before');
  await guarded('node checks', nodeChecks);

  const { server, base } = await startServer();
  const browser = await chromium.launch({ headless: true });
  let webkitNote = 'webkit not attempted';
  try {
    for (const scheme of ['light', 'dark']) {
      for (const [width, height] of [[390, 844], [430, 932]]) {
        const label = `${width}x${height}-${scheme}`;
        if (ONLY.length && !ONLY.includes(label)) continue;
        await guarded(label, () => runSuite(browser, base, { width, height, scheme, takeShots: true }));
      }
    }
    if (!ONLY.length || ONLY.includes('photo')) {
      await guarded('photo', () => photoRegression(browser, base, { takeShots: true, tag: 'photo' }));
      await guarded('photo-dark', () => photoRegression(browser, base, { takeShots: true, tag: 'photo-dark', scheme: 'dark' }));
    }

    console.log('\n=== webkit (M) ===');
    if (SKIP_WEBKIT) {
      webkitNote = 'webkit skipped (PNOTE_380_SKIP_WEBKIT=1)';
    } else {
      let wk = null;
      try {
        wk = await webkit.launch({ headless: true });
      } catch (err) {
        webkitNote = `webkit launch failed (best-effort): ${err?.message || err}`;
        console.error(webkitNote);
      }
      if (wk) {
        const before = failed;
        try {
          const device = devices['iPhone 15 Pro Max'];
          await guarded('webkit', () => runSuite(wk, base, {
            width: 430, height: 932, scheme: 'light', device, takeShots: false,
          }));
          await guarded('webkit-photo', () => photoRegression(wk, base, { device, takeShots: false, tag: 'webkit-photo' }));
        } finally {
          await wk.close();
        }
        const n = failed - before;
        webkitNote = n
          ? `webkit iPhone 15 Pro Max 430 light (B, C1–C4, D, E, F3, H, J, K, L): ${n} assertion(s) failed`
          : 'webkit iPhone 15 Pro Max 430 light (B, C1–C4, D, E, F3, H, J, K, L): ok';
      }
    }
  } finally {
    await browser.close();
    server.close();
  }

  const ext = external.firebasestorage + external.storageGoogleapis + external.firestoreGoogleapis
    + external.musclePhotos + external.filesApi + (external.other || 0);
  assert(external.pages > 0 && ext === 0, `suite: 0 Storage/Firestore/files (${JSON.stringify(external)})`);
  assert(external.uploadThrows === 0 && external.deleteThrows === 0, 'suite: 0 upload/delete throws');

  writePairs();
  const noteDir = process.env.PNOTE_SHOTS_DIR ? path.resolve(ROOT, process.env.PNOTE_SHOTS_DIR) : PLAN_DIR;
  fs.mkdirSync(noteDir, { recursive: true });
  fs.writeFileSync(path.join(noteDir, 'webkit-note.txt'), `${webkitNote}\n`);
  console.log('\nwebkit-note:', webkitNote);
  console.log(`\n${passed} ok / ${failed} fail`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
