/**
 * Build 377 Phase 2 + 3 — muscle page structure + แนะนำวันนี้.
 * Plan: .tmp-artifacts/b377-plan/plan.md §6.3 B–G, §6.5.
 * Fake remote only. Clock via pin-page-clock (never page.clock).
 * PINNED_ISO 2026-11-30T04:00:00.000Z → 11:00 ICT.
 *
 *   node scripts/test-muscle-377.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ROOT,
  FRONTEND,
  SHOTS,
  BUILD,
  PINNED_ISO,
  DATE_KEY,
  ALLOW_X_SCROLL,
  exampleLocalData377,
  startServer,
  boot377,
  waitReady,
  openMuscle,
  scrollTableIntoView,
  tapNameBtn,
  shot,
  applyDarkBody,
  auditOverflowAndType,
  composePair,
  expectedSuggest,
  chromium,
  webkit,
  devices,
} from './muscle-377-fixture.mjs';
import { repinPageDate } from './pin-page-clock.mjs';

const PLAN_DIR = process.env.PNOTE_SHOTS_DIR
  ? path.resolve(ROOT, process.env.PNOTE_SHOTS_DIR)
  : path.join(ROOT, '.tmp-artifacts/b377-plan');
const NEXT_DAY_ISO = '2026-12-01T04:00:00.000Z';
const AUDIT_ROOTS = ['#board-topbar', '#calorie-muscle-sheet', '#calorie-topnav'];

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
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

/* ───────────────────────── shared page helpers ───────────────────────── */

async function gotoApp(page, base, scheme) {
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await waitReady(page);
  if (scheme === 'dark') await applyDarkBody(page);
}

async function scrollTop0(page) {
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    const host = document.getElementById('muscle-scroll');
    if (host) { host.scrollTop = 0; host.scrollLeft = 0; }
  });
  await page.waitForTimeout(80);
}

async function scrollPageEnd(page, { host = true } = {}) {
  await page.evaluate((h) => {
    const el = document.getElementById('muscle-scroll');
    if (h && el) el.scrollTop = el.scrollHeight;
    const scroller = document.scrollingElement || document.documentElement;
    scroller.scrollTop = scroller.scrollHeight;
  }, host);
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

async function isVisible(page, sel) {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el || el.hidden || el.closest('[hidden]')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    return el.getClientRects().length > 0;
  }, sel);
}

async function waitHidden(page, id, timeout = 5000) {
  await page.waitForFunction((i) => document.getElementById(i)?.hidden === true, id, { timeout });
}

async function waitShown(page, id, timeout = 5000) {
  await page.waitForSelector(`#${id}:not([hidden])`, { timeout });
}

async function switchPaneAwayAndBack(page) {
  await page.click('#dock-calorie-log-btn');
  await page.waitForFunction(() => document.getElementById('calorie-muscle-sheet')?.hidden === true, null, { timeout: 8000 });
  await openMuscle(page);
  await page.waitForTimeout(120);
}

/** Settle the pane (initial layout fold / pin restore), deliver remote, wait. */
async function settle(page) {
  await page.waitForFunction(
    () => (window.__PNOTE_SYNC_TEST__?.app?.pendingCount?.() ?? 0) === 0,
    null,
    { timeout: 8000 },
  ).catch(() => null);
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.deliverNow());
  await page.waitForTimeout(500);
}

/** S0-style snapshot: local muscleTree subset + pending writes + remote. Stable key order. */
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
      };
    };
    let local = null;
    try { local = JSON.parse(localStorage.getItem('pnote_local_data') || 'null'); } catch { /* */ }
    const hook = window.__PNOTE_SYNC_TEST__;
    return {
      local: sub(local?.calorie?.muscleTree),
      mem: sub(hook.app.getCalorie()?.muscleTree),
      pending: localStorage.getItem('pnote_pending_writes') || '',
      remote: stable(hook.getRemote()),
    };
  });
}

function diffState(a, b, { keys = ['cells', 'sets', 'moveLog', 'movePlan', 'cellNotes'], pending = true, remote = true } = {}) {
  const out = [];
  keys.forEach((k) => {
    if (a.local[k] !== b.local[k]) out.push(`local.${k}`);
    if (a.mem[k] !== b.mem[k]) out.push(`mem.${k}`);
  });
  if (pending && a.pending !== b.pending) out.push('pending_writes');
  if (remote && a.remote !== b.remote) out.push('remote');
  return out;
}

/* ───────────────────────── measurement helpers ───────────────────────── */

async function measureRows(page) {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll('#muscle-table tbody tr.mt-row')];
    return rows.map((tr) => {
      const th = tr.querySelector('th');
      const tds = [...tr.querySelectorAll('td')];
      const thR = th?.getBoundingClientRect();
      const words = [...tr.querySelectorAll('.mt-name-text .mt-w')];
      return {
        id: tr.dataset.nodeId || th?.dataset?.nodeId || '',
        cls: tr.className,
        isDay: tr.classList.contains('mt-day-row'),
        h: thR?.height || 0,
        tdHs: tds.map((td) => td.getBoundingClientRect().height),
        wordsSingle: words.every((w) => w.getClientRects().length === 1),
      };
    });
  });
}

async function assertEqualHeights(page, label) {
  const rows = await measureRows(page);
  let bad = 0;
  rows.forEach((r) => r.tdHs.forEach((h) => { if (Math.abs(h - r.h) > 0.5) bad += 1; }));
  assert(rows.length > 0 && bad === 0, `${label}: th/td heights equal (mismatches ${bad})`);
}

async function assertTiny(page, label, roots = AUDIT_ROOTS, vw) {
  const audit = await auditOverflowAndType(page, roots, vw);
  assert((audit.tiny || []).length === 0, `${label}: tiny text = 0 (got ${JSON.stringify(audit.tiny?.slice(0, 4))})`);
  assert((audit.overflow || []).length === 0, `${label}: 0 overflow (got ${JSON.stringify(audit.overflow?.slice(0, 3))})`);
  return audit;
}

/** B7 size check: visible interactive elements in the pane (table content only inside the visible scroller). */
async function targetSizes(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const sheet = document.getElementById('calorie-muscle-sheet');
    const host = document.getElementById('muscle-scroll');
    const hostR = host?.getBoundingClientRect();
    const inR = (x, y, r) => r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    const shown = (el) => {
      if (!el || el.hidden || el.closest('[hidden]')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      return el.getClientRects().length > 0;
    };
    const bad = [];
    let checked = 0;
    const check = (el, kind) => {
      if (!shown(el)) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      if (cx < 0 || cx > vw || cy < 0 || cy > vh) return;
      if (host?.contains(el) && !inR(cx, cy, hostR)) return;
      checked += 1;
      if (r.width < 43.5 || r.height < 43.5) {
        bad.push({
          kind,
          id: el.id || el.dataset?.nodeId || el.dataset?.markNode || el.dataset?.date || '',
          cls: String(el.className?.baseVal ?? el.className).slice(0, 36),
          w: Math.round(r.width * 10) / 10,
          h: Math.round(r.height * 10) / 10,
        });
      }
    };
    sheet?.querySelectorAll('button, a, input, [role=switch], td[data-day-sum]').forEach((el) => check(el, 'pane'));
    check(document.getElementById('calorie-fab-mus'), 'fab');
    document.querySelectorAll('.ctn-panes .ctn-btn').forEach((el) => check(el, 'ctn'));
    return { checked, bad: bad.slice(0, 10) };
  });
}

/** B7 hit test: elementFromPoint at the centre resolves to the element (or inside it). */
async function hitTest(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rectOf = (el) => (el && !el.hidden && !el.closest('[hidden]') && el.getClientRects().length
      ? el.getBoundingClientRect() : null);
    const fabR = rectOf(document.getElementById('calorie-fab-mus'));
    const navR = rectOf(document.getElementById('calorie-topnav'));
    const topR = rectOf(document.getElementById('board-topbar'));
    const host = document.getElementById('muscle-scroll');
    const hostR = rectOf(host);
    const theadR = rectOf(host?.querySelector('thead'));
    const nameTh = host?.querySelector('tbody tr.mt-row th.mt-row-name');
    const nameRight = nameTh ? nameTh.getBoundingClientRect().right : 0;
    const inR = (x, y, r) => r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    const counts = {};
    const bad = [];
    const test = (el, kind, { xFrac = 0.5, inTable = false, dateCell = false } = {}) => {
      const r = rectOf(el);
      if (!r || r.width < 1 || r.height < 1) return;
      const x = r.left + r.width * xFrac;
      const y = r.top + r.height / 2;
      if (x < 0 || x > vw || y < 0 || y > vh) return;
      if (inR(x, y, fabR) || inR(x, y, navR) || inR(x, y, topR)) return;
      if (inTable) {
        if (!inR(x, y, hostR)) return;
        if (theadR && y <= theadR.bottom + 1) return;
        if (dateCell && x <= nameRight + 1) return;
      }
      counts[kind] = (counts[kind] || 0) + 1;
      const top = document.elementFromPoint(x, y);
      if (!(top === el || el.contains(top))) {
        bad.push({
          kind,
          id: el.id || el.dataset?.nodeId || el.dataset?.suggestGroup || el.dataset?.markNode || '',
          date: el.dataset?.date || '',
          got: `${top?.tagName || ''}.${String(top?.className?.baseVal ?? top?.className ?? '').slice(0, 40)}#${top?.id || ''}`,
        });
      }
    };
    document.querySelectorAll('.muscle-toolbar button').forEach((el) => test(el, 'toolbar'));
    document.querySelectorAll('#muscle-suggest [data-suggest-group]').forEach((el) => test(el, 'pick'));
    document.querySelectorAll('#muscle-suggest [data-suggest-why]').forEach((el) => test(el, 'why'));
    test(document.getElementById('muscle-map-tile'), 'tile', { xFrac: 0.25 });
    test(document.getElementById('muscle-legend-edit'), 'legendEdit');
    test(document.getElementById('muscle-load-older'), 'loadOlder');
    host?.querySelectorAll('.mt-name-btn').forEach((el) => test(el, 'name', { inTable: true }));
    host?.querySelectorAll('.mt-photo-btn').forEach((el) => test(el, 'photo', { inTable: true }));
    // Marked cells skipped on purpose: their 376 photo dot owns the centre (plan §9 R4).
    host?.querySelectorAll('.mt-mark-btn').forEach((el) => {
      if ((el.textContent || '').trim()) return;
      if (el.closest('td')?.querySelector('.mt-photo-dot')) return;
      test(el, 'mark', { inTable: true, dateCell: true });
    });
    return { counts, bad: bad.slice(0, 10) };
  });
}

