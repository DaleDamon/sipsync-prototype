/** @jest-environment node */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageFor, writePages, loadRestaurants } = require('../scripts/restaurantPages');

const template = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');

test('a restaurant page carries its own preview and keeps the rest', () => {
  const html = pageFor(template, { name: "Hugo's $& <Bar> \"&\" Fish", restaurantId: 'abc' });
  const name = 'Hugo\'s $&amp; &lt;Bar&gt; &quot;&amp;&quot; Fish';
  expect(html).toContain(`<title>${name} wine list | SipSync</title>`);
  expect(html).toContain(`property="og:title" content="${name} wine list | SipSync"`);
  expect(html).toContain('property="og:url" content="https://sipsync.tech/restaurant/abc.html"');
  expect(html).toContain('https://sipsync.tech/share-card.png');
  expect(html).toContain('<div id="root">');
  expect(html.match(/<title>/g)).toHaveLength(1);
  expect(html).toContain('<link rel="canonical" href="https://sipsync.tech/restaurant/abc.html"/>');
});

test('one page per restaurant, and an odd id never becomes a path', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-'));
  fs.writeFileSync(path.join(dir, 'index.html'), template);
  const count = writePages(dir, [{ name: 'Aba', restaurantId: 'r1', lastUpdated: '2026-12-01T10:00:00Z' }, { name: 'Bad', restaurantId: '../../x' }, { restaurantId: 'r2' }]);
  expect(count).toBe(1);
  expect(fs.readFileSync(path.join(dir, 'restaurant', 'r1.html'), 'utf8')).toContain('Aba wine list');
  expect(fs.readFileSync(path.join(dir, '404.html'), 'utf8')).toBe(template);
  expect(fs.readFileSync(path.join(dir, 'index.html'), 'utf8')).toBe(template);
  const sitemap = fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8');
  expect(sitemap).toContain('<loc>https://sipsync.tech/restaurant/r1.html</loc><lastmod>2026-12-01</lastmod>');
  expect(sitemap.match(/<url>/g)).toHaveLength(6);
});

test('the list is retried when the server is briefly away', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; if (calls < 3) throw new Error('down'); return { ok: true, json: async () => ({ restaurants: [1] }) }; };
  expect(await loadRestaurants(fetchImpl, 3, 1)).toEqual([1]);
  await expect(loadRestaurants(async () => ({ ok: false, status: 502 }), 2, 1)).rejects.toThrow('502');
});
