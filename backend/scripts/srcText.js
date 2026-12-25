// One-off, read only: text of the original uploaded menus.
// node srcText.js info "name|name"      -> each file: pages, characters
// node srcText.js grep "name" "words"   -> matching lines
const R = '/opt/render/project/src/backend';
const { db, bucket } = require(R + '/firebase');
const pdfjs = require('/tmp/pj/node_modules/pdfjs-dist/legacy/build/pdf.js');
const fold = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
async function files(re) {
  const rs = (await db.collection('restaurants').get()).docs.filter((r) => re.test(r.data().name)); const out = [];
  for (const r of rs) {
    const ups = (await r.ref.collection('uploadHistory').get()).docs.map((d) => d.data()).filter((u) => u.storedPaths);
    ups.sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis());
    for (const u of ups) for (const p of u.storedPaths) out.push({ r, name: r.data().name, at: u.createdAt.toDate().toISOString().slice(0, 16), type: u.uploadType, n: u.wineCount, p });
  }
  return out;
}
async function lines(path) {
  const [buf] = await bucket.file(path).download();
  if (!/\.pdf$/i.test(path)) return { pages: 0, bytes: buf.length, lines: [] };
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), verbosity: 0, isEvalSupported: false }).promise; const all = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i); const items = (await page.getTextContent()).items.filter((t) => t.str.trim());
    const rows = [];
    for (const t of items) {
      const y = t.transform[5]; let row = rows.find((q) => Math.abs(q.y - y) < 3);
      if (!row) { row = { y, t: [] }; rows.push(row); } row.t.push(t);
    }
    rows.sort((a, b) => b.y - a.y);
    for (const q of rows) all.push({ page: i, y: q.y, text: q.t.sort((a, b) => a.transform[4] - b.transform[4]).map((t) => t.str).join(' ').replace(/\s+/g, ' ') });
    page.cleanup();
  }
  const out = { pages: doc.numPages, bytes: buf.length, lines: all }; await doc.destroy(); return out;
}
module.exports = { files, lines, fold, db };
if (require.main === module) (async () => {
  const [, , mode, name, words] = process.argv;
  for (const f of await files(new RegExp(name, 'i'))) {
    if (f.at < '2026-11-27') continue;
    let L; try { L = await lines(f.p); } catch (e) { console.log(f.name, f.at, 'ERR', e.message.slice(0, 80)); continue; }
    console.log('##', f.name.slice(0, 22), f.at, f.type, f.n, 'pages', L.pages, 'KB', Math.round(L.bytes / 1024), 'lines', L.lines.length, 'chars', L.lines.reduce((s, l) => s + l.text.length, 0));
    if (mode === 'grep') { const re = new RegExp(words, 'i'); L.lines.forEach((l, i) => { if (re.test(fold(l.text))) console.log(`p${l.page}`, l.text.slice(0, 170), ' >> ', (L.lines[i + 1] || { text: '' }).text.slice(0, 60)); }); }
  }
  console.log('SRC' + 'DONE'); process.exit(0);
})().catch((e) => { console.log('ERR', e.message, 'SRC' + 'DONE'); process.exit(1); });