function addCounts(acc, counts) {
  Object.entries(counts || {}).forEach(([k, n]) => { acc[k] = (acc[k] || 0) + n; });
}

/* ───────────────────────── Node string checks (E8) ───────────────────────── */

async function nodeStringChecks() {
  const m = await import(pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + `?v=${BUILD}`);
  const tree = m.normalizeMuscleTree(exampleLocalData377().calorie.muscleTree);
  const html = m.renderMuscleLogTableHtml(tree, {
    todayKey: DATE_KEY,
    expandedIds: ['bg-chest', 'bg-back', 'bg-calves', 'bg-cardio'],
  });
  const strict = /^<button type="button" class="mt-photo-btn( is-empty)?" data-photo-row="[^"]+" aria-label="[^"]+" title="[^"]+">📷<\/button>$/;
  const btns = [...html.matchAll(/<button[^>]*class="mt-photo-btn[^"]*"[^>]*>[\s\S]*?<\/button>/g)];
  assert(btns.length > 0, `node: mt-photo-btn present (${btns.length})`);
  const badShape = btns.filter((x) => !strict.test(x[0]));
  assert(badShape.length === 0, `node: every mt-photo-btn matches strict markup (bad ${badShape.length}: ${badShape[0]?.[0]?.slice(0, 120) || ''})`);
  const notSibling = btns.filter((x) => html.slice(Math.max(0, (x.index ?? 0) - 9), x.index ?? 0) !== '</button>');
  assert(notSibling.length === 0, `node: every mt-photo-btn directly follows </button> (bad ${notSibling.length})`);
  assert(/<th class="mt-col-date is-today"[^>]*aria-current="date"/.test(html), 'node: today th has aria-current="date"');
}

/* ───────────────────────── B. page suite ───────────────────────── */

