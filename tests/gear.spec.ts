import { test, expect } from '@playwright/test';
import * as http from 'http';
import { readFile } from 'fs/promises';
import { statSync } from 'fs';
import { dirname, extname, join, normalize, resolve } from 'path';
import { fileURLToPath } from 'url';

const mimeTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

let baseURL = '';
let server: http.Server;

async function serveStatic(req: http.IncomingMessage, res: http.ServerResponse) {
  try {
    const requestUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    let filePath = decodeURIComponent(requestUrl.pathname);
    if (filePath.endsWith('/')) {
      filePath = join(filePath, 'index.html');
    }
    if (filePath === '/' || filePath === '') {
      filePath = '/index.html';
    }
    const normalised = normalize(filePath)
      .replace(/^([/\\])+/u, '')
      .replace(/^\.\.(?:[/\\]|$)/gu, '');
    const root = resolve(__dirname, '..');
    const diskPath = join(root, normalised);
    let fileStat: ReturnType<typeof statSync> | undefined;
    try {
      fileStat = statSync(diskPath);
    } catch {
      fileStat = undefined;
    }
    if (!fileStat || fileStat.isDirectory()) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }
    const data = await readFile(diskPath);
    const contentType = mimeTypes[extname(diskPath).toLowerCase()] ?? 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    res.end(data);
  } catch (error) {
    res.statusCode = 500;
    res.end(String(error));
  }
}

async function startServer() {
  return new Promise<string>((resolveServer) => {
    server = http.createServer(serveStatic);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address && typeof address === 'object') {
        resolveServer(`http://127.0.0.1:${address.port}`);
      }
    });
  });
}

test.beforeAll(async () => {
  baseURL = await startServer();
});

test.afterAll(async () => {
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
});

async function gotoGear(page) {
  const consoleErrors: string[] = [];
  page.on('pageerror', (error) => consoleErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });
  // Third-party scripts and beacons (ads, analytics) are not under test and fail CORS on localhost.
  await page.route((url) => url.origin !== baseURL, (route) => route.fulfill({ status: 204, body: '' }));
  await page.goto(`${baseURL}/gear/`);
  // The bundle controller sets the current tier in the same step that binds the tier and
  // alternatives buttons, so it marks the page as interactive.
  await page.waitForFunction(() => Boolean((window as any).currentSelectedTier));
  return consoleErrors;
}

test('gear guide loads without console errors', async ({ page }) => {
  const errors = await gotoGear(page);
  await expect(page.locator('.tier-selector .tier-btn')).toHaveCount(6);
  await expect(page.locator('#gear-bundle .bundle-card').first()).toBeVisible();
  await expect(page.locator('#bundle-tier-name')).toHaveText('20 Gallon');
  expect(errors).toEqual([]);
});

test('choosing a tank size updates the gear bundle', async ({ page }) => {
  await gotoGear(page);
  await page.locator('.tier-btn[data-tier="tier_55"]').click();
  await expect(page.locator('.tier-btn[data-tier="tier_55"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.tier-btn[data-tier="tier_20"]')).toHaveAttribute('aria-selected', 'false');
  await expect(page.locator('#bundle-tier-name')).toHaveText('55 Gallon');
  await expect(page.locator('#heater-spec')).toBeEmpty();
  await expect(page.locator('#filter-spec')).toHaveText('300-400 GPH');
});

test('see alternatives toggles the alternatives panel', async ({ page }) => {
  await gotoGear(page);
  const toggle = page.locator('.bundle-card__alts-toggle[data-alts="filter"]');
  const panel = page.locator('#filter-alts');
  await expect(panel).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(panel).toBeHidden();
});

test('quick answers accordion expands and collapses', async ({ page }) => {
  await gotoGear(page);
  const trigger = page.locator('.qa-accordion__trigger').first();
  const panel = page.locator(`#${await trigger.getAttribute('aria-controls')}`);
  // The accordion sits below lazy-loaded ad images that can still shift the layout, so a
  // pointer click at computed coordinates can miss it (seen in Firefox). Drive it by keyboard
  // and by a click event on the trigger itself instead.
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Space');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(panel).toBeHidden();
  await trigger.dispatchEvent('click');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toBeVisible();
});

