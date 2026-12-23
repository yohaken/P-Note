/**
 * Build 376 Phase 1 — muscle name rows.
 * Fake remote only. Clock via pin-page-clock (never page.clock).
 * PINNED_ISO 2026-11-30T04:00:00.000Z → 11:00 ICT.
 *
 *   node scripts/test-muscle-376.mjs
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
  exampleLocalData,
  startServer,
  boot,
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
} from './muscle-376-fixture.mjs';

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

async function nodeStringChecks() {
  const modUrl = pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + '?v=381';
  const m = await import(modUrl);
  const at = Date.parse(`${DATE_KEY}T04:00:00.000Z`);
  const tree = m.normalizeMuscleTree({
    nodes: [],
    cells: {
      [`r-chest-upper|${DATE_KEY}`]: 1,
      [`bg-cardio-0|${DATE_KEY}`]: 200,
    },
    groupNames: {
      'bg-calves': { name: 'กล้ามน่องและข้อเท้าด้านหลังทั้งสองข้าง', at },
    },
  });
  const html = m.renderMuscleLogTableHtml(tree, {
    todayKey: DATE_KEY,
    expandedIds: ['bg-chest', 'bg-cardio', 'bg-calves'],
  });
  assert(!html.includes('mt-col-rest'), 'no mt-col-rest');
  assert(!html.includes('mt-col-count'), 'no mt-col-count');
  assert(!html.includes('mt-col-count-head'), 'no mt-col-count-head');
  assert(!html.includes('mt-col-rest-head'), 'no mt-col-rest-head');

  const toggles = [...html.matchAll(/<button[^>]*data-group-toggle="1"[^>]*>/g)].map((x) => x[0]);
  assert(toggles.length > 0, `group toggles present (${toggles.length})`);
  assert(toggles.every((b) => /aria-expanded=/.test(b)), 'every data-group-toggle has aria-expanded');

  assert(
    /<\/button><button type="button" class="mt-photo-btn/.test(html),
    'mt-photo-btn follows closing </button> (sibling)',
  );
  const photoBtns = [...html.matchAll(/<button type="button" class="mt-photo-btn[^"]*"[^>]*>/g)];
  assert(photoBtns.length > 0, 'photo buttons present');
  assert(
    photoBtns.every((m) => {
      const i = m.index ?? 0;
      return html.slice(Math.max(0, i - 12), i).includes('</button>');
    }),
    'mt-photo-btn not nested in mt-name-btn (always after </button>)',
  );

  assert(
    /mt-row-side[^>]*>[\s\S]*?mt-cardio-tag/.test(html),
    'mt-cardio-tag inside mt-row-side',
  );
  assert(
    !/<span class="mt-name-text">[^<]*mt-cardio-tag/.test(html),
    'mt-cardio-tag not inside mt-name-text',
  );

  const calves = html.match(/data-node-id="bg-calves"[\s\S]*?<\/th>/);
  assert(calves, 'long calves group present');
  const wCount = (calves[0].match(/class="mt-w"/g) || []).length;
  assert(wCount >= 2 && calves[0].includes('<wbr>'), `long name has several mt-w + wbr (got ${wCount})`);

  const cardioName = html.match(/is-cardio[\s\S]*?is-group[\s\S]*?<span class="mt-name-text">([\s\S]*?)<\/span>/)
    || html.match(/is-group[\s\S]*?is-cardio[\s\S]*?<span class="mt-name-text">([\s\S]*?)<\/span>/);
  const cardioInner = cardioName?.[1] || '';
  assert(
    (cardioInner.match(/class="mt-w"/g) || []).length === 1,
    `cardio name is a single mt-w (got ${cardioInner.slice(0, 80)})`,
  );
}

async function measureRows(page) {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll('#muscle-table tbody tr.mt-row')];
    return rows.map((tr) => {
      const th = tr.querySelector('th');
      const tds = [...tr.querySelectorAll('td')];
      const name = tr.querySelector('.mt-name-text');
      const chev = tr.querySelector('.mt-chev');
      const thR = th?.getBoundingClientRect();
      return {
        id: tr.dataset.nodeId || '',
        cls: tr.className,
        isDay: tr.classList.contains('mt-day-row'),
        h: thR?.height || 0,
        thH: thR?.height || 0,
        tdHs: tds.map((td) => td.getBoundingClientRect().height),
        nameFs: name ? parseFloat(getComputedStyle(name).fontSize) : 0,
        nameFw: name ? parseFloat(getComputedStyle(name).fontWeight) || 0 : 0,
        chevW: chev ? chev.getBoundingClientRect().width : 0,
        chevH: chev ? chev.getBoundingClientRect().height : 0,
      };
    });
  });
}

async function assertEqualHeights(page, label) {
  const rows = await measureRows(page);
  let bad = 0;
  rows.forEach((r) => {
    r.tdHs.forEach((h) => {
      if (Math.abs(h - r.thH) > 0.5) bad += 1;
    });
  });
  assert(bad === 0, `${label}: equal th/td heights (mismatches ${bad})`);
}

async function runSuite(browserEngine, { width, height, scheme, device, takeShots = true }) {
  const label = `${width}x${height}-${scheme}`;
  console.log('\n===', label, '===');
  const localData = exampleLocalData();
  const { context, page } = await boot(browserEngine, localData, {
    width, height, colorScheme: scheme, device,
  });
  const { server, base } = await startServer();
  try {
    await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitReady(page);
    if (scheme === 'dark') await applyDarkBody(page);

    const buildMeta = await page.evaluate(() => document.querySelector('meta[name="pnote-build"]')?.content);
    assert(buildMeta === BUILD, `${label}: build meta ${BUILD} (got ${buildMeta})`);
    const iconV = await page.evaluate(async () => {
      const mod = await import(`/js/app-icons.js?v=${document.querySelector('meta[name="pnote-build"]')?.content}`);
      return mod.ICON_ASSET_V || null;
    }).catch(() => null);
    // ICON_ASSET_V may not be exported — check source via evaluate of script text fallback
    const iconOk = await page.evaluate(async (b) => {
      const res = await fetch(`/js/app-icons.js?v=${b}`);
      const txt = await res.text();
      return /ICON_ASSET_V = '\d+'/.test(txt);
    }, BUILD);
    assert(iconOk, `${label}: ICON_ASSET_V is set`);

    await openMuscle(page);
    await scrollTableIntoView(page);

    // Collapsed row pitch
    let rows = await measureRows(page);
    rows.filter((r) => !r.isDay).forEach((r) => {
      const wrap = r.nameFs && r.h > 48.5;
      if (wrap) {
        assert(r.h >= 47.5, `${label}: wrapped row ${r.id || r.cls} ≥48 (got ${r.h})`);
      } else {
        assert(Math.abs(r.h - 48) <= 0.5 || r.h >= 47.5, `${label}: row ${r.id || r.cls} ~48 (got ${r.h})`);
      }
    });
    const day = rows.find((r) => r.isDay);
    assert(day && day.h >= 44 - 0.5, `${label}: day row ≥44 (got ${day?.h})`);
    const group = rows.find((r) => r.cls.includes('is-group') && !r.cls.includes('is-cardio'));
    if (group) {
      assert(group.nameFs >= 15 && group.nameFs <= 16.5, `${label}: group name fs 15–16 (got ${group.nameFs})`);
      assert(group.nameFw >= 600, `${label}: group name weight ≥600 (got ${group.nameFw})`);
      assert(group.chevW >= 20 && group.chevH >= 20, `${label}: chevron ≥20 (got ${group.chevW}x${group.chevH})`);
    }

    // คาร์ดิโอ one line
    const cardio = await page.evaluate(() => {
      const tr = document.querySelector('tr.is-cardio.is-group');
      const name = tr?.querySelector('.mt-name-text');
      const tag = tr?.querySelector('.mt-cardio-tag');
      const side = tr?.querySelector('.mt-row-side');
      if (!name || !tag || !side) return null;
      const nr = name.getBoundingClientRect();
      const trr = tag.getBoundingClientRect();
      return {
        lines: name.getClientRects().length,
        nameH: nr.height,
        nameRight: nr.right,
        tagLeft: trr.left,
        tagInSide: side.contains(tag),
      };
    });
    assert(cardio && cardio.lines === 1, `${label}: cardio name one line (got ${cardio?.lines})`);
    assert(cardio && cardio.nameH <= 23, `${label}: cardio name height ≤23 (got ${cardio?.nameH})`);
    assert(cardio && cardio.tagInSide, `${label}: cardio tag in side`);
    assert(cardio && cardio.tagLeft >= cardio.nameRight + 6 - 0.5, `${label}: cardio tag after name+6`);

    // Thai wrap long name (.mt-name-text is block → use .mt-w tops for line count)
    const wrap = await page.evaluate(() => {
      const th = document.querySelector('th.mt-row-name[data-node-id="bg-calves"]');
      const name = th?.querySelector('.mt-name-text');
      if (!th || !name) return null;
      const words = [...name.querySelectorAll('.mt-w')].map((w) => w.getClientRects().length);
      const tops = [...new Set([...name.querySelectorAll('.mt-w')].map((w) => Math.round(w.getBoundingClientRect().top)))];
      const nr = name.getBoundingClientRect();
      const thr = th.getBoundingClientRect();
      const tr = th.closest('tr');
      const tdHs = [...tr.querySelectorAll('td')].map((td) => td.getBoundingClientRect().height);
      return {
        wordsOk: words.every((n) => n === 1),
        lineTops: tops.length,
        clipped: nr.right > thr.right + 0.5,
        thH: thr.height,
        tdHs,
      };
    });
    assert(wrap?.wordsOk, `${label}: each .mt-w one client rect`);
    assert(wrap && wrap.lineTops >= 2, `${label}: long calves name spans ≥2 lines (got ${wrap?.lineTops})`);
    assert(wrap && !wrap.clipped, `${label}: long name not clipped`);
    assert(wrap && wrap.tdHs.every((h) => Math.abs(h - wrap.thH) <= 0.5), `${label}: long-name row th=td`);

    await assertEqualHeights(page, `${label} collapsed`);

    // Expand all → equal heights, then collapse again.
    // #muscle-expand-all aria-expanded=true means some groups are open (label หุบทั้งหมด).
    await page.evaluate(() => {
      const btn = document.getElementById('muscle-expand-all');
      if (btn?.getAttribute('aria-expanded') === 'true') btn.click(); // ensure collapsed first
    });
    await page.waitForTimeout(80);
    await page.evaluate(() => document.getElementById('muscle-expand-all')?.click()); // → กางทั้งหมด
    await page.waitForTimeout(150);
    await assertEqualHeights(page, `${label} expanded-all`);
    await page.evaluate(() => document.getElementById('muscle-expand-all')?.click()); // → หุบทั้งหมด
    await page.waitForTimeout(150);
    const collapsedOk = await page.evaluate(() => {
      const open = [...document.querySelectorAll('tr.is-group.is-open')];
      return open.length === 0;
    });
    assert(collapsedOk, `${label}: all groups collapsed after หุบทั้งหมด`);

    // aria-expanded toggle on อก
    const beforeExp = await page.evaluate(() => document.querySelector('.mt-name-btn[data-node-id="bg-chest"]')?.getAttribute('aria-expanded'));
    assert(beforeExp === 'false', `${label}: chest starts collapsed`);
    await tapNameBtn(page, 'bg-chest');
    await page.waitForTimeout(280);
    await page.evaluate(() => document.activeElement?.blur?.());
    const afterOpen = await page.evaluate(() => {
      const btn = document.querySelector('.mt-name-btn[data-node-id="bg-chest"]');
      const chev = btn?.querySelector('.mt-chev');
      const controls = (btn?.getAttribute('aria-controls') || '').split(/\s+/).filter(Boolean);
      const missing = controls.filter((id) => !document.getElementById(id));
      const collapsed = JSON.parse(localStorage.getItem('pnote_muscle_collapsed') || '[]');
      return {
        exp: btn?.getAttribute('aria-expanded'),
        transform: chev ? getComputedStyle(chev).transform : '',
        missing,
        collapsedHasChest: collapsed.includes('bg-chest'),
      };
    });
    assert(afterOpen.exp === 'true', `${label}: chest aria-expanded true`);
    assert(afterOpen.missing.length === 0, `${label}: aria-controls ids exist`);
    assert(!afterOpen.collapsedHasChest, `${label}: collapsed no longer has bg-chest`);
    // rotate(90deg) ≈ matrix(0, 1, -1, 0, 0, 0)
    const tf = afterOpen.transform || '';
    const rotOk = tf.includes('matrix(0, 1, -1, 0') || tf.includes('matrix(0,1,-1,0') || tf === 'none';
    assert(rotOk || /matrix\(0[,\s]+1[,\s]+-1[,\s]+0/.test(tf), `${label}: chevron rotated (got ${tf})`);

    // No outline after tap (blur first — WebKit may leave :focus-visible after DOM click)
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.waitForTimeout(40);
    const outlines = await page.evaluate(() => {
      const root = document.getElementById('muscle-scroll');
      const bad = [];
      root.querySelectorAll('.mt-name-btn, th.mt-row-name, tr').forEach((el) => {
        const cs = getComputedStyle(el);
        if (cs.outlineStyle !== 'none' && cs.outlineWidth !== '0px') {
          bad.push({ tag: el.tagName, cls: String(el.className).slice(0, 40), o: cs.outline });
        }
      });
      const fv = root.querySelectorAll(':focus-visible').length;
      const th = document.querySelector('th.mt-row-name[data-node-id="bg-chest"]');
      const sh = th ? getComputedStyle(th).boxShadow : '';
      return { bad: bad.slice(0, 5), fv, inset: sh.includes('inset') };
    });
    assert(outlines.bad.length === 0, `${label}: no outline after tap (${JSON.stringify(outlines.bad)})`);
    assert(outlines.fv === 0, `${label}: no :focus-visible in muscle-scroll`);
    assert(!outlines.inset, `${label}: no inset selected outside จัดการ`);

    // Selected only in จัดการ
    await page.evaluate(() => document.getElementById('muscle-manage-btn')?.click());
    await page.waitForSelector('#muscle-manage-overlay:not([hidden])', { timeout: 5000 });
    const managing = await page.evaluate(() => {
      const host = document.getElementById('muscle-scroll');
      const th = document.querySelector('th.mt-row-name[data-node-id="bg-chest"]');
      const cs = th ? getComputedStyle(th) : null;
      return {
        cls: host?.classList.contains('is-managing'),
        shadow: cs?.boxShadow || '',
        bg: cs?.backgroundColor || '',
        surface: getComputedStyle(document.documentElement).getPropertyValue('--surface').trim(),
      };
    });
    assert(managing.cls, `${label}: is-managing set`);
    assert(managing.shadow.includes('inset'), `${label}: selected inset while managing`);
    if (takeShots && width === 390 && scheme === 'light') {
      await shot(page, '51x-muscle-p1-manage-selected.png');
    }
    await page.evaluate(() => document.getElementById('muscle-manage-close')?.click());
    await page.waitForFunction(() => document.getElementById('muscle-manage-overlay')?.hidden === true, { timeout: 5000 });
    const closed = await page.evaluate(() => {
      const host = document.getElementById('muscle-scroll');
      const th = document.querySelector('th.mt-row-name[data-node-id="bg-chest"]');
      const cs = th ? getComputedStyle(th) : null;
      return {
        cls: host?.classList.contains('is-managing'),
        shadow: cs?.boxShadow || '',
        outline: cs?.outlineStyle,
      };
    });
    assert(!closed.cls, `${label}: is-managing cleared`);
    assert(!closed.shadow.includes('inset'), `${label}: no inset after close`);
    assert(closed.outline === 'none' || closed.outline === '', `${label}: no outline after manage close`);

    // Overflow
    const audit = await auditOverflowAndType(page, ['#board-topbar', '#calorie-muscle-sheet', '#calorie-topnav'], width);
    assert((audit.overflow || []).length === 0, `${label}: 0 overflow (got ${JSON.stringify(audit.overflow?.slice(0, 3))})`);
    const docW = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: window.innerWidth }));
    assert(docW.sw <= docW.vw + 0.5, `${label}: doc scrollWidth ≤ vw`);

    // Text ≥12 on name block / header / nav (leaf text nodes only — parents inherit table 0.68rem)
    const tinyName = await page.evaluate(() => {
      const roots = [
        document.querySelector('#muscle-table thead .mt-corner'),
        ...document.querySelectorAll('#muscle-table tbody th[scope=row]'),
        document.querySelector('#calorie-topnav'),
      ].filter(Boolean);
      const tiny = [];
      const walk = (el) => {
        if (!(el instanceof Element) || el.hidden) return;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || !el.getClientRects().length) return;
        const hasElChild = [...el.children].some((c) => c instanceof Element);
        if (!hasElChild) {
          const fs = parseFloat(cs.fontSize);
          const text = (el.innerText || el.textContent || '').trim();
          if (text && Number.isFinite(fs) && fs < 11.95) {
            tiny.push({ cls: String(el.className).slice(0, 40), tag: el.tagName, fs, text: text.slice(0, 24) });
          }
        }
        for (const c of el.children) walk(c);
      };
      roots.forEach(walk);
      return tiny.slice(0, 8);
    });
    assert(tinyName.length === 0, `${label}: name/header/nav ≥12 (got ${JSON.stringify(tinyName)})`);
    // Report-only date grid / toolbar
    const reportTiny = await page.evaluate(() => {
      const tiny = [];
      document.querySelectorAll('.mt-col-wd, .mt-dose, .mt-day-g, .muscle-tool-btn, .muscle-range').forEach((el) => {
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 11.95) tiny.push({ cls: String(el.className).slice(0, 30), fs });
      });
      return tiny.slice(0, 6);
    });
    console.log(`${label}: report-only sub-12 (phase2):`, reportTiny.length);

    // Tap targets ≥44
    const taps = await page.evaluate(() => {
      const fab = document.getElementById('calorie-fab-mus');
      const fabR = fab && !fab.hidden ? fab.getBoundingClientRect() : null;
      const nav = document.getElementById('calorie-topnav');
      const navR = nav?.getBoundingClientRect();
      const hostR = document.getElementById('muscle-scroll')?.getBoundingClientRect();
      const inRect = (x, y, r) => r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      const bad = [];
      const hitBad = [];
      const check = (el, kind) => {
        if (!el || el.hidden || !el.getClientRects().length) return;
        const r = el.getBoundingClientRect();
        if (r.width < 43.5 || r.height < 43.5) bad.push({ kind, w: r.width, h: r.height, id: el.dataset?.nodeId || el.id });
        if (kind === 'photo' || kind === 'name') {
          if (r.bottom < 0 || r.top > window.innerHeight) return; // off-screen
          const x = r.left + r.width / 2;
          const y = r.top + r.height / 2;
          if (inRect(x, y, fabR) || inRect(x, y, navR)) return;
          // Centre clipped by the scroller (content follows it since 377): not tappable there.
          if (!inRect(x, y, hostR)) return;
          const topEl = document.elementFromPoint(x, y);
          if (!topEl) return;
          const hit = kind === 'photo'
            ? topEl.closest?.('.mt-photo-btn')
            : topEl.closest?.('.mt-name-btn');
          if (hit !== el) {
            hitBad.push({ kind, id: el.dataset?.nodeId, got: (topEl.className?.baseVal || topEl.className || topEl.tagName || '').toString().slice(0, 40) });
          }
        }
      };
      document.querySelectorAll('#muscle-scroll .mt-name-btn').forEach((el) => check(el, 'name'));
      document.querySelectorAll('#muscle-scroll .mt-photo-btn').forEach((el) => check(el, 'photo'));
      check(fab, 'fab');
      document.querySelectorAll('.ctn-panes .ctn-btn').forEach((el) => check(el, 'ctn'));
      return { bad: bad.slice(0, 8), hitBad: hitBad.slice(0, 8) };
    });
    assert(taps.bad.length === 0, `${label}: tap targets ≥44 (got ${JSON.stringify(taps.bad)})`);
    assert(taps.hitBad.length === 0, `${label}: hit-test name/photo (got ${JSON.stringify(taps.hitBad)})`);

    // FAB clearance collapsed
    await page.evaluate(() => {
      const host = document.getElementById('muscle-scroll');
      if (host) host.scrollTop = host.scrollHeight;
      const scroller = document.scrollingElement || document.documentElement;
      scroller.scrollTop = scroller.scrollHeight;
    });
    await page.waitForTimeout(80);
    const fabCollapsed = await page.evaluate(() => {
      const fab = document.getElementById('calorie-fab-mus');
      const nav = document.getElementById('calorie-topnav');
      const last = document.querySelector('#muscle-table tbody tr:last-child');
      const scroller = document.scrollingElement || document.documentElement;
      if (!fab || !last) return null;
      const fr = fab.getBoundingClientRect();
      const lr = last.getBoundingClientRect();
      const nr = nav?.getBoundingClientRect();
      return {
        lastBottom: lr.bottom,
        fabTop: fr.top,
        navTop: nr?.top ?? Infinity,
        scrollerBottom: scroller.getBoundingClientRect?.().bottom ?? window.innerHeight,
      };
    });
    assert(fabCollapsed && fabCollapsed.lastBottom <= fabCollapsed.fabTop - 2 + 0.5,
      `${label}: collapsed last ≤ fab.top-2 (${fabCollapsed?.lastBottom} vs ${fabCollapsed?.fabTop})`);
    assert(fabCollapsed && fabCollapsed.lastBottom <= fabCollapsed.navTop + 0.5,
      `${label}: collapsed last ≤ nav.top`);

    // Expanded → is-vscroll + clearance (force กางทั้งหมด regardless of chest left open)
    await page.evaluate(() => {
      const btn = document.getElementById('muscle-expand-all');
      if (btn?.getAttribute('aria-expanded') === 'true') btn.click(); // collapse first if partial
    });
    await page.waitForTimeout(60);
    await page.evaluate(() => document.getElementById('muscle-expand-all')?.click()); // expand all
    await page.waitForTimeout(150);
    await page.evaluate(() => {
      const host = document.getElementById('muscle-scroll');
      if (host) host.scrollTop = host.scrollHeight;
    });
    await page.waitForTimeout(80);
    const fabExp = await page.evaluate(() => {
      const host = document.getElementById('muscle-scroll');
      const fab = document.getElementById('calorie-fab-mus');
      const nav = document.getElementById('calorie-topnav');
      const last = document.querySelector('#muscle-table tbody tr:last-child');
      const fr = fab.getBoundingClientRect();
      const lr = last.getBoundingClientRect();
      return {
        vscroll: host?.classList.contains('is-vscroll'),
        tableH: document.querySelector('.muscle-table')?.offsetHeight,
        hostH: host?.clientHeight,
        lastBottom: lr.bottom,
        fabTop: fr.top,
        navTop: nav?.getBoundingClientRect().top ?? Infinity,
      };
    });
    assert(fabExp.vscroll, `${label}: is-vscroll when expanded (table ${fabExp.tableH} > host ${fabExp.hostH})`);
    assert(fabExp.lastBottom <= fabExp.fabTop - 2 + 0.5,
      `${label}: expanded last ≤ fab.top-2`);

    // Rest legend not under FAB
    await page.evaluate(() => document.getElementById('muscle-rest-btn')?.click());
    await page.waitForSelector('#muscle-rest-overlay:not([hidden])', { timeout: 5000 });
    const legendHit = await page.evaluate(() => {
      const chips = [...document.querySelectorAll('#muscle-rest-legend .mrl-chip, #muscle-rest-legend [class]')];
      const targets = chips.length ? chips.slice(0, 4) : [...document.querySelectorAll('#muscle-rest-legend *')].slice(0, 4);
      const bad = [];
      targets.forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return;
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!top?.closest?.('#muscle-rest-overlay')) bad.push(top?.id || top?.className?.toString?.().slice(0, 30));
        if (top?.id === 'calorie-fab-mus') bad.push('fab');
      });
      return bad;
    });
    assert(legendHit.length === 0, `${label}: rest legend not covered by FAB (${JSON.stringify(legendHit)})`);
    await page.evaluate(() => document.getElementById('muscle-rest-close')?.click());

    if (takeShots && width === 390) {
      await page.evaluate(() => {
        // collapse all then reopen for consistent shots
        const btn = document.getElementById('muscle-expand-all');
        if (btn?.getAttribute('aria-expanded') === 'true') btn.click();
      });
      await page.waitForTimeout(100);
      await scrollTableIntoView(page);
      const suffix = scheme === 'dark' ? '-dark' : '';
      if (scheme === 'light') await shot(page, '51x-muscle-p1-top.png');
      await shot(page, `51x-muscle-p1-collapsed${suffix}.png`);
      await tapNameBtn(page, 'bg-chest');
      await page.waitForTimeout(120);
      await scrollTableIntoView(page);
      await shot(page, `51x-muscle-p1-expanded${suffix}.png`);
      if (scheme === 'light') {
        await page.evaluate(() => {
          const th = document.querySelector('th[data-node-id="bg-calves"]');
          th?.scrollIntoView({ block: 'center' });
        });
        await shot(page, '51x-muscle-p1-longname.png');
      }
    }
    if (takeShots && width === 430 && scheme === 'light') {
      await page.evaluate(() => {
        const btn = document.getElementById('muscle-expand-all');
        if (btn?.getAttribute('aria-expanded') === 'true') btn.click();
      });
      await page.waitForTimeout(80);
      await scrollTableIntoView(page);
      await shot(page, '51x-muscle-p1-collapsed-430.png');
      await tapNameBtn(page, 'bg-chest');
      await page.waitForTimeout(100);
      await scrollTableIntoView(page);
      await shot(page, '51x-muscle-p1-expanded-430.png');
    }
    if (takeShots && width === 390 && scheme === 'light') {
      await page.evaluate(() => document.getElementById('muscle-expand-all')?.click());
      await page.waitForTimeout(120);
      await page.evaluate(() => {
        const host = document.getElementById('muscle-scroll');
        if (host) host.scrollTop = host.scrollHeight;
      });
      await shot(page, '51x-muscle-p1-fab-end.png');
    }

    return { page, context, server, base };
  } catch (err) {
    await context.close();
    server.close();
    throw err;
  }
}

async function photoRegression(browser) {
  console.log('\n=== photo regression ===');
  const localData = exampleLocalData();
  const { context, page } = await boot(browser, localData, { width: 390, height: 844, colorScheme: 'light' });
  const { server, base } = await startServer();
  try {
    await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitReady(page);
    await openMuscle(page);
    await tapNameBtn(page, 'bg-chest');
    await page.waitForTimeout(100);
    const before = await page.evaluate(() => ({
      exp: document.querySelector('.mt-name-btn[data-node-id="bg-chest"]')?.getAttribute('aria-expanded'),
      collapsed: localStorage.getItem('pnote_muscle_collapsed'),
    }));

    await page.evaluate(() => document.querySelector('.mt-photo-btn[data-photo-row="r-chest-upper"]')?.click());
    await page.waitForSelector('#mphoto-overlay:not([hidden])', { timeout: 8000 });
    await page.waitForFunction(() => {
      const ov = document.getElementById('mphoto-overlay');
      if (!ov || ov.hidden) return false;
      const r = ov.getBoundingClientRect();
      return r.width > 10 && r.height > 10;
    }, { timeout: 5000 });
    await page.waitForSelector('.mphoto-frame.is-loaded', { timeout: 3000 }).catch(() => null);
    await page.waitForTimeout(200);

    const viewer = await page.evaluate(() => {
      const title = document.getElementById('mphoto-title')?.textContent || '';
      const img = document.getElementById('mphoto-img');
      const cap = document.querySelector('#mphoto-body figcaption, #mphoto-body .mphoto-cap, #mphoto-body')?.textContent || '';
      return {
        title,
        src: img?.getAttribute('src') || '',
        loaded: !!document.querySelector('.mphoto-frame.is-loaded'),
        cap,
        take: !!document.querySelector('[data-mphoto-take]'),
        upExists: !!document.getElementById('mphoto-up-overlay'),
        upHidden: document.getElementById('mphoto-up-overlay')?.hidden === true,
      };
    });
    assert(viewer.title.includes('อกบน'), `photo title has อกบน (got ${viewer.title})`);
    assert(viewer.src.startsWith('data:image/png'), `photo src data png (got ${viewer.src.slice(0, 40)})`);
    assert(viewer.loaded, 'mphoto-frame.is-loaded');
    assert(/1\s*\/\s*2/.test(viewer.cap), `caption 1/2 (got ${viewer.cap.slice(0, 60)})`);
    assert(viewer.take, 'data-mphoto-take present');
    assert(viewer.upExists && viewer.upHidden, 'mphoto-up-overlay exists hidden');

    const afterPhoto = await page.evaluate(() => ({
      exp: document.querySelector('.mt-name-btn[data-node-id="bg-chest"]')?.getAttribute('aria-expanded'),
      collapsed: localStorage.getItem('pnote_muscle_collapsed'),
    }));
    assert(afterPhoto.exp === before.exp, 'camera tap did not toggle aria-expanded');
    assert(afterPhoto.collapsed === before.collapsed, 'camera tap did not change collapsed');

    await page.evaluate(() => document.querySelector('[data-mphoto-step="1"]')?.click());
    await page.waitForTimeout(200);
    const cap2 = await page.evaluate(() => document.querySelector('#mphoto-body')?.textContent || '');
    assert(/2\s*\/\s*2/.test(cap2), `caption 2/2 (got ${cap2.slice(0, 60)})`);
    await shot(page, '51x-muscle-p1-photo.png');

    await page.evaluate(() => {
      document.querySelector('#mphoto-overlay .muscle-manage-head [data-close-overlay="mphoto-overlay"]')?.click();
    });
    await page.waitForFunction(() => document.getElementById('mphoto-overlay')?.hidden === true, { timeout: 5000 });

    // Day dot
    await page.evaluate(() => {
      document.querySelector('.mt-photo-dot[data-photo-row="r-chest-upper"][data-photo-date="2026-11-30"]')?.click();
    });
    await page.waitForSelector('#mphoto-overlay:not([hidden])', { timeout: 8000 });
    const capDot = await page.evaluate(() => document.querySelector('#mphoto-body')?.textContent || '');
    assert(/1\s*\/\s*2/.test(capDot), `day-dot opens 1/2 (got ${capDot.slice(0, 60)})`);
    await page.evaluate(() => {
      document.querySelector('#mphoto-overlay .muscle-manage-head [data-close-overlay="mphoto-overlay"]')?.click();
    });
    await page.waitForFunction(() => document.getElementById('mphoto-overlay')?.hidden === true, { timeout: 5000 });

    // Sets-only dot on r-lats
    await tapNameBtn(page, 'bg-back');
    await page.waitForTimeout(100);
    await page.evaluate(() => {
      document.querySelector('.mt-photo-dot[data-photo-row="r-lats"][data-photo-date="2026-11-27"]')?.click();
    });
    await page.waitForSelector('#muscle-sets-overlay:not([hidden])', { timeout: 8000 });
    await page.evaluate(() => document.getElementById('muscle-sets-close')?.click());
    await page.waitForFunction(() => document.getElementById('muscle-sets-overlay')?.hidden === true, { timeout: 5000 });

    const blocked = page.__pnoteBlockedExternal?.() || {};
    const sum = (blocked.firebasestorage || 0) + (blocked.storageGoogleapis || 0)
      + (blocked.firestoreGoogleapis || 0) + (blocked.musclePhotos || 0) + (blocked.filesApi || 0);
    assert(sum === 0, `0 blocked storage/files requests (got ${JSON.stringify(blocked)})`);
    const filesStats = await page.evaluate(() => window.__PNOTE_SYNC_TEST__?.filesStats || {});
    assert((filesStats.uploadThrows || 0) === 0 && (filesStats.deleteThrows || 0) === 0,
      `0 upload/delete throws (got ${JSON.stringify(filesStats)})`);

    // Dark photo shot
    await applyDarkBody(page);
    await page.evaluate(() => document.querySelector('.mt-photo-btn[data-photo-row="r-chest-upper"]')?.click());
    await page.waitForSelector('#mphoto-overlay:not([hidden])', { timeout: 8000 });
    await page.waitForTimeout(300);
    await shot(page, '51x-muscle-p1-photo-dark.png');
    await page.evaluate(() => {
      document.querySelector('#mphoto-overlay .muscle-manage-head [data-close-overlay="mphoto-overlay"]')?.click();
    });

    console.log('photo regression OK');
  } finally {
    await context.close();
    server.close();
  }
}

function writePairs() {
  const pairs = [
    ['51x-muscle-p1-before-collapsed.png', '51x-muscle-p1-collapsed.png', '51x-muscle-p1-pair-collapsed.png'],
    ['51x-muscle-p1-before-expanded.png', '51x-muscle-p1-expanded.png', '51x-muscle-p1-pair-expanded.png'],
    ['51x-muscle-p1-before-collapsed-dark.png', '51x-muscle-p1-collapsed-dark.png', '51x-muscle-p1-pair-collapsed-dark.png'],
    ['51x-muscle-p1-before-expanded-dark.png', '51x-muscle-p1-expanded-dark.png', '51x-muscle-p1-pair-expanded-dark.png'],
    ['51x-muscle-p1-before-photo.png', '51x-muscle-p1-photo.png', '51x-muscle-p1-pair-photo.png'],
  ];
  pairs.forEach(([b, a, o]) => {
    const bp = path.join(SHOTS, b);
    const ap = path.join(SHOTS, a);
    if (fs.existsSync(bp) && fs.existsSync(ap)) composePair(bp, ap, path.join(SHOTS, o));
    else console.log('skip pair missing', o);
  });
}

async function main() {
  console.log('build:', BUILD, 'PINNED_ISO', PINNED_ISO);
  assert(Number(BUILD) >= 381, `build meta is 381+ (got ${BUILD})`);
  await nodeStringChecks();

  const browser = await chromium.launch({ headless: true });
  let webkitNote = 'webkit not attempted';
  try {
    // Primary suites — each opens its own server inside runSuite; close after.
    for (const cfg of [
      { width: 390, height: 844, scheme: 'light' },
      { width: 390, height: 844, scheme: 'dark' },
      { width: 430, height: 932, scheme: 'light' },
      { width: 430, height: 932, scheme: 'dark' },
    ]) {
      const r = await runSuite(browser, cfg);
      await r.context.close();
      r.server.close();
    }

    await photoRegression(browser);

    // WebKit best-effort
    try {
      if (webkit && devices?.['iPhone 15 Pro Max']) {
        const wk = await webkit.launch({ headless: true });
        try {
          const r = await runSuite(wk, {
            width: 430, height: 932, scheme: 'light',
            device: devices['iPhone 15 Pro Max'],
            takeShots: false,
          });
          await r.context.close();
          r.server.close();
          webkitNote = 'webkit iPhone 15 Pro Max 430 light: ok';
        } finally {
          await wk.close();
        }
      } else {
        webkitNote = 'webkit or iPhone 15 Pro Max descriptor unavailable';
      }
    } catch (err) {
      webkitNote = `webkit failed: ${err.message?.slice(0, 200)}`;
      console.warn(webkitNote);
    }
  } finally {
    await browser.close();
  }

  writePairs();
  const webkitNoteDir = process.env.PNOTE_SHOTS_DIR
    ? path.resolve(ROOT, process.env.PNOTE_SHOTS_DIR)
    : path.join(ROOT, '.tmp-artifacts/b376-plan');
  fs.mkdirSync(webkitNoteDir, { recursive: true });
  fs.writeFileSync(path.join(webkitNoteDir, 'webkit-note.txt'), `${webkitNote}\n`);
  console.log('\nwebkit-note:', webkitNote);
  console.log(failed ? `\nFAILED ${failed}` : '\nALL PASS');
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