async function runSuite(browserEngine, { width, height, scheme, device, takeShots = true }) {
  const vw = device?.viewport?.width || width;
  const vh = device?.viewport?.height || height;
  const is390 = vw === 390;
  const is430 = vw === 430;
  const dark = scheme === 'dark';
  const label = `${vw}x${vh}-${scheme}${device ? '-device' : ''}`;
  console.log('\n===', label, '===');
  const { context, page } = await boot377(browserEngine, exampleLocalData377(), {
    width, height, colorScheme: scheme, device,
  });
  const { server, base } = await startServer();
  try {
    await gotoApp(page, base, scheme);

    // B1 build + module versions
    const buildMeta = await page.evaluate(() => document.querySelector('meta[name="pnote-build"]')?.content);
    assert(buildMeta === BUILD, `${label}: build meta ${BUILD} (got ${buildMeta})`);
    const iconOk = await page.evaluate(async (b) => {
      const res = await fetch(`/js/app-icons.js?v=${b}`);
      return /ICON_ASSET_V = '\d+'/.test(await res.text());
    }, BUILD);
    assert(iconOk, `${label}: ICON_ASSET_V is set`);

    await openMuscle(page);
    await scrollTop0(page);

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

    // B2 order
    const order = await page.evaluate(() => {
      const sels = ['#muscle-suggest', '#muscle-plan-today', '.muscle-toolbar', '#muscle-scroll',
        '#muscle-map-tile', '.muscle-legend-card', '.muscle-range-row'];
      const list = sels.map((sel) => {
        const el = document.querySelector(sel);
        const vis = el && !el.hidden && el.getClientRects().length > 0;
        return { sel, vis, top: vis ? el.getBoundingClientRect().top : null };
      });
      const card = document.getElementById('muscle-body-card');
      const map = document.getElementById('muscle-body-map');
      const mapVisible = !!map && !map.closest('[hidden]') && map.getClientRects().length > 0
        && map.getBoundingClientRect().height > 0;
      return {
        list,
        cardInOverlay: !!card?.closest('#muscle-map-overlay'),
        cardInSheet: !!card?.closest('#calorie-muscle-sheet'),
        mapVisible,
      };
    });
    const shownOrder = order.list.filter((x) => x.vis);
    const planVisible = order.list.find((x) => x.sel === '#muscle-plan-today')?.vis;
    assert(!planVisible, `${label}: plan strip hidden with no plan`);
    assert(shownOrder.length === 6, `${label}: 6 page blocks visible (got ${shownOrder.map((x) => x.sel).join(',')})`);
    const increasing = shownOrder.every((x, i) => i === 0 || x.top > shownOrder[i - 1].top);
    assert(increasing, `${label}: block tops strictly increase (${shownOrder.map((x) => `${x.sel}@${Math.round(x.top)}`).join(' < ')})`);
    assert(order.cardInOverlay && !order.cardInSheet, `${label}: #muscle-body-card inside #muscle-map-overlay only`);
    assert(!order.mapVisible, `${label}: no #muscle-body-map visible on page`);

    // B3 above the fold
    const fold = await page.evaluate(({ nRows }) => {
      const nav = document.getElementById('calorie-topnav');
      const navTop = nav ? nav.getBoundingClientRect().top : window.innerHeight;
      const rect = (el) => (el ? el.getBoundingClientRect() : null);
      const card = rect(document.getElementById('muscle-suggest'));
      const toolbarEl = document.querySelector('.muscle-toolbar');
      const toolbar = rect(toolbarEl);
      const thead = rect(document.querySelector('#muscle-table thead'));
      const day = rect(document.querySelector('#muscle-table tbody tr.mt-day-row'));
      const groups = [...document.querySelectorAll('#muscle-table tbody tr.mt-row.is-group')]
        .filter((tr) => tr.getClientRects().length).slice(0, nRows).map((tr) => tr.getBoundingClientRect().bottom);
      const btnTops = [...toolbarEl.querySelectorAll('button')]
        .filter((b) => !b.hidden && b.getClientRects().length)
        .map((b) => b.getBoundingClientRect().top);
      return {
        navTop,
        cardBottom: card?.bottom,
        cardH: card?.height,
        toolbarBottom: toolbar?.bottom,
        theadBottom: thead?.bottom,
        dayBottom: day?.bottom,
        groups,
        btnTops,
        tbSw: toolbarEl.scrollWidth,
        tbCw: toolbarEl.clientWidth,
      };
    }, { nRows: is430 ? 6 : 4 });
    const nRows = is430 ? 6 : 4;
    assert(fold.cardBottom <= fold.navTop + 0.5, `${label}: card above fold (${fold.cardBottom} ≤ ${fold.navTop})`);
    assert(fold.toolbarBottom <= fold.navTop + 0.5, `${label}: toolbar above fold`);
    assert(fold.theadBottom <= fold.navTop + 0.5, `${label}: thead above fold`);
    assert(fold.dayBottom <= fold.navTop + 0.5, `${label}: เล่นหลัก row above fold`);
    assert(fold.groups.length === nRows && fold.groups.every((b) => b <= fold.navTop + 0.5),
      `${label}: first ${nRows} group rows above fold (${fold.groups.map(Math.round).join(',')} vs ${Math.round(fold.navTop)})`);
    assert(fold.cardH <= 124 + 0.5, `${label}: card ≤124px tall (got ${fold.cardH})`);
    assert(fold.btnTops.length === 4 && fold.btnTops.every((t) => Math.abs(t - fold.btnTops[0]) <= 0.5),
      `${label}: toolbar one row of 4 (${fold.btnTops.map(Math.round).join(',')})`);
    assert(fold.tbSw <= fold.tbCw, `${label}: toolbar scrollWidth ≤ clientWidth (${fold.tbSw}/${fold.tbCw})`);

    // B8 card not clipped (40-char calves name) + doc width
    const cardClip = await page.evaluate(() => {
      const card = document.getElementById('muscle-suggest');
      const cr = card.getBoundingClientRect();
      const bad = [];
      const els = [...card.querySelectorAll('.ms-pick, .ms-pick b, .ms-pick small, .ms-wait, .ms-wait > span')];
      els.forEach((el) => {
        const r = el.getBoundingClientRect();
        if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) bad.push({ cls: el.className, sw: el.scrollWidth, cw: el.clientWidth, t: el.textContent.slice(0, 20) });
        if (r.left < cr.left - 0.5 || r.right > cr.right + 0.5) bad.push({ cls: el.className, kind: 'outside-card', t: el.textContent.slice(0, 20) });
      });
      return { n: els.length, bad: bad.slice(0, 6) };
    });
    assert(cardClip.n > 0 && cardClip.bad.length === 0, `${label}: card picks/waits not clipped (${JSON.stringify(cardClip.bad)})`);
    const docW = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: window.innerWidth }));
    assert(docW.sw <= docW.vw + 0.5, `${label}: doc scrollWidth ≤ vw (${docW.sw}/${docW.vw})`);

    // B6 + B8 collapsed
    await assertTiny(page, `${label} collapsed`, AUDIT_ROOTS, vw);

    // B7 at page top
    const hits = {};
    const hitBad = [];
    const sizeBad = [];
    const runTargets = async (frame) => {
      const h = await hitTest(page);
      addCounts(hits, h.counts);
      h.bad.forEach((b) => hitBad.push({ frame, ...b }));
      const s = await targetSizes(page);
      s.bad.forEach((b) => sizeBad.push({ frame, ...b }));
    };
    await runTargets('top');

    if (takeShots) {
      if (is390 && !dark) await shot(page, '52x-muscle-p2-top.png');
      if (is390 && dark) await shot(page, '52x-muscle-p2-top-dark.png');
      if (is430 && !dark) await shot(page, '52x-muscle-p2-top-430.png');
    }

    // B4 date columns (table framed)
    await scrollTableIntoView(page);
    const cols = await page.evaluate(() => {
      const host = document.getElementById('muscle-scroll');
      const hr = host.getBoundingClientRect();
      const ths = [...document.querySelectorAll('#muscle-table thead th.mt-col-date')];
      const tds = [...document.querySelectorAll('#muscle-table tbody td.mt-cell')]
        .filter((td) => td.getClientRects().length && td.getBoundingClientRect().width > 0);
      const nameTh = document.querySelector('#muscle-table tbody tr.mt-row th.mt-row-name');
      const nr = nameTh.getBoundingClientRect();
      const full = ths.filter((th) => {
        const r = th.getBoundingClientRect();
        return r.left >= nr.right - 0.5 && r.right <= hr.right + 0.5;
      }).length;
      const fsOf = (sel) => [...document.querySelectorAll(sel)].map((el) => parseFloat(getComputedStyle(el).fontSize));
      const todayTh = document.querySelector('#muscle-table thead th.mt-col-date.is-today');
      const todayKey = todayTh?.dataset.date;
      const ths2 = ths.map((th) => th.dataset.date);
      const ydayKey = ths2[ths2.indexOf(todayKey) + 1] || ths2[ths2.indexOf(todayKey) - 1];
      let row = null;
      for (const tr of document.querySelectorAll('#muscle-table tbody tr.mt-row.is-group')) {
        const t = tr.querySelector(`td[data-date="${todayKey}"]`);
        const y = tr.querySelector(`td[data-date="${ydayKey}"]`);
        if (t && y && !t.classList.contains('is-hit') && !y.classList.contains('is-hit')) { row = { t, y, id: tr.dataset.nodeId || '' }; break; }
      }
      const bg = (el) => (el ? getComputedStyle(el).backgroundColor : '');
      return {
        thW: ths.map((th) => th.getBoundingClientRect().width),
        tdW: tds.map((td) => td.getBoundingClientRect().width),
        nameW: nr.width,
        full,
        wd: fsOf('#muscle-table .mt-col-wd'),
        dm: fsOf('#muscle-table .mt-col-dm'),
        todayAria: todayTh?.getAttribute('aria-current'),
        todayThBg: bg(todayTh),
        todayTdBg: bg(row?.t),
        ydayTdBg: bg(row?.y),
        row: row?.id || '',
      };
    });
    const badTh = cols.thW.filter((w) => Math.abs(w - 44) > 0.5);
    const badTd = cols.tdW.filter((w) => Math.abs(w - 44) > 0.5);
    assert(cols.thW.length > 0 && badTh.length === 0, `${label}: date th 44±0.5 (bad ${JSON.stringify(badTh.slice(0, 4))})`);
    assert(cols.tdW.length > 0 && badTd.length === 0, `${label}: visible td.mt-cell 44±0.5 (bad ${JSON.stringify(badTd.slice(0, 4))})`);
    if (is390) assert(Math.abs(cols.nameW - 206) <= 0.5, `${label}: name block 206±0.5 (got ${cols.nameW})`);
    if (is430) assert(cols.nameW <= 246 + 0.5, `${label}: name block ≤246 (got ${cols.nameW})`);
    const minFull = is430 ? 5 : 4;
    assert(cols.full >= minFull, `${label}: ≥${minFull} full date columns (got ${cols.full})`);
    assert(cols.wd.length > 0 && cols.wd.every((f) => f >= 11.95), `${label}: .mt-col-wd ≥12 (min ${Math.min(...cols.wd)})`);
    assert(cols.dm.length > 0 && cols.dm.every((f) => f >= 12.95), `${label}: .mt-col-dm ≥13 (min ${Math.min(...cols.dm)})`);
    assert(cols.todayAria === 'date', `${label}: today th aria-current="date"`);
    assert(cols.row && cols.todayThBg === cols.todayTdBg, `${label}: today th bg = today td bg (${cols.todayThBg} / ${cols.todayTdBg} row ${cols.row})`);
    assert(cols.row && cols.todayTdBg !== cols.ydayTdBg, `${label}: today td bg ≠ yesterday td bg (${cols.todayTdBg} / ${cols.ydayTdBg})`);

    // B5 เล่นหลัก
    const dayRow = await page.evaluate(() => {
      const cells = [...document.querySelectorAll('#muscle-table tr.mt-day-row td.mt-day-cell')];
      const bad = [];
      let chips = 0;
      cells.forEach((td) => {
        const gs = [...td.querySelectorAll('.mt-day-g')];
        chips += gs.length;
        if (gs.length > 2) bad.push({ date: td.dataset.date, kind: 'chips>2', n: gs.length });
        if (gs.length && td.dataset.daySum !== '1') bad.push({ date: td.dataset.date, kind: 'no-data-day-sum' });
        const tr = td.getBoundingClientRect();
        gs.forEach((g) => {
          const fs = parseFloat(getComputedStyle(g).fontSize);
          const r = g.getBoundingClientRect();
          if (fs < 11.95) bad.push({ date: td.dataset.date, kind: 'fs', fs });
          if (g.scrollWidth > g.clientWidth + 1) bad.push({ date: td.dataset.date, kind: 'clipped', sw: g.scrollWidth, cw: g.clientWidth, t: g.textContent });
          if (r.left < tr.left - 0.5 || r.right > tr.right + 0.5 || r.top < tr.top - 0.5 || r.bottom > tr.bottom + 0.5) {
            bad.push({ date: td.dataset.date, kind: 'outside-cell', t: g.textContent });
          }
        });
      });
      return { chips, bad: bad.slice(0, 6) };
    });
    assert(dayRow.chips > 0, `${label}: เล่นหลัก chips present (${dayRow.chips})`);
    assert(dayRow.bad.length === 0, `${label}: เล่นหลัก chips ≥12, ≤2, unclipped, in cell, data-day-sum (${JSON.stringify(dayRow.bad)})`);

    await page.evaluate(() => {
      const t = document.getElementById('action-toast');
      if (t) { t.hidden = true; t.classList.remove('visible'); }
    });
    // Build 398: tapping a day summary opens the day's detail sheet.
    const dayBefore = await snapState(page);
    await page.locator('#muscle-scroll tr.mt-day-row td.mt-day-cell.is-today').tap();
    await page.waitForTimeout(150);
    const daySheet = await page.evaluate(() => {
      const ov = document.getElementById('muscle-sets-overlay');
      const body = document.getElementById('muscle-sets-body');
      const cs = ov ? getComputedStyle(ov) : null;
      return {
        visible: !!ov && !ov.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && ov.getClientRects().length > 0,
        dialog: ov?.querySelector('[role="dialog"]')?.getAttribute('aria-modal') === 'true',
        title: document.getElementById('muscle-sets-title')?.textContent || '',
        msg: body?.innerText || '',
      };
    });
    assert(daySheet.visible && daySheet.dialog && daySheet.msg.includes('อก'),
      `${label}: today day-cell tap shows summary sheet (${daySheet.msg.slice(0, 60)})`);
    assert(daySheet.title.includes('30/11'), `${label}: day summary sheet shows today's date (${daySheet.title})`);
    await page.locator('#muscle-sets-close').tap();
    await waitHidden(page, 'muscle-sets-overlay');
    assert(!(await isVisible(page, '#muscle-sets-overlay')) && !(await isVisible(page, '#muscle-sets-backdrop')),
      `${label}: closing day summary hides sheet and backdrop`);
    const dayDiff = diffState(dayBefore, await snapState(page));
    assert(dayDiff.length === 0, `${label}: opening and closing day summary writes nothing (${dayDiff.join(',')})`);
    await page.evaluate(() => {
      const t = document.getElementById('action-toast');
      if (t) { t.hidden = true; t.classList.remove('visible'); }
    });

    // B10 rows (collapsed)
    let rows = await measureRows(page);
    const dayM = rows.find((r) => r.isDay);
    assert(dayM && dayM.h >= 43.5, `${label}: day row ≥44 (got ${dayM?.h})`);
    rows.filter((r) => !r.isDay).forEach((r) => {
      if (r.h > 48.5) {
        assert(r.wordsSingle, `${label}: wrapped row ${r.id || r.cls} ≥48 with single-rect .mt-w (h ${r.h})`);
      } else {
        assert(Math.abs(r.h - 48) <= 0.5, `${label}: row ${r.id || r.cls} 48±0.5 (got ${r.h})`);
      }
    });
    await assertEqualHeights(page, `${label} collapsed`);

    const cardio = await page.evaluate(() => {
      const tr = document.querySelector('tr.is-cardio.is-group');
      const name = tr?.querySelector('.mt-name-text');
      return name ? { lines: name.getClientRects().length, h: name.getBoundingClientRect().height } : null;
    });
    assert(cardio && cardio.lines === 1 && cardio.h <= 23, `${label}: คาร์ดิโอ one line (${JSON.stringify(cardio)})`);

    await runTargets('table-collapsed');
    if (takeShots && is390) await shot(page, `52x-muscle-p2-collapsed${dark ? '-dark' : ''}.png`);

    // B10 real touchscreen tap on อก (no blur before measuring)
    const chestPt = await page.evaluate(() => {
      const btn = document.querySelector('.mt-name-btn[data-node-id="bg-chest"]');
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      const x = r.left + Math.min(r.width / 2, 60);
      const y = r.top + r.height / 2;
      const top = document.elementFromPoint(x, y);
      return { x, y, exp: btn.getAttribute('aria-expanded'), hit: top?.closest?.('.mt-name-btn') === btn };
    });
    assert(chestPt && chestPt.exp === 'false', `${label}: อก starts collapsed`);
    assert(chestPt && chestPt.hit, `${label}: อก name btn owns its tap point`);
    if (chestPt?.hit) await page.touchscreen.tap(chestPt.x, chestPt.y);
    else await tapNameBtn(page, 'bg-chest');
    await page.waitForTimeout(300);
    const afterTap = await page.evaluate(() => {
      const root = document.getElementById('muscle-scroll');
      const btn = document.querySelector('.mt-name-btn[data-node-id="bg-chest"]');
      const chev = btn?.querySelector('.mt-chev');
      const th = document.querySelector('th.mt-row-name[data-node-id="bg-chest"]');
      const outlines = [];
      root.querySelectorAll('.mt-name-btn, th.mt-row-name, tr').forEach((el) => {
        const cs = getComputedStyle(el);
        if (cs.outlineStyle !== 'none' && cs.outlineWidth !== '0px') outlines.push(String(el.className).slice(0, 40));
      });
      const controls = (btn?.getAttribute('aria-controls') || '').split(/\s+/).filter(Boolean);
      return {
        exp: btn?.getAttribute('aria-expanded'),
        transform: chev ? getComputedStyle(chev).transform : '',
        missing: controls.filter((id) => !document.getElementById(id)),
        outlines: outlines.slice(0, 4),
        fv: root.querySelectorAll(':focus-visible').length,
        inset: th ? getComputedStyle(th).boxShadow.includes('inset') : false,
      };
    });
    assert(afterTap.exp === 'true', `${label}: real tap → อก aria-expanded true`);
    assert(afterTap.missing.length === 0, `${label}: aria-controls ids exist`);
    assert(/matrix\(0[,\s]+1[,\s]+-1[,\s]+0/.test(afterTap.transform), `${label}: chevron rotated (got ${afterTap.transform})`);
    assert(afterTap.outlines.length === 0, `${label}: no outline after real tap (${JSON.stringify(afterTap.outlines)})`);
    assert(afterTap.fv === 0, `${label}: no :focus-visible after real tap`);
    assert(!afterTap.inset, `${label}: no inset shadow after real tap`);

    await scrollTableIntoView(page);
    await runTargets('table-chest-open');
    if (takeShots && is390) await shot(page, `52x-muscle-p2-expanded${dark ? '-dark' : ''}.png`);
    if (takeShots && is430 && !dark) await shot(page, '52x-muscle-p2-expanded-430.png');

    // Expanded-all: heights, text, targets, FAB
    await expandAll(page);
    await assertEqualHeights(page, `${label} expanded-all`);
    await assertTiny(page, `${label} expanded-all`, AUDIT_ROOTS, vw);
    await scrollTableIntoView(page);
    await runTargets('table-expanded-all');
    await page.evaluate(() => {
      const host = document.getElementById('muscle-scroll');
      if (host) host.scrollTop = host.scrollHeight;
    });
    await page.waitForTimeout(100);
    const fabExp = await page.evaluate(() => {
      const host = document.getElementById('muscle-scroll');
      const fab = document.getElementById('calorie-fab-mus');
      const nav = document.getElementById('calorie-topnav');
      const last = document.querySelector('#muscle-table tbody tr:last-child');
      return {
        vscroll: host?.classList.contains('is-vscroll'),
        lastBottom: last?.getBoundingClientRect().bottom,
        fabTop: fab?.getBoundingClientRect().top,
        navTop: nav?.getBoundingClientRect().top ?? Infinity,
        hostBottom: host?.getBoundingClientRect().bottom,
      };
    });
    assert(fabExp.vscroll, `${label}: is-vscroll when expanded`);
    assert(fabExp.lastBottom <= fabExp.fabTop - 2 + 0.5, `${label}: expanded last leaf ≤ fab.top−2 (${fabExp.lastBottom} vs ${fabExp.fabTop})`);
    assert(fabExp.lastBottom <= fabExp.navTop + 0.5, `${label}: expanded last leaf ≤ nav.top`);
    assert(fabExp.lastBottom <= fabExp.hostBottom + 0.5, `${label}: expanded last leaf ≤ scroller.bottom (${fabExp.lastBottom} vs ${fabExp.hostBottom})`);

    if (takeShots && is390 && !dark) {
      // All open (collapse first so the label is honest), both scrollers at the end.
      await expandAll(page);
      const allOpen = await page.evaluate(() => [...document.querySelectorAll('.mt-name-btn[data-group-toggle="1"]')]
        .every((b) => b.getAttribute('aria-expanded') === 'true'));
      assert(allOpen, `${label}: fab-expanded-end shot has every group open`);
      await scrollPageEnd(page);
      await shot(page, '52x-muscle-p2-fab-expanded-end.png');
    }

    // Collapsed + page end: FAB clearance for last row, range row, legend
    await collapseAll(page);
    await scrollPageEnd(page);
    const fabEnd = await page.evaluate(() => {
      const fab = document.getElementById('calorie-fab-mus');
      const nav = document.getElementById('calorie-topnav');
      const fr = fab.getBoundingClientRect();
      const last = document.querySelector('#muscle-table tbody tr:last-child');
      const range = document.querySelector('.muscle-range-row');
      const covered = [];
      const targets = [
        ...document.querySelectorAll('#muscle-page-legend .mrl-chip'),
        document.getElementById('muscle-legend-edit'),
        document.getElementById('muscle-load-older'),
        document.getElementById('muscle-range'),
      ].filter((el) => el && !el.hidden && el.getClientRects().length);
      targets.forEach((el) => {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (top && (top === fab || fab.contains(top))) covered.push(el.id || el.className);
      });
      return {
        lastBottom: last?.getBoundingClientRect().bottom,
        rangeBottom: range?.getBoundingClientRect().bottom,
        fabTop: fr.top,
        navTop: nav?.getBoundingClientRect().top ?? Infinity,
        nTargets: targets.length,
        covered,
      };
    });
    assert(fabEnd.lastBottom <= fabEnd.fabTop - 2 + 0.5, `${label}: collapsed last row ≤ fab.top−2 at page end (${fabEnd.lastBottom} vs ${fabEnd.fabTop})`);
    assert(fabEnd.lastBottom <= fabEnd.navTop + 0.5, `${label}: collapsed last row ≤ nav.top`);
    assert(fabEnd.rangeBottom <= fabEnd.fabTop - 2 + 0.5, `${label}: range row ≤ fab.top−2 at page end (${fabEnd.rangeBottom} vs ${fabEnd.fabTop})`);
    assert(fabEnd.nTargets > 0 && fabEnd.covered.length === 0, `${label}: legend chips + range not under FAB (${JSON.stringify(fabEnd.covered)})`);
    await runTargets('page-end');
    if (takeShots && is390 && !dark) await shot(page, '52x-muscle-p2-end.png');

    // Aggregate B7
    ['toolbar', 'pick', 'why', 'tile', 'legendEdit', 'name', 'photo', 'mark'].forEach((k) => {
      assert((hits[k] || 0) > 0, `${label}: hit-tested ${k} (${hits[k] || 0})`);
    });
    assert(hitBad.length === 0, `${label}: hit tests resolve to their element (${JSON.stringify(hitBad.slice(0, 5))})`);
    assert(sizeBad.length === 0, `${label}: targets ≥44×44 (${JSON.stringify(sizeBad.slice(0, 5))})`);

    // B6 dismissed card state
    await page.evaluate((dk) => {
      localStorage.setItem('pnote_muscle_suggest_dismissed', dk);
      window.__PNOTE_SYNC_TEST__.app.paintMuscle();
    }, DATE_KEY);
    await scrollTop0(page);
    const quiet = await page.evaluate(() => ({
      picks: document.querySelectorAll('#muscle-suggest [data-suggest-group]').length,
      undo: !!document.querySelector('#muscle-suggest [data-suggest-undismiss]'),
    }));
    assert(quiet.picks === 0 && quiet.undo, `${label}: dismissed card is quiet`);
    await assertTiny(page, `${label} dismissed`, AUDIT_ROOTS, vw);
    const quietSizes = await targetSizes(page);
    assert(quietSizes.bad.length === 0, `${label}: dismissed targets ≥44 (${JSON.stringify(quietSizes.bad)})`);
    await page.evaluate(() => {
      localStorage.removeItem('pnote_muscle_suggest_dismissed');
      window.__PNOTE_SYNC_TEST__.app.paintMuscle();
    });
    await page.waitForTimeout(80);

    // B6 overlays: suggest sheet + map sheet
    await scrollTop0(page);
    await page.locator('#muscle-suggest [data-suggest-why]').tap();
    await waitShown(page, 'muscle-suggest-overlay');
    await page.waitForTimeout(150);
    await assertTiny(page, `${label} suggest sheet`, ['#muscle-suggest-overlay .muscle-manage-sheet'], vw);
    if (takeShots && is390) await shot(page, `52x-muscle-p2-suggest${dark ? '-dark' : ''}.png`);
    await page.click('#muscle-suggest-overlay .muscle-manage-head [data-close-overlay="muscle-suggest-overlay"]');
    await waitHidden(page, 'muscle-suggest-overlay');

    await page.evaluate(() => document.getElementById('muscle-map-tile')?.click());
    await waitShown(page, 'muscle-map-overlay');
    await page.waitForTimeout(150);
    await assertTiny(page, `${label} map sheet`, ['#muscle-map-overlay .muscle-manage-sheet'], vw);
    if (takeShots && is390) await shot(page, `52x-muscle-p2-map${dark ? '-dark' : ''}.png`);
    await page.click('#muscle-map-overlay .muscle-manage-head [data-close-overlay="muscle-map-overlay"]');
    await waitHidden(page, 'muscle-map-overlay');

    if (takeShots && is390 && !dark) {
      await scrollTableIntoView(page);
      await page.evaluate(() => document.querySelector('th[data-node-id="bg-calves"]')?.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(80);
      await shot(page, '52x-muscle-p2-longname.png');
    }

    // Plan seed (B2 with strip, B6, B7, -plan shot) on the same server
    await planPhase(browserEngine, { width, height, scheme, device, takeShots, label, vw, base });

    return { context, server };
  } catch (err) {
    await context.close();
    server.close();
    throw err;
  }
}

