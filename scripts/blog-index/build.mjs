import { writeFile } from 'node:fs/promises';
import { loadInventory, categories, localFile, origin, read } from './inventory.mjs';
import { createImages } from './images.mjs';

const check = process.argv.includes('--check');
const file = 'blogs/index.html';
const content = await read(file);
const articles = await loadInventory();
const { assets, hero, generated } = await createImages(articles, check);
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function card(article) {
  const { id, url, title, summary, artwork, alt, position, coverTitle, coverImage, coverAlt, keywords } = article;
  const { portrait, wide } = assets.get(id);
  const label = coverTitle ?? title;
  return `        <article class="blog-card u-issue" data-id="${id}" data-search="${escape(keywords)}">
          <a class="card-thumb-link u-cover${coverImage ? ' is-custom' : ''}" href="${url}" aria-label="Read: ${escape(title)}">
            <span class="card-media u-media">
              <picture>
                <source media="(max-width: 640px)" srcset="${portrait[16]}" data-preview="${portrait[16]}" data-small="${portrait[320]}" data-large="${portrait[480]}" sizes="(max-width: 480px) 54vw, 240px">
                <img class="blog-card-image${position ? ' ' + position : ''}" src="${escape(artwork)}" srcset="${wide[720]} 720w, ${wide[1200]} 1200w" sizes="(min-width: 1024px) 340px, 50vw" alt="${escape(alt)}" width="720" height="405" loading="lazy" decoding="async"${coverAlt ? ' data-cover-alt="' + escape(coverAlt) + '"' : ''}>
              </picture>
            </span>
            <span class="u-magazine u-masthead" aria-hidden="true">The Tank Guide<span>FishKeepingLifeCo</span></span>
            <span class="u-magazine u-cover-title${label.length > 86 ? ' is-long-title' : ''}"><span class="u-title-text">${escape(label)}</span></span>
          </a>
          <div class="card-content u-content">
            <p class="card-kicker"><span class="card-author">The Tank Guide</span></p>
            <h3 class="card-title"><a href="${url}">${escape(title)}</a></h3>
            <p class="card-excerpt">${escape(summary)}</p>
            <a class="card-read" href="${url}">Read the blog →</a>
          </div>
        </article>`;
}

function section(id) {
  const header = content.match(new RegExp('<section id="' + id + '" class="(topic-section [^"]+)"[^>]*>\\s*<header class="topic-head[^"]*">[\\s\\S]*?<h2[^>]*>(.*?)</h2>\\s*<p class="topic-sub">(.*?)</p>'));
  if (!header) throw new Error('Missing topic ' + id);
  const items = articles.filter(a => a.category === id);
  const controls = items.length > 1;
  return `    <section id="${id}" class="${header[1].replace(' u-category', '')} u-category" aria-labelledby="${id}-title">
      <header class="topic-head u-category-head">
        <div><h2 id="${id}-title">${header[2]}</h2>
        <p class="topic-sub">${header[3]}</p></div>
        ${controls ? '<button type="button" class="u-magazine u-view-all" aria-expanded="false" aria-controls="' + id + '-covers">View all</button>' : ''}
      </header>
      <div class="u-carousel">
        <div class="u-rack" role="group" aria-labelledby="${id}-title">
          <div class="blogs-grid u-covers" id="${id}-covers">
${items.map(card).join('\n')}
          </div>
        </div>
        ${items.length ? '' : '<p>No published articles in this category.</p>'}
        <div class="u-magazine u-controls"${controls ? '' : ' hidden'}>
          <button type="button" class="u-prev" aria-label="Previous article">‹</button>
          <span class="u-counter" aria-live="polite" aria-atomic="true"></span>
          <button type="button" class="u-next" aria-label="Next article">›</button>
        </div>
      </div>
      <div class="u-magazine u-article-panel" hidden>
        <div class="u-connector" aria-hidden="true"></div>
        <h3>${escape(items[0]?.title ?? header[2])}</h3><p></p>
        <a class="u-read">Read Article <span aria-hidden="true">↗</span></a>
      </div>
      <button class="u-magazine u-return" type="button" hidden>Return to carousel</button>
    </section>`.replace(/ +$/gm, '');
}

function updateGraph(page) {
  return page.replace(/(<script type="application\/ld\+json">\s*)([\s\S]*?)(\s*<\/script>)/, (_, open, json, close) => {
    const data = JSON.parse(json);
    const graph = data['@graph'];
    const collection = graph.find(n => n['@type'] === 'CollectionPage');
    const previous = new Map(graph.filter(n => n['@type'] === 'BlogPosting').map(n => [n.url, n]));
    collection.hasPart = articles.map(a => ({ '@id': origin + a.url }));
    const posts = articles.map(a => {
      const url = origin + a.url;
      const prior = previous.get(url);
      const node = prior ?? {
        '@type': 'BlogPosting', '@id': url, url, headline: a.title, description: a.summary,
        image: new URL(a.artwork, origin).href, mainEntityOfPage: url, publisher: collection.publisher
      };
      node.datePublished = a.published;
      if (a.modified) node.dateModified = a.modified;
      return node;
    });
    data['@graph'] = [collection, ...posts, ...graph.filter(n => n !== collection && n['@type'] !== 'BlogPosting')];
    return open + JSON.stringify(data, null, 2).replaceAll('<', '\\u003c') + close;
  });
}

