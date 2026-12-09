import { test, expect } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
const widths = [320,390,768,1024,1440,1920];
const out = path.resolve('..','media-hub-review-polished');
fs.mkdirSync(out,{recursive:true});
for (const width of widths) {
 test(`Media Hub responsive ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:900});
  const youtubeRequests:string[] = [];
  page.on('request', req => { if (/^(www\.)?(youtube\.com|i\.ytimg\.com|img\.youtube\.com)$/i.test(new URL(req.url()).hostname)) youtubeRequests.push(req.url()); });
  await page.route(/https?:\/\/(?!localhost|127\.0\.0\.1)/, r => r.abort());
  await page.goto('/media.html', {waitUntil:'networkidle'});
  await expect(page.locator('h1')).toHaveText('The Tank Guide Media Hub');
  await expect(page.locator('.hub-playlist')).toHaveCount(4);
  const boxes = await Promise.all((await page.locator('.hub-playlist').all()).map(card => card.boundingBox()));
  expect(boxes.every(Boolean)).toBeTruthy();
  if (width > 560) { expect(boxes[0]!.y).toBe(boxes[1]!.y); expect(boxes[2]!.y).toBe(boxes[3]!.y); expect(boxes[2]!.y).toBeGreaterThan(boxes[0]!.y); }
  else { expect(boxes[1]!.y).toBeGreaterThan(boxes[0]!.y); }
  for (const id of ['watch','listen','read','connect','shop']) await expect(page.locator('#'+id)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  expect(youtubeRequests).toEqual([]);
  for (const img of await page.locator('.hub-section img').all()) { await img.scrollIntoViewIfNeeded(); await expect.poll(() => img.evaluate((x:HTMLImageElement) => x.naturalWidth)).toBeGreaterThan(0); }
  await page.screenshot({path:path.join(out,`media-hub-${width}.png`),fullPage:true,animations:'disabled'});
  if (width===1440) for (const id of ['watch','listen','read','connect','shop','media-faq']) await page.locator('#'+id).screenshot({path:path.join(out,`section-${id}.png`),animations:'disabled'});
 });
}
test('static navigation, links and FAQ work without JavaScript', async ({browser}) => {
 const context=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});
 const page=await context.newPage(); await page.route(/https?:\/\/(?!localhost|127\.0\.0\.1)/, r => r.abort()); await page.goto('http://localhost:8080/media.html', {waitUntil:'domcontentloaded'});
 await expect(page.locator('.hub-playlist')).toHaveCount(4);
 await page.locator('.hub-nav a[href="#listen"]').click(); await expect(page).toHaveURL(/#listen$/);
 await page.locator('.hub-faq summary').first().click(); await expect(page.locator('.hub-faq').first()).toHaveAttribute('open','');
 await context.close();
});
test('playlist links and keyboard focus are accessible', async ({page}) => {
 await page.route(/https?:\/\/(?!localhost|127\.0\.0\.1)/, r => r.abort()); await page.goto('/media.html', {waitUntil:'domcontentloaded'});
 const links=page.locator('.hub-playlist');
 const ids=['PLQFj5wxyaBPI','PLD_q6NG2awWg','PLCOchVr1k1PQ','PLKc-1E6kzN4onPUb_x9pKhKvJgpufGo4M'];
 for (let i=0;i<ids.length;i++) await expect(links.nth(i)).toHaveAttribute('href',`https://www.youtube.com/playlist?list=${ids[i]}`);
 await links.first().focus(); await expect(links.first()).toBeFocused();
 const outline=await links.first().evaluate(e=>getComputedStyle(e).outlineStyle); expect(outline).not.toBe('none');
});



test('uses the same background gradient as the homepage', async ({ page }) => {
 await page.route(/https?:\/\/(?!localhost|127\.0\.0\.1)/, r => r.abort());
 await page.goto('/', { waitUntil: 'domcontentloaded' });
 const home = await page.locator('body').evaluate(e => getComputedStyle(e).backgroundImage);
 await page.goto('/media.html', { waitUntil: 'domcontentloaded' });
 const media = await page.locator('body').evaluate(e => getComputedStyle(e).backgroundImage);
 expect(media).toBe(home);
});

test('social links reuse footer icons and preserve destinations', async ({ page }) => {
 await page.route(/https?:\/\/(?!localhost|127\.0\.0\.1)/, r => r.abort());
 await page.goto('/media.html', { waitUntil: 'domcontentloaded' });
 const links = page.locator('.hub-follow-links a');
 const expected = [
  ['YouTube', 'https://www.youtube.com/@FishKeepingLifeCo', '#yt'],
  ['Instagram', 'https://www.instagram.com/FishKeepingLifeCo', '#ig'],
  ['Facebook', 'https://www.facebook.com/fishkeepinglifeco', '#fb'],
  ['TikTok', 'https://www.tiktok.com/@FishKeepingLifeCo', '#tk'],
  ['X', 'https://x.com/fishkeepinglife', null]
 ];
 await expect(links).toHaveCount(expected.length);
 for (let i=0; i<expected.length; i++) {
  const link=links.nth(i); const [name,href,icon]=expected[i];
  await expect(link).toHaveAccessibleName(name!);
  await expect(link).toHaveAttribute('href',href!);
  await expect(link.locator('svg')).toHaveAttribute('aria-hidden','true');
  if (icon) await expect(link.locator('use')).toHaveAttribute('href',`/assets/sprite.socials.svg?v=1.3.5${icon}`);
  else await expect(link.locator('svg path')).toHaveAttribute('d', /714\.163 519\.284/);
  await link.focus(); await expect(link).toBeFocused();
  expect(await link.evaluate(e => getComputedStyle(e).outlineStyle)).not.toBe('none');
 }
 await links.last().evaluate(e => (e as HTMLElement).blur());
 await page.locator('.hub-follow').screenshot({path:path.join(out,'section-social.png')});
});
