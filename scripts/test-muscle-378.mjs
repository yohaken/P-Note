/**
 * Build 378 Phase 3 remainder — recovery countdown + readiness on แนะนำวันนี้.
 * Plan: .tmp-artifacts/b378-plan/plan.md §6.5 B–L, §6.6 shots.
 * Fake remote only. Clock via pin-page-clock (never page.clock).
 * PINNED_ISO 2026-11-30T04:00:00.000Z → 11:00 ICT.
 *
 *   node scripts/test-muscle-378.mjs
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
  FOLDABLE_GROUP_IDS,
  exampleLocalData378,
  expectedSuggest,
  startServer,
  boot378,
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
} from './muscle-378-fixture.mjs';
import { repinPageDate } from './pin-page-clock.mjs';

const PLAN_DIR = path.join(ROOT, '.tmp-artifacts/b378-plan');
/** When PNOTE_SHOTS_DIR is set, write webkit-note there so reruns don't clobber b378-plan. */
const NOTE_DIR = process.env.PNOTE_SHOTS_DIR
  ? path.resolve(ROOT, process.env.PNOTE_SHOTS_DIR)
  : PLAN_DIR;
const BEFORE_METRICS = path.join(PLAN_DIR, 'before-metrics.json');
const NEXT_DAY_ISO = '2026-12-01T04:00:00.000Z';
const NEXT_DAY_KEY = '2026-12-01';
const AUDIT_ROOTS = ['#board-topbar', '#calorie-muscle-sheet', '#calorie-topnav'];
const SHEET_ROOT = ['#muscle-suggest-overlay .muscle-manage-sheet'];
const P = '53x-muscle-p3';
const IMPERATIVE = /ต้อง|ห้าม|ควร/;
const WAIT_TAIL = /(อีก ~\d+ วัน|~พรุ่งนี้)$/;
const CALVES_NAME = 'กล้ามน่องและข้อเท้าด้านหลังทั้งสองข้าง';
/**
 * localStorage keys left out of the LS0 comparison. 377 only compares snapState
 * fields; the build stamp is rewritten by cache-bootstrap / the sync hook on load.
 */
const LS_VOLATILE = ['pnote_active_build'];
/**
 * Showing the calorie log on a new day adds that day's row to
 * pnote_local_data.calorie.days (calorie log, not suggest). Only the rollover
 * steps that switch through the log ignore that one path; the muscle-only
 * rollover repaint compares the full localStorage.
 */
const LOG_PANE_DAY_PATH = 'pnote_local_data.calorie.days';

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

/* ───────────────────────── page lifecycle ───────────────────────── */

async function gotoApp(page, base, scheme) {
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await waitReady(page);
  if (scheme === 'dark') await applyDarkBody(page);
}

async function newApp(engine, base, localData, { width = 390, height = 844, scheme = 'light', device } = {}) {
  const booted = await boot378(engine, localData, { width, height, colorScheme: scheme, device });
  try {
    await gotoApp(booted.page, base, scheme);
    await openMuscle(booted.page);
  } catch (err) {
    await closeApp(booted);
    throw err;
  }
  return booted;
}

/** Tally blocked external requests + upload/delete throws, then close. */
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

/* ───────────────────────── shared page helpers ───────────────────────── */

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
  await page.waitForTimeout(150);
}

async function hideActionToast(page) {
  await page.evaluate(() => {
    const t = document.getElementById('action-toast');
    if (t) { t.hidden = true; t.classList.remove('visible'); }
  });
}

/** Screenshot without hiding toasts (only for -plan-full). */
async function shotKeepToast(page, name) {
  const dest = path.join(SHOTS, name);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('shot:', dest);
  return dest;
}

/* ───────────────────────── G. state snapshots (copied from 377) ───────────────────────── */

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

/** Sorted localStorage entries minus LS_VOLATILE. */
async function snapLS(page) {
  return page.evaluate((skip) => Object.keys(localStorage)
    .filter((k) => !skip.includes(k))
    .sort()
    .map((k) => [k, localStorage.getItem(k)]), LS_VOLATILE);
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

/* ───────────────────────── card + sheet readers ───────────────────────── */

async function readCard(page) {
  return page.evaluate(() => {
    const card = document.getElementById('muscle-suggest');
    const cr = card.getBoundingClientRect();
    const vis = (el) => {
      if (!el || el.hidden || el.closest('[hidden]')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      return el.getClientRects().length > 0;
    };
    const inside = (r) => r.left >= cr.left - 0.5 && r.right <= cr.right + 0.5
      && r.top >= cr.top - 0.5 && r.bottom <= cr.bottom + 0.5;
    const line = card.querySelector('.ms-wait');
    const more = card.querySelector('.ms-wait-more');
    const why = card.querySelector('[data-suggest-why]');
    let whyBox = null;
    if (why && vis(why)) {
      const r = why.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      whyBox = { w: r.width, h: r.height, hit: top === why || why.contains(top) };
    }
    const quietEl = card.querySelector('.ms-quiet');
    let quietLines = 0;
    if (quietEl && vis(quietEl)) {
      const range = document.createRange();
      range.selectNodeContents(quietEl);
      const tops = [];
      [...range.getClientRects()].filter((r) => r.width > 0).forEach((r) => {
        if (!tops.some((t) => Math.abs(t - r.top) < 3)) tops.push(r.top);
      });
      quietLines = tops.length;
    }
    return {
      hidden: card.hidden,
      cardH: cr.height,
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
        visible: vis(s),
        rects: s.getClientRects().length,
        inside: vis(s) ? inside(s.getBoundingClientRect()) : true,
        sw: s.scrollWidth,
        cw: s.clientWidth,
      })),
      line: line ? {
        sw: line.scrollWidth,
        cw: line.clientWidth,
        text: line.textContent || '',
        inside: inside(line.getBoundingClientRect()),
      } : null,
      more: more ? {
        visible: vis(more),
        text: (more.textContent || '').trim(),
        hasTitle: more.hasAttribute('title'),
        inside: vis(more) ? inside(more.getBoundingClientRect()) : true,
      } : null,
      why: whyBox,
      quiet: (quietEl?.textContent || '').replace(/\s+/g, ' ').trim(),
      quietH: quietEl && vis(quietEl) ? quietEl.getBoundingClientRect().height : 0,
      quietLines,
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
        tick: c.querySelector('[data-suggest-tick]')?.getAttribute('data-suggest-tick') || '',
        pressed: c.querySelector('[data-suggest-tick]')?.getAttribute('aria-pressed') || '',
      })),
      footer: plan?.textContent.trim() || '',
      footerDisabled: !!plan?.disabled,
    };
  });
}

