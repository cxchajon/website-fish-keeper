import test from 'node:test';
import assert from 'node:assert/strict';
import { validate, loadInventory } from '../../scripts/blog-index/inventory.mjs';

const first = {
  id: 'one', url: '/one/', category: 'topic-diy', published: '2025-02-28',
  title: 'Title', summary: 'Summary', artwork: '/assets/image.jpg', alt: 'Fish', status: 'published'
};
const second = { ...first, id: 'two', url: '/two/' };

test('published articles sort by original date with editorial order for ties', () => {
  const draft = { ...first, id: 'draft', url: '/draft/', status: 'draft' };
  const newer = { ...first, id: 'new', url: '/new/', published: '2026-01-01' };
  assert.deepEqual(validate([second, draft, { ...first, modified: '2027-01-01' }, newer])
    .map(article => article.id), ['new', 'two', 'one']);
});

test('invalid metadata and duplicate identities fail before generation', () => {
  for (const fields of [
    { id: first.id }, { url: first.url }, { url: '/../../bad/' }, { title: '' },
    { category: 'other' }, { summary: '' }, { alt: ' ' }, { status: 'unknown' },
    { published: '2025-02-29' }, { modified: '2024-01-01' }, { artwork: '' },
    { artwork: '/assets/../blogs/image.jpg' }, { coverImage: '/assets/cover.webp' },
    { coverImage: '/assets/cover.webp', coverAlt: 1 }, { framing: { region: [1, 0, 0, 1] } }
  ]) assert.throws(() => validate([first, { ...second, ...fields }]), /Invalid/);
  assert.equal(validate([{ ...first, coverImage: '/assets/cover.webp', coverAlt: 'A guppy' }]).length, 1);
});

test('published records resolve to local articles, dates, artwork and sitemap entries', async () => {
  assert.ok((await loadInventory()).length > 0);
});
