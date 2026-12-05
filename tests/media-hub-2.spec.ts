import { test, expect } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
const widths = [320,390,768,1024,1440,1920];
const out = path.resolve('..','media-hub-review');
fs.mkdirSync(out,{recursive:true});
for (const width of widths) {
 test(`Media Hub responsive ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:900});
  const youtubeRequests:string[] = [];
  page.on('request', req => { if (/^(www\.)?(youtube\.com|i\.ytimg\.com|img\.youtube\.com)$/i.test(new URL(req.url()).hostname)) youtubeRequests.push(req.url()); });
  await page.route(/https?:\/\/(?!localhost|127\.0\.0\.1)/, r => r.abort());
  await page.goto('/media.html', {waitUntil:'networkidle'});
  await expect(page.locator('h1')).toHaveText('The Tank Guide Media Hub');
  await expect(page.locator('.hub-playlist')).toHaveCount(7);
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
 await expect(page.locator('.hub-playlist')).toHaveCount(7);
 await page.locator('.hub-nav a[href="#listen"]').click(); await expect(page).toHaveURL(/#listen$/);
 await page.locator('.hub-faq summary').first().click(); await expect(page.locator('.hub-faq').first()).toHaveAttribute('open','');
 await context.close();
});
test('playlist links and keyboard focus are accessible', async ({page}) => {
 await page.route(/https?:\/\/(?!localhost|127\.0\.0\.1)/, r => r.abort()); await page.goto('/media.html', {waitUntil:'domcontentloaded'});
 const links=page.locator('.hub-playlist');
 const ids=['PLQFj5wxyaBPI','PLKc-1E6kzN4rAsLfKu3K8zyjW-CyN9wCf','PLD_q6NG2awWg','PLfFGJ9C7rwJc','PLCOchVr1k1PQ','PLKc-1E6kzN4oXuZ1Ks_7Xw6zew0W-kpcd','PLKc-1E6kzN4onPUb_x9pKhKvJgpufGo4M'];
 for (let i=0;i<ids.length;i++) await expect(links.nth(i)).toHaveAttribute('href',`https://www.youtube.com/playlist?list=${ids[i]}`);
 await links.first().focus(); await expect(links.first()).toBeFocused();
 const outline=await links.first().evaluate(e=>getComputedStyle(e).outlineStyle); expect(outline).not.toBe('none');
});