async function planPhase(browserEngine, { width, height, scheme, device, takeShots, label, vw, base }) {
  const plabel = `${label} plan`;
  const { context, page } = await boot377(browserEngine, exampleLocalData377({ plan: true }), {
    width, height, colorScheme: scheme, device,
  });
  try {
    await gotoApp(page, base, scheme);
    await openMuscle(page);
    await scrollTop0(page);
    const order = await page.evaluate(() => {
      const top = (sel) => {
        const el = document.querySelector(sel);
        return el && !el.hidden && el.getClientRects().length ? el.getBoundingClientRect().top : null;
      };
      return {
        card: top('#muscle-suggest'),
        plan: top('#muscle-plan-today'),
        toolbar: top('.muscle-toolbar'),
        scroll: top('#muscle-scroll'),
        chips: document.querySelectorAll('#muscle-plan-today [data-plan-ex]').length,
      };
    });
    assert(order.plan != null && order.chips > 0, `${plabel}: plan strip visible with chips (${order.chips})`);
    assert(order.card < order.plan && order.plan < order.toolbar && order.toolbar < order.scroll,
      `${plabel}: card < plan < toolbar < table (${[order.card, order.plan, order.toolbar, order.scroll].map(Math.round).join(' < ')})`);
    await assertTiny(page, plabel, AUDIT_ROOTS, vw);
    const sizes = await targetSizes(page);
    assert(sizes.bad.length === 0, `${plabel}: targets ≥44 incl. plan strip (${JSON.stringify(sizes.bad)})`);
    if (takeShots && vw === 390 && scheme === 'light') await shot(page, '52x-muscle-p2-plan.png');
  } finally {
    await context.close();
  }
}

