import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { chromium } from 'playwright';
import { localFile } from './inventory.mjs';

const directory = '/assets/img/blog-index/';
const hero = '/assets/img/media-hub-hero-fishkeepinglifeco.webp';
const pipelineVersion = 1;

async function encode(page, data, mime, options, widths) {
  return page.evaluate(async ({ source, options, widths }) => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const [left, top, right, bottom] = options.framing?.region ?? [0, 0, 1, 1];
    const w = (right - left) * image.width;
    const h = (bottom - top) * image.height;
    const result = {};
    for (const width of widths) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = Math.round(width * (options.kind === 'hero' ? 1.12 : options.kind === 'wide' ? 9 / 16 : 1.25));
      const ctx = canvas.getContext('2d');
      const inset = options.framing?.contain;
      const scale = inset
        ? Math.min(width * .94 / w, canvas.height * .50 / h)
        : Math.max(width / w, canvas.height / h);
      const x = (width - w * scale) * (options.kind === 'hero' ? .68 : .5);
      const y = (canvas.height - h * scale) * (inset ? .44 : .5);
      if (inset) {
        ctx.fillStyle = '#103d4d';
        ctx.fillRect(0, 0, width, canvas.height);
      }
      ctx.drawImage(image, left * image.width, top * image.height, w, h, x, y, w * scale, h * scale);
      if (options.custom && Math.abs(image.width / image.height - .8) > .02) {
        throw new Error('Custom magazine artwork must use the 4:5 portrait aspect ratio');
      }
      const encoded = canvas.toDataURL('image/webp', width === 16 ? .55 : options.kind === 'hero' ? .75 : .8);
      if (!encoded.startsWith('data:image/webp;')) throw new Error('Browser did not encode WebP');
      result[width] = encoded.split(',')[1];
    }
    return result;
  }, { source: 'data:' + mime + ';base64,' + data.toString('base64'), options, widths });
}

export async function createImages(articles, check) {
  let browser;
  let page;
  let generated = 0;
  const assets = new Map();
  if (!check) await mkdir(localFile(directory), { recursive: true });
  async function variants(path, options, widths) {
    const data = await readFile(localFile(path));
    const hash = createHash('sha256').update(JSON.stringify([pipelineVersion, options])).update(data).digest('hex').slice(0, 16);
    const output = {};
    const missing = [];
    for (const width of widths) {
      const url = directory + options.kind + '-' + hash + '-' + width + '.webp';
      output[width] = url;
      try {
        const bytes = await readFile(localFile(url));
        if (bytes.toString('ascii', 8, 12) !== 'WEBP') throw new Error('Invalid WebP: ' + url);
        if (width === 16) output[width] = 'data:image/webp;base64,' + bytes.toString('base64');
      } catch (err) {
        if (err.code !== 'ENOENT' || check) throw err;
        missing.push(width);
      }
    }
    if (missing.length) {
      if (!browser) {
        browser = await chromium.launch();
        page = await browser.newPage();
      }
      const mime = { '.png': 'image/png', '.webp': 'image/webp' }[extname(path).toLowerCase()] || 'image/jpeg';
      const encoded = await encode(page, data, mime, options, missing);
      for (const width of missing) {
        await writeFile(localFile(output[width]), Buffer.from(encoded[width], 'base64'));
        if (width === 16) output[width] = 'data:image/webp;base64,' + encoded[width];
        generated++;
      }
    }
    return output;
  }
  try {
    for (const item of articles) {
      const portrait = await variants(item.coverImage ?? item.artwork, {
        kind: 'cover', framing: item.framing, custom: !!item.coverImage
      }, [16, 320, 480]);
      const wide = await variants(item.artwork, { kind: 'wide' }, [720, 1200]);
      assets.set(item.id, { portrait, wide });
    }
    return { assets, hero: await variants(hero, { kind: 'hero' }, [480, 780]), generated };
  } finally {
    await browser?.close();
  }
}
