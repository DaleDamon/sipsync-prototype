// Copy the menu file(s) from a restaurant's latest upload to a local folder,
// so compareParserModels.js can parse the same input again. Read-only: it
// changes nothing in Firebase.
//
//   node scripts/fetchStoredMenu.js <restaurantId> [folder]
const fs = require('fs');
const path = require('path');

const BACKEND = path.join(__dirname, '..');

async function fetchLatestMenu({ db, bucket }, restaurantId, folder) {
  const history = await db.collection('restaurants').doc(restaurantId).collection('uploadHistory').get();
  const newest = storagePath => Number(storagePath.split('/').at(-2)) || 0; // .../menus/<upload time>/page-1.pdf
  const uploads = history.docs
    .map(doc => doc.data().storedPaths || [])
    .filter(paths => paths.length)
    .sort((a, b) => newest(b[0]) - newest(a[0]));
  if (!uploads.length) throw new Error('No stored menu files for this restaurant');
  fs.mkdirSync(folder, { recursive: true });
  const files = [];
  for (const storagePath of uploads[0]) {
    const target = path.join(folder, path.basename(storagePath));
    await bucket.file(storagePath).download({ destination: target });
    files.push(target);
  }
  return { uploadedAt: new Date(newest(uploads[0][0])).toISOString(), uploads: uploads.length, files };
}

module.exports = { fetchLatestMenu };

if (require.main === module) {
  require('dotenv').config({ path: path.join(BACKEND, '.env'), quiet: true });
  const [restaurantId, folder = path.join(BACKEND, 'model-comparison', 'lists')] = process.argv.slice(2);
  if (!restaurantId) {
    console.error('Usage: node scripts/fetchStoredMenu.js <restaurantId> [folder]');
    process.exit(1);
  }
  fetchLatestMenu(require('../firebase'), restaurantId, folder)
    .then(({ uploadedAt, uploads, files }) => {
      console.log(`Latest of ${uploads} stored upload(s), from ${uploadedAt}:`);
      files.forEach(file => console.log(`  ${file} (${(fs.statSync(file).size / 1e6).toFixed(1)} MB)`));
      process.exit(0);
    })
    .catch(err => { console.error(err.message); process.exit(1); });
}