/**
 * Readiness rows + bars + Thai word-boundary check on every name.
 * `probeMaxWidth` temporarily caps the calves name box so the check runs on wrapped text.
 */
async function readReadiness(page, { probeMaxWidth = 0 } = {}) {
  return page.evaluate((probe) => {
    const body = document.getElementById('muscle-suggest-body');
    const probeEl = probe ? body.querySelector('[data-ready-group="bg-calves"] .ms-rd-name') : null;
    if (probeEl) probeEl.style.maxWidth = `${probe}px`;
    const seg = typeof Intl !== 'undefined' && Intl.Segmenter
      ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
    const distinctTops = (rects) => {
      const tops = [];
      [...rects].filter((r) => r.width > 0.5).forEach((r) => {
        if (!tops.some((t) => Math.abs(t - r.top) < 3)) tops.push(r.top);
      });
      return tops.length;
    };
    const nameCheck = (el) => {
      const node = [...el.childNodes].find((n) => n.nodeType === 3);
      if (!node) return { lines: 0, broken: [], words: 0 };
      const text = node.textContent || '';
      const all = document.createRange();
      all.selectNodeContents(node);
      const lines = distinctTops(all.getClientRects());
      const broken = [];
      let words = 0;
      if (seg) {
        for (const s of seg.segment(text)) {
          if (!s.isWordLike) continue;
          words += 1;
          const r = document.createRange();
          r.setStart(node, s.index);
          r.setEnd(node, s.index + s.segment.length);
          if (distinctTops(r.getClientRects()) > 1) broken.push(s.segment);
        }
      }
      return { lines, broken, words, segmenter: !!seg };
    };
    const out = [...body.querySelectorAll('.ms-ready li[data-ready-group]')].map((li) => {
      const bar = li.querySelector('.ms-rd-bar');
      const fill = bar?.querySelector('i');
      const bw = bar ? bar.getBoundingClientRect().width : 0;
      const fw = fill ? fill.getBoundingClientRect().width : 0;
      const name = li.querySelector('.ms-rd-name');
      return {
        id: li.getAttribute('data-ready-group'),
        state: li.getAttribute('data-ready-state'),
        name: name?.textContent || '',
        status: (li.querySelector('.ms-rd-status')?.textContent || '').trim(),
        sub: (li.querySelector('.ms-rd-sub')?.textContent || '').trim(),
        hasBar: !!bar,
        barAria: bar?.getAttribute('aria-hidden') || '',
        ratio: bw > 0 ? fw / bw : null,
        nameSw: name?.scrollWidth || 0,
        nameCw: name?.clientWidth || 0,
        nameCheck: name ? nameCheck(name) : null,
      };
    });
    if (probeEl) probeEl.style.maxWidth = '';
    return out;
  }, probeMaxWidth);
}

async function openSheet(page) {
  await scrollTop0(page);
  await page.locator('#muscle-suggest [data-suggest-why]').tap();
  await waitShown(page, 'muscle-suggest-overlay');
  await page.waitForTimeout(120);
}

async function closeSheetBtn(page) {
  await page.click('#muscle-suggest-overlay .muscle-manage-head [data-close-overlay="muscle-suggest-overlay"]');
  await waitHidden(page, 'muscle-suggest-overlay');
}

async function sheetScroll(page, where) {
  await page.evaluate((w) => {
    const sheet = document.querySelector('#muscle-suggest-overlay .muscle-manage-sheet');
    if (!sheet) return;
    if (w === 'top') sheet.scrollTop = 0;
    else if (w === 'end') sheet.scrollTop = sheet.scrollHeight;
    else document.querySelector('#muscle-suggest-body .ms-ready')?.scrollIntoView({ block: 'center' });
  }, where);
  await page.waitForTimeout(120);
}

async function clickTick(page, rank) {
  await page.evaluate((i) => {
    document.querySelectorAll('#muscle-suggest-body .ms-card')[i]?.querySelector('[data-suggest-tick]')?.click();
  }, rank);
  await page.waitForTimeout(60);
}

/* ───────────────────────── measurement helpers (376/377) ───────────────────────── */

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

async function assertTiny(page, label, roots, vw) {
  const audit = await auditOverflowAndType(page, roots, vw);
  assert((audit.tiny || []).length === 0, `${label}: tiny text = 0 (got ${JSON.stringify(audit.tiny?.slice(0, 4))})`);
  assert((audit.overflow || []).length === 0, `${label}: 0 overflow outside ALLOW_X_SCROLL (got ${JSON.stringify(audit.overflow?.slice(0, 3))})`);
  const docW = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: window.innerWidth }));
  assert(docW.sw <= docW.vw + 0.5, `${label}: doc scrollWidth ≤ vw (${docW.sw}/${docW.vw})`);
  return audit;
}

/** Visible interactive elements in the pane (table content only inside the visible scroller). */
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

/* ───────────────────────── Node string checks (K6) ───────────────────────── */

async function nodeStringChecks() {
  const m = await import(pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + `?v=${BUILD}`);
  const tree = m.normalizeMuscleTree(exampleLocalData378().calorie.muscleTree);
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
}

/* ───────────────────────── C / D card checks ───────────────────────── */

function beforeCardKey(vw, dark) {
  if (vw >= 430) return 'top-430';
  return dark ? 'top-dark' : 'top';
}

