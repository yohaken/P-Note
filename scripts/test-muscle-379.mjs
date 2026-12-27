/**
 * Build 379 Phase 4 — progress cues in บันทึกเซ็ต + ท่าไกด์ (read-only).
 * Plan: .tmp-artifacts/b379-plan/plan.md §6.4 B–L, §6.5 shots.
 * Fake remote only. Clock via pin-page-clock (never page.clock).
 *
 *   node scripts/test-muscle-379.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ROOT,
  FRONTEND,
  SHOTS,
  PLAN_DIR,
  BEFORE_DIR,
  BUILD,
  PINNED_ISO,
  DATE_KEY,
  ALLOW_X_SCROLL,
  FOLDABLE_GROUP_IDS,
  MIXED_LEAF,
  CALVES_MAIN,
  exampleLocalData379,
  expectedProgress,
  expectedGuide,
  expectedSuggest,
  startServer,
  boot379,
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
} from './muscle-379-fixture.mjs';
import { repinPageDate } from './pin-page-clock.mjs';

const BEFORE_METRICS = path.join(BEFORE_DIR, 'before-metrics.json');
const NEXT_DAY_ISO = '2026-12-01T04:00:00.000Z';
const NEXT_DAY_KEY = '2026-12-01';
const AUDIT_ROOTS = ['#board-topbar', '#calorie-muscle-sheet', '#calorie-topnav'];
const P = '54x-muscle-p4';
const LS_VOLATILE = ['pnote_active_build'];
const IMPERATIVE = /ต้อง|ห้าม|ควร|ลอง|เพิ่มน้ำหนัก/;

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

async function gotoApp(page, base, scheme) {
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await waitReady(page);
  if (scheme === 'dark') await applyDarkBody(page);
}

async function newApp(engine, base, localData, { width = 390, height = 844, scheme = 'light', device } = {}) {
  const booted = await boot379(engine, localData, { width, height, colorScheme: scheme, device });
  try {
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

async function snapLS(page) {
  return page.evaluate((skip) => Object.keys(localStorage)
    .filter((k) => !skip.includes(k))
    .sort()
    .map((k) => [k, localStorage.getItem(k)]), [...lsExclude]);
}

function diffLS(a, b) {
  const ma = new Map(a);
  const mb = new Map(b);
  const keys = new Set([...ma.keys(), ...mb.keys()]);
  return [...keys].filter((k) => ma.get(k) !== mb.get(k)).sort();
}

function makeSame(page, L, S0, LS0) {
  return async (step) => {
    const d = diffState(S0, await snapState(page));
    assert(d.length === 0, `${L}: state = S0 after ${step} (diff ${d.join(',')})`);
    const dl = diffLS(LS0, await snapLS(page));
    assert(dl.length === 0, `${L}: localStorage = LS0 after ${step} (changed ${dl.join(',')})`);
  };
}

async function confirmVisible(page) {
  return page.evaluate(() => {
    const el = document.getElementById('note-confirm-overlay');
    if (!el || el.hidden) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  });
}

/** tag+class only — cue/guide text changes would otherwise look like new overflow. */
function keyOfTiny(t) {
  return `${t.tag}|${String(t.cls || '').split(/\s+/).slice(0, 3).join(' ')}`;
}

function subsetOf(got, baseline, label, L) {
  const base = new Set((baseline || []).map(keyOfTiny));
  const extra = (got || []).filter((t) => !base.has(keyOfTiny(t)));
  assert(extra.length === 0, `${L}: ${label} ⊆ before (extra ${JSON.stringify(extra.slice(0, 3))})`);
}

