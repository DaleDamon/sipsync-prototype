// Run one PDF through a given routes/ai.js exactly as deployed (same prompt,
// models and settings), without Firebase. Two steps, so a scoring problem
// never costs a second parse:
//   node scripts/runLiveList.js parse <ai.js> <list.pdf> <raw.json> [max dollars]
//   node scripts/runLiveList.js merge <raw.json> <report.json> <name>=<ai.js> ...
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { callCost } = require('../services/parserModels');

function loadParser(file) {
  const full = path.resolve(file);
  const stub = (rel, exports) => {
    const id = require.resolve(path.join(path.dirname(full), rel));
    require.cache[id] = { id, filename: id, loaded: true, exports };
  };
  const pass = (req, res, next) => next();
  stub('../firebase', { db: null, bucket: null });
  stub('../middleware/adminAuth', { adminAuth: pass, superAdminAuth: pass });
  const m = new Module(full);
  m.filename = full;
  m.paths = Module._nodeModulePaths(path.dirname(full));
  m._compile(`${fs.readFileSync(full, 'utf8')}
module.exports = { getPdfPageCount, splitPdfPageRange, processWithConcurrency, detectPricingStructure,
  parseImageBatch, sanitizeWines, deduplicateWines, client: () => anthropic };`, full);
  return m.exports;
}

async function parse(aiFile, pdfFile, rawFile, max = '3') {
  const p = loadParser(aiFile);
  const buffer = fs.readFileSync(pdfFile);
  const { pageCount } = await p.getPdfPageCount(buffer.toString('base64'));
  const { messages } = p.client();
  let cost = 0;
  const models = new Set();
  const cut = [];
  const count = (model, msg) => { cost += callCost(model, msg.usage); models.add(model); if (msg.stop_reason !== 'end_turn') cut.push(msg.stop_reason); };
  const create = messages.create.bind(messages);
  const stream = messages.stream.bind(messages);
  // The SDK's stream() calls create() itself, so only count plain calls here.
  messages.create = (body, ...rest) => {
    const call = create(body, ...rest);
    if (!body.stream) call.then(msg => count(body.model, msg), () => {});
    return call;
  };
  messages.stream = (body, ...rest) => {
    if (cost >= Number(max)) throw new Error(`stopped at $${max}`);
    const s = stream(body, ...rest);
    s.on('finalMessage', msg => count(body.model, msg));
    return s;
  };
  const log = console.log;
  console.log = () => {};
  const started = Date.now();
  const stats = { unparseablePages: 0 };
  const [first] = await p.splitPdfPageRange(buffer, 0, 1);
  const structure = await p.detectPricingStructure(first);
  const rows = [];
  for (let from = 0; from < pageCount; from += 10) {
    const pages = await p.splitPdfPageRange(buffer, from, Math.min(from + 10, pageCount));
    const got = await p.processWithConcurrency(pages, 10, (page, i) =>
      p.parseImageBatch([page], `page ${from + i + 1}/${pageCount}`, structure, stats));
    rows.push(...got.flat());
    fs.writeFileSync(rawFile, JSON.stringify(rows));
  }
  console.log = log;
  console.log(`${pageCount} pages, ${rows.length} rows, ${[...models].join(' + ')}, $${cost.toFixed(2)}, ${((Date.now() - started) / 1000).toFixed(0)}s, failed pages ${stats.unparseablePages}, cut off ${cut.length}`);
}

function merge(rawFile, reportFile, ...versions) {
  const rows = JSON.parse(fs.readFileSync(rawFile, 'utf8'));
  const log = console.log;
  const results = versions.map(v => {
    const [name, file] = v.split('=');
    const p = loadParser(file);
    console.log = () => {};
    const wines = p.deduplicateWines(p.sanitizeWines(JSON.parse(JSON.stringify(rows))));
    console.log = log;
    log(`${name}: ${rows.length} rows -> ${wines.length} wines`);
    return { model: name, run: 1, wines };
  });
  fs.writeFileSync(reportFile, JSON.stringify({ results }));
}

const [step, ...args] = process.argv.slice(2);
Promise.resolve(({ parse, merge })[step](...args)).catch(e => { console.error(e.message); process.exitCode = 1; });