async function checkDefaultCard(page, label, exp, { vw, dark, stepLabel = 'top' }) {
  const card = await readCard(page);
  const { data, countdownLabel } = exp;
  const expIds = data.picks.map((p) => p.groupId);
  assert(JSON.stringify(card.picks.map((p) => p.id)) === JSON.stringify(expIds),
    `${label} ${stepLabel}: pick ids = expectedSuggest (${card.picks.map((p) => p.id).join(',')} vs ${expIds.join(',')})`);
  data.picks.forEach((p, i) => {
    const c = card.picks[i];
    assert(c && c.short === p.short, `${label} ${stepLabel}: pick ${p.groupId} chip text = short (${c?.short} vs ${p.short})`);
    assert(c && c.aria === p.name && c.title === p.name, `${label} ${stepLabel}: pick ${p.groupId} aria/title = full name`);
  });

  const visible = card.waits.filter((w) => w.visible);
  const expWaits = data.waits.slice(0, visible.length);
  assert(JSON.stringify(visible.map((w) => w.text)) === JSON.stringify(expWaits.map((w) => `${w.short} ${countdownLabel(w.daysLeft)}`)),
    `${label} ${stepLabel}: wait texts = short + countdownLabel (${visible.map((w) => w.text).join(' | ')})`);
  expWaits.forEach((w, i) => {
    assert(visible[i]?.aria === w.name && visible[i]?.title === w.name, `${label} ${stepLabel}: wait ${w.groupId} aria/title = full name`);
    assert(WAIT_TAIL.test(visible[i]?.text || ''), `${label} ${stepLabel}: wait ${w.groupId} ends with estimate wording (${visible[i]?.text})`);
  });
  const want = Math.min(3, data.waits.length);
  assert(visible.length === want, `${label} ${stepLabel}: all ${want} waits visible (got ${visible.length})`);
  assert(card.more === null, `${label} ${stepLabel}: .ms-wait-more absent when N=0 (${JSON.stringify(card.more)})`);

  assert(card.line && card.line.sw <= card.line.cw + 1, `${label} ${stepLabel}: .ms-wait not clipped (${card.line?.sw}/${card.line?.cw})`);
  assert(card.line?.inside && visible.every((w) => w.inside), `${label} ${stepLabel}: wait items inside the card`);
  assert(card.cardH <= 124 + 0.5, `${label} ${stepLabel}: card ≤124 (got ${card.cardH})`);
  if (stepLabel === 'top') {
    const key = beforeCardKey(vw, dark);
    const bh = beforeMetrics?.states?.[key]?.card?.height;
    assert(Number.isFinite(bh) && Math.abs(card.cardH - bh) <= 2,
      `${label}: card height within ±2 of before-metrics ${key} (${card.cardH} vs ${bh})`);
  }
  assert(card.why && card.why.w >= 43.5 && card.why.h >= 43.5 && card.why.hit,
    `${label} ${stepLabel}: ดูเหตุผล visible ≥44×44 and owns its centre (${JSON.stringify(card.why)})`);
  assert(card.line && !IMPERATIVE.test(card.line.text), `${label} ${stepLabel}: no ต้อง/ห้าม/ควร in .ms-wait (${card.line?.text})`);
  return card;
}

function moreCount(card) {
  if (!card.more?.visible) return 0;
  const m = /^\+(\d+)$/.exec(card.more.text);
  return m ? Number(m[1]) : NaN;
}

async function checkNoreadyCard(page, label, exp, stepLabel = 'top') {
  const card = await readCard(page);
  const { data, countdownLabel } = exp;
  const near = data.waits[0];
  assert(card.picks.length === 0, `${label} ${stepLabel}: no [data-suggest-group]`);
  const wantQuiet = `ยังไม่มีกลุ่มที่พักครบ · ใกล้สุด ${near.short} ${countdownLabel(near.daysLeft)}`;
  assert(card.quiet === wantQuiet, `${label} ${stepLabel}: quiet line uses short (${card.quiet} vs ${wantQuiet})`);
  assert(card.quietLines === 1 && card.quietH <= 20.5, `${label} ${stepLabel}: quiet line one line ≤20 (lines ${card.quietLines}, h ${card.quietH})`);
  assert(!card.quiet.includes(CALVES_NAME), `${label} ${stepLabel}: quiet line does not use the 40-char name`);
  assert(card.why && card.why.w >= 43.5 && card.why.h >= 43.5, `${label} ${stepLabel}: ดูเหตุผล visible ≥44 (${JSON.stringify(card.why)})`);
  const visible = card.waits.filter((w) => w.visible);
  const n = moreCount(card);
  assert(visible.length >= 1, `${label} ${stepLabel}: ≥1 wait visible (${visible.length})`);
  assert(card.more?.visible && n === data.waits.length - visible.length,
    `${label} ${stepLabel}: +N visible = waits − visible (${card.more?.text}; ${data.waits.length} − ${visible.length})`);
  assert(visible.length + n === data.waits.length, `${label} ${stepLabel}: visible + more = ${data.waits.length}`);
  assert(card.more && !card.more.hasTitle, `${label} ${stepLabel}: .ms-wait-more has no title`);
  const hiddenWithRects = card.waits.filter((w) => !w.visible && w.rects > 0);
  assert(hiddenWithRects.length === 0, `${label} ${stepLabel}: hidden wait items have no client rects`);
  data.waits.slice(0, visible.length).forEach((w, i) => {
    assert(visible[i]?.text === `${w.short} ${countdownLabel(w.daysLeft)}` && visible[i]?.title === w.name && visible[i]?.aria === w.name,
      `${label} ${stepLabel}: wait ${w.groupId} text/aria/title (${visible[i]?.text})`);
  });
  assert(card.line && card.line.sw <= card.line.cw + 1, `${label} ${stepLabel}: .ms-wait not clipped (${card.line?.sw}/${card.line?.cw})`);
  assert(card.line?.inside && visible.every((w) => w.inside) && card.more?.inside, `${label} ${stepLabel}: waits + more inside the card`);
  assert(card.cardH <= 124 + 0.5, `${label} ${stepLabel}: card ≤124 (got ${card.cardH})`);
  assert(card.line && !IMPERATIVE.test(card.line.text), `${label} ${stepLabel}: no ต้อง/ห้าม/ควร in .ms-wait`);
  return card;
}

/* ───────────────────────── E. sheet readiness ───────────────────────── */

