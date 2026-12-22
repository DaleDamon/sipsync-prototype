const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fetchLatestMenu } = require('../scripts/fetchStoredMenu');

test('copies the newest stored upload and only reads', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-'));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  const docs = [
    { storedPaths: ['restaurants/r1/menus/1000/page-1.pdf'] },
    { storedPaths: ['restaurants/r1/menus/3000/page-1.pdf'] },
    { source: 'csv' },
  ].map(data => ({ data: () => data }));
  const uploadHistory = { get: async () => ({ docs }) };
  const db = { collection: () => ({ doc: () => ({ collection: () => uploadHistory }) }) };
  const bucket = { file: name => ({ download: async ({ destination }) => fs.writeFileSync(destination, name) }) };
  const result = await fetchLatestMenu({ db, bucket }, 'r1', folder);
  assert.strictEqual(result.uploads, 2);
  assert.strictEqual(fs.readFileSync(result.files[0], 'utf8'), 'restaurants/r1/menus/3000/page-1.pdf');
});