const marker = '<!-- Generated blog categories -->';
const end = '<!-- End generated blog categories -->';
const region = marker + '\n' + categories.map(section).join('\n') + '\n    ' + end;
let page = updateGraph(content);
if (page.includes(marker)) {
  page = page.slice(0, page.indexOf(marker)) + region + page.slice(page.indexOf(end) + end.length);
} else {
  const start = page.indexOf('<section id="core-principles"');
  const after = page.indexOf('<section class="blogs-podcast-feature"');
  if (start < 0 || after < start) throw new Error('Missing blog section boundary');
  page = page.slice(0, start) + region + '\n    </div>\n    ' + page.slice(after);
  page = page.replace('<nav class="topics-nav" aria-label="Blog topics">', `<div class="u-library">
    <nav class="topics-nav u-topics" aria-label="Blog topics">
      <a class="u-magazine" href="#main-content">All Blogs</a>`);
  page = page.replace('</nav>\n\n    ' + marker, `</nav>
    <section class="u-magazine" id="search-results" hidden>
      <h2>Search results</h2><p id="result-count" role="status"></p><ul id="matches"></ul>
    </section>
    <div id="categories">
    ${marker}`).replace('    </div>\n    <section class="blogs-podcast-feature"', '    </div>\n    </div>\n    <section class="blogs-podcast-feature"');
  page = page.replace('<header class="hero">', `<header class="hero u-hero">
      <a class="u-magazine u-breadcrumb" href="/media.html">Media Hub <span aria-hidden="true">/</span></a>
      <p class="u-magazine u-publisher">FISHKEEPINGLIFECO · THE TANK GUIDE</p>`);
  page = page.replace('</header>\n\n    <div class="u-library">', `  <p class="u-magazine u-hero-summary">Explore freshwater aquarium science, practical guides, and real-world fishkeeping lessons from The Tank Guide, published by FishKeepingLifeCo.</p>
      <div class="u-magazine u-search"><label class="u-search-label" for="query">Search the blog library</label>
        <div class="u-search-box"><input id="query" type="search" autocomplete="off" placeholder="Search all ${articles.length} articles"><button type="button" id="clear" hidden>Clear</button></div>
      </div>
    </header>

    <div class="u-library">`);
}
page = page.replace(/placeholder="Search all \d+ articles"/, 'placeholder="Search all ' + articles.length + ' articles"');
const heroMarkup = `  <link rel="preload" as="image" href="${hero[480]}" imagesrcset="${hero[480]} 1x, ${hero[780]} 2x" media="(max-width: 640px)" fetchpriority="high">`;
page = page.replace(/  <link rel="preload" as="image" href="[^"]+hero-[^\n]+\n/g, '');
// Start fetching the enhancement before the large structured-data block.
page = page.replace('  <link rel="stylesheet" href="/css/blog-magazine.css">\n', '')
  .replace(/^  <script (?:defer )?src="\/js\/blog-magazine.js"><\/script>\n/m, '');
page = page.replace('  <meta name="viewport" content="width=device-width, initial-scale=1" />', `  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link rel="stylesheet" href="/css/blog-magazine.css">
${heroMarkup}
  <script src="/js/blog-magazine.js"></script>`);
const cssFile = 'css/blog-magazine.css';
const css = await read(cssFile);
const styles = css.replace(/\/\* Hero variants \*\/[\s\S]*?\/\* End hero variants \*\//, `/* Hero variants */
  .u-hero {
    background-image: linear-gradient(105deg, #031b22e8, #031b2294 70%, #031b2259), url('${hero[480]}');
    background-image: linear-gradient(105deg, #031b22e8, #031b2294 70%, #031b2259), image-set(url('${hero[480]}') 1x, url('${hero[780]}') 2x);
    background-position: center;
  }
  /* End hero variants */`);
if (!page.includes('id="categories"') || !page.includes('id="query"') || !styles.includes(hero[480])) throw new Error('Incomplete blog template');
for (const [path, before, after] of [[file, content, page], [cssFile, css, styles]]) {
  if (before === after) continue;
  if (check) throw new Error('Stale blog output: ' + path);
  await writeFile(localFile('/' + path), after);
}
console.log(articles.length + ' published articles, ' + categories.length + ' categories, ' + generated + ' new WebP files.');