/* ───────────────────────── C. suggest ───────────────────────── */

async function openApp(browserEngine, localData, { width = 390, height = 844, scheme = 'light', device } = {}) {
  const { server, base } = await startServer();
  let context;
  try {
    const booted = await boot377(browserEngine, localData, { width, height, colorScheme: scheme, device });
    context = booted.context;
    const { page } = booted;
    await gotoApp(page, base, scheme);
    await openMuscle(page);
    return { context, page, server, base };
  } catch (err) {
    await context?.close();
    server.close();
    throw err;
  }
}

async function loadCountdownLabel() {
  const { countdownLabel } = await import(
    pathToFileURL(path.join(FRONTEND, 'js/muscle-suggest.js')).href + `?v=${BUILD}`
  );
  return countdownLabel;
}

async function readCard(page) {
  return page.evaluate(() => {
    const card = document.getElementById('muscle-suggest');
    return {
      hidden: card?.hidden,
      picks: [...card.querySelectorAll('[data-suggest-group]')].map((b) => ({
        id: b.getAttribute('data-suggest-group'),
        short: b.querySelector('b')?.textContent || '',
        aria: b.getAttribute('aria-label') || '',
        title: b.getAttribute('title') || '',
      })),
      waits: [...card.querySelectorAll('.ms-wait > span[title]')].map((s) => ({
        text: s.textContent.replace(/\s+/g, ' ').trim(),
        aria: s.getAttribute('aria-label') || '',
        title: s.getAttribute('title') || '',
      })),
      quiet: card.querySelector('.ms-quiet')?.textContent || '',
      undo: !!card.querySelector('[data-suggest-undismiss]'),
    };
  });
}

async function readSheet(page) {
  return page.evaluate(() => {
    const body = document.getElementById('muscle-suggest-body');
    const plan = document.getElementById('muscle-suggest-plan');
    return {
      cards: [...body.querySelectorAll('.ms-card')].map((c) => ({
        reasons: c.querySelectorAll('.ms-reason').length,
        moves: c.querySelectorAll('.ms-move').length,
        tick: c.querySelector('[data-suggest-tick]')?.getAttribute('data-suggest-tick') || '',
        pressed: c.querySelector('[data-suggest-tick]')?.getAttribute('aria-pressed') || '',
        disabled: !!c.querySelector('[data-suggest-tick]')?.disabled,
        tickLabel: c.querySelector('[data-suggest-tick]')?.getAttribute('aria-label') || '',
      })),
      footer: plan?.textContent.trim() || '',
      footerDisabled: !!plan?.disabled,
    };
  });
}

async function clickTick(page, rank) {
  await page.evaluate((i) => {
    document.querySelectorAll('#muscle-suggest-body .ms-card')[i]?.querySelector('[data-suggest-tick]')?.click();
  }, rank);
  await page.waitForTimeout(60);
}

async function openSheet(page) {
  await scrollTop0(page);
  await page.locator('#muscle-suggest [data-suggest-why]').tap();
  await waitShown(page, 'muscle-suggest-overlay');
  await page.waitForTimeout(80);
}

