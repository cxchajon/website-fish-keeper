import { test, expect } from '@playwright/test';

test('Media Hub playlists, community, and Aquarium Library render', async ({ page }) => {
  await page.route(/https?:\/\/(?!localhost|127\.0\.0\.1)/, route => route.abort());
  await page.goto('/media.html', { waitUntil: 'domcontentloaded' });

  const cards = page.locator('.hub-playlist');
  const playlists = [
    ['PLQFj5wxyaBPI', 'playlist-betta-species-spotlight.webp'],
    ['PLD_q6NG2awWg', 'playlist-aquarium-care.webp'],
    ['PLCOchVr1k1PQ', 'playlist-planted-aquariums.webp'],
    ['PLKc-1E6kzN4onPUb_x9pKhKvJgpufGo4M', 'playlist-tank-guide-tools.webp'],
  ];
  await expect(cards).toHaveCount(4);
  for (let i = 0; i < playlists.length; i++) {
    await expect(cards.nth(i)).toHaveAttribute('href', `https://www.youtube.com/playlist?list=${playlists[i][0]}`);
    const artwork = cards.nth(i).locator('img');
    await expect(artwork).toHaveAttribute('src', `/assets/img/cards/${playlists[i][1]}`);
    await artwork.scrollIntoViewIfNeeded();
    await expect.poll(() => artwork.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  }
  await expect(page.locator('iframe[src*="youtube.com/embed/"]')).toHaveCount(0);
  await expect(page.locator('#watch a[href="https://www.youtube.com/@FishKeepingLifeCo"]')).toBeVisible();

  const community = page.locator('#connect');
  const tank = community.locator('img');
  await expect(tank).toHaveAttribute('alt', /.+/);
  await tank.scrollIntoViewIfNeeded();
  await expect.poll(() => tank.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  await expect(community.locator('a[href="/submit-your-tank.html"]')).toBeVisible();
  await expect(community.locator('a[href="/community-tanks.html"]')).toBeVisible();

  const resources = page.locator('#read .hub-resource');
  await expect(resources).toHaveCount(3);
  await expect(resources.nth(0).locator('img')).toHaveCSS('object-fit', 'contain');
  await expect(resources.nth(1).locator('img')).toHaveCSS('object-fit', 'contain');
  expect(await resources.evaluateAll(links => links.map(link => link.getAttribute('href')))).toEqual(['/blogs/', '/university/', '/journal.html']);
  for (const cover of await resources.locator('img').all()) {
    await cover.scrollIntoViewIfNeeded();
    await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  }
  await expect(page.locator('#listen a[href="/podcast/"]')).toBeVisible();
});
