import test from 'node:test';
import assert from 'node:assert/strict';
import { isBlogArticle } from '../../scripts/sync-blog-breadcrumbs.mjs';

test('article detection treats Windows and POSIX paths alike', () => {
  const posting = '{"@type":"BlogPosting"}';
  for (const separator of ['/', '\\']) {
    for (const path of ['blogs/index.html', 'journal.html', 'journal/entry.html']) {
      assert.equal(isBlogArticle(posting, path.replaceAll('/', separator)), false);
    }
    assert.equal(isBlogArticle(posting, ['blogs', 'article', 'index.html'].join(separator)), true);
    assert.equal(isBlogArticle('blog-breadcrumb', ['guide', 'index.html'].join(separator)), true);
    assert.equal(isBlogArticle('ordinary page', 'about.html'), false);
  }
});