async function checkSheet(page, label, exp, { variant, vw }) {
  const { data, readinessText } = exp;
  const rows = await readReadiness(page);
  const expIds = data.readiness.map((g) => g.groupId);
  assert(JSON.stringify(rows.map((r) => r.id)) === JSON.stringify(expIds),
    `${label}: readiness ids in order (${rows.map((r) => r.id).join(',')} vs ${expIds.join(',')})`);
  assert(JSON.stringify(rows.map((r) => r.state)) === JSON.stringify(data.readiness.map((g) => g.state)),
    `${label}: data-ready-state = state (${rows.map((r) => r.state).join(',')})`);
  data.readiness.forEach((g, i) => {
    const r = rows[i];
    const t = readinessText(g);
    assert(r && r.status === t.status && r.sub === t.sub,
      `${label}: ${g.groupId} status/sub = readinessText (${r?.status} | ${r?.sub} vs ${t.status} | ${t.sub})`);
    assert(r && r.name === g.name, `${label}: ${g.groupId} shows the full name`);
    if (g.state === 'none') {
      assert(r && !r.hasBar, `${label}: ${g.groupId} (none) has no bar`);
    } else if (g.state === 'ready') {
      assert(r && r.hasBar && r.barAria === 'true' && r.ratio != null && r.ratio >= 0.98, `${label}: ${g.groupId} (ready) bar ≥0.98 (${r?.ratio})`);
    } else {
      assert(r && r.hasBar && r.barAria === 'true' && r.ratio != null && Math.abs(r.ratio - g.pct) <= 0.02,
        `${label}: ${g.groupId} (wait) bar ≈ pct ±0.02 (${r?.ratio} vs ${g.pct})`);
    }
  });

  const calves = rows.find((r) => r.id === 'bg-calves');
  assert(calves && calves.name === CALVES_NAME, `${label}: calves row shows the 40-char name`);
  assert(calves && calves.nameSw <= calves.nameCw + 1, `${label}: calves name not clipped (${calves?.nameSw}/${calves?.nameCw})`);
  assert(calves?.nameCheck?.segmenter, `${label}: Intl.Segmenter('th') available for word check`);
  console.log(`${label}: calves name lines at ${vw} = ${calves?.nameCheck?.lines}`);
  const probe = (await readReadiness(page, { probeMaxWidth: 150 })).find((r) => r.id === 'bg-calves');
  assert(probe && probe.nameCheck.lines >= 2 && probe.nameCheck.broken.length === 0 && probe.nameSw <= probe.nameCw + 1,
    `${label}: calves name forced to 150px wraps at Thai word boundaries, unclipped (${JSON.stringify({ lines: probe?.nameCheck?.lines, broken: probe?.nameCheck?.broken, sw: probe?.nameSw, cw: probe?.nameCw })})`);
  const brokenRows = rows.filter((r) => (r.nameCheck?.broken || []).length);
  assert(brokenRows.length === 0,
    `${label}: names break only at Thai word boundaries (${JSON.stringify(brokenRows.map((r) => [r.id, r.nameCheck.broken]))})`);
  const clipped = rows.filter((r) => r.nameSw > r.nameCw + 1);
  assert(clipped.length === 0, `${label}: no readiness name clipped (${clipped.map((r) => r.id).join(',')})`);

  const misc = await page.evaluate(() => {
    const body = document.getElementById('muscle-suggest-body');
    const plan = document.getElementById('muscle-suggest-plan');
    return {
      oldPills: document.querySelectorAll('.ms-wait-pill, .ms-waits').length,
      cards: body.querySelectorAll('.ms-card').length,
      planDisabled: !!plan?.disabled,
      readyShown: !!body.querySelector('.ms-ready') && body.querySelector('.ms-ready').getClientRects().length > 0,
      text: body.textContent || '',
    };
  });
  assert(misc.oldPills === 0, `${label}: no .ms-wait-pill / .ms-waits`);
  assert(misc.readyShown, `${label}: readiness list shown`);
  const bad = (misc.text.match(new RegExp(IMPERATIVE.source, 'g')) || []);
  assert(bad.length === 0, `${label}: no ต้อง/ห้าม/ควร in #muscle-suggest-body (${bad.join(',')})`);
  if (variant === 'noready') {
    assert(misc.cards === 0, `${label}: 0 .ms-card (${misc.cards})`);
    assert(misc.planDisabled, `${label}: plan button disabled`);
  } else {
    assert(misc.cards === data.picks.length, `${label}: ${data.picks.length} .ms-card (${misc.cards})`);
  }

  // Footer reachable at the end of the sheet.
  await sheetScroll(page, 'end');
  const foot = await page.evaluate(() => {
    const sheet = document.querySelector('#muscle-suggest-overlay .muscle-manage-sheet');
    const sr = sheet.getBoundingClientRect();
    const vh = window.innerHeight;
    const one = (sel, btn) => {
      const el = document.querySelector(sel);
      if (!el || el.hidden || !el.getClientRects().length) return { sel, ok: false, why: 'missing' };
      const r = el.getBoundingClientRect();
      const inView = r.top >= Math.max(0, sr.top) - 0.5 && r.bottom <= Math.min(vh, sr.bottom) + 0.5;
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const hit = top === el || el.contains(top);
      return { sel, ok: inView && hit && (!btn || r.height >= 43.5), h: r.height, inView, hit };
    };
    return [
      one('#muscle-suggest-plan', true),
      one('#muscle-suggest-dismiss', true),
      one('#muscle-suggest-overlay .ms-note', false),
    ];
  });
  assert(foot.every((f) => f.ok), `${label}: footer reachable, buttons ≥44 (${JSON.stringify(foot)})`);
  await sheetScroll(page, 'top');
}

/* ───────────────────────── B–E, G, I, J page suite ───────────────────────── */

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
}