async function suggestSuite(browserEngine, expected) {
  console.log('\n=== suggest (390 light) ===');
  const L = 'suggest';
  const countdown = await loadCountdownLabel();
  const { context, page, server } = await openApp(browserEngine, exampleLocalData377());
  try {
    await scrollTop0(page);

    // C1 order + labels
    let card = await readCard(page);
    const expIds = expected.picks.map((p) => p.groupId);
    assert(JSON.stringify(card.picks.map((p) => p.id)) === JSON.stringify(expIds),
      `${L}: pick order = expectedSuggest (${card.picks.map((p) => p.id).join(',')} vs ${expIds.join(',')})`);
    expected.picks.forEach((p, i) => {
      const c = card.picks[i];
      assert(c && c.short === p.short, `${L}: pick ${p.groupId} chip text = short (${c?.short} vs ${p.short})`);
      assert(c && c.aria === p.name && c.title === p.name, `${L}: pick ${p.groupId} aria/title = full name`);
    });
    const expWaits = expected.waits.slice(0, 3).map((w) => ({ text: `${w.short} ${countdown(w.daysLeft)}`, name: w.name }));
    assert(JSON.stringify(card.waits.map((w) => w.text)) === JSON.stringify(expWaits.map((w) => w.text)),
      `${L}: waits text = expected (${card.waits.map((w) => w.text).join(' | ')} vs ${expWaits.map((w) => w.text).join(' | ')})`);
    expWaits.forEach((w, i) => {
      assert(card.waits[i]?.aria === w.name && card.waits[i]?.title === w.name, `${L}: wait ${i} aria/title = full name`);
    });

    // C2 no auto-write
    await settle(page);
    let S0 = await snapState(page);
    const same = async (step, base = S0) => {
      const d = diffState(base, await snapState(page));
      assert(d.length === 0, `${L}: state = S0 after ${step} (diff ${d.join(',')})`);
    };

    await page.locator('#muscle-suggest [data-suggest-group]').first().tap();
    await waitShown(page, 'muscle-picker-overlay');
    const picker = await page.evaluate(() => ({
      title: document.getElementById('muscle-picker-title')?.textContent || '',
      back: document.getElementById('muscle-picker-back')?.hidden === false,
    }));
    assert(picker.title.startsWith('กลุ่ม') && picker.back, `${L}: pick chip opens picker on its group (${picker.title})`);
    await page.click('#muscle-picker-overlay [data-close-overlay="muscle-picker-overlay"].muscle-tool-btn');
    await waitHidden(page, 'muscle-picker-overlay');
    await same('pick chip → picker → close');

    await openSheet(page);
    let sheet = await readSheet(page);
    assert(sheet.cards.length === expected.picks.length, `${L}: sheet shows ${expected.picks.length} cards (got ${sheet.cards.length})`);
    assert(sheet.cards.every((c) => c.reasons >= 2 && c.moves === 1), `${L}: each card ≥2 reasons + exactly one move (${JSON.stringify(sheet.cards.map((c) => [c.reasons, c.moves]))})`);
    assert(sheet.cards[0]?.pressed === 'true', `${L}: rank 1 starts ticked`);
    assert(sheet.footer === 'เพิ่มในแผนวันนี้ · 1 ท่า' && !sheet.footerDisabled, `${L}: footer 1 ท่า (${sheet.footer})`);
    await same('open ดูเหตุผล');

    if (sheet.cards.length >= 2) {
      await clickTick(page, 1);
      sheet = await readSheet(page);
      assert(sheet.cards[1].pressed === 'true' && sheet.footer.endsWith('· 2 ท่า'), `${L}: tick rank 2 → pressed, footer 2 (${sheet.footer})`);
      await clickTick(page, 0);
      sheet = await readSheet(page);
      assert(sheet.cards[0].pressed === 'false' && sheet.footer.endsWith('· 1 ท่า'), `${L}: untick rank 1 → footer 1 (${sheet.footer})`);
      await clickTick(page, 1);
      sheet = await readSheet(page);
      assert(sheet.footer === 'เพิ่มในแผนวันนี้' && sheet.footerDisabled, `${L}: no ticks → footer disabled (${sheet.footer})`);
    }
    await same('toggle ticks');

    await page.click('#muscle-suggest-overlay .muscle-manage-head [data-close-overlay="muscle-suggest-overlay"]');
    await waitHidden(page, 'muscle-suggest-overlay');
    await same('close ปิด');

    await openSheet(page);
    await page.evaluate(() => document.querySelector('#muscle-suggest-overlay .muscle-manage-backdrop')?.click());
    await waitHidden(page, 'muscle-suggest-overlay');
    await same('close backdrop');

    await openSheet(page);
    await page.keyboard.press('Escape');
    await waitHidden(page, 'muscle-suggest-overlay');
    await same('close Escape');

    // C3 dismiss
    await openSheet(page);
    await page.click('#muscle-suggest-dismiss');
    await waitHidden(page, 'muscle-suggest-overlay');
    await page.waitForTimeout(120);
    const key = await page.evaluate(() => localStorage.getItem('pnote_muscle_suggest_dismissed'));
    assert(key === DATE_KEY, `${L}: dismiss stores ${DATE_KEY} (got ${key})`);
    card = await readCard(page);
    assert(card.picks.length === 0 && card.quiet.includes('อก') && card.undo, `${L}: dismissed card quiet, status shows อก (${card.quiet})`);
    await same('dismiss');
    await scrollTop0(page);
    await shot(page, '52x-muscle-p2-suggest-dismissed.png');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitReady(page);
    await openMuscle(page);
    await scrollTop0(page);
    card = await readCard(page);
    assert(card.picks.length === 0 && card.undo, `${L}: still quiet after reload`);
    await page.locator('#muscle-suggest [data-suggest-undismiss]').tap();
    await page.waitForTimeout(120);
    card = await readCard(page);
    const keyAfter = await page.evaluate(() => localStorage.getItem('pnote_muscle_suggest_dismissed'));
    assert(card.picks.length === expected.picks.length && keyAfter === null, `${L}: แสดงคำแนะนำ restores picks + removes key`);

    // Fresh baseline after the reload re-seeded the fake remote.
    await settle(page);
    S0 = await snapState(page);

    // C4 add to plan
    await openSheet(page);
    sheet = await readSheet(page);
    const rank1 = expected.picks[0]?.move?.id;
    assert(sheet.footer === 'เพิ่มในแผนวันนี้ · 1 ท่า' && sheet.cards[0]?.tick === rank1, `${L}: rank 1 (${rank1}) ticked before add`);
    await page.click('#muscle-suggest-plan');
    await waitHidden(page, 'muscle-suggest-overlay');
    await page.waitForFunction((id) => window.__PNOTE_SYNC_TEST__.app.getMovePlan('2026-11-30').includes(id), rank1, { timeout: 5000 })
      .catch(() => null);
    const plan = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.getMovePlan('2026-11-30'));
    assert(plan.includes(rank1), `${L}: movePlan[today] has rank 1 move (${JSON.stringify(plan)})`);
    await page.waitForTimeout(300);
    const S1 = await snapState(page);
    const d4 = diffState(S0, S1, { keys: ['cells', 'sets', 'moveLog', 'cellNotes'], pending: false, remote: false });
    assert(d4.length === 0, `${L}: add-to-plan leaves cells/sets/moveLog/cellNotes (diff ${d4.join(',')})`);
    await scrollTop0(page);
    const stripPos = await page.evaluate(() => {
      const r = (s) => document.querySelector(s)?.getBoundingClientRect();
      const strip = document.getElementById('muscle-plan-today');
      return { shown: strip && !strip.hidden, card: r('#muscle-suggest')?.bottom, plan: r('#muscle-plan-today'), toolbar: r('.muscle-toolbar')?.top };
    });
    assert(stripPos.shown && stripPos.plan.top >= stripPos.card - 0.5 && stripPos.plan.bottom <= stripPos.toolbar + 0.5,
      `${L}: plan strip between card and toolbar`);
    await openSheet(page);
    sheet = await readSheet(page);
    assert(sheet.cards[0]?.disabled && sheet.cards[0]?.pressed === 'true' && sheet.cards[0]?.tickLabel === 'อยู่ในแผนแล้ว',
      `${L}: reopened sheet shows rank 1 as อยู่ในแผนแล้ว`);
    await page.keyboard.press('Escape');
    await waitHidden(page, 'muscle-suggest-overlay');

    // C5 permanent off (synced)
    await scrollTop0(page);
    const tbBefore = await page.evaluate(() => document.querySelector('.muscle-toolbar').getBoundingClientRect().top);
    await page.click('#muscle-manage-btn');
    await waitShown(page, 'muscle-manage-overlay');
    const sw0 = await page.evaluate(() => document.getElementById('muscle-suggest-switch')?.getAttribute('aria-checked'));
    assert(sw0 === 'true', `${L}: switch starts on`);
    await page.click('#muscle-suggest-switch');
    await page.waitForTimeout(150);
    const sw1 = await page.evaluate(() => document.getElementById('muscle-suggest-switch')?.getAttribute('aria-checked'));
    assert(sw1 === 'false', `${L}: switch → aria-checked false`);
    await shot(page, '52x-muscle-p2-manage-switch.png');
    await page.click('#muscle-manage-close');
    await waitHidden(page, 'muscle-manage-overlay');
    await scrollTop0(page);
    const offState = await page.evaluate(() => ({
      hidden: document.getElementById('muscle-suggest')?.hidden,
      tb: document.querySelector('.muscle-toolbar').getBoundingClientRect().top,
      local: window.__PNOTE_SYNC_TEST__.app.getCalorie()?.muscleTree?.suggest || null,
    }));
    assert(offState.hidden, `${L}: #muscle-suggest hidden when off`);
    assert(offState.tb < tbBefore - 10, `${L}: toolbar moves up (${tbBefore} → ${offState.tb})`);
    assert(offState.local?.off === true, `${L}: local muscleTree.suggest.off true`);
    await page.waitForFunction(
      () => window.__PNOTE_SYNC_TEST__.getRemote()?.calorie?.muscleTree?.suggest?.off === true,
      null,
      { timeout: 10000 },
    ).catch(() => null);
    const remoteOff = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.getRemote()?.calorie?.muscleTree?.suggest || null);
    assert(remoteOff?.off === true, `${L}: remote muscleTree.suggest.off true after flush`);
    const S2 = await snapState(page);
    const d5 = diffState(S0, S2, { keys: ['cells', 'sets', 'moveLog', 'cellNotes'], pending: false, remote: false });
    assert(d5.length === 0 && S2.mem.movePlan === S1.mem.movePlan, `${L}: off changes nothing else (diff ${d5.join(',')})`);
    await shot(page, '52x-muscle-p2-suggest-off.png');

    await page.click('#muscle-manage-btn');
    await waitShown(page, 'muscle-manage-overlay');
    await page.click('#muscle-suggest-switch');
    await page.waitForTimeout(150);
    await page.click('#muscle-manage-close');
    await waitHidden(page, 'muscle-manage-overlay');
    const backOn = await page.evaluate(() => ({
      hidden: document.getElementById('muscle-suggest')?.hidden,
      picks: document.querySelectorAll('#muscle-suggest [data-suggest-group]').length,
    }));
    assert(!backOn.hidden && backOn.picks > 0, `${L}: toggling back shows the card`);
    await page.waitForFunction(
      () => window.__PNOTE_SYNC_TEST__.getRemote()?.calorie?.muscleTree?.suggest?.off === false,
      null,
      { timeout: 10000 },
    ).catch(() => null);

    // C5 offline variant
    await page.evaluate(() => {
      window.__PNOTE_SYNC_TEST__.online = false;
      window.dispatchEvent(new Event('offline'));
    });
    await page.click('#muscle-manage-btn');
    await waitShown(page, 'muscle-manage-overlay');
    await page.click('#muscle-suggest-switch');
    await page.waitForTimeout(250);
    const offline = await page.evaluate(() => ({
      ops: (window.__PNOTE_SYNC_TEST__.app.pendingOps() || [])
        .filter((o) => o.kind === 'patchMuscleTreeStruct' && o.tree?.suggest)
        .map((o) => o.tree.suggest),
      remote: window.__PNOTE_SYNC_TEST__.getRemote()?.calorie?.muscleTree?.suggest || null,
    }));
    assert(offline.ops.some((s) => s.off === true), `${L}: offline toggle queues patchMuscleTreeStruct with suggest (${JSON.stringify(offline.ops)})`);
    assert(offline.remote?.off !== true, `${L}: remote unchanged while offline`);
    await page.evaluate(() => {
      window.__PNOTE_SYNC_TEST__.online = true;
      window.dispatchEvent(new Event('online'));
    });
    await page.waitForFunction(
      () => window.__PNOTE_SYNC_TEST__.getRemote()?.calorie?.muscleTree?.suggest?.off === true,
      null,
      { timeout: 15000 },
    ).catch(() => null);
    const flushed = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.getRemote()?.calorie?.muscleTree?.suggest || null);
    assert(flushed?.off === true, `${L}: online flush delivers suggest.off to remote`);
    await page.click('#muscle-suggest-switch');
    await page.waitForTimeout(150);
    await page.click('#muscle-manage-close');
    await waitHidden(page, 'muscle-manage-overlay');

    // C3 new day: dismiss again, move the clock, switch panes → picks are back
    await openSheet(page);
    await page.click('#muscle-suggest-dismiss');
    await waitHidden(page, 'muscle-suggest-overlay');
    card = await readCard(page);
    assert(card.picks.length === 0, `${L}: dismissed again`);
    await repinPageDate(page, NEXT_DAY_ISO);
    await switchPaneAwayAndBack(page);
    card = await readCard(page);
    assert(card.picks.length > 0 && !card.undo, `${L}: new day (1/12) → picks are back (${card.picks.length})`);
    await repinPageDate(page, PINNED_ISO);
  } finally {
    await context.close();
    server.close();
  }
}

