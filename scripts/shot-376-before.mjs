/**
 * Before-screenshots for Build 376 Phase 1 (current 375 UI).
 * Fake remote only. Clock pinned via pin-page-clock (never page.clock).
 * PINNED_ISO 2026-11-30T04:00:00.000Z → 11:00 ICT.
 *
 *   node scripts/shot-376-before.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  SHOTS,
  BUILD,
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
  collectBeforeMetrics,
  chromium,
} from './muscle-376-fixture.mjs';

async function captureScheme(page, scheme, { width }) {
  if (scheme === 'dark') await applyDarkBody(page);
  await openMuscle(page);
  await scrollTableIntoView(page);

  if (scheme === 'light' && width === 390) {
    await shot(page, '51x-muscle-p1-before-top.png');
  }

  const suffix = scheme === 'dark' ? '-dark' : '';
  const sizeSuffix = width === 430 ? '-430' : '';

  await shot(page, `51x-muscle-p1-before-collapsed${sizeSuffix}${suffix}.png`);

  await tapNameBtn(page, 'bg-chest');
  await page.waitForTimeout(200);
  await scrollTableIntoView(page);
  if (width === 390) {
    await shot(page, `51x-muscle-p1-before-expanded${suffix}.png`);
  }

  if (scheme === 'light' && width === 390) {
    await page.evaluate(() => {
      document.querySelector('.mt-photo-btn[data-photo-row="r-chest-upper"]')?.click();
    });
    await page.waitForSelector('#mphoto-overlay:not([hidden])', { timeout: 8000 });
    await page.waitForTimeout(400);
    await shot(page, '51x-muscle-p1-before-photo.png');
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
  const localData = exampleLocalData();
  let stopForOverflow = null;

  try {
    // 390 light
    {
      const { context, page } = await boot(browser, localData, { width: 390, height: 844, colorScheme: 'light' });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await captureScheme(page, 'light', { width: 390 });
      const metrics = await collectBeforeMetrics(page);
      const audit = await auditOverflowAndType(page, ['#board-topbar', '#calorie-muscle-sheet', '#calorie-topnav'], 390);
      const nameOverflow = (audit.overflow || []).filter((o) => {
        const cls = String(o.cls || '');
        return !cls.includes('mt-col') && !cls.includes('mt-cell') && !cls.includes('mt-dose');
      });
      // Stop only if overflow is outside name rows in the muscle sheet (report-only for date grid).
      const sheetOverflow = (audit.overflow || []).filter((o) => {
        const id = String(o.id || '');
        const cls = String(o.cls || '');
        return !cls.includes('mt-') && !id.includes('muscle-scroll');
      });
      fs.writeFileSync(path.join(SHOTS, 'before-metrics.json'), JSON.stringify({
        build: BUILD, metrics, audit, nameOverflow, sheetOverflow,
      }, null, 2));
      console.log('before-metrics:', {
        rows: metrics.rowCount,
        cardioLines: metrics.cardioLineCount,
        mismatches: metrics.heightMismatches,
        overflow: audit.overflow?.length || 0,
        tiny: audit.tiny?.length || 0,
      });
      if (sheetOverflow.length) {
        stopForOverflow = sheetOverflow;
        console.error('STOP: overflow outside name rows in #calorie-muscle-sheet', sheetOverflow);
      }
      await context.close();
    }

    if (stopForOverflow) {
      throw new Error('baseline overflow outside name rows — see before-metrics.json');
    }

    // 390 dark
    {
      const { context, page } = await boot(browser, localData, { width: 390, height: 844, colorScheme: 'dark' });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await captureScheme(page, 'dark', { width: 390 });
      await context.close();
    }

    // 430 collapsed light
    {
      const { context, page } = await boot(browser, localData, { width: 430, height: 932, colorScheme: 'light' });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await openMuscle(page);
      await scrollTableIntoView(page);
      await shot(page, '51x-muscle-p1-before-collapsed-430.png');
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