async function runSuite(engine, base, { width, height, scheme, device, takeShots = true }) {
  const vw = device?.viewport?.width || width;
  const vh = device?.viewport?.height || height;
  const is390 = vw === 390;
  const is430 = vw === 430;
  const dark = scheme === 'dark';
  const main390 = is390 && !dark && !device;
  const label = `${vw}x${vh}-${scheme}${device ? '-device' : ''}`;
  const sfx = `${is430 ? '-430' : ''}${dark ? '-dark' : ''}`;
  console.log('\n===', label, '===');
  const exp = await expectedSuggest('default');

  const app = await newApp(engine, base, exampleLocalData378(), { width, height, scheme, device });
  const { page } = app;
  const sizeBad = [];
  const runTargets = async (frame) => {
    const s = await targetSizes(page);
    s.bad.forEach((b) => sizeBad.push({ frame, ...b }));
  };
  try {
    // B
    await checkBuild(page, label);

    // G baseline
    await settle(page);
    await scrollTop0(page);
    const S0 = await snapState(page);
    const LS0 = await snapLS(page);
    const same = makeSame(page, label, S0, LS0);
    await same('paint');

    // C
    await checkDefaultCard(page, label, exp, { vw, dark });
    if (takeShots && (is390 || is430)) await shot(page, `${P}-top${sfx}.png`);

    // I collapsed (page top)
    await assertTiny(page, `${label} collapsed`, AUDIT_ROOTS, vw);
    await runTargets('top');

    // G resize ×3
    for (const [w, h] of [[390, 844], [430, 932], [390, 844]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(250);
      await scrollTop0(page);
      await checkDefaultCard(page, label, exp, { vw: w, dark, stepLabel: `resize ${w}` });
      await same(`resize ${w}`);
    }
    await page.setViewportSize({ width: vw, height: vh });
    await page.waitForTimeout(250);
    await scrollTop0(page);

    // E default + G sheet steps
    await openSheet(page);
    await same('open sheet');
    await sheetScroll(page, 'top');
    if (takeShots && !(is430 && dark)) await shot(page, `${P}-sheet${sfx}.png`);
    await assertTiny(page, `${label} sheet top`, SHEET_ROOT, vw);
    await checkSheet(page, `${label} sheet`, exp, { variant: 'default', vw });
    await sheetScroll(page, 'ready');
    await same('scroll readiness');
    await assertTiny(page, `${label} sheet readiness`, SHEET_ROOT, vw);
    if (takeShots && !(is430 && dark)) await shot(page, `${P}-countdown${sfx}.png`);
    await closeSheetBtn(page);
    await same('close ปิด');

    await openSheet(page);
    await page.evaluate(() => document.querySelector('#muscle-suggest-overlay .muscle-manage-backdrop')?.click());
    await waitHidden(page, 'muscle-suggest-overlay');
    await same('close backdrop');

    await openSheet(page);
    await page.keyboard.press('Escape');
    await waitHidden(page, 'muscle-suggest-overlay');
    await same('close Escape');

    await openSheet(page);
    let sheet = await readSheet(page);
    if (sheet.cards.length >= 2) {
      await clickTick(page, 1);
      sheet = await readSheet(page);
      assert(sheet.cards[1].pressed === 'true' && sheet.footer.endsWith('· 2 ท่า'), `${label}: tick rank 2 → footer 2 (${sheet.footer})`);
    }
    await closeSheetBtn(page);
    await same('tick then close without adding');

    await scrollTop0(page);
    await page.locator('#muscle-suggest [data-suggest-group]').first().tap();
    await waitShown(page, 'muscle-picker-overlay');
    await page.click('#muscle-picker-overlay [data-close-overlay="muscle-picker-overlay"].muscle-tool-btn');
    await waitHidden(page, 'muscle-picker-overlay');
    await same('pick → picker → close');

    // F rollover (390 light)
    if (main390) await rollover(page, label, same);

    // J 376/377 regression
    await scrollTableIntoView(page);
    const rows = await measureRows(page);
    const dayM = rows.find((r) => r.isDay);
    assert(dayM && dayM.h >= 43.5, `${label}: day row ≥44 (got ${dayM?.h})`);
    const badRows = [];
    rows.filter((r) => !r.isDay).forEach((r) => {
      if (r.h > 48.5) {
        if (!r.wordsSingle) badRows.push({ id: r.id, h: r.h, kind: 'wrapped-split' });
      } else if (Math.abs(r.h - 48) > 0.5) {
        badRows.push({ id: r.id, h: r.h });
      }
    });
    assert(rows.length > 0 && badRows.length === 0, `${label}: non-wrapping rows 48±0.5 (bad ${JSON.stringify(badRows.slice(0, 4))})`);

    const cardio = await page.evaluate(() => {
      const tr = document.querySelector('tr.is-cardio.is-group');
      const name = tr?.querySelector('.mt-name-text');
      return name ? { lines: name.getClientRects().length, h: name.getBoundingClientRect().height } : null;
    });
    assert(cardio && cardio.lines === 1 && cardio.h <= 23, `${label}: คาร์ดิโอ one line (${JSON.stringify(cardio)})`);

    const cols = await page.evaluate(() => {
      const ths = [...document.querySelectorAll('#muscle-table thead th.mt-col-date')];
      const tds = [...document.querySelectorAll('#muscle-table tbody td.mt-cell')]
        .filter((td) => td.getClientRects().length && td.getBoundingClientRect().width > 0);
      const nameTh = document.querySelector('#muscle-table tbody tr.mt-row th.mt-row-name');
      return {
        thW: ths.map((th) => th.getBoundingClientRect().width),
        tdW: tds.map((td) => td.getBoundingClientRect().width),
        nameW: nameTh ? nameTh.getBoundingClientRect().width : 0,
      };
    });
    const badTh = cols.thW.filter((w) => Math.abs(w - 44) > 0.5);
    const badTd = cols.tdW.filter((w) => Math.abs(w - 44) > 0.5);
    assert(cols.thW.length > 0 && badTh.length === 0, `${label}: date th 44±0.5 (bad ${JSON.stringify(badTh.slice(0, 4))})`);
    assert(cols.tdW.length > 0 && badTd.length === 0, `${label}: date td 44±0.5 (bad ${JSON.stringify(badTd.slice(0, 4))})`);
    if (is390) assert(Math.abs(cols.nameW - 206) <= 0.5, `${label}: name block 206±0.5 (got ${cols.nameW})`);
    await runTargets('table-collapsed');

    // Collapsed + page end: FAB clearance
    await collapseAll(page);
    await scrollPageEnd(page);
    const fabEnd = await page.evaluate(() => {
      const fab = document.getElementById('calorie-fab-mus');
      const last = document.querySelector('#muscle-table tbody tr:last-child');
      const range = document.querySelector('.muscle-range-row');
      return {
        lastBottom: last?.getBoundingClientRect().bottom,
        rangeBottom: range?.getBoundingClientRect().bottom,
        fabTop: fab?.getBoundingClientRect().top,
      };
    });
    assert(fabEnd.lastBottom <= fabEnd.fabTop - 2 + 0.5, `${label}: collapsed last row ≤ fab.top−2 at page end (${fabEnd.lastBottom} vs ${fabEnd.fabTop})`);
    assert(fabEnd.rangeBottom <= fabEnd.fabTop - 2 + 0.5, `${label}: .muscle-range-row ≤ fab.top−2 (${fabEnd.rangeBottom} vs ${fabEnd.fabTop})`);
    await runTargets('page-end');
    if (takeShots && main390) await shot(page, `${P}-end.png`);

    // Real touchscreen tap on อก
    await scrollTableIntoView(page);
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
      return {
        exp: btn?.getAttribute('aria-expanded'),
        transform: chev ? getComputedStyle(chev).transform : '',
        outlines: outlines.slice(0, 4),
        fv: root.querySelectorAll(':focus-visible').length,
        inset: th ? getComputedStyle(th).boxShadow.includes('inset') : false,
      };
    });
    assert(afterTap.exp === 'true', `${label}: real tap → อก aria-expanded true`);
    assert(/matrix\(0[,\s]+1[,\s]+-1[,\s]+0/.test(afterTap.transform), `${label}: chevron rotated (got ${afterTap.transform})`);
    assert(afterTap.outlines.length === 0, `${label}: no outline after real tap (${JSON.stringify(afterTap.outlines)})`);
    assert(afterTap.fv === 0, `${label}: no :focus-visible after real tap`);
    assert(!afterTap.inset, `${label}: no inset shadow after real tap`);

    // Expanded-all: I audit + FAB
    await expandAll(page);
    const allOpen = await page.evaluate((ids) => ids.every((id) => {
      const b = document.querySelector(`.mt-name-btn[data-node-id="${id}"]`);
      return !b || b.getAttribute('aria-expanded') === 'true';
    }), FOLDABLE_GROUP_IDS);
    assert(allOpen, `${label}: expand-all opens every foldable group`);
    await assertTiny(page, `${label} expanded-all`, AUDIT_ROOTS, vw);
    await scrollTableIntoView(page);
    await runTargets('table-expanded-all');
    await scrollPageEnd(page);
    const fabExp = await page.evaluate(() => {
      const host = document.getElementById('muscle-scroll');
      const fab = document.getElementById('calorie-fab-mus');
      const nav = document.getElementById('calorie-topnav');
      const last = document.querySelector('#muscle-table tbody tr:last-child');
      const range = document.querySelector('.muscle-range-row');
      return {
        vscroll: host?.classList.contains('is-vscroll'),
        lastBottom: last?.getBoundingClientRect().bottom,
        fabTop: fab?.getBoundingClientRect().top,
        navTop: nav?.getBoundingClientRect().top ?? Infinity,
        hostBottom: host?.getBoundingClientRect().bottom,
        rangeBottom: range?.getBoundingClientRect().bottom,
      };
    });
    assert(fabExp.vscroll, `${label}: is-vscroll when expanded`);
    assert(fabExp.lastBottom <= fabExp.fabTop - 2 + 0.5, `${label}: expanded last leaf ≤ fab.top−2 (${fabExp.lastBottom} vs ${fabExp.fabTop})`);
    assert(fabExp.lastBottom <= fabExp.navTop + 0.5, `${label}: expanded last leaf ≤ nav.top (${fabExp.lastBottom} vs ${fabExp.navTop})`);
    assert(fabExp.lastBottom <= fabExp.hostBottom + 0.5, `${label}: expanded last leaf ≤ scroller.bottom (${fabExp.lastBottom} vs ${fabExp.hostBottom})`);
    assert(fabExp.rangeBottom <= fabExp.fabTop - 2 + 0.5, `${label}: expanded .muscle-range-row ≤ fab.top−2 (${fabExp.rangeBottom} vs ${fabExp.fabTop})`);
    await runTargets('expanded-end');
    if (takeShots && main390) await shot(page, `${P}-fab-expanded-end.png`);

    assert(sizeBad.length === 0, `${label}: targets ≥44×44 (${JSON.stringify(sizeBad.slice(0, 5))})`);
  } finally {
    await closeApp(app);
  }

  await noreadySuite(engine, base, { width, height, scheme, device, takeShots, label, vw, vh, dark, main390 });
}