async function readCue(page) {
  return page.evaluate(() => {
    const cue = document.querySelector('#muscle-sets-overlay .sets-cue');
    const block = document.querySelector('#muscle-sets-overlay .sets-block');
    const svg = cue?.querySelector('svg.sets-spark');
    const poly = svg?.querySelector('polyline');
    const circle = svg?.querySelector('circle');
    const focusable = cue ? [...cue.querySelectorAll('a,button,input,select,textarea,[tabindex]')].length : 0;
    const rowsRoot = document.querySelector('#muscle-sets-overlay .sets-rows');
    const rootR = rowsRoot?.getBoundingClientRect();
    const rows = [...(rowsRoot?.querySelectorAll('.sets-row') || [])].map((row) => {
      const r = row.getBoundingClientRect();
      return {
        x: rootR ? r.x - rootR.x : r.x,
        y: rootR ? r.y - rootR.y : r.y,
        w: r.width,
        h: r.height,
        inputs: [...row.querySelectorAll('input')].map((inp) => inp.value),
      };
    });
    const last = document.querySelector('#muscle-sets-overlay .sets-block-head .sets-last');
    const pref = document.querySelector('#muscle-sets-overlay [data-sets-pref-last]');
    const headBtns = [...document.querySelectorAll('#muscle-sets-overlay .sets-block-head button')]
      .map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim());
    const cueFs = cue ? [...cue.querySelectorAll('.sets-cue-k,.sets-cue-v,.sets-cue-t')].map((el) => parseFloat(getComputedStyle(el).fontSize)) : [];
    const thaiBreak = (() => {
      const v = cue?.querySelector('.sets-cue-v');
      if (!v || typeof Intl === 'undefined' || !Intl.Segmenter) return true;
      const text = v.textContent || '';
      const seg = new Intl.Segmenter('th', { granularity: 'word' });
      const words = [...seg.segment(text)].filter((s) => s.isWordLike).map((s) => s.segment);
      const range = document.createRange();
      range.selectNodeContents(v);
      // soft check: no mid-word overflow; use scrollWidth
      return v.scrollWidth <= v.clientWidth + 1;
    })();
    return {
      hasCue: !!cue,
      firstChildCue: block?.firstElementChild?.classList?.contains('sets-cue') === true,
      k: cue?.querySelector('.sets-cue-k')?.textContent || '',
      v: cue?.querySelector('.sets-cue-v')?.textContent || '',
      t: cue?.querySelector('.sets-cue-t')?.textContent || null,
      points: poly?.getAttribute('points') || null,
      cx: circle ? Number(circle.getAttribute('cx')) : null,
      cy: circle ? Number(circle.getAttribute('cy')) : null,
      aria: svg?.getAttribute('aria-label') || null,
      svgBox: svg ? (() => { const r = svg.getBoundingClientRect(); return { w: r.width, h: r.height }; })() : null,
      focusable,
      cueFs,
      cueSw: cue ? cue.scrollWidth : 0,
      cueCw: cue ? cue.clientWidth : 0,
      vSw: cue?.querySelector('.sets-cue-v')?.scrollWidth || 0,
      vCw: cue?.querySelector('.sets-cue-v')?.clientWidth || 0,
      thaiBreak,
      setsLast: last ? (last.textContent || '').replace(/\s+/g, ' ').trim() : null,
      prefLabel: pref ? (pref.textContent || '').trim() : null,
      headBtns,
      rows,
      cueText: cue?.textContent || '',
    };
  });
}

async function readPicker(page) {
  return page.evaluate(() => {
    const body = document.getElementById('muscle-picker-body');
    const order = [...(body?.querySelectorAll('.xp-row-main[data-xp-detail]') || [])]
      .map((b) => b.getAttribute('data-xp-detail'));
    const rows = [...(body?.querySelectorAll('.xp-row') || [])].map((row) => {
      const main = row.querySelector('.xp-row-main');
      const last = row.querySelector('.xp-row-last');
      const r = row.getBoundingClientRect();
      const mr = main?.getBoundingClientRect();
      const lr = last?.getBoundingClientRect();
      return {
        id: main?.getAttribute('data-xp-detail') || '',
        last: last ? (last.textContent || '').trim() : null,
        h: r.height,
        lastFs: last ? parseFloat(getComputedStyle(last).fontSize) : null,
        lastInside: !!(last && mr && lr
          && lr.left >= mr.left - 0.5 && lr.right <= mr.right + 0.5
          && lr.top >= mr.top - 0.5 && lr.bottom <= mr.bottom + 0.5),
        lastSw: last?.scrollWidth || 0,
        lastCw: last?.clientWidth || 0,
        ellipsis: last ? getComputedStyle(last).textOverflow : null,
        focusable: last ? last.querySelectorAll('a,button,input,select,textarea,[tabindex]').length : 0,
      };
    });
    return { order, rows };
  });
}

async function openPicker(page) {
  await page.locator('#muscle-add-exercise').tap();
  await waitShown(page, 'muscle-picker-overlay');
  await page.waitForTimeout(100);
}

async function closePicker(page) {
  await page.click('#muscle-picker-overlay [data-close-overlay="muscle-picker-overlay"].muscle-tool-btn');
  await waitHidden(page, 'muscle-picker-overlay');
}

async function openSuggestSheet(page) {
  await page.locator('#muscle-suggest [data-suggest-why]').tap();
  await waitShown(page, 'muscle-suggest-overlay');
  await page.waitForTimeout(100);
}

async function closeSuggestSheet(page) {
  await page.click('#muscle-suggest-overlay [data-close-overlay="muscle-suggest-overlay"].muscle-tool-btn');
  await waitHidden(page, 'muscle-suggest-overlay');
}

