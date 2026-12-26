import { expect, test } from '@playwright/test';

test.describe('Blog index progressive enhancement', () => {
  test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  test.beforeEach(async ({ page }) => {
    await page.route('**/*', route => {
      const host = new URL(route.request().url()).hostname;
      return ['localhost', '127.0.0.1'].includes(host) ? route.continue() : route.abort();
    });
  });

  test('all published links remain available without scripts', async ({ browser, baseURL }) => {
    const page = await browser.newPage({ javaScriptEnabled: false, baseURL, viewport: { width: 390, height: 844 } });
    await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL!).origin
      ? route.continue() : route.abort());
    await page.goto('/blogs/');
    const links = page.locator('.card-title a');
    const urls = await links.evaluateAll(nodes => nodes.map(node => (node as HTMLAnchorElement).href));
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.length).toBeGreaterThan(0);
    await expect(page.locator('.u-magazine:visible')).toHaveCount(0);
    await expect(page.locator('.card-title a:visible')).toHaveCount(urls.length);
    await page.close();
  });

  test('rotation, search, expansion and viewport changes preserve selection', async ({ page }) => {
    await page.goto('/blogs/');
    const section = page.locator('.u-category').first();
    const selected = section.locator('[data-position="center"] .u-cover');
    const first = await selected.getAttribute('href');
    await section.getByRole('button', { name: 'Previous article' }).click();
    const last = await selected.getAttribute('href');
    expect(last).not.toBe(first);
    await section.getByRole('button', { name: 'Next article' }).click();
    await expect(selected).toHaveAttribute('href', first!);
    await section.getByRole('button', { name: 'Previous article' }).click();
    await section.getByRole('button', { name: 'View all' }).click();
    await expect(section.locator('.u-issue[hidden]')).toHaveCount(0);
    await section.getByRole('button', { name: 'Return to carousel' }).click();
    await page.getByLabel('Search the blog library').fill('shrimp');
    await expect(page.locator('#matches a').first()).toBeVisible();
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(selected).toHaveAttribute('href', last!);
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.locator('.u-issue[hidden]')).toHaveCount(0);
    await expect(page.locator('.u-magazine:visible')).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(selected).toHaveAttribute('href', last!);
  });
});