/* ───────────────────────── F. rollover ───────────────────────── */

async function rollover(page, label, same) {
  const L = `${label} rollover`;
  const exp = await expectedSuggest('default', NEXT_DAY_KEY);
  const expWaitTexts = exp.data.waits.slice(0, 3).map((w) => `${w.short} ${exp.countdownLabel(w.daysLeft)}`);
  await repinPageDate(page, NEXT_DAY_ISO);

  // Muscle-only repaint on the new day: full localStorage must stay LS0.
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.paintMuscle());
  await page.waitForTimeout(200);
  await scrollTop0(page);
  const repaint = await readCard(page);
  assert(JSON.stringify(repaint.waits.filter((w) => w.visible).map((w) => w.text)) === JSON.stringify(expWaitTexts),
    `${L}: muscle repaint on 1/12 shows expected waits (${repaint.waits.map((w) => w.text).join(' | ')})`);
  await same('rollover repaint (no pane switch)');

  await switchPaneAwayAndBack(page);
  await scrollTop0(page);
  const card = await readCard(page);
  const expPicks = exp.data.picks.map((p) => p.groupId);
  assert(JSON.stringify(card.picks.map((p) => p.id)) === JSON.stringify(expPicks),
    `${L}: picks = expectedSuggest(1/12) (${card.picks.map((p) => p.id).join(',')})`);
  const visible = card.waits.filter((w) => w.visible);
  const expWaits = exp.data.waits.slice(0, 3);
  assert(JSON.stringify(visible.map((w) => w.text)) === JSON.stringify(expWaits.map((w) => `${w.short} ${exp.countdownLabel(w.daysLeft)}`)),
    `${L}: card waits = expectedSuggest(1/12) (${visible.map((w) => w.text).join(' | ')})`);
  assert(visible.every((w, i) => w.title === expWaits[i]?.name), `${L}: wait titles = full names`);
  assert(!card.waits.some((w) => w.title === 'ก้น' || w.text.startsWith('ก้น ')) && !exp.data.waits.some((w) => w.groupId === 'bg-glutes'),
    `${L}: ก้น left the waits`);
  assert(card.more === null, `${L}: .ms-wait-more absent when N=0`);
  await shot(page, `${P}-rollover.png`);
  await same('rollover paint (via calorie log)', { ignoreLogDays: true });

  await openSheet(page);
  const rows = await readReadiness(page);
  assert(JSON.stringify(rows.map((r) => `${r.id}:${r.state}`)) === JSON.stringify(exp.data.readiness.map((g) => `${g.groupId}:${g.state}`)),
    `${L}: sheet readiness = expectedSuggest(1/12) (${rows.map((r) => `${r.id}:${r.state}`).join(',')})`);
  exp.data.readiness.forEach((g, i) => {
    const t = exp.readinessText(g);
    assert(rows[i]?.status === t.status && rows[i]?.sub === t.sub, `${L}: ${g.groupId} text (${rows[i]?.status} | ${rows[i]?.sub})`);
  });
  await closeSheetBtn(page);
  await same('rollover sheet (via calorie log)', { ignoreLogDays: true });

  await repinPageDate(page, PINNED_ISO);
  await switchPaneAwayAndBack(page);
  await scrollTop0(page);
  const back = await readCard(page);
  assert(back.waits.filter((w) => w.visible).length === 3 && back.waits[0]?.text.startsWith('ก้น '),
    `${L}: back on 30/11 the ก้น wait returns (${back.waits.map((w) => w.text).join(' | ')})`);
  await same('rollover back to 30/11 (via calorie log)', { ignoreLogDays: true });
}

/* ───────────────────────── D + E noready ───────────────────────── */

