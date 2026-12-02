/**
 * Computed-style snapshot for Build 378 CSS collapse gate.
 *
 *   node scripts/css-snapshot-378.mjs --out .tmp-artifacts/b378-plan/css-before.json
 *   node scripts/css-snapshot-378.mjs --out .tmp-artifacts/b378-plan/css-after-collapse.json \
 *     --compare .tmp-artifacts/b378-plan/css-before.json
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT,
  exampleLocalData378,
  startServer,
  boot378,
  waitReady,
  openMuscle,
  applyDarkBody,
  FOLDABLE_GROUP_IDS,
  chromium,
  webkit,
} from './muscle-378-fixture.mjs';

const args = process.argv.slice(2);
function argVal(flag) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
}
const outPath = argVal('--out');
const comparePath = argVal('--compare');
if (!outPath) {
  console.error('usage: css-snapshot-378.mjs --out <file> [--compare <before>]');
  process.exit(2);
}

const PROPS = [
  'display', 'position', 'box-sizing', 'width', 'height', 'min-width', 'max-width', 'min-height',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'border-radius', 'gap', 'grid-template-columns', 'flex', 'align-self',
  'font-size', 'font-weight', 'line-height', 'color', 'background-color', 'background-image',
  'box-shadow', 'opacity',
  'overflow-x', 'overflow-y', 'white-space',
];

async function snapshotPage(page) {
  return page.evaluate((props) => {
    const round05 = (n) => Math.round(n * 2) / 2;
    const pathOf = (el) => {
      const parts = [];
      let cur = el;
      while (cur && cur.nodeType === 1 && cur !== document.documentElement) {
        let part = cur.tagName.toLowerCase();
        if (cur.id) part += `#${cur.id}`;
        if (cur.classList?.length) part += `.${[...cur.classList].slice(0, 4).join('.')}`;
        const parent = cur.parentElement;
        if (parent) {
          const sibs = [...parent.children].filter((c) => c.tagName === cur.tagName);
          if (sibs.length > 1) part += `:nth-of-type(${sibs.indexOf(cur) + 1})`;
        }
        parts.unshift(part);
        cur = parent;
      }
      return parts.join('>');
    };
    const capture = (root) => {
      const out = {};
      if (!root) return out;
      const walk = (el) => {
        if (!(el instanceof Element)) return;
        if (el.closest('[hidden]')) return;
        const cs = getComputedStyle(el);
        if (cs.display === 'none') return;
        const key = pathOf(el);
        const r = el.getBoundingClientRect();
        const entry = {
          rect: {
            x: round05(r.x), y: round05(r.y),
            w: round05(r.width), h: round05(r.height),
          },
        };
        props.forEach((p) => { entry[p] = cs.getPropertyValue(p); });
        out[key] = entry;
        for (const c of el.children) walk(c);
      };
      walk(root);
      return out;
    };
    const sheet = document.getElementById('calorie-muscle-sheet');
    const manage = document.querySelector('.muscle-manage-sheet:not([hidden])')
      || document.querySelector('#muscle-manage-overlay:not([hidden]) .muscle-manage-sheet')
      || document.querySelector('#muscle-suggest-overlay:not([hidden]) .muscle-manage-sheet')
      || document.querySelector('#muscle-map-overlay:not([hidden]) .muscle-manage-sheet');
    const topnav = document.getElementById('calorie-topnav');
    return {
      sheet: capture(sheet),
      manage: capture(manage),
      topnav: capture(topnav),
    };
  }, PROPS);
}

async function setState(page, state) {
  if (state === 'collapsed') {
    await page.evaluate(() => {
      const btn = document.getElementById('muscle-expand-all');
      if (btn?.getAttribute('aria-expanded') === 'true') btn.click();
    });
    await page.waitForTimeout(120);
  } else if (state === 'expanded') {
    await page.evaluate(() => {
      const btn = document.getElementById('muscle-expand-all');
      if (btn?.getAttribute('aria-expanded') !== 'true') btn.click();
    });
    await page.waitForTimeout(180);
  } else if (state === 'suggest') {
    await page.evaluate(() => window.scrollTo(0, 0));
    const why = page.locator('#muscle-suggest [data-suggest-why]');
    if (await why.count()) {
      await why.tap();
      await page.waitForSelector('#muscle-suggest-overlay:not([hidden])', { timeout: 8000 });
      await page.waitForTimeout(100);
    }
  } else if (state === 'map') {
    await page.evaluate(() => {
      document.getElementById('muscle-map-tile')?.click();
    });
    await page.waitForSelector('#muscle-map-overlay:not([hidden])', { timeout: 8000 });
    await page.waitForTimeout(100);
  } else if (state === 'manage') {
    await page.click('#muscle-manage-btn');
    await page.waitForSelector('#muscle-manage-overlay:not([hidden])', { timeout: 8000 });
    await page.waitForTimeout(100);
  }
}

async function closeOverlays(page) {
  await page.evaluate(() => {
    ['muscle-suggest-overlay', 'muscle-map-overlay', 'muscle-manage-overlay', 'muscle-region-overlay']
      .forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.hidden = true;
      });
  });
  await page.waitForTimeout(60);
}

async function captureEngine(browserEngine, engineName, cfgs) {
  const { server, base } = await startServer();
  const browser = await browserEngine.launch({ headless: true });
  const out = {};
  try {
    for (const cfg of cfgs) {
      const key = `${engineName}|${cfg.width}x${cfg.height}|${cfg.scheme}`;
      out[key] = {};
      const { context, page } = await boot378(browser, exampleLocalData378(), {
        width: cfg.width, height: cfg.height, colorScheme: cfg.scheme,
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      if (cfg.scheme === 'dark') await applyDarkBody(page);
      await openMuscle(page);

      for (const state of ['collapsed', 'expanded', 'suggest', 'map', 'manage']) {
        await closeOverlays(page);
        await setState(page, state);
        out[key][state] = await snapshotPage(page);
      }
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  return out;
}

function compareSnapshots(before, after) {
  const diffs = [];
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const eng of keys) {
    const bStates = before[eng] || {};
    const aStates = after[eng] || {};
    const states = new Set([...Object.keys(bStates), ...Object.keys(aStates)]);
    for (const st of states) {
      const bRoots = bStates[st] || {};
      const aRoots = aStates[st] || {};
      for (const root of ['sheet', 'manage', 'topnav']) {
        const bMap = bRoots[root] || {};
        const aMap = aRoots[root] || {};
        const paths = new Set([...Object.keys(bMap), ...Object.keys(aMap)]);
        for (const p of paths) {
          const bv = bMap[p];
          const av = aMap[p];
          if (!bv) { diffs.push(`${eng}/${st}/${root} ${p} MISSING_BEFORE`); continue; }
          if (!av) { diffs.push(`${eng}/${st}/${root} ${p} MISSING_AFTER`); continue; }
          for (const prop of Object.keys(bv)) {
            if (prop === 'rect') {
              const br = bv.rect; const ar = av.rect;
              for (const k of ['x', 'y', 'w', 'h']) {
                if (br[k] !== ar[k]) diffs.push(`${eng}/${st}/${root} ${p} rect.${k} ${br[k]} → ${ar[k]}`);
              }
              continue;
            }
            if (bv[prop] !== av[prop]) diffs.push(`${eng}/${st}/${root} ${p} ${prop} ${bv[prop]} → ${av[prop]}`);
          }
        }
      }
    }
  }
  return diffs;
}

async function main() {
  const cfgs = [
    { width: 390, height: 844, scheme: 'light' },
    { width: 390, height: 844, scheme: 'dark' },
    { width: 430, height: 932, scheme: 'light' },
  ];
  console.log('css-snapshot engines: chromium + webkit');
  const snap = {
    ...(await captureEngine(chromium, 'chromium', cfgs)),
  };
  try {
    Object.assign(snap, await captureEngine(webkit, 'webkit', cfgs));
  } catch (err) {
    console.warn('webkit snapshot failed:', String(err?.message || err).slice(0, 200));
    snap.webkitError = String(err?.message || err);
  }

  const absOut = path.isAbsolute(outPath) ? outPath : path.join(ROOT, outPath);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.writeFileSync(absOut, JSON.stringify(snap));
  console.log('wrote', absOut);

  if (comparePath) {
    const absCmp = path.isAbsolute(comparePath) ? comparePath : path.join(ROOT, comparePath);
    const before = JSON.parse(fs.readFileSync(absCmp, 'utf8'));
    const diffs = compareSnapshots(before, snap);
    console.log(`${diffs.length} diffs`);
    diffs.slice(0, 20).forEach((d) => console.log(d));
    if (diffs.length) process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
