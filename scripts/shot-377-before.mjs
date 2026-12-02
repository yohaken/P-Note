/**
 * Before-screenshots for Build 377 Phase 2 (current 376 UI).
 * Fake remote only. Clock pinned via pin-page-clock (never page.clock).
 * Do not touch frontend/ until this passes.
 *
 *   node scripts/shot-377-before.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  SHOTS,
  BUILD,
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
  collectBeforeMetrics377,
  chromium,
} from './muscle-377-fixture.mjs';

async function captureCore(page, { scheme, width }) {
  if (scheme === 'dark') await applyDarkBody(page);
  await openMuscle(page);

  // top: page scroll 0
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(80);
  const topName = width === 430
    ? '52x-muscle-p2-before-top-430.png'
    : scheme === 'dark'
      ? '52x-muscle-p2-before-top-dark.png'
      : '52x-muscle-p2-before-top.png';
  if (width === 430 || width === 390) await shot(page, topName);

  await scrollTableIntoView(page);
  const colSuffix = scheme === 'dark' ? '-dark' : '';
  if (width === 390) {
    await shot(page, `52x-muscle-p2-before-collapsed${colSuffix}.png`);
  }

  await tapNameBtn(page, 'bg-chest');
  await page.waitForTimeout(200);
  await scrollTableIntoView(page);
  if (width === 390) {
    await shot(page, `52x-muscle-p2-before-expanded${colSuffix}.png`);
  }

  if (scheme === 'light' && width === 390) {
    await page.evaluate(() => {
      document.querySelector('.mt-photo-btn[data-photo-row="r-chest-upper"]')?.click();
    });
    await page.waitForSelector('#mphoto-overlay:not([hidden])', { timeout: 8000 });
    await page.waitForTimeout(400);
    await shot(page, '52x-muscle-p2-before-photo.png');
    await page.evaluate(() => {
      document.querySelector('#mphoto-overlay .muscle-manage-head [data-close-overlay="mphoto-overlay"]')?.click();
    });
    await page.waitForFunction(() => document.getElementById('mphoto-overlay')?.hidden === true, { timeout: 5000 });
  }
}

async function main() {
  console.log('build:', BUILD, 'shots →', SHOTS);
  const { server, base } = await startServer();
  const browser = await chromium.launch({ headless: true });
  let stopForOverflow = null;

  try {
    // 390 light — metrics + core shots
    {
      const localData = exampleLocalData377();
      const { context, page } = await boot377(browser, localData, { width: 390, height: 844, colorScheme: 'light' });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await captureCore(page, { scheme: 'light', width: 390 });

      // end: page scrolled to bottom
      await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
      });
      await page.waitForTimeout(120);
      await shot(page, '52x-muscle-p2-before-end.png');

      const metrics = await collectBeforeMetrics377(page);
      const audit = await auditOverflowAndType(page, ['#board-topbar', '#calorie-muscle-sheet', '#calorie-topnav'], 390);
      const sheetOverflow = (audit.overflow || []).filter((o) => {
        const id = String(o.id || '');
        const cls = String(o.cls || '');
        return !ALLOW_X_SCROLL.some((a) => cls.includes(a.replace(/^[.#]/, '')) || id.includes('muscle-scroll'))
          && !cls.includes('mt-') && !id.includes('muscle-scroll');
      });
      fs.writeFileSync(path.join(SHOTS, 'before-metrics.json'), JSON.stringify({
        build: BUILD, metrics, audit, sheetOverflow,
      }, null, 2));
      console.log('before-metrics:', {
        tiny: metrics.tiny?.length || 0,
        smallTargets: metrics.smallTargets?.length || 0,
        overflow: audit.overflow?.length || 0,
        dateCols: metrics.dateColWidths,
        nameW: metrics.nameBlockWidth,
        visibleFullCols: metrics.visibleFullCols,
      });
      if (sheetOverflow.length) {
        stopForOverflow = sheetOverflow;
        console.error('STOP: overflow outside allowlist', sheetOverflow);
      }
      await context.close();
    }

    if (stopForOverflow) {
      throw new Error('baseline overflow outside allowlist — see before-metrics.json');
    }

    // 390 dark
    {
      const { context, page } = await boot377(browser, exampleLocalData377(), {
        width: 390, height: 844, colorScheme: 'dark',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await captureCore(page, { scheme: 'dark', width: 390 });
      await context.close();
    }

    // 430 light top
    {
      const { context, page } = await boot377(browser, exampleLocalData377(), {
        width: 430, height: 932, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      await shot(page, '52x-muscle-p2-before-top-430.png');
      await context.close();
    }

    // plan seed
    {
      const { context, page } = await boot377(browser, exampleLocalData377({ plan: true }), {
        width: 390, height: 844, colorScheme: 'light',
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      await shot(page, '52x-muscle-p2-before-plan.png');
      await context.close();
    }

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