for (const width of [390, 1280]) {
  test(`heater guidance and equipment bundles at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoGear(page);
    const buttons = page.locator('.tier-btn');
    await expect(buttons).toHaveCount(6);
    for (const button of await buttons.all()) {
      await button.click();
      await expect(button).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#heater-name')).toHaveText('No verified heater recommendation yet.');
      await expect(page.locator('#heater-spec')).toBeEmpty();
      await expect(page.locator('[data-category="heater"] a, [data-category="temp-controller"] a')).toHaveCount(0);
      await expect(page.locator('#filter-amazon, #light-amazon')).toHaveCount(2);
      for (const link of await page.locator('#filter-amazon, #light-amazon').all()) {
        await expect(link).toHaveAttribute('href', /^https:\/\/(amzn\.to|www\.amazon\.com)\//);
      }
      const bundle = await page.evaluate(() => {
        const site = window as any;
        const result = site.buildTankBundle(site.currentSelectedTier);
        return { heater: result.heater, alternatives: result.heaterAlts, light: result.light.title };
      });
      expect(bundle.heater).toBeNull();
      expect(bundle.alternatives).toEqual([]);
      await expect(page.locator('#light-name')).toHaveText(bundle.light);
    }
    await expect(page.locator('body')).not.toContainText(/Hygger 802|ITC-306|Hitop 300W|AQ136-500W|5 watts per gallon/i);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('heater FAQ matches the structured answer', async ({ page }) => {
  await gotoGear(page);
  const schemas = await page.locator('script[type="application/ld+json"]').allTextContents();
  const faq = schemas.flatMap(text => JSON.parse(text)['@graph']).find(schema => schema['@type'] === 'FAQPage');
  const question = faq.mainEntity.find((item: any) => item.name === 'What size heater do I need?');
  await page.locator('[aria-controls="qa-heater"]').click();
  await expect(page.locator('#qa-heater')).toHaveText(question.acceptedAnswer.text);
  await expect(page.locator('#qa-heater')).toContainText('coldest room temperature');
});

test('priority survives CSV parsing and unreviewed products cannot enter either list', async ({ page }) => {
  await page.route('**/data/gear_heaters.csv', route => route.fulfill({
    body: 'category,title,amazon_url,bucket_key,priority\n' +
      'heaters,Unreviewed rod,https://example.org/rod,g_20_40,1\n' +
      'heaters,Unreviewed heater,https://example.org/heater,g_20_40,2'
  }));
  await gotoGear(page);
  const result = await page.evaluate(() => {
    const site = window as any;
    const bucket = site.GEAR.heaters.buckets.find((b: any) => b.id === 'g_20_40');
    const initial = bucket.options.length;
    const presets = site.BUNDLE_TIERS.flatMap((tier: any) => tier.tankIds);
    const empty = presets.every((id: string) => {
      const tier = site.BUNDLE_TIERS.find((t: any) => t.tankIds.includes(id));
      const bundle = site.buildTankBundle(tier.id);
      return !bundle.heater && !bundle.heaterAlts.length;
    });
    bucket.options = site.ttgGearNormalized.get('heaters');
    const bundle = site.buildTankBundle('tier_29');
    const range = site.GEAR.lights.ranges.find((r: any) => r.id === 'l_24_36');
    range.options.reverse();
    const lights = site.buildTankBundle('tier_29');
    return {
      initial, empty, count: presets.length, heater: bundle.heater, alternatives: bundle.heaterAlts,
      priority: lights.light.priority, duplicate: lights.lightAlts.includes(lights.light)
    };
  });
  expect(result).toEqual({ initial: 0, empty: true, count: 11, heater: null, alternatives: [], priority: 1, duplicate: false });
});
