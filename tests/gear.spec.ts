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

// Production bundle order captured on December 27, 2026. Each pair is a title and its link.
const productionFilters: Record<string, string[][]> = {
  tier_5_10: [
    ["Pawfly Aquarium Nano Bio Sponge Filter Quiet Betta Fry Shrimp and Small Fish Foam Filter for Tiny Fish Tank up to 10 Gallon", 'https://amzn.to/3IXHtns'],
    ["hygger Aquarium Double Sponge Filter, Comes with 2 Spare Sponges (S)", 'https://amzn.to/46Qxf0a'],
    ["AC30 Power Filter, 10–30 US Gal / 38–114 L – Fluval USA (fluvalaquatics.com)", 'https://amzn.to/4pXb0hE'],
  ],
  tier_20: [
    ["AC30 Power Filter, 10–30 US Gal / 38–114 L – Fluval USA (fluvalaquatics.com)", 'https://amzn.to/4n9MXK9'],
    ["hygger Aquarium Double Sponge Filter for Fresh Water and Salt-Water Fish Tank (M)", 'https://amzn.to/3VTKSXo'],
    ["AQUANEAT Aquarium Bio Sponge Filter Breeding Fry Betta Shrimp Nano Fish Tank (Middle up to 20Gal)", 'https://amzn.to/4mTK28f'],
  ],
  tier_29: [
    ["hygger Aquarium Double Sponge Filter for Fresh Water and Salt-Water Fish Tank (M)", 'https://amzn.to/46XUzsV'],
    ["Seachem Tidal Power Aquarium Filter - 35 Gallon Large Fish Tank Filter, black", 'https://amzn.to/3IUy1RL'],
    ["Fluval C2 Power Filter, Fish Tank Filter for Aquariums up to 30 Gal.", 'https://amzn.to/4mSXsRP'],
  ],
  tier_40b: [
    ["AQUANEAT Aquarium Bio Sponge Filter Breeding Fry Betta Shrimp Nano Fish Tank (Large up to 60Gal)", 'https://amzn.to/3KTUjUi'],
    ["SeaChem Large Aquarium Fish Tank Filter, Tidal 55 Gallon (200 Liters) by Sicce", 'https://amzn.to/3VRpXV0'],
    ["AquaClear 70 Power Filter, Fish Tank Filter for 40- to 70-Gallon Aquariums, Black", 'https://amzn.to/3IVD0BO'],
  ],
  tier_55: [
    ["Aqueon QuietFlow 75 LED PRO Aquarium Fish Tank Power Filter For Up To 90 Gallon Aquariums", 'https://amzn.to/48hBMeC'],
    ["Fluval 407 Perfomance Canister Filter - for Aquariums Up to 100 Gallons - Aquarium Canister Filter", 'https://amzn.to/47bXnUA'],
    ["Marineland Penguin Bio-Wheel Power Filter, Multi-Stage Aquarium Filtration", 'https://amzn.to/4h0gsMT'],
  ],
  tier_75_plus: [
    ["Fluval FX2 High Performance Canister Aquarium Filter - Multi-Stage Filtration, Built-in Powered Water Change System, and Basket-in-Basket Tray Design", 'https://amzn.to/48QPCEJ'],
    ["Fluval 407 Perfomance Canister Filter - for Aquariums Up to 100 Gallons - Aquarium Canister Filter", 'https://amzn.to/3KBqqs4'],
    ["SeaChem – Large Aquarium Fish Tank Filter, Tidal 110 Gallon (400 Liters) by Sicce", 'https://amzn.to/48gPNZP'],
  ],
};

for (const width of [390, 768, 1280]) {
  test(`heater guidance and equipment bundles at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors = await gotoGear(page);
    await expect(page.locator('.affiliate-disclosure')).toBeVisible();
    await expect(page.locator('#ad-gear-top, #ad-gear-bundle')).toHaveCount(2);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://thetankguide.com/gear/');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index,follow');
    await expect(page.locator('.bundle-subtitle')).toHaveText('Equipment picks and setup guidance for your tank size');
    const buttons = page.locator('.tier-btn');
    await expect(buttons).toHaveCount(6);
    for (const button of await buttons.all()) {
      await button.click();
      await expect(button).toHaveAttribute('aria-selected', 'true');
      const tier = await button.getAttribute('data-tier');
      const [primary, ...alternatives] = productionFilters[tier!];
      await expect(page.locator('#filter-name')).toHaveText(primary[0]);
      await expect(page.locator('#filter-amazon')).toHaveAttribute('href', primary[1]);
      await expect(page.locator('#filter-alts .alt-product__name')).toHaveText(alternatives.map(item => item[0]));
      const links = page.locator('#filter-alts .btn-amazon');
      await expect(links).toHaveCount(alternatives.length);
      for (const [index, item] of alternatives.entries()) {
        await expect(links.nth(index)).toHaveAttribute('href', item[1]);
      }
      const heater = page.locator('[data-category="heater"]');
      await expect(page.locator('#heater-name')).toHaveText('Choosing the Right Aquarium Heater');
      await expect(heater).toContainText('stable, warm water');
      await expect(heater).toContainText('unplug the heater and let it cool');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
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
    expect(errors).toEqual([]);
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