/* ───────────────────────── D. map tile + sheet ───────────────────────── */

async function mapSuite(browserEngine) {
  console.log('\n=== map tile + sheet (390 light) ===');
  const L = 'map';
  const { context, page, server } = await openApp(browserEngine, exampleLocalData377());
  try {
    const pref = await page.evaluate(() => localStorage.getItem('pnote_muscle_body_collapsed'));
    assert(pref === null, `${L}: pnote_muscle_body_collapsed removed after boot (got ${pref})`);

    const tile = await page.evaluate(() => {
      const t = document.getElementById('muscle-map-tile');
      const svgs = [...t.querySelectorAll('svg')];
      return {
        regions: t.querySelectorAll('[data-region]').length,
        svgs: svgs.length,
        hidden: svgs.every((s) => s.getAttribute('aria-hidden') === 'true' || !!s.closest('[aria-hidden="true"]')),
        sub: t.querySelector('.mmt-sub')?.textContent || '',
      };
    });
    assert(tile.regions === 0, `${L}: tile has no [data-region]`);
    assert(tile.svgs >= 2 && tile.hidden, `${L}: tile svg aria-hidden (${tile.svgs})`);
    const pillTone = await page.evaluate(() => {
      const pill = document.querySelector('th[data-node-id="bg-quads"] .mt-rest-pill');
      return (String(pill?.className || '').match(/rest-tone-[a-z]+/) || [])[0] || '';
    });

    const loc = page.locator('#muscle-map-tile');
    await loc.scrollIntoViewIfNeeded();
    const box = await loc.boundingBox();
    await loc.tap({ position: { x: box.width * 0.25, y: box.height / 2 } });
    await waitShown(page, 'muscle-map-overlay');
    await page.waitForTimeout(150);
    const map = await page.evaluate(() => {
      const parts = document.querySelectorAll('#muscle-body-map svg [data-region]');
      const quads = [...document.querySelectorAll('#muscle-body-map [data-region="quads"]')]
        .map((p) => (String(p.getAttribute('class') || '').match(/rest-tone-[a-z]+/) || [])[0] || '');
      return {
        parts: parts.length,
        quads,
        stats: document.getElementById('muscle-body-stats')?.textContent || '',
      };
    });
    assert(map.parts > 0, `${L}: map sheet has [data-region] parts (${map.parts})`);
    assert(pillTone && map.quads.length > 0 && map.quads.every((t) => t === pillTone),
      `${L}: quads map tone = table pill tone (${pillTone} vs ${map.quads.join(',')})`);
    assert(map.stats.includes('สะดือ') && !map.stats.includes('เอว'), `${L}: body stats say สะดือ, not เอว (${map.stats.slice(0, 80)})`);

    const fat0 = await page.evaluate(() => ({
      pressed: document.getElementById('muscle-body-fat-toggle')?.getAttribute('aria-pressed'),
      halo: !!document.querySelector('#muscle-body-map .bm-pair.has-halo'),
    }));
    await page.click('#muscle-body-fat-toggle');
    await page.waitForTimeout(120);
    const fat1 = await page.evaluate(() => ({
      pressed: document.getElementById('muscle-body-fat-toggle')?.getAttribute('aria-pressed'),
      halo: !!document.querySelector('#muscle-body-map .bm-pair.has-halo'),
    }));
    assert(fat1.pressed !== fat0.pressed && fat1.halo !== fat0.halo, `${L}: fat toggle flips aria-pressed + has-halo (${JSON.stringify([fat0, fat1])})`);
    await page.click('#muscle-body-fat-toggle');
    await page.waitForTimeout(120);

    await page.evaluate(() => {
      document.querySelector('#muscle-body-map [data-region="quads"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    await waitShown(page, 'muscle-region-overlay');
    await page.waitForTimeout(150);
    const region = await page.evaluate(() => {
      const sheet = document.querySelector('#muscle-region-overlay .muscle-manage-sheet');
      const r = sheet.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {
        title: document.getElementById('muscle-region-title')?.textContent || '',
        onTop: !!top?.closest?.('#muscle-region-overlay'),
        mapOpen: document.getElementById('muscle-map-overlay')?.hidden === false,
      };
    });
    assert(region.title.includes('ต้นขาหน้า'), `${L}: region sheet title ต้นขาหน้า (${region.title})`);
    assert(region.onTop && region.mapOpen, `${L}: region sheet stacks above the map sheet`);
    await shot(page, '52x-muscle-p2-map-region.png');

    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    const esc1 = await page.evaluate(() => ({
      region: document.getElementById('muscle-region-overlay')?.hidden,
      map: document.getElementById('muscle-map-overlay')?.hidden,
    }));
    assert(esc1.region === true && esc1.map === false, `${L}: Escape closes region, map stays`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    const esc2 = await page.evaluate(() => document.getElementById('muscle-map-overlay')?.hidden);
    assert(esc2 === true, `${L}: second Escape closes map`);
  } finally {
    await context.close();
    server.close();
  }
}

/* ───────────────────────── E. photo regression ───────────────────────── */

async function photoRegression(browserEngine, { device, takeShots = true, tag = 'photo' } = {}) {
  console.log(`\n=== ${tag} regression ===`);
  const L = tag;
  const { context, page, server } = await openApp(browserEngine, exampleLocalData377(), { device });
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
        x,
        y,
        hit: top?.closest?.('.mt-photo-btn') === btn,
        siblingOfName: !!prev?.classList?.contains('mt-name-btn'),
        nested: !!btn.closest('.mt-name-btn'),
      };
    });
    assert(pt && pt.siblingOfName && !pt.nested, `${L}: .mt-photo-btn is a sibling after .mt-name-btn, not nested`);
    assert(pt && pt.hit, `${L}: photo btn owns its centre point`);
    const exp0 = await page.evaluate(() => ({
      exp: document.querySelector('.mt-name-btn[data-node-id="bg-chest"]')?.getAttribute('aria-expanded'),
      collapsed: localStorage.getItem('pnote_muscle_collapsed'),
    }));
    await page.touchscreen.tap(pt.x, pt.y);
    await page.waitForSelector('#mphoto-overlay:not([hidden])', { timeout: 8000 });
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
    }));
    assert(viewer.title.includes('อกบน'), `${L}: photo title has อกบน (${viewer.title})`);
    assert(viewer.src.startsWith('data:image/png'), `${L}: photo src data:image/png (${viewer.src.slice(0, 30)})`);
    assert(loaded, `${L}: .mphoto-frame.is-loaded within 3s`);
    assert(/1\s*\/\s*2/.test(viewer.cap), `${L}: caption 1/2`);
    assert(viewer.exp === exp0.exp && viewer.collapsed === exp0.collapsed, `${L}: camera tap did not toggle อก / pnote_muscle_collapsed`);
    assert(viewer.regionHidden, `${L}: region sheet stays hidden after camera tap`);

    await page.evaluate(() => document.querySelector('[data-mphoto-step="1"]')?.click());
    await page.waitForTimeout(200);
    const cap2 = await page.evaluate(() => document.getElementById('mphoto-body')?.textContent || '');
    assert(/2\s*\/\s*2/.test(cap2), `${L}: step → 2/2`);
    if (takeShots) await shot(page, '52x-muscle-p2-photo.png');
    assert(viewer.take, `${L}: [data-mphoto-take] exists`);
    assert(viewer.upExists && viewer.upHidden, `${L}: #mphoto-up-overlay exists and hidden`);

    const closePhoto = async () => {
      await page.evaluate(() => {
        document.querySelector('#mphoto-overlay .muscle-manage-head [data-close-overlay="mphoto-overlay"]')?.click();
      });
      await waitHidden(page, 'mphoto-overlay');
    };
    await closePhoto();

    // Day dot at 44px columns
    const dot = await page.evaluate(() => {
      const d = document.querySelector('.mt-photo-dot[data-photo-row="r-chest-upper"][data-photo-date="2026-11-30"]');
      const td = d?.closest('td');
      const host = document.getElementById('muscle-scroll');
      if (!d || !td || !host) return null;
      // The 44px hit box is offset on purpose (376 CSS); the visible dot is its ::after.
      const r = d.getBoundingClientRect();
      const a = getComputedStyle(d, '::after');
      const w = parseFloat(a.width) || 0;
      const hgt = parseFloat(a.height) || 0;
      const left = r.left + (parseFloat(a.left) || 0);
      const bottom = r.bottom - (parseFloat(a.bottom) || 0);
      const vis = { left, right: left + w, top: bottom - hgt, bottom };
      const c = td.getBoundingClientRect();
      const h = host.getBoundingClientRect();
      const cx = c.left + c.width / 2;
      const cy = c.top + c.height / 2;
      return {
        topRight: w > 0 && vis.left >= cx - 0.5 && vis.right <= c.right + 0.5
          && vis.top >= c.top - 0.5 && vis.bottom <= cy + 0.5,
        inside: vis.left >= h.left - 0.5 && vis.right <= h.right + 0.5 && vis.top >= h.top - 0.5 && vis.bottom <= h.bottom + 0.5,
        vis,
        cell: { l: c.left, r: c.right, t: c.top, b: c.bottom },
      };
    });
    assert(dot && dot.topRight, `${L}: day dot sits at the cell's top-right (${JSON.stringify(dot)})`);
    assert(dot && dot.inside, `${L}: day dot inside #muscle-scroll`);
    await page.evaluate(() => {
      document.querySelector('.mt-photo-dot[data-photo-row="r-chest-upper"][data-photo-date="2026-11-30"]')?.click();
    });
    await page.waitForSelector('#mphoto-overlay:not([hidden])', { timeout: 8000 });
    await page.waitForTimeout(150);
    const capDot = await page.evaluate(() => document.getElementById('mphoto-body')?.textContent || '');
    assert(/1\s*\/\s*2/.test(capDot), `${L}: day dot opens 1/2`);
    await closePhoto();

    // Sets-only dot
    await tapNameBtn(page, 'bg-back');
    await page.waitForTimeout(120);
    await page.evaluate(() => {
      document.querySelector('.mt-photo-dot[data-photo-row="r-lats"][data-photo-date="2026-11-27"]')?.click();
    });
    await page.waitForSelector('#muscle-sets-overlay:not([hidden])', { timeout: 8000 });
    await page.evaluate(() => document.getElementById('muscle-sets-close')?.click());
    await waitHidden(page, 'muscle-sets-overlay');
    assert(true, `${L}: sets-only dot opens + closes #muscle-sets-overlay`);

    const blocked = page.__pnoteBlockedExternal?.() || {};
    const sum = (blocked.firebasestorage || 0) + (blocked.storageGoogleapis || 0)
      + (blocked.firestoreGoogleapis || 0) + (blocked.musclePhotos || 0) + (blocked.filesApi || 0);
    assert(sum === 0, `${L}: 0 blocked storage/firestore/files requests (${JSON.stringify(blocked)})`);
    const filesStats = await page.evaluate(() => window.__PNOTE_SYNC_TEST__?.filesStats || {});
    assert((filesStats.uploadThrows || 0) === 0 && (filesStats.deleteThrows || 0) === 0,
      `${L}: 0 upload/delete throws (${JSON.stringify(filesStats)})`);

    if (takeShots) {
      await applyDarkBody(page);
      await page.evaluate(() => document.querySelector('.mt-photo-btn[data-photo-row="r-chest-upper"]')?.click());
      await page.waitForSelector('#mphoto-overlay:not([hidden])', { timeout: 8000 });
      await page.waitForTimeout(300);
      await shot(page, '52x-muscle-p2-photo-dark.png');
      await closePhoto();
    }
  } finally {
    await context.close();
    server.close();
  }
}