async function noreadySuite(engine, base, { width, height, scheme, device, takeShots, label: parent, vw, vh, dark, main390 }) {
  const label = `${parent} noready`;
  console.log('\n===', label, '===');
  const exp = await expectedSuggest('noready');
  assert(exp.data.picks.length === 0 && exp.data.waits.length >= 6, `${label}: fixture has 0 picks and ≥6 waits (${exp.data.waits.length})`);
  assert(exp.data.waits[0]?.name === CALVES_NAME, `${label}: nearest wait is the 40-char calves name`);
  const app = await newApp(engine, base, exampleLocalData378({ variant: 'noready' }), { width, height, scheme, device });
  const { page } = app;
  try {
    await settle(page);
    await scrollTop0(page);
    const pend = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.pendingCount?.() ?? 0);
    assert(pend === 0, `${label}: noready paint queues no writes (pending ${pend})`);
    const S0 = await snapState(page);
    const LS0 = await snapLS(page);
    const same = makeSame(page, label, S0, LS0);

    await checkNoreadyCard(page, label, exp);
    if (takeShots && main390) await shot(page, `${P}-noready.png`);
    if (takeShots && vw === 390 && dark) await shot(page, `${P}-noready-dark.png`);
    await assertTiny(page, `${label} top`, AUDIT_ROOTS, vw);
    const sizes = await targetSizes(page);
    assert(sizes.bad.length === 0, `${label}: targets ≥44 (${JSON.stringify(sizes.bad)})`);
    await same('noready paint');

    for (const [w, h] of [[390, 844], [430, 932], [390, 844]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(250);
      await scrollTop0(page);
      await checkNoreadyCard(page, label, exp, `resize ${w}`);
      await same(`noready resize ${w}`);
    }
    await page.setViewportSize({ width: vw, height: vh });
    await page.waitForTimeout(250);
    await scrollTop0(page);

    await openSheet(page);
    await same('noready open sheet');
    if (takeShots && main390) await shot(page, `${P}-noready-sheet.png`);
    await assertTiny(page, `${label} sheet top`, SHEET_ROOT, vw);
    await checkSheet(page, `${label} sheet`, exp, { variant: 'noready', vw });
    await sheetScroll(page, 'ready');
    await assertTiny(page, `${label} sheet readiness`, SHEET_ROOT, vw);
    await same('noready scroll readiness');
    await page.keyboard.press('Escape');
    await waitHidden(page, 'muscle-suggest-overlay');
    await same('noready close');
  } finally {
    await closeApp(app);
  }
}

/* ───────────────────────── H. full-plan toast ───────────────────────── */

async function planFullSuite(engine, base) {
  console.log('\n=== plan-full toast (390 light) ===');
  const exp = await expectedSuggest('default');
  const rank1 = exp.data.picks[0]?.move?.id;
  const rank2 = exp.data.picks[1]?.move?.id;

  {
    const L = 'planFill30';
    const app = await newApp(engine, base, exampleLocalData378({ planFill: 30 }));
    const { page } = app;
    try {
      await settle(page);
      const S0 = await snapState(page);
      const plan0 = await page.evaluate((dk) => window.__PNOTE_SYNC_TEST__.app.getMovePlan(dk), DATE_KEY);
      assert(plan0.length === 30 && !plan0.includes(rank1), `${L}: seed plan has 30 ids without rank 1 (${plan0.length})`);
      await openSheet(page);
      const sheet = await readSheet(page);
      assert(sheet.cards[0]?.tick === rank1 && sheet.cards[0]?.pressed === 'true', `${L}: rank 1 (${rank1}) ticked`);
      await hideActionToast(page);
      await page.click('#muscle-suggest-plan');
      await waitShown(page, 'action-toast');
      await page.waitForTimeout(150);
      const toast = await page.evaluate(() => document.getElementById('action-toast-msg')?.textContent || '');
      assert(toast === 'แผนวันนี้เต็มแล้ว (สูงสุด 30 ท่า)', `${L}: toast exactly แผนวันนี้เต็มแล้ว (สูงสุด 30 ท่า) (got ${toast})`);
      const overlayHidden = await page.evaluate(() => document.getElementById('muscle-suggest-overlay')?.hidden === true);
      assert(overlayHidden, `${L}: overlay closes`);
      await shotKeepToast(page, `${P}-plan-full.png`);
      await page.waitForTimeout(400);
      const d = diffState(S0, await snapState(page));
      assert(d.length === 0, `${L}: S0 unchanged incl. movePlan / pending / remote (diff ${d.join(',')})`);
      const plan1 = await page.evaluate((dk) => window.__PNOTE_SYNC_TEST__.app.getMovePlan(dk), DATE_KEY);
      assert(JSON.stringify(plan1) === JSON.stringify(plan0), `${L}: movePlan unchanged (${plan1.length})`);
    } finally {
      await closeApp(app);
    }
  }

  {
    const L = 'planFill29';
    const seedIds = exampleLocalData378({ planFill: 29 }).calorie.muscleTree.movePlan[DATE_KEY].ids;
    const app = await newApp(engine, base, exampleLocalData378({ planFill: 29 }));
    const { page } = app;
    try {
      await settle(page);
      const S0 = await snapState(page);
      await openSheet(page);
      await clickTick(page, 1);
      const sheet = await readSheet(page);
      assert(sheet.cards[0]?.pressed === 'true' && sheet.cards[1]?.pressed === 'true' && sheet.footer.endsWith('· 2 ท่า'),
        `${L}: ranks 1 + 2 ticked (${sheet.footer})`);
      await hideActionToast(page);
      await page.click('#muscle-suggest-plan');
      await waitShown(page, 'action-toast');
      await page.waitForTimeout(150);
      const toast = await page.evaluate(() => document.getElementById('action-toast-msg')?.textContent || '');
      assert(toast.includes('ใส่ 1 ท่าในแผนวันนี้') && toast.includes('แผนเต็มแล้ว (สูงสุด 30 ท่า)'),
        `${L}: toast says 1 added + plan full (${toast})`);
      await page.waitForFunction((dk) => window.__PNOTE_SYNC_TEST__.app.getMovePlan(dk).length === 30, DATE_KEY, { timeout: 5000 })
        .catch(() => null);
      const plan = await page.evaluate((dk) => window.__PNOTE_SYNC_TEST__.app.getMovePlan(dk), DATE_KEY);
      assert(plan.length === 30 && plan.includes(rank1) && !plan.includes(rank2),
        `${L}: movePlan 30 ids incl. rank 1, not rank 2 (${plan.length})`);
      await page.waitForTimeout(300);
      const d = diffState(S0, await snapState(page), { keys: ['cells', 'sets', 'moveLog', 'cellNotes'], pending: false, remote: false });
      assert(d.length === 0, `${L}: cells/sets/moveLog/cellNotes = S0 (diff ${d.join(',')})`);
      const undoShown = await page.evaluate(() => document.getElementById('action-toast-undo')?.hidden === false);
      assert(undoShown, `${L}: undo shown`);
      await page.click('#action-toast-undo');
      await page.waitForFunction((dk) => window.__PNOTE_SYNC_TEST__.app.getMovePlan(dk).length === 29, DATE_KEY, { timeout: 5000 })
        .catch(() => null);
      const undone = await page.evaluate((dk) => window.__PNOTE_SYNC_TEST__.app.getMovePlan(dk), DATE_KEY);
      assert(JSON.stringify(undone) === JSON.stringify(seedIds), `${L}: undo restores the 29 ids (${undone.length})`);
    } finally {
      await closeApp(app);
    }
  }
}

