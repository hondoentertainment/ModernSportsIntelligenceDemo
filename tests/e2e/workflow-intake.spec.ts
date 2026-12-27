import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { enterDemoMode } from '../helpers/e2eAuth';

test.describe('Scan intake, deals, and weekly intelligence', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 240;
      const context = canvas.getContext('2d');
      if (context) {
        context.fillStyle = '#111827';
        context.fillRect(0, 0, 320, 240);
        context.fillStyle = '#c8f542';
        context.fillRect(36, 28, 248, 184);
      }
      const stream = canvas.captureStream(8);
      const devices = navigator.mediaDevices;
      if (devices) {
        devices.getUserMedia = async () => stream;
      } else {
        Object.defineProperty(navigator, 'mediaDevices', {
          configurable: true,
          value: { getUserMedia: async () => stream },
        });
      }
    });
    await enterDemoMode(page);
  });

  test('matches a mocked camera frame and files the picked card', async ({ page }) => {
    await page.goto('/scan-intake');
    await expect(page.getByRole('heading', { name: /scan/i })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/not a live vision model/i)).toBeVisible();

    await page.getByRole('button', { name: 'Open camera' }).click();
    await page.getByRole('button', { name: 'Capture card' }).click();
    const candidates = page.getByRole('list', { name: 'Catalog candidates' });
    await expect(candidates).toBeVisible({ timeout: 10_000 });
    await candidates.getByRole('button').first().click();

    await page.getByLabel('Purchase price').fill('125');
    await page.getByRole('button', { name: 'Add to collection' }).click();
    const filed = page.getByText(/Added .+ to the collection\./);
    await expect(filed).toBeVisible();

    const player = (await page.getByRole('heading', { level: 2 }).first().textContent()) ?? '';
    expect(player.trim().length).toBeGreaterThan(1);
    await page.goto('/collection');
    await page.getByPlaceholder(/query collection players/i).fill(player.trim());
    await expect(page.getByRole('heading', { level: 3, name: player.trim() }).first()).toBeVisible({
      timeout: 15_000,
    });
  });

  test('looks up a demo PSA cert and labels the mock', async ({ page }) => {
    await page.goto('/scan-intake');
    await page.getByRole('tab', { name: 'Cert' }).click();
    await page.getByLabel('Cert number').fill('12345678');
    await page.getByRole('button', { name: 'Look up cert' }).click();
    await expect(page.getByRole('region', { name: 'Cert lookup' }).getByText(/not a live PSA/i)).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Shohei Ohtani' })).toBeVisible();
  });

  test('compares two scan candidates and falls back to catalog search', async ({ page }) => {
    await page.goto('/scan-intake');
    await page.getByRole('button', { name: 'Match a demo frame' }).click();
    const candidates = page.getByRole('list', { name: 'Catalog candidates' });
    await expect(candidates).toBeVisible();
    await expect(candidates).toContainText(/%/);
    await candidates.getByRole('button', { name: 'Compare' }).nth(0).click();
    await candidates.getByRole('button', { name: 'Compare' }).nth(1).click();
    await expect(page.getByRole('region', { name: 'Candidate compare' })).toBeVisible();
    await page.getByLabel('Manual catalog search').fill('Ohtani');
    const search = page.getByRole('list', { name: 'Manual search results' });
    await expect(search).toContainText('Shohei Ohtani');
    await expect(search).toContainText('Base');
    await search.getByRole('button').first().click();
    await expect(page.getByRole('heading', { level: 2, name: 'Shohei Ohtani' })).toBeVisible();
  });

  test('reviews the parallel and physical location, and exports the queued manifest', async ({ page }) => {
    await page.goto('/scan-intake');
    await page.getByLabel('Manual catalog search').fill('Jayson Tatum');
    await page.getByRole('list', { name: 'Manual search results' }).getByRole('button', { name: /Jayson Tatum/ }).click();
    await expect(page.getByLabel('Parallel (review against the card)')).toHaveValue('Silver');
    await page.getByLabel('Parallel (review against the card)').fill('Silver Prizm');
    await page.getByRole('button', { name: 'Add to queue' }).click();
    await expect(page.getByText('Check purchasePrice before adding this card.')).toBeVisible();
    await page.getByLabel('Purchase price').fill('100');
    await page.getByLabel('Box / slot (optional)').fill('Box 3 / B-12');
    await page.getByRole('button', { name: 'Add to queue' }).click();
    const queue = page.getByRole('region', { name: 'Bulk add queue' });
    await expect(queue).toContainText('Silver Prizm #281');
    await expect(queue).toContainText('Box 3 / B-12');
    const downloadPromise = page.waitForEvent('download');
    await queue.getByRole('button', { name: 'Export queued cards CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^msi-intake-manifest-.*\.csv$/);
    const path = await download.path();
    expect(path).toBeTruthy();
    const csv = await readFile(path!, 'utf8');
    expect(csv).toContain('Silver Prizm');
    expect(csv).toContain('Box 3 / B-12');
    expect(csv).toContain('Manual catalog search. Demo data only.');
    await expect(queue).toContainText('Queue · 1 / 40');
    await page.getByRole('tab', { name: 'Cert' }).click();
    await expect(page.getByRole('form', { name: 'Add scanned card' })).toHaveCount(0);
  });

  test('reviews manual identity, exports a physical manifest and reconciles it without live sales', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/scan-intake');
    await page.getByRole('button', { name: 'Enter printed identity' }).click();
    const review = page.getByRole('region', { name: 'Review card identity' });
    await review.getByLabel('Player', { exact: true }).fill('Pilot Collector Sample');
    await review.getByLabel('Release year', { exact: true }).fill('2024');
    await review.getByLabel('Manufacturer', { exact: true }).fill('Topps');
    await review.getByLabel('Set / product', { exact: true }).fill('Chrome');
    await review.getByLabel('Parallel / variation', { exact: true }).fill('Refractor');
    await review.getByLabel('Card number', { exact: true }).fill('99');
    await review.getByLabel('Sport', { exact: true }).selectOption('Baseball');
    await review.getByLabel('League', { exact: true }).selectOption('MLB');
    await review.getByLabel('Grader', { exact: true }).selectOption('Raw');
    await review.getByRole('checkbox').check();
    await review.getByRole('button', { name: 'Use reviewed identity' }).click();
    await page.getByLabel('Purchase price').fill('12');
    await page.getByLabel('Box / slot (optional)').fill('Pilot / 1');
    await page.getByRole('button', { name: 'Add to queue' }).click();
    await expect(page.getByRole('region', { name: 'Bulk add queue' })).toContainText('Pilot Collector Sample');
    await page.getByRole('link', { name: 'Open dealer workbench' }).click();
    await expect(page.getByRole('heading', { name: 'Dealer workbench' })).toBeVisible();
    await page.getByLabel('Find a card or slot').fill('Pilot Collector Sample');
    await expect(page.getByLabel('Dealer listing title')).toHaveValue(/Pilot Collector Sample/);
    await expect(page.getByText('Live pricing is disabled in the demo.')).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CardDugout expected manifest' }).click();
    const download = await downloadPromise;
    const path = await download.path();
    expect(path).toBeTruthy();
    const manifest = JSON.parse(await readFile(path!, 'utf8'));
    const record = manifest.records.find((row: { label: string }) => row.label.includes('Pilot Collector Sample'));
    expect(record.location).toBe('Pilot / 1');
    await page.getByLabel('Observed physical manifest').setInputFiles({
      name: 'observed.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...manifest, records: [record] })),
    });
    await expect(page.getByText(/1 confirmed matches/)).toBeVisible();
    await page.getByRole('link', { name: 'Dealer pilot lab' }).click();
    await expect(page.getByRole('heading', { name: 'Dealer pilot lab' })).toBeVisible();
    await expect(page.getByText(/Live photo benchmarking is unavailable in demo mode/)).toBeVisible();
    const bench = page.getByRole('region', { name: 'CardDugout physical trial' });
    await bench.getByLabel('Expected physical manifest').setInputFiles({
      name: 'expected.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...manifest, records: [record] })),
    });
    await bench.getByLabel('Observed label / record ID').fill(record.recordId);
    await bench.getByLabel('Observed tray / slot').fill('Pilot / 1');
    await bench.getByLabel('Observed Player', { exact: true }).fill('Pilot Collector Sample');
    await bench.getByLabel('Observed Release year', { exact: true }).fill('2024');
    await bench.getByLabel('Observed Manufacturer', { exact: true }).fill('Topps');
    await bench.getByLabel('Observed Set / product', { exact: true }).fill('Chrome');
    await bench.getByLabel('Observed Parallel / variation', { exact: true }).fill('Refractor');
    await bench.getByLabel('Observed Card number', { exact: true }).fill('99');
    await bench.getByLabel('Observed Sport', { exact: true }).selectOption('Baseball');
    await bench.getByLabel('Observed League', { exact: true }).selectOption('MLB');
    await bench.getByLabel('Observed Grader', { exact: true }).selectOption('Raw');
    await bench.getByRole('checkbox', { name: /I inspected this physical copy/ }).check();
    await bench.getByRole('button', { name: 'Record physical observation' }).click();
    await expect(bench.getByText('1/1 confirmed · 1 observations · 0 review flags')).toBeVisible();
    await bench.getByLabel('Actual count duration (minutes)').fill('1');
    const scorePromise = page.waitForEvent('download');
    await bench.getByRole('button', { name: 'Export count scorecard (aggregate only)' }).click();
    const score = await scorePromise;
    const scorePath = await score.path();
    expect(scorePath).toBeTruthy();
    const report = JSON.parse(await readFile(scorePath!, 'utf8'));
    expect(report).toMatchObject({ demo: true, confirmed: 1, fullReconciliation: true, confirmedCardsPerHour: 60 });
  });

  test('filters the deals feed and opens the weekly report', async ({ page }) => {
    await page.goto('/deals');
    await expect(page.getByRole('heading', { name: /deals/i })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/not a live marketplace/i).first()).toBeVisible();
    await expect(page.getByText(/flag is off/i)).toBeVisible();
    await expect(page.getByTestId('low-confidence').first()).toBeVisible();
    await expect(page.getByText(/price truth/i).first()).toBeVisible();
    await page.getByRole('textbox', { name: 'Min price' }).fill('2000');
    await expect(page.getByRole('heading', { level: 2, name: 'Patrick Mahomes' })).toBeVisible();
    await page.getByRole('textbox', { name: 'Min price' }).fill('');
    await page.getByRole('textbox', { name: 'Player', exact: true }).fill('Tatum');
    await expect(page.getByRole('heading', { level: 2, name: 'Jayson Tatum' })).toBeVisible();
    await page.getByRole('button', { name: 'Save to watchlist' }).click();
    await expect(page.getByText(/shopping list/i)).toBeVisible();

    await page.goto('/weekly-intelligence');
    await expect(page.getByRole('heading', { name: /weekly/i })).toBeVisible();
    await expect(page.getByText(/not a live week/i)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Top deals' })).toContainText(/% under comps/i);
    await expect(page.getByRole('region', { name: 'Top deals' })).toContainText(/confidence/i);
    await expect(page.getByRole('button', { name: 'Print weekly report' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Export weekly CSV' })).toBeVisible();
    await expect(page.getByTestId('demo-hot-list')).toBeVisible();
    await expect(page.getByText(/not the Sports Card Investor Hot List/i)).toBeVisible();

    await page.goto('/alerts');
    const center = page.getByRole('region', { name: 'Alerts center' });
    await expect(center).toBeVisible({ timeout: 20_000 });
    await expect(center.getByText(/owner-held VAPID/i)).toBeVisible();
    await center.getByRole('button', { name: 'Deliver alerts' }).click();
    await expect(center.getByRole('status')).toContainText(/owner-held VAPID keys|quiet hours/i);
  });
  test('dealer intelligence supports reviewed bulk intake and planning without remote calls', async ({ page }) => {
    test.setTimeout(60_000);
    let externalCalls = 0;
    page.on('request', request => {
      if (/\/api\/(pricing\/cardHedgeReview|market\/hoopsForm|gemini)(?:[/?]|$)/.test(request.url())) externalCalls++;
    });
    await page.goto('/dealer-intelligence');
    await expect(page.getByRole('heading', { name: 'Dealer intelligence' })).toBeVisible({ timeout: 20_000 });
    const batch = page.getByRole('region', { name: 'Bulk card scan' });
    await expect(batch.getByRole('button', { name: 'Analyze pending photos' })).toBeDisabled();
    const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a+XcAAAAASUVORK5CYII=', 'base64');
    await batch.getByLabel(/Batch card photos/).setInputFiles([
      { name: 'sample.png', mimeType: 'image/png', buffer: image },
      { name: 'duplicate.png', mimeType: 'image/png', buffer: image },
    ]);
    await expect(batch.getByRole('status')).toContainText('1 images loaded; 1 duplicate');
    const review = batch.getByRole('region', { name: 'Review card identity' });
    await review.getByLabel('Player', { exact: true }).fill('Bulk Sample');
    await review.getByLabel('Release year', { exact: true }).fill('2024');
    await review.getByLabel('Manufacturer', { exact: true }).fill('Topps');
    await review.getByLabel('Set / product', { exact: true }).fill('Chrome');
    await review.getByLabel('Parallel / variation', { exact: true }).fill('Base');
    await review.getByLabel('Card number', { exact: true }).fill('42');
    await review.getByLabel('Sport', { exact: true }).selectOption('Baseball');
    await review.getByLabel('League', { exact: true }).selectOption('MLB');
    await review.getByLabel('Grader', { exact: true }).selectOption('Raw');
    await review.getByRole('checkbox').check();
    await review.getByRole('button', { name: 'Use reviewed identity' }).click();
    await batch.getByLabel('Actual purchase cost (USD)').fill('9');
    await batch.getByLabel('Physical tray / slot').fill('Batch / 1');
    await batch.getByRole('checkbox', { name: /I inspected this distinct/ }).check();
    await batch.getByRole('button', { name: 'Queue reviewed copy' }).click();
    await expect(batch.getByRole('status')).toContainText('Reviewed draft queued');
    await page.getByRole('button', { name: 'Dealer operations', exact: true }).click();
    const identity = page.getByRole('region', { name: 'Exact identity catalog' });
    await identity.getByLabel('Search variant index').fill('Bulk Sample');
    await expect(identity.getByRole('table')).toContainText('Bulk Sample');
    await page.getByRole('button', { name: 'Market & listings', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Market intelligence' })).toContainText('Licensed provider is disabled in demo mode.');
    await page.getByRole('button', { name: 'Performance & grading', exact: true }).click();
    const grading = page.getByRole('region', { name: 'Grading economics' });
    for (const [label, value] of [['Raw sale scenario (USD)','100'], ['Grading cost (USD)','20'], ['Total extra shipping / insurance (USD)','10'], ['Selling fees (%)','10'], ['Downside probability (%)','50'], ['Downside gross sale (USD)','100'], ['Middle probability (%)','50'], ['Middle gross sale (USD)','200'], ['Upside probability (%)','0'], ['Upside gross sale (USD)','300']] as const) {
      await grading.getByLabel(label, { exact: true }).fill(value);
    }
    await expect(grading).toContainText('$105.00');
    await expect(grading).toContainText('$15.00');
    await page.getByRole('button', { name: 'Commercial pilot', exact: true }).click();
    const launch = page.getByRole('region', { name: 'Dealer onboarding readiness' });
    await launch.getByLabel('Anonymized pilot label').fill('dealer-01');
    await launch.getByRole('checkbox', { name: /distinct participant consented/ }).check();
    await launch.getByRole('button', { name: 'Add local participant draft' }).click();
    await expect(launch).toContainText('1 / 5');
    await expect(launch).toContainText('No live billing or enrollment.');
    expect(externalCalls).toBe(0);
  });

  test('watch targets, bound receipts and benchmark checkpoints resume without any provider requests', async ({ page }) => {
    test.setTimeout(90_000);
    let remote = 0;
    page.on('request', request => {
      if (/\/api\/(pricing\/cardHedgeReview|market\/hoopsForm|gemini)(?:[/?]|$)/.test(request.url())) remote++;
    });
    await page.goto('/scan-intake');
    await page.getByRole('button', { name: 'Enter printed identity' }).click();
    const review = page.getByRole('region', { name: 'Review card identity' });
    for (const [label, value] of [['Player','Watch Sample'], ['Release year','2024'], ['Manufacturer','Topps'], ['Set / product','Chrome'], ['Parallel / variation','Base'], ['Card number','55']] as const) {
      await review.getByLabel(label, { exact: true }).fill(value);
    }
    await review.getByLabel('Sport', { exact: true }).selectOption('Baseball');
    await review.getByLabel('League', { exact: true }).selectOption('MLB');
    await review.getByLabel('Grader', { exact: true }).selectOption('Raw');
    await review.getByRole('checkbox').check();
    await review.getByRole('button', { name: 'Use reviewed identity' }).click();
    await page.getByLabel('Purchase price').fill('15');
    await page.getByLabel('Box / slot (optional)').fill('Watch / 1');
    await page.getByRole('button', { name: 'Add to queue' }).click();
    await expect(page.getByRole('region', { name: 'Bulk add queue' })).toContainText('Watch Sample');

    await page.goto('/dealer-intelligence');
    await page.getByRole('button', { name: 'Market & listings', exact: true }).click();
    await page.getByLabel('Filter copies').fill('Watch Sample');
    await expect(page.getByLabel('Selected copy')).toContainText('Watch Sample');
    const market = page.getByRole('region', { name: 'Market intelligence' });
    await market.getByLabel('My watch target (USD)').fill('40');
    await market.getByRole('button', { name: 'Save exact-grade watch target' }).click();
    const board = page.getByRole('region', { name: 'Exact grade watch board' });
    await expect(board).toContainText('Watch Sample');
    await expect(board).toContainText('Not checked');
    const watchDownload = page.waitForEvent('download');
    await board.getByRole('button', { name: 'Export watch targets only' }).click();
    const watchPath = await (await watchDownload).path();
    expect(watchPath).toBeTruthy();
    const watchFile = JSON.parse(await readFile(watchPath!, 'utf8'));
    expect(watchFile.targets).toHaveLength(1);
    expect(watchFile.targets[0].targetUsd).toBe(40);
    expect(watchFile.targets[0].median).toBeUndefined();
    await board.getByRole('button', { name: 'Remove Watch Sample' }).click();
    await expect(board).not.toContainText('Watch Sample');
    await board.getByLabel('Import watch targets').setInputFiles({ name: 'watch.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(watchFile)) });
    await expect(board).toContainText('Restored 1 exact-grade targets');

    await page.getByRole('button', { name: 'CardDugout', exact: true }).click();
    const device = page.getByRole('region', { name: 'CardDugout adapter' });
    const row = { recordId: 'fixture-copy', label: '2024 Watch Sample', variantKey: JSON.stringify(['watch sample','2024','topps','chrome','base','55','raw','raw']), slabKey: null, location: 'Watch / 1' };
    const manifest = { format: 'msi-carddugout-v1', exportedAt: '2026-12-26T12:00:00Z', records: [row] };
    await device.getByLabel('Frozen expected manifest').setInputFiles({ name: 'expected.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(manifest)) });
    const templateDownload = page.waitForEvent('download');
    await device.getByRole('button', { name: 'Export blank V2 receipt template' }).click();
    const templatePath = await (await templateDownload).path();
    const template = JSON.parse(await readFile(templatePath!, 'utf8'));
    expect(template.expectedFingerprint).toMatch(/^[a-f0-9]{64}$/);
    const receipt = { ...template, device: 'fixture', runId: 'demo-run', observations: [{ ...row, sequence: 1 }] };
    await device.getByLabel('Independent device receipt').setInputFiles({ name: 'receipt.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(receipt)) });
    await expect(device).toContainText('Snapshot-bound receipt reconciles with expected records.');
    await device.getByLabel('Independent device receipt').setInputFiles({ name: 'wrong.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...receipt, expectedFingerprint: '0'.repeat(64) })) });
    await expect(device).toContainText('Receipt invalid or not associated with the expected snapshot.');

    await page.getByRole('link', { name: 'Pilot lab', exact: true }).click();
    const bench = page.getByRole('region', { name: 'Real photo benchmark' });
    await bench.getByRole('checkbox', { name: /my previous demo rehearsal session/ }).check();
    const checkpoint = { format: 'msi-recognition-pilot-v1', demo: true, exportedAt: '2020-01-01T00:00:00Z', measurements: [{ sample: 1, outcome: 'exact', matchingFields: 8, missingFields: [], conflictingFields: [], analysisSeconds: 1, reviewSeconds: 2, manualSeconds: 9, finalOutcome: 'corrected_or_confirmed' }], summary: { total: 500, expansionGateMet: true } };
    await bench.getByLabel('Restore benchmark checkpoint').setInputFiles({ name: 'checkpoint.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(checkpoint)) });
    await expect(bench).toContainText('1 restored samples · next sample 2');
    await expect(bench).toContainText('Demo rehearsal only');
    await expect(bench.getByLabel('Restore benchmark checkpoint')).toBeDisabled();
    expect(remote).toBe(0);
  });

});