/* ───────────────────────── pairs + main ───────────────────────── */

function writePairs() {
  ['top', 'top-dark', 'collapsed', 'expanded', 'plan', 'end', 'photo', 'top-430'].forEach((k) => {
    const bp = path.join(SHOTS, `52x-muscle-p2-before-${k}.png`);
    const ap = path.join(SHOTS, `52x-muscle-p2-${k}.png`);
    const out = path.join(SHOTS, `52x-muscle-p2-pair-${k}.png`);
    if (fs.existsSync(bp) && fs.existsSync(ap)) composePair(bp, ap, out);
    else console.log('skip pair missing', path.basename(out));
  });
}

async function main() {
  console.log('build:', BUILD, 'PINNED_ISO', PINNED_ISO, 'allow-x', ALLOW_X_SCROLL.length);
  assert(Number(BUILD) >= 381, `build meta is 381+ (got ${BUILD})`);
  await guarded('node string checks', nodeStringChecks);
  const expected = await expectedSuggest();
  assert(expected.picks.length >= 1 && expected.picks.length <= 3, `expectedSuggest picks 1–3 (${expected.picks.map((p) => p.groupId).join(',')})`);
  assert(expected.picks.every((p) => p.move?.id), 'expectedSuggest: every pick has a move');

  const browser = await chromium.launch({ headless: true });
  let webkitNote = 'webkit not attempted';
  try {
    for (const cfg of [
      { width: 390, height: 844, scheme: 'light' },
      { width: 390, height: 844, scheme: 'dark' },
      { width: 430, height: 932, scheme: 'light' },
      { width: 430, height: 932, scheme: 'dark' },
    ]) {
      await guarded(`suite ${cfg.width}x${cfg.height}-${cfg.scheme}`, async () => {
        const r = await runSuite(browser, cfg);
        await r.context.close();
        r.server.close();
      });
    }
    await guarded('suggest', () => suggestSuite(browser, expected));
    await guarded('map', () => mapSuite(browser));
    await guarded('photo', () => photoRegression(browser));

    let wk = null;
    try {
      if (webkit && devices?.['iPhone 15 Pro Max']) wk = await webkit.launch({ headless: true });
      else webkitNote = 'webkit or iPhone 15 Pro Max descriptor unavailable';
    } catch (err) {
      webkitNote = `webkit launch failed (best-effort, not counted): ${String(err?.message || err).slice(0, 200)}`;
      console.warn(webkitNote);
    }
    if (wk) {
      await guarded('webkit', async () => {
        const before = failed;
        try {
          const device = devices['iPhone 15 Pro Max'];
          const r = await runSuite(wk, { width: 430, height: 932, scheme: 'light', device, takeShots: false });
          await r.context.close();
          r.server.close();
          await photoRegression(wk, { device, takeShots: false, tag: 'webkit-photo' });
          const n = failed - before;
          webkitNote = n
            ? `webkit iPhone 15 Pro Max 430 light + photo tap: ${n} assertion(s) failed`
            : 'webkit iPhone 15 Pro Max 430 light + photo tap: ok';
        } catch (err) {
          webkitNote = `webkit run threw: ${String(err?.message || err).slice(0, 200)}`;
          throw err;
        } finally {
          await wk.close();
        }
      });
    }
  } finally {
    await browser.close();
  }

  writePairs();
  fs.mkdirSync(PLAN_DIR, { recursive: true });
  fs.writeFileSync(path.join(PLAN_DIR, 'webkit-note.txt'), `${webkitNote}\n`);
  console.log('\nwebkit-note:', webkitNote);
  console.log(failed ? `\nFAILED ${failed}` : '\nALL PASS');
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