/* ───────────────────────── K. photo regression ───────────────────────── */

async function photoRegression(engine, base, { device, takeShots = true, tag = 'photo' } = {}) {
  console.log(`\n=== ${tag} regression ===`);
  const L = tag;
  const app = await newApp(engine, base, exampleLocalData378(), { device });
  const { page } = app;
  try {
    await scrollTableIntoView(page);
    await tapNameBtn(page, 'bg-chest');
    await page.waitForTimeout(150);
    const before = await page.evaluate(() => document.querySelector('.mt-name-btn[data-node-id="bg-chest"]')?.getAttribute('aria-expanded'));
    assert(before === 'true', `${L}: อก expanded before photo tap`);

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
    if (takeShots) await shot(page, `${P}-photo.png`);
    assert(viewer.take, `${L}: [data-mphoto-take] exists`);
    assert(viewer.upExists && viewer.upHidden, `${L}: #mphoto-up-overlay exists and hidden`);

    const closePhoto = async () => {
      await page.evaluate(() => {
        document.querySelector('#mphoto-overlay .muscle-manage-head [data-close-overlay="mphoto-overlay"]')?.click();
      });
      await waitHidden(page, 'mphoto-overlay');
    };
    await closePhoto();

    const dot = await page.evaluate(() => {
      const d = document.querySelector('.mt-photo-dot[data-photo-row="r-chest-upper"][data-photo-date="2026-11-30"]');
      const host = document.getElementById('muscle-scroll');
      return { exists: !!d, inside: !!d && !!host?.contains(d) };
    });
    assert(dot.exists && dot.inside, `${L}: day dot inside #muscle-scroll`);
    await page.evaluate(() => {
      document.querySelector('.mt-photo-dot[data-photo-row="r-chest-upper"][data-photo-date="2026-11-30"]')?.click();
    });
    await page.waitForSelector('#mphoto-overlay:not([hidden])', { timeout: 8000 });
    await page.waitForTimeout(150);
    const capDot = await page.evaluate(() => document.getElementById('mphoto-body')?.textContent || '');
    assert(/1\s*\/\s*2/.test(capDot), `${L}: day dot opens 1/2`);
    await closePhoto();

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
      await page.evaluate(() => document.querySelector('[data-mphoto-step="1"]')?.click());
      await page.waitForTimeout(200);
      await shot(page, `${P}-photo-dark.png`);
      await closePhoto();
    }
  } finally {
    await closeApp(app);
  }
}

/* ───────────────────────── pairs + main ───────────────────────── */

function writePairs() {
  ['top', 'top-dark', 'top-430', 'sheet', 'sheet-dark', 'countdown', 'noready', 'photo', 'end', 'fab-expanded-end'].forEach((k) => {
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
  assert(!!beforeMetrics, `before-metrics.json readable (${BEFORE_METRICS})`);
  assert(JSON.stringify(ALLOW_X_SCROLL) === beforeMetrics?.allowlist,
    `ALLOW_X_SCROLL unchanged vs before-metrics.allowlist (${JSON.stringify(ALLOW_X_SCROLL)})`);
  console.log('LS0 excludes:', JSON.stringify(LS_VOLATILE));
  await guarded('node string checks', nodeStringChecks);

  const { server, base } = await startServer();
  const browser = await chromium.launch({ headless: true });
  let webkitNote = 'webkit not attempted';
  try {
    for (const cfg of [
      { width: 390, height: 844, scheme: 'light' },
      { width: 390, height: 844, scheme: 'dark' },
      { width: 430, height: 932, scheme: 'light' },
      { width: 430, height: 932, scheme: 'dark' },
    ]) {
      await guarded(`suite ${cfg.width}x${cfg.height}-${cfg.scheme}`, () => runSuite(browser, base, cfg));
    }
    await guarded('plan-full', () => planFullSuite(browser, base));
    await guarded('photo', () => photoRegression(browser, base));

    let wk = null;
    try {
      if (webkit && devices?.['iPhone 15 Pro Max']) wk = await webkit.launch({ headless: true });
      else webkitNote = 'webkit or iPhone 15 Pro Max descriptor unavailable';
    } catch (err) {
      webkitNote = `webkit launch failed (best-effort, not counted): ${String(err?.message || err).slice(0, 200)}`;
      console.warn(webkitNote);
    }
    if (wk) {
      const before = failed;
      await guarded('webkit', async () => {
        try {
          const device = devices['iPhone 15 Pro Max'];
          await runSuite(wk, base, { width: 430, height: 932, scheme: 'light', device, takeShots: false });
          await photoRegression(wk, base, { device, takeShots: false, tag: 'webkit-photo' });
        } catch (err) {
          webkitNote = `webkit run threw: ${String(err?.message || err).slice(0, 200)}`;
          throw err;
        } finally {
          await wk.close();
        }
      });
      if (!webkitNote.startsWith('webkit run threw')) {
        const n = failed - before;
        webkitNote = n
          ? `webkit iPhone 15 Pro Max 430 light (B–E, I, J) + photo tap: ${n} assertion(s) failed`
          : 'webkit iPhone 15 Pro Max 430 light (B–E, I, J) + photo tap: ok';
      }
    }
  } finally {
    await browser.close();
    server.close();
  }

  const ext = external.firebasestorage + external.storageGoogleapis + external.firestoreGoogleapis
    + external.musclePhotos + external.filesApi + (external.other || 0);
  assert(external.pages > 0 && ext === 0, `suite: 0 Storage/Firestore/files requests across ${external.pages} pages (${JSON.stringify(external)})`);
  assert(external.uploadThrows === 0 && external.deleteThrows === 0, `suite: 0 upload/delete throws`);

  writePairs();
  fs.mkdirSync(NOTE_DIR, { recursive: true });
  fs.writeFileSync(path.join(NOTE_DIR, 'webkit-note.txt'), `${webkitNote}\n`);
  console.log('\nwebkit-note:', webkitNote);
  console.log(`\n${passed} ok / ${failed} fail`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