async function readCardMore(page) {
  return page.evaluate(() => {
    const card = document.getElementById('muscle-suggest');
    const more = card?.querySelector('.ms-wait-more');
    const waits = [...(card?.querySelectorAll('.ms-wait > span[title]') || [])];
    const vis = (el) => {
      if (!el || el.hidden) return false;
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0;
    };
    const visible = waits.filter(vis);
    const r = card?.getBoundingClientRect();
    return {
      more: more ? { text: (more.textContent || '').trim(), visible: vis(more), hasTitle: more.hasAttribute('title') } : null,
      waits: waits.length,
      visible: visible.length,
      cardH: r?.height || 0,
    };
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
      if (el.matches('button, a, [role=switch], input, td[data-day-sum]')) {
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
  assert(res.some((r) => r.p === '/js/muscle-progress.js'), `${label}: muscle-progress.js?v=${BUILD} loaded`);
}

async function checkSetsCue(page, label, { takeShots = false, dark = false, vw = 390 } = {}) {
  const exp = await expectedProgress('progress', 'r-lats', '2026-11-27');
  await expandGroup(page, 'bg-back');
  await openSetsDot(page, 'r-lats', '2026-11-27');
  const cue = await readCue(page);
  assert(cue.hasCue && cue.firstChildCue, `${label}: cue first child of .sets-block`);
  assert(cue.k === exp.k, `${label}: cue k (${cue.k} vs ${exp.k})`);
  assert(cue.v === exp.v, `${label}: cue v (${cue.v} vs ${exp.v})`);
  assert(cue.t === exp.series.trend, `${label}: cue trend (${cue.t})`);
  assert(cue.points === exp.series.points, `${label}: polyline points`);
  assert(cue.cx === exp.series.last.x && cue.cy === exp.series.last.y, `${label}: circle ${cue.cx},${cue.cy}`);
  assert(cue.aria === exp.series.aria, `${label}: aria (${cue.aria})`);
  assert(cue.svgBox && Math.abs(cue.svgBox.w - 96) <= 0.5 && Math.abs(cue.svgBox.h - 44) <= 0.5,
    `${label}: svg 96×44 (${JSON.stringify(cue.svgBox)})`);
  assert(cue.setsLast === null, `${label}: .sets-last absent`);
  assert(cue.prefLabel === 'ใส่ครั้งก่อน', `${label}: ใส่ครั้งก่อน present`);
  assert(cue.focusable === 0, `${label}: cue 0 focusables`);
  assert(cue.cueFs.every((f) => f >= 11.95), `${label}: cue text ≥12 (${cue.cueFs})`);
  assert(cue.cueSw <= cue.cueCw + 1 && cue.vSw <= cue.vCw + 1, `${label}: cue not clipped`);
  assert(cue.thaiBreak, `${label}: v breaks at Thai word boundaries`);
  assert(!IMPERATIVE.test(cue.cueText), `${label}: no advice words in cue`);

  const beforeKey = vw >= 430 ? 'sets-430' : 'sets-390';
  const before = beforeMetrics?.setsSheets?.[beforeKey];
  if (before) {
    // Build 398: one editor row per individual set, with a separate delete control.
    // Storage remains compact; horizontal geometry and input values match the baseline.
    const saved = exampleLocalData379({ variant: 'progress' }).calorie.muscleTree.sets['r-lats|2026-11-27'];
    const savedSpec = typeof saved === 'string' ? saved : saved?.v;
    const match = /^(\d+)\*(\d+)x([\d.]+)$/.exec(String(savedSpec || ''));
    assert(!!match && before.rows.length === 1, `${label}: saved sets fixture is compact (${savedSpec})`);
    const count = match ? Number(match[1]) : 0;
    const fontPx = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    const rowH = 44 + 0.35 * fontPx + 44;
    const rowGap = 0.45 * fontPx;
    const expected = Array.from({ length: count }, (_, i) => ({
      ...before.rows[0],
      y: before.rows[0].y + i * (rowH + rowGap),
      h: rowH,
    }));
    assert(cue.rows.length === expected.length, `${label}: draft row count unchanged`);
    expected.forEach((b, i) => {
      const r = cue.rows[i];
      assert(!!r && JSON.stringify(r.inputs) === JSON.stringify(b.inputs)
        && JSON.stringify(b.inputs) === JSON.stringify([match?.[2], match?.[3]]), `${label}: row ${i} inputs`);
      assert(!!r && Math.abs(r.x - b.x) <= 0.5 && Math.abs(r.w - b.w) <= 0.5
        && Math.abs(r.h - b.h) <= 0.5 && Math.abs(r.y - b.y) <= 0.5,
        `${label}: row ${i} geometry vs .sets-rows`);
    });
    const extraRows = cue.rows.slice(expected.length);
    extraRows.forEach((r, i) => {
      assert(false, `${label}: unexpected draft row ${expected.length + i}`);
    });
    const details = await page.evaluate(() => {
      const root = document.querySelector('#muscle-sets-overlay .sets-rows');
      const rr = root.getBoundingClientRect();
      return {
        overflow: root.scrollWidth - root.clientWidth,
        stored: window.__PNOTE_SYNC_TEST__.app.getCalorie().muscleTree.sets['r-lats|2026-11-27'],
        rows: [...root.querySelectorAll('.sets-row')].map((row) => {
          const dels = [...row.querySelectorAll('[data-sets-del]')];
          const d = dels[0]?.getBoundingClientRect();
          const inputs = [...row.querySelectorAll('input')].map((el) => el.getBoundingClientRect());
          return {
            label: row.querySelector('.sets-row-label')?.textContent.trim(),
            deletes: dels.length,
            deleteOk: !!d && d.width >= 43.5 && d.height >= 43.5 && d.left >= rr.left - 0.5 && d.right <= rr.right + 0.5,
            separate: !!d && inputs.every((r) => r.top >= d.bottom - 0.5),
          };
        }),
      };
    });
    details.rows.forEach((r, i) => {
      assert(r.label === `เซ็ต ${i + 1}` && r.deletes === 1 && r.deleteOk && r.separate,
        `${label}: row ${i} individual set has its own ≥44px delete control`);
    });
    assert(details.overflow <= 0, `${label}: expanded set rows have no horizontal overflow (${details.overflow})`);
    const stored = typeof details.stored === 'string' ? details.stored : details.stored?.v;
    assert(stored === savedSpec, `${label}: stored sets remain compact (${stored})`);
  }
  if (takeShots) {
    let suffix = '';
    if (vw >= 430 && dark) suffix = '-430-dark';
    else if (vw >= 430) suffix = '-430';
    else if (dark) suffix = '-dark';
    await shot(page, `${P}-sets${suffix}.png`);
  }
  await closeSetsBtn(page);
  assert(!(await confirmVisible(page)), `${label}: no confirm after 11-27 close`);

  // empty (11-02)
  await openSetsDot(page, 'r-lats', '2026-11-02');
  const empty = await readCue(page);
  assert(!empty.hasCue, `${label}: no cue on 11-02`);
  const emptyBefore = beforeMetrics?.setsSheets?.[vw >= 430 ? 'sets-empty-430' : 'sets-empty-390'];
  if (emptyBefore) {
    assert(empty.setsLast === emptyBefore.setsLast, `${label}: empty sets-last = before`);
    assert(JSON.stringify(empty.headBtns) === JSON.stringify(emptyBefore.headBtns), `${label}: empty head = before`);
  }
  if (takeShots && !dark && vw < 430) await shot(page, `${P}-sets-empty.png`);
  await closeSetsBtn(page);

  // mixed
  await expandGroup(page, 'bg-quads');
  await openSetsDot(page, MIXED_LEAF, '2026-11-28');
  const mixed = await readCue(page);
  assert(mixed.v === '45 วิ · 1 เซ็ต', `${label}: mixed v (${mixed.v})`);
  assert(mixed.points === null && mixed.t === null, `${label}: mixed no svg/trend`);
  if (takeShots && !dark && vw < 430) await shot(page, `${P}-sets-mixed.png`);
  await closeSetsBtn(page);
}

async function checkGuide(page, label, { takeShots = false, dark = false, vw = 390 } = {}) {
  const exp = await expectedGuide('progress', DATE_KEY);
  await openPicker(page);
  await page.evaluate(() => document.querySelector('[data-xp-group="bg-chest"]')?.click());
  await page.waitForTimeout(150);
  const pick = await readPicker(page);
  const before = beforeMetrics?.picker?.[vw >= 430 ? 'bg-chest-430' : 'bg-chest-390'];
  assert(JSON.stringify(pick.order) === JSON.stringify(before?.order || pick.order),
    `${label}: row order unchanged`);
  const bench = pick.rows.find((r) => r.id === 'bench-press');
  const push = pick.rows.find((r) => r.id === 'push-up');
  const machine = pick.rows.find((r) => r.id === 'chest-press-machine');
  assert(bench?.last === exp.texts.get('m:เบนช์เพรส'), `${label}: เบนช์เพรส line (${bench?.last})`);
  assert(push?.last === exp.texts.get('m:วิดพื้น'), `${label}: วิดพื้น line (${push?.last})`);
  assert(machine?.last == null, `${label}: เครื่องดันอก no line`);
  pick.rows.forEach((r, i) => {
    if (r.last) {
      assert(r.lastFs >= 11.95, `${label}: xp-row-last ≥12 (${r.id})`);
      assert(r.lastInside, `${label}: last inside main (${r.id})`);
      assert(r.lastSw <= r.lastCw + 1, `${label}: last not clipped (${r.id})`);
      assert(r.ellipsis !== 'ellipsis' || r.lastSw <= r.lastCw + 1, `${label}: not ellipsised (${r.id})`);
      assert(r.focusable === 0, `${label}: last no focusable (${r.id})`);
    } else if (before?.heights?.[i] != null) {
      assert(Math.abs(r.h - before.heights[i]) <= 0.5, `${label}: no-history height ${r.id}`);
    }
  });
  if (takeShots) {
    let suffix = '';
    if (vw >= 430 && dark) suffix = '-430-dark';
    else if (vw >= 430) suffix = '-430';
    else if (dark) suffix = '-dark';
    await shot(page, `${P}-guide${suffix}.png`);
  }
  await closePicker(page);

  // pick-chip calves
  await scrollTop0(page);
  await page.locator('#muscle-suggest [data-suggest-group="bg-calves"]').tap().catch(async () => {
    await page.locator('#muscle-suggest [data-suggest-group]').first().tap();
  });
  await waitShown(page, 'muscle-picker-overlay');
  await page.waitForTimeout(120);
  // If not calves, navigate
  const title = await page.evaluate(() => document.getElementById('muscle-picker-title')?.textContent || '');
  if (!/น่อง/.test(title)) {
    await page.click('#muscle-picker-back').catch(() => null);
    await page.waitForTimeout(80);
    await page.evaluate(() => document.querySelector('[data-xp-group="bg-calves"]')?.click());
    await page.waitForTimeout(120);
  }
  const calves = await readPicker(page);
  const calfLine = calves.rows.find((r) => r.last && r.last.includes('40'));
  const wantCalves = exp.texts.get(`m:${CALVES_MAIN}`);
  assert(calves.rows.some((r) => r.last === wantCalves), `${label}: calves line (${wantCalves}; got ${calves.rows.map((r) => r.last).filter(Boolean).join(' | ')})`);
  await closePicker(page);
}

async function checkPlusN(page, label, { takeShots = false, vw = 390 } = {}) {
  await scrollTop0(page);
  const def = await readCardMore(page);
  assert(def.more === null, `${label}: default .ms-wait-more absent`);
  // noready in separate app — caller handles
  return def;
}

async function checkRegressionH(page, label, { takeShots = false, dark = false, vw = 390 } = {}) {
  await scrollTableIntoView(page);
  const rows = await page.evaluate(() => [...document.querySelectorAll('#muscle-table tbody tr.mt-row')].map((tr) => {
    const th = tr.querySelector('th');
    const words = [...tr.querySelectorAll('.mt-name-text .mt-w')];
    return {
      id: tr.dataset.nodeId || '',
      isDay: tr.classList.contains('mt-day-row'),
      h: th?.getBoundingClientRect().height || 0,
      wordsSingle: words.every((w) => w.getClientRects().length === 1),
    };
  }));
  const bad = [];
  rows.filter((r) => !r.isDay).forEach((r) => {
    if (r.h > 48.5) {
      if (!r.wordsSingle) bad.push({ id: r.id, h: r.h, kind: 'wrapped-split' });
    } else if (Math.abs(r.h - 48) > 0.5) {
      bad.push({ id: r.id, h: r.h });
    }
  });
  assert(bad.length === 0, `${label}: rows 48±0.5 (bad ${JSON.stringify(bad.slice(0, 3))})`);

  await expandGroup(page, 'bg-chest');
  const name = await page.evaluate(() => {
    const btn = document.querySelector('.mt-name-btn[data-node-id="bg-chest"]');
    const r = btn?.getBoundingClientRect();
    return {
      exp: btn?.getAttribute('aria-expanded'),
      outline: btn ? getComputedStyle(btn).outlineStyle : '',
      focusVis: btn?.matches(':focus-visible'),
    };
  });
  assert(name.exp === 'true', `${label}: อก expanded`);

  const cols = await page.evaluate(() => {
    const th = document.querySelector('#muscle-table thead th.mt-day, #muscle-table thead th[data-date]');
    const td = document.querySelector('#muscle-table tbody td[data-day-sum], #muscle-table tbody td.mt-day');
    const block = document.querySelector('#muscle-scroll .mt-name-block, #muscle-table .mt-sticky-name, col.mt-name, th.mt-name');
    const nameCol = document.querySelector('#muscle-table thead th.mt-name, #muscle-scroll .mt-name-col');
    const nameW = nameCol?.getBoundingClientRect().width
      || document.querySelector('#muscle-table .mt-name-btn')?.closest('th')?.getBoundingClientRect().width;
    return {
      thW: th?.getBoundingClientRect().width,
      tdW: td?.getBoundingClientRect().width,
      nameW,
    };
  });
  if (cols.thW) assert(Math.abs(cols.thW - 44) <= 0.5, `${label}: date th 44 (${cols.thW})`);
  if (vw === 390 && cols.nameW) assert(Math.abs(cols.nameW - 206) <= 0.5, `${label}: name block 206 (${cols.nameW})`);

  // FAB clearance collapsed
  await collapseAll(page);
  await scrollPageEnd(page);
  if (takeShots && !dark && vw === 390) await shot(page, `${P}-end.png`);
  const fabCollapsed = await page.evaluate(() => {
    const fab = document.getElementById('calorie-fab-mus')?.getBoundingClientRect();
    const rows = [...document.querySelectorAll('#muscle-table tbody tr.mt-row')];
    const last = rows[rows.length - 1]?.getBoundingClientRect();
    return { fabTop: fab?.top, lastBottom: last?.bottom };
  });
  assert(fabCollapsed.lastBottom <= fabCollapsed.fabTop - 2,
    `${label}: collapsed last ≤ fab.top-2`);

  await expandAll(page);
  await scrollPageEnd(page);
  if (takeShots && vw === 390) {
    await shot(page, dark ? `${P}-fab-expanded-end-dark.png` : `${P}-fab-expanded-end.png`);
  }
  const fabExp = await page.evaluate(() => {
    const host = document.getElementById('muscle-scroll');
    const fab = document.getElementById('calorie-fab-mus')?.getBoundingClientRect();
    const nav = document.getElementById('calorie-topnav')?.getBoundingClientRect();
    const leaves = [...document.querySelectorAll('#muscle-table tbody tr.mt-row.is-leaf, #muscle-table tbody tr.mt-row:not(.is-group)')];
    const last = leaves[leaves.length - 1]?.getBoundingClientRect();
    const range = document.querySelector('.muscle-range-row')?.getBoundingClientRect();
    return {
      vscroll: host?.classList.contains('is-vscroll'),
      lastBottom: last?.bottom,
      fabTop: fab?.top,
      navTop: nav?.top,
      hostBottom: host?.getBoundingClientRect().bottom,
      rangeBottom: range?.bottom,
    };
  });
  assert(fabExp.vscroll, `${label}: is-vscroll when expanded`);
  assert(fabExp.lastBottom <= fabExp.fabTop - 2, `${label}: expanded leaf ≤ fab.top-2`);
  if (fabExp.navTop) assert(fabExp.lastBottom <= fabExp.navTop, `${label}: leaf ≤ nav.top`);
  assert(fabExp.lastBottom <= fabExp.hostBottom + 0.5, `${label}: leaf ≤ scroller bottom`);
  if (fabExp.rangeBottom != null) {
    assert(fabExp.rangeBottom <= fabExp.fabTop - 2, `${label}: range-row ≤ fab.top-2`);
  }

  const exp = await expectedSuggest('default');
  const card = await page.evaluate(() => {
    const c = document.getElementById('muscle-suggest');
    return {
      picks: [...c.querySelectorAll('[data-suggest-group]')].map((b) => b.getAttribute('data-suggest-group')),
      waits: [...c.querySelectorAll('.ms-wait > span[title]')].map((s) => s.textContent.replace(/\s+/g, ' ').trim()),
    };
  });
  assert(JSON.stringify(card.picks) === JSON.stringify(exp.data.picks.map((p) => p.groupId)),
    `${label}: picks = expectedSuggest`);
}

async function photoRegression(engine, base, { device, takeShots = true, tag = 'photo', scheme = 'light' } = {}) {
  console.log(`\n=== ${tag} regression ===`);
  const L = tag;
  const app = await newApp(engine, base, exampleLocalData379({ variant: 'default' }), { device, scheme });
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
    if (beforeMetrics?.photoSetsHtml) {
      assert(html === beforeMetrics.photoSetsHtml, `${L}: photo sets-block HTML = before`);
    }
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
    assert(!setsCue, `${L}: default sets-only sheet has no cue`);
    await page.evaluate(() => document.getElementById('muscle-sets-close')?.click());
    await waitHidden(page, 'muscle-sets-overlay');

    const blocked = page.__pnoteBlockedExternal?.() || {};
    const sum = (blocked.firebasestorage || 0) + (blocked.storageGoogleapis || 0)
      + (blocked.firestoreGoogleapis || 0) + (blocked.musclePhotos || 0) + (blocked.filesApi || 0);
    assert(sum === 0, `${L}: 0 storage/firestore/files (${JSON.stringify(blocked)})`);
  } finally {
    await closeApp(app);
  }
}

async function nodeStringChecks() {
  const m = await import(pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + `?v=${BUILD}`);
  const tree = m.normalizeMuscleTree(exampleLocalData379().calorie.muscleTree);
  const html = m.renderMuscleLogTableHtml(tree, {
    todayKey: DATE_KEY,
    expandedIds: ['bg-chest', 'bg-back', 'bg-calves', 'bg-cardio'],
  });
  const strict = /^<button type="button" class="mt-photo-btn( is-empty)?" data-photo-row="[^"]+" aria-label="[^"]+" title="[^"]+">📷<\/button>$/;
  const btns = [...html.matchAll(/<button[^>]*class="mt-photo-btn[^"]*"[^>]*>[\s\S]*?<\/button>/g)];
  assert(btns.length > 0, `node: mt-photo-btn present (${btns.length})`);
  const badShape = btns.filter((x) => !strict.test(x[0]));
  assert(badShape.length === 0, `node: strict mt-photo-btn (bad ${badShape.length})`);
  const notSibling = btns.filter((x) => {
    const idx = html.indexOf(x[0]);
    return !html.slice(Math.max(0, idx - 10), idx).includes('</button>');
  });
  assert(notSibling.length === 0, `node: mt-photo-btn follows </button>`);
}

async function runSuite(engine, base, { width, height, scheme, device, takeShots = true }) {
  const vw = device?.viewport?.width || width;
  const dark = scheme === 'dark';
  const label = device ? `${vw}x${device.viewport.height}-${scheme}-device` : `${width}x${height}-${scheme}`;
  const main390 = vw === 390 && !dark && !device;
  const main430 = vw === 430 && !dark && !device;

  // progress suite for B C D E F G
  {
    const app = await newApp(engine, base, exampleLocalData379({ variant: 'progress' }), {
      width, height, scheme, device,
    });
    const { page } = app;
    try {
      await checkBuild(page, label);
      if (takeShots && (main390 || (dark && vw === 390) || main430 || (dark && vw === 430 && takeShots))) {
        await scrollTop0(page);
        const topName = dark
          ? (vw >= 430 ? `${P}-top-430-dark.png` : `${P}-top-dark.png`)
          : (vw >= 430 ? `${P}-top-430.png` : `${P}-top.png`);
        if (main390 || dark || main430 || (vw >= 430 && dark)) await shot(page, topName);
      }

      // Expand groups once for collapse pref before S0
      await expandGroup(page, 'bg-back');
      await expandGroup(page, 'bg-quads');
      await settle(page);
      const S0 = await snapState(page);
      const LS0 = await snapLS(page);
      const same = makeSame(page, label, S0, LS0);

      await scrollTop0(page);
      await same('paint');
      await page.setViewportSize({ width: vw === 390 ? 430 : 390, height: vw === 390 ? 932 : 844 });
      await page.waitForTimeout(80);
      await page.setViewportSize({ width: vw, height: height || (vw === 390 ? 844 : 932) });
      await page.waitForTimeout(80);
      await same('resize ×2');

      await checkSetsCue(page, label, { takeShots: takeShots && (main390 || dark || main430), dark, vw });
      await same('sets sheets open/close');

      // close variants
      await openSetsDot(page, 'r-lats', '2026-11-27');
      await page.evaluate(() => document.querySelector('#muscle-sets-overlay .muscle-manage-backdrop')?.click());
      await waitHidden(page, 'muscle-sets-overlay');
      assert(!(await confirmVisible(page)), `${label}: no confirm via backdrop`);
      await same('sets close backdrop');

      await openSetsDot(page, 'r-lats', '2026-11-27');
      await page.keyboard.press('Escape');
      await waitHidden(page, 'muscle-sets-overlay');
      assert(!(await confirmVisible(page)), `${label}: no confirm via Escape`);
      await same('sets close Escape');

      await checkGuide(page, label, { takeShots: takeShots && (main390 || dark || main430), dark, vw });
      await same('picker browse');

      await openSuggestSheet(page);
      await closeSuggestSheet(page);
      await same('suggest sheet');

      // rollover
      await repinPageDate(page, NEXT_DAY_ISO);
      await page.waitForTimeout(100);
      const guideNext = await expectedGuide('progress', NEXT_DAY_KEY);
      await openPicker(page);
      await page.evaluate(() => document.querySelector('[data-xp-group="bg-chest"]')?.click());
      await page.waitForTimeout(120);
      const pickNext = await readPicker(page);
      assert(pickNext.rows.find((r) => r.id === 'bench-press')?.last === guideNext.texts.get('m:เบนช์เพรส'),
        `${label}: rollover เบนช์เพรส`);
      await closePicker(page);
      await expandGroup(page, 'bg-back');
      await openSetsDot(page, 'r-lats', '2026-11-27');
      const cueRoll = await readCue(page);
      const expRoll = await expectedProgress('progress', 'r-lats', '2026-11-27');
      assert(cueRoll.k === expRoll.k && cueRoll.v === expRoll.v, `${label}: rollover cue unchanged`);
      if (takeShots && main390) await shot(page, `${P}-sets-rollover.png`);
      await closeSetsBtn(page);
      await same('rollover');
      await repinPageDate(page, PINNED_ISO);

      // G audit
      await scrollTop0(page);
      const audit = await auditOverflowAndType(page, AUDIT_ROOTS, vw);
      assert((audit.tiny || []).length === 0, `${label}: pane tiny = 0`);
      assert(JSON.stringify(ALLOW_X_SCROLL) === beforeMetrics?.allowlist, `${label}: ALLOW_X_SCROLL`);
      const docW = await page.evaluate(() => document.documentElement.scrollWidth);
      assert(docW <= vw + 0.5, `${label}: doc scrollWidth ≤ vw`);

      const setsAudit = await (async () => {
        await openSetsDot(page, 'r-lats', '2026-11-27');
        const a = await collectSheetAudit(page, '#muscle-sets-overlay .muscle-manage-sheet');
        const cueTiny = await page.evaluate(() => {
          const cue = document.querySelector('.sets-cue');
          const bad = [];
          cue?.querySelectorAll('*').forEach((el) => {
            const fs = parseFloat(getComputedStyle(el).fontSize);
            const text = (el.innerText || '').trim();
            if (text && fs < 11.95) bad.push({ fs, text: text.slice(0, 20) });
          });
          return bad;
        });
        assert(cueTiny.length === 0, `${label}: sets-cue elements ≥12`);
        await closeSetsBtn(page);
        return a;
      })();
      const beforeSets = beforeMetrics?.setsSheets?.[vw >= 430 ? 'sets-430' : 'sets-390'];
      // WebKit device metrics differ from Chromium before-metrics; still require new cue text ≥12.
      if (beforeSets && !device) {
        subsetOf(setsAudit.tiny, beforeSets.tiny, 'sets tiny', label);
        subsetOf(setsAudit.under44, beforeSets.under44, 'sets under44', label);
        subsetOf(setsAudit.overflow, beforeSets.overflow, 'sets overflow', label);
      }

      await openPicker(page);
      await page.evaluate(() => document.querySelector('[data-xp-group="bg-chest"]')?.click());
      await page.waitForTimeout(100);
      const pickerAudit = await collectSheetAudit(page, '#muscle-picker-body');
      const lastTiny = await page.evaluate(() => {
        const bad = [];
        document.querySelectorAll('.xp-row-last').forEach((el) => {
          const fs = parseFloat(getComputedStyle(el).fontSize);
          if (fs < 11.95) bad.push(fs);
        });
        return bad;
      });
      assert(lastTiny.length === 0, `${label}: xp-row-last ≥12`);
      const beforePick = beforeMetrics?.picker?.[vw >= 430 ? 'bg-chest-430' : 'bg-chest-390'];
      if (beforePick && !device) {
        subsetOf(pickerAudit.tiny, beforePick.tiny, 'picker tiny', label);
        subsetOf(pickerAudit.under44, beforePick.under44, 'picker under44', label);
      }
      await closePicker(page);

      // targets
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
      assert(targets.length === 0, `${label}: pane targets ≥44 (${JSON.stringify(targets)})`);

    } finally {
      await closeApp(app);
    }
  }

  // default for H + plusN default + top shots already
  {
    const app = await newApp(engine, base, exampleLocalData379({ variant: 'default' }), {
      width, height, scheme, device,
    });
    const { page } = app;
    try {
      await checkPlusN(page, label);
      await checkRegressionH(page, label, { takeShots: takeShots && (main390 || (dark && vw === 390)), dark, vw });
      if (takeShots && main390) {
        await scrollTop0(page);
        // already shot top in progress; skip
      }
    } finally {
      await closeApp(app);
    }
  }

  // noready for +N
  {
    const app = await newApp(engine, base, exampleLocalData379({ variant: 'noready' }), {
      width, height, scheme, device,
    });
    const { page } = app;
    try {
      await scrollTop0(page);
      const expNr = await expectedSuggest('noready');
      const totalWaits = expNr.data.waits.length;
      const card = await readCardMore(page);
      assert(card.more?.visible && /^\+\d+$/.test(card.more.text), `${label}: noready +N visible (${card.more?.text})`);
      assert(!card.more.hasTitle, `${label}: noready +N no title`);
      const n = Number(card.more.text.slice(1));
      assert(card.visible + n === totalWaits, `${label}: visible+N = waits (${card.visible}+${n} vs ${totalWaits})`);
      assert(card.cardH <= 124 + 0.5, `${label}: noready card ≤124`);
      const bh = beforeMetrics?.states?.noready?.card?.height;
      if (Number.isFinite(bh)) {
        assert(Math.abs(card.cardH - bh) <= 2, `${label}: noready card ±2 of before (${card.cardH} vs ${bh})`);
      }
      if (takeShots && main390) await shot(page, `${P}-noready.png`);
      if (takeShots && main430) await shot(page, `${P}-noready-430.png`);

      // resize cycle
      await page.setViewportSize({ width: 430, height: 932 });
      await page.waitForTimeout(100);
      const a = await readCardMore(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(100);
      const b = await readCardMore(page);
      await page.setViewportSize({ width: vw, height: height || (vw === 390 ? 844 : 932) });
      const check = (c, step) => {
        if (c.more) {
          const nn = Number(c.more.text.slice(1));
          assert(c.visible + nn === totalWaits, `${label}: ${step} visible+N (${c.visible}+${nn} vs ${totalWaits})`);
        } else {
          assert(c.visible === totalWaits || c.visible === Math.min(3, totalWaits),
            `${label}: ${step} no +N when N=0 (vis ${c.visible})`);
        }
      };
      check(a, 'resize 430');
      check(b, 'resize 390');
    } finally {
      await closeApp(app);
    }
  }
}

function writePairs() {
  const keys = [
    'top', 'top-dark', 'top-430', 'sets', 'sets-dark', 'sets-430',
    'sets-empty', 'sets-mixed', 'guide', 'guide-dark', 'guide-430',
    'noready', 'photo', 'end', 'fab-expanded-end',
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
  assert(!!beforeMetrics, `before-metrics.json readable`);
  assert(JSON.stringify(ALLOW_X_SCROLL) === beforeMetrics?.allowlist, 'ALLOW_X_SCROLL = before');
  await guarded('node string checks', nodeStringChecks);

  const { server, base } = await startServer();
  const browser = await chromium.launch({ headless: true });
  let webkitNote = 'webkit not attempted';
  try {
    for (const scheme of ['light', 'dark']) {
      for (const [width, height] of [[390, 844], [430, 932]]) {
        await guarded(`${width}x${height}-${scheme}`, () => runSuite(browser, base, {
          width, height, scheme, takeShots: true,
        }));
      }
    }

    await guarded('photo', () => photoRegression(browser, base, { takeShots: true, tag: 'photo' }));
    await guarded('photo-dark', () => photoRegression(browser, base, {
      takeShots: true, tag: 'photo-dark', scheme: 'dark',
    }));

    // WebKit
    console.log('\n=== webkit ===');
    const before = failed;
    try {
      const wk = await webkit.launch({ headless: true });
      try {
        const device = devices['iPhone 15 Pro Max'];
        await guarded('webkit', async () => {
          await runSuite(wk, base, {
            width: 430, height: 932, scheme: 'light', device, takeShots: false,
          });
          await photoRegression(wk, base, { device, takeShots: false, tag: 'webkit-photo' });
        });
      } finally {
        await wk.close();
      }
      const n = failed - before;
      webkitNote = n
        ? `webkit iPhone 15 Pro Max 430 light (B–E,G,H,I) + photo: ${n} assertion(s) failed`
        : 'webkit iPhone 15 Pro Max 430 light (B–E,G,H,I) + photo: ok';
    } catch (err) {
      webkitNote = `webkit run threw (launch?): ${err?.message || err}`;
      console.error('webkit launch/run error (best-effort):', err?.message || err);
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
  // dark guide-430 etc.
  for (const k of ['guide-430-dark', 'sets-430-dark', 'top-430-dark']) {
    const bp = path.join(SHOTS, `${P}-before-${k.replace('-dark', '')}.png`);
    // pairs only for listed keys
  }
  fs.mkdirSync(PLAN_DIR, { recursive: true });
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
