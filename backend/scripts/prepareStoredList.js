// Join every stored menu part of a restaurant into one PDF, and save its text
// for scoring. Read-only in Firebase.
//   node scripts/prepareStoredList.js <restaurantId> <pdfjs path> <out.pdf> <out.json>
const fs = require('fs');
const { PDFDocument } = require('pdf-lib');
const { db, bucket } = require('../firebase');

(async () => {
  const [id, pdfjsPath, outPdf, outText] = process.argv.slice(2);
  const history = await db.collection('restaurants').doc(id).collection('uploadHistory').get();
  const parts = history.docs.flatMap(d => d.data().storedPaths || []).sort();
  const out = await PDFDocument.create();
  for (const part of parts) {
    const [bytes] = await bucket.file(part).download();
    const src = await PDFDocument.load(bytes);
    (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
  }
  const pdf = Buffer.from(await out.save());
  fs.writeFileSync(outPdf, pdf);
  const pdfjs = await import(pdfjsPath);
  const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    pages.push(content.items.map(i => i.str + (i.hasEOL ? '\n' : ' ')).join(''));
  }
  fs.writeFileSync(outText, JSON.stringify(pages));
  console.log(`${parts.length} parts, ${doc.numPages} pages`);
  process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
