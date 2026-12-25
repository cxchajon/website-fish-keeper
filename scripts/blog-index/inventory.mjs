import { readFile, stat } from 'node:fs/promises';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const origin = 'https://thetankguide.com';
export const read = path => readFile(resolve(root, path), 'utf8');
export const categories = ['core-principles', 'topic-shrimp', 'topic-planted', 'topic-diy',
  'topic-algae', 'topic-product', 'topic-seasonal'];

export function localFile(reference) {
  const url = new URL(reference, origin);
  if (url.origin !== origin || url.search || url.hash || url.username || url.password) {
    throw new Error('Expected an unqualified site path: ' + reference);
  }
  const path = resolve(root, '.' + decodeURIComponent(url.pathname));
  const local = relative(root, path);
  if (isAbsolute(local) || local === '..' || local.startsWith('..' + sep)) throw new Error('Outside site root');
  return path;
}

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function validate(entries) {
  const ids = new Set();
  const urls = new Set();
  for (const article of entries) {
    const fail = field => { throw new Error('Invalid ' + field + ' for ' + article.id); };
    for (const key of ['id', 'title', 'summary', 'category', 'url', 'artwork', 'alt', 'status']) {
      if (typeof article[key] !== 'string' || !article[key].trim()) fail(key);
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(article.id) || ids.has(article.id)) fail('id');
    ids.add(article.id);
    if (!categories.includes(article.category)) fail('category');
    if (!['draft', 'published'].includes(article.status)) fail('status');
    if (!/^\/(?:[a-z0-9-]+\/)*(?:[a-z0-9-]+\.html)?$/.test(article.url) ||
        article.url === '/' || urls.has(article.url)) fail('canonical URL');
    urls.add(article.url);
    if (!validDate(article.published)) fail('publication date');
    if (article.modified !== undefined && (!validDate(article.modified) || article.modified < article.published)) fail('modified date');
    if (article.coverTitle !== undefined && (typeof article.coverTitle !== 'string' || !article.coverTitle.trim())) fail('cover title');
    for (const key of ['artwork', 'coverImage']) {
      if (article[key] === undefined) continue;
      if (typeof article[key] !== 'string' || !/^(?:https:\/\/thetankguide\.com)?\/(?:assets|blogs)\/.+\.(?:jpe?g|png|webp)$/i.test(article[key])) fail(key);
      const path = decodeURIComponent(article[key]);
      if (path.includes('\\') || path.split('/').some(part => part === '..' || part === '.')) fail(key);
      localFile(article[key]);
      if (key === 'coverImage' && (typeof article.coverAlt !== 'string' || !article.coverAlt.trim() || article.framing)) fail('cover override or alternative text');
    }
    if (article.position && article.position !== 'pos-betta-head') fail('desktop position');
    const crop = article.framing;
    if (crop !== undefined) {
      const r = crop?.region;
      if (!crop || typeof crop !== 'object' || Array.isArray(crop) ||
          Object.keys(crop).some(k => !['region', 'contain'].includes(k)) ||
          (crop.contain !== undefined && typeof crop.contain !== 'boolean') ||
          (r !== undefined && (!Array.isArray(r) || r.length !== 4 ||
          !r.every(v => Number.isFinite(v) && v >= 0 && v <= 1) || r[0] >= r[2] || r[1] >= r[3]))) fail('framing');
    }
  }
  // Array position is the editorial tie-breaker. Stable sorting preserves the approved order on equal dates.
  return entries.filter(a => a.status === 'published').sort((a, b) => b.published.localeCompare(a.published));
}

export async function loadInventory() {
  const articles = validate(JSON.parse(await read('scripts/blog-index/inventory.json')));
  const sitemap = new Set([... (await read('sitemap.xml')).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]));
  for (const article of articles) {
    const canonical = origin + article.url;
    const page = await readFile(localFile(article.url.endsWith('/') ? article.url + 'index.html' : article.url), 'utf8');
    const link = page.match(/<link\b(?=[^>]*rel="canonical")[^>]*href="([^"]+)"/i);
    if (link?.[1] !== canonical || !sitemap.has(canonical)) throw new Error('Missing canonical or sitemap entry: ' + article.url);
    const dates = new Set([...page.matchAll(/"datePublished"\s*:\s*"([\d-]{10})|property="article:published_time"\s+content="([\d-]{10})/g)].map(m => m[1] || m[2]));
    if (dates.size !== 1 || !dates.has(article.published)) throw new Error('Publication date mismatch: ' + article.url);
    const modified = page.match(/"dateModified"\s*:\s*"([\d-]{10})/)?.[1];
    if (article.modified !== modified) throw new Error('Modification date mismatch: ' + article.url);
    for (const path of [article.artwork, article.coverImage].filter(Boolean)) {
      if (!(await stat(localFile(path))).isFile()) throw new Error('Missing artwork: ' + path);
    }
    article.keywords = page.match(/<meta\b[^>]*name="keywords"[^>]*content="([^"]*)"/i)?.[1] ?? '';
  }
  return articles;
}
