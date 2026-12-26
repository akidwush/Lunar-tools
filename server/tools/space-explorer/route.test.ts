import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSpaceExplorer } from './route.ts';

const context = { signal: new AbortController().signal };

test('Mars archive uses the official host, bounded mission parameters and validated image URLs', async () => {
  let requests = 0;
  const fetcher: typeof fetch = async (url, init) => {
    requests++;
    assert.equal(String(url), 'https://images-api.nasa.gov/search?q=Perseverance+rover+Mars&media_type=image&page_size=24&page=2');
    assert.equal(init?.redirect, 'error');
    assert.ok(init?.signal);
    const row = (id: string, href: string) => ({
      data: [{ nasa_id: id, title: 'Mars mission', description_508: 'NASA caption', date_created: '2024-01-02' }],
      links: [{ rel: 'preview', render: 'image', href }],
    });
    return Response.json({ collection: { metadata: { total_hits: 27 }, items: [
      row('NASA 1', 'http://images-assets.nasa.gov/image/nasa/nasa~medium.jpg?ref=1'),
      row('Injected host', 'https://images-assets.nasa.gov.invalid/image/nasa.jpg'),
      row('..', 'https://images-assets.nasa.gov/image/nasa.jpg'),
    ] } });
  };
  const query = { section: 'mars', mission: 'perseverance', page: 2 };
  const first = await runSpaceExplorer(query, context, fetcher);
  assert.equal(first.status, 200);
  if (!('items' in first.body)) throw Error('Expected an archive page');
  assert.equal(first.body.total, 27);
  assert.deepEqual(first.body.items.map((item) => [item.image, item.detailsUrl]), [
    ['https://images-assets.nasa.gov/image/nasa/nasa~medium.jpg', 'https://images.nasa.gov/details/NASA%201'],
  ]);
  assert.equal((await runSpaceExplorer(query, context, fetcher)).status, 200);
  assert.equal(requests, 1);
});

test('invalid, unavailable, oversized and cancelled archive requests map to stable statuses', async () => {
  const query = { section: 'mars', mission: 'curiosity', page: 3 };
  const uncalled = () => Promise.reject(Error('Outbound request was unexpected'));
  assert.equal((await runSpaceExplorer({ ...query, page: 11 }, context, uncalled)).status, 400);
  assert.equal((await runSpaceExplorer(query, { signal: AbortSignal.abort() }, uncalled)).status, 499);
  assert.equal((await runSpaceExplorer(query, context, () => Promise.resolve(new Response('', { status: 503 })))).status, 502);
  assert.equal((await runSpaceExplorer(query, context, () => Promise.resolve(new Response('x'.repeat(2_500_001))))).status, 502);
});
