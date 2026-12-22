// Run wine lists through one or more parser models, then compare accuracy,
// cost and speed, optionally against the wines already saved in SipSync.
// It never writes to Firebase or the live site.
//
//   1. Put wine lists (.pdf, .jpg, .png, .webp) in backend/model-comparison/lists/
//   2. Optional, for a true accuracy score: next to menu.pdf add menu.key.csv,
//      a hand-checked list with columns year,producer,varietal,price,glassPrice
//   3. From backend/:  npm run compare-models
//
// To compare one restaurant with its latest saved extraction:
//   npm run compare-models -- --lists <folder with only its list> --restaurant "Trivoli Tavern"
// That reads the saved wines from the public SipSync API. To compare with a
// raw parse instead (Admin Portal > Download parse JSON), pass that file:
//   --saved sipsync-parse-trivoli-tavern.json
//
// Options (after --):  --models sonnet-4.6,haiku-5.5,sonnet-5.6,sonnet-5.6-medium,opus-5.6
//                      --runs 2          repeat each list to see run-to-run changes
//                      --max-cost 5      stop starting new work past this many dollars
//                      --lists <folder>
const fs = require('fs');
const path = require('path');

const BACKEND = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(BACKEND, '.env'), quiet: true });

// ai.js loads Firebase and admin auth for its web routes. Swap in empty
// stand-ins so this script cannot read or write live data.
const stub = (file, exports) => {
  const id = require.resolve(path.join(BACKEND, file));
  require.cache[id] = { id, filename: id, loaded: true, exports };
};
const pass = (req, res, next) => next();
stub('firebase', { db: null, bucket: null });
stub('middleware/adminAuth', { adminAuth: pass, superAdminAuth: pass });

const { PROFILES, callCost } = require('../services/parserModels');
const { matchWines, scoreAgainstKey, pageEvidence, parseCsv, samePrices } = require('../services/parserComparison');

const CHUNK_SIZE = 10; // pages at a time, as in POST /parse-menu
const MEDIA = { '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

function readArgs(argv) {
  const args = { models: '', restaurant: '', saved: '', runs: '1', 'max-cost': '5', lists: path.join(BACKEND, 'model-comparison', 'lists') };
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i].replace(/^--/, '');
    if (!argv[i].startsWith('--') || !(name in args) || argv[i + 1] === undefined) {
      throw new Error(`Unknown or incomplete option: ${argv[i]}`);
    }
    args[name] = argv[i + 1];
  }
  if (args.restaurant && args.saved) throw new Error('Use --restaurant or --saved, not both');
  // With a saved extraction to compare to, only the new setup needs to run.
  if (!args.models) args.models = args.restaurant || args.saved ? 'sonnet-5.6' : 'sonnet-4.6,haiku-5.5,sonnet-5.6';
  const models = args.models.split(',').map(m => m.trim());
  const unknown = models.filter(m => !PROFILES[m]);
  if (unknown.length) throw new Error(`Unknown model ${unknown.join(', ')}. Choose from: ${Object.keys(PROFILES).join(', ')}`);
  const runs = Number(args.runs);
  const maxCost = Number(args['max-cost']);
  if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs must be a whole number, 1 or more');
  if (!(maxCost > 0)) throw new Error('--max-cost must be more than 0');
  return { models, runs, maxCost, restaurant: args.restaurant, saved: args.saved, lists: path.resolve(args.lists) };
}

// The wines SipSync already has: a downloaded parse, or the live saved list.
async function loadSaved({ restaurant, saved }) {
  if (saved) {
    const data = JSON.parse(fs.readFileSync(saved, 'utf8'));
    if (!Array.isArray(data.wines)) throw new Error(`${saved} has no "wines" list`);
    return { label: `Saved parse${data.parsedAt ? ` (${data.parsedAt})` : ''}`, wines: data.wines };
  }
  if (!restaurant) return null;
  const api = process.env.SIPSYNC_API_URL || 'https://sipsync-backend-vo57.onrender.com/api';
  const get = async url => {
    const res = await fetch(api + url);
    if (!res.ok) throw new Error(`SipSync API returned ${res.status} for ${url}`);
    return res.json();
  };
  const wanted = restaurant.toLowerCase();
  const matches = (await get('/restaurants')).restaurants.filter(r => String(r.name).toLowerCase().includes(wanted));
  if (matches.length !== 1) throw new Error(`${matches.length} restaurants match "${restaurant}"${matches.length ? `: ${matches.map(r => r.name).join(', ')}` : ''}`);
  const [found] = matches;
  const { wines } = await get(`/wines/restaurant/${found.id}`);
  return { label: `${found.name}, saved in SipSync${found.lastUpdated ? ` (updated ${found.lastUpdated})` : ''}`, wines };
}

async function readPdfText(buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    pages.push(content.items.map(item => item.str + (item.hasEOL ? '\n' : ' ')).join(''));
  }
  await doc.destroy();
  return pages;
}

async function loadLists(folder, parser) {
  const files = fs.existsSync(folder) ? fs.readdirSync(folder).filter(f => MEDIA[path.extname(f).toLowerCase()]).sort() : [];
  const lists = [];
  for (const file of files) {
    const buffer = fs.readFileSync(path.join(folder, file));
    const media = MEDIA[path.extname(file).toLowerCase()];
    let pageCount = 1;
    let getPages = async () => [`data:${media};base64,${buffer.toString('base64')}`];
    let texts = [null];
    if (media === 'application/pdf') {
      ({ pageCount } = await parser.getPdfPageCount(buffer.toString('base64')));
      // Split on demand: a long list held as single pages can exhaust memory.
      getPages = (from, to) => parser.splitPdfPageRange(buffer, from, to);
      // Scanned pages have no text layer, so their rows can't be auto-checked.
      texts = (await readPdfText(buffer).catch(() => Array(pageCount).fill(''))).map(t => (t.trim().length > 40 ? t : null));
    }
    const keyFile = path.join(folder, `${path.parse(file).name}.key.csv`);
    const key = fs.existsSync(keyFile) ? parseCsv(fs.readFileSync(keyFile, 'utf8')) : null;
    lists.push({ file, pageCount, getPages, texts, key });
  }
  return lists;
}

// One list through one model, following the same steps as POST /parse-menu.
async function runList(list, profile, parser, budget) {
  const started = Date.now();
  const stats = { unparseablePages: 0 };
  const run = { cost: 0, cutOff: 0, warnings: [] };
  const addCost = (model, message) => {
    const cost = callCost(model, message.usage);
    run.cost += cost;
    budget.spent += cost;
  };
  const onCall = (model, message) => {
    addCost(model, message);
    if (message.stop_reason !== 'end_turn') run.cutOff++;
  };

  let structure = '';
  if (list.pageCount > 1) {
    const [firstPage] = await list.getPages(0, 1);
    structure = await parser.detectPricingStructure(firstPage, { profile, onCall: addCost });
    if (!structure) run.warnings.push('glass/bottle column check failed');
  }
  const byPage = [];
  for (let from = 0; from < list.pageCount; from += CHUNK_SIZE) {
    const pages = await list.getPages(from, Math.min(from + CHUNK_SIZE, list.pageCount));
    byPage.push(...await parser.processWithConcurrency(pages, CHUNK_SIZE, (page, i) => {
      if (budget.spent >= budget.max) throw new Error(`stopped: reached the $${budget.max} limit`);
      return parser.parseImageBatch([page], `page ${from + i + 1}/${list.pageCount}`, structure, stats, { profile, onCall });
    }));
  }

  // Check rows page by page, before duplicates across pages are merged.
  run.checkable = 0;
  run.suspect = [];
  byPage.forEach((rows, i) => {
    if (!list.texts[i]) return;
    for (const wine of parser.sanitizeWines(rows)) {
      run.checkable++;
      const evidence = pageEvidence(wine, list.texts[i]);
      if (!evidence.nameOnPage || !evidence.pricesOnPage) run.suspect.push({ page: i + 1, wine, ...evidence });
    }
  });

  run.wines = parser.deduplicateWines(parser.sanitizeWines(byPage.flat()));
  run.unparseable = stats.unparseablePages;
  run.seconds = (Date.now() - started) / 1000;
  if (list.key) run.score = scoreAgainstKey(run.wines, list.key, parser);
  return run;
}

const sum = (items, pick) => items.reduce((total, item) => total + pick(item), 0);
const usd = value => `$${value.toFixed(value < 0.1 ? 4 : 2)}`;
const percent = (part, whole) => (whole ? `${((100 * part) / whole).toFixed(1)}%` : 'n/a');

function summarize(results, models) {
  return models.map(name => {
    const all = results.filter(r => r.model === name);
    const done = all.filter(r => !r.error);
    const scored = done.filter(r => r.score);
    const keyRows = sum(scored, r => r.score.correct + r.score.wrongPrice.length + r.score.missed.length);
    return {
      Model: PROFILES[name].label,
      'Lists parsed': `${done.length} of ${all.length}`,
      Wines: sum(done, r => r.wines.length),
      ...(scored.length && { 'Fully correct': percent(sum(scored, r => r.score.correct), keyRows) }),
      ...(scored.length && { Missed: sum(scored, r => r.score.missed.length) }),
      ...(scored.length && { 'Not in key': sum(scored, r => r.score.extra.length) }),
      ...(scored.length && { 'Wrong price': sum(scored, r => r.score.wrongPrice.length) }),
      'Rows to check': sum(done, r => r.checkable) ? `${sum(done, r => r.suspect.length)} of ${sum(done, r => r.checkable)}` : 'n/a',
      'Failed or cut-off pages': sum(done, r => Math.max(r.unparseable, r.cutOff)),
      'Cost per list': done.length ? usd(sum(done, r => r.cost) / done.length) : 'n/a',
      'Seconds per list': done.length ? (sum(done, r => r.seconds) / done.length).toFixed(0) : 'n/a',
    };
  });
}

const esc = value => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const prices = w => [parseFloat(w.glassPrice) > 0 && `$${w.glassPrice} glass`, parseFloat(w.price) > 0 && `$${w.price} bottle`].filter(Boolean).join(', ') || 'no price';
const describe = w => esc(`${[w.year, w.producer, w.varietal].filter(Boolean).join(' ')}: ${prices(w)}`);
const section = (title, items) => (items.length
  ? `<details><summary>${esc(title)} (${items.length})</summary><ul>${items.map(i => `<li>${i}</li>`).join('')}</ul></details>` : '');

function renderReport(results, models, summary, parser, saved) {
  const table = `<div class="scroll"><table><tr>${Object.keys(summary[0]).map(h => `<th>${esc(h)}</th>`).join('')}</tr>${
    summary.map(row => `<tr>${Object.keys(summary[0]).map(h => `<td>${esc(row[h] ?? 'n/a')}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const details = results.map(r => {
    const title = `<h3>${esc(PROFILES[r.model].label)}${r.runs > 1 ? `, run ${r.run}` : ''}</h3>`;
    if (r.error) return { file: r.file, html: `${title}<p class="bad">Failed: ${esc(r.error)}</p>` };
    let html = `${title}<p>${r.wines.length} wines, ${usd(r.cost)}, ${r.seconds.toFixed(0)} seconds${r.warnings.map(w => `. Warning: ${esc(w)}`).join('')}</p>`;
    html += section('Name or price not found in the PDF text', r.suspect.map(s =>
      `Page ${s.page}: ${describe(s.wine)} <em>(${[!s.nameOnPage && 'name', !s.pricesOnPage && 'price'].filter(Boolean).join(' and ')} not found)</em>`));
    if (r.score) {
      html += section('Missed (in the answer key only)', r.score.missed.map(describe));
      html += section('Not in the answer key', r.score.extra.map(describe));
      html += section('Wrong price', r.score.wrongPrice.map(p => `${describe(p.wine)} <em>(key: ${esc(prices(p.key))})</em>`));
    }
    const old = results.find(b => b.file === r.file && b.run === r.run && b.model === 'sonnet-4.6' && !b.error);
    const base = saved || (r.model !== 'sonnet-4.6' && old);
    if (base) {
      const baseName = saved ? 'the saved extraction' : 'Sonnet 4.6';
      const { pairs, onlyA, onlyB } = matchWines(base.wines, r.wines, parser);
      html += section(`Only in ${baseName}`, onlyA.map(describe));
      html += section('Only in this new parse', onlyB.map(describe));
      html += section(`Price differs from ${baseName}`, pairs.filter(([a, b]) => !samePrices(a, b)).map(([a, b]) => `${describe(b)} <em>(was: ${esc(prices(a))})</em>`));
    }
    return { file: r.file, html };
  });
  const files = [...new Set(results.map(r => r.file))];
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SipSync parser comparison</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:1000px;margin:2rem auto;padding:0 1rem;color:#222;background:#fff}.scroll{overflow-x:auto}table{border-collapse:collapse}th,td{padding:.5rem .75rem;border-bottom:1px solid #ddd;text-align:left}summary{cursor:pointer;padding:.25rem 0}h2{margin-top:2.5rem}h3{margin-bottom:0}.bad{color:#a00}</style>
<h1>SipSync parser comparison</h1>${table}${saved ? `<p>Compared with ${esc(saved.label)}: ${saved.wines.length} wines. Saved wines can include manual edits, and an older menu version will differ too.</p>` : ''}
<p>"Rows to check" are rows whose producer or price wasn't found in the PDF's own text. Look at the page before calling one an error. Scans and photos can't be checked this way. "Fully correct" needs an answer key and means the wine was found with the right prices.</p>
${files.map(f => `<h2>${esc(f)}</h2>${details.filter(d => d.file === f).map(d => d.html).join('')}`).join('')}</html>`;
}

async function main() {
  const { models, runs, maxCost, lists: folder, ...source } = readArgs(process.argv.slice(2));
  const { parser } = require('../routes/ai');
  const lists = await loadLists(folder, parser);
  if (!lists.length) throw new Error(`No wine lists found. Put .pdf, .jpg, .png or .webp files in ${folder}`);
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set. Add it to backend/.env');

  const saved = await loadSaved(source);
  if (saved && lists.length > 1) throw new Error('Comparing with a saved extraction needs exactly one list file in the folder');

  const pages = sum(lists, l => l.pageCount);
  console.log(`${lists.length} list(s), ${pages} page(s), ${models.length} model(s), ${runs} run(s). Stops near $${maxCost}.\n`);

  const budget = { spent: 0, max: maxCost };
  const results = [];
  const log = console.log;
  for (const list of lists) {
    for (let run = 1; run <= runs; run++) {
      for (const model of models) {
        const entry = { file: list.file, model, run, runs };
        console.log = () => {}; // the parser logs every page
        try {
          Object.assign(entry, await runList(list, PROFILES[model], parser, budget));
        } catch (err) {
          entry.error = err.message;
        } finally {
          console.log = log;
        }
        results.push(entry);
        log(`${list.file} | ${PROFILES[model].label} | ${entry.error ? `FAILED: ${entry.error}` : `${entry.wines.length} wines, ${usd(entry.cost)}, ${entry.seconds.toFixed(0)}s`}`);
      }
    }
  }

  const summary = summarize(results, models);
  console.table(summary);
  if (saved) {
    console.log(`\nCompared with ${saved.label}: ${saved.wines.length} wines`);
    for (const r of results.filter(x => !x.error)) {
      const { pairs, onlyA, onlyB } = matchWines(saved.wines, r.wines, parser);
      r.vsSaved = { same: pairs.filter(([a, b]) => samePrices(a, b)).length, priceDiffers: pairs.filter(([a, b]) => !samePrices(a, b)).length, onlySaved: onlyA.length, onlyNew: onlyB.length };
      console.log(`${PROFILES[r.model].label}: ${r.vsSaved.same} same, ${r.vsSaved.priceDiffers} price differs, ${r.vsSaved.onlySaved} only in saved, ${r.vsSaved.onlyNew} only in new`);
      // List the differences here too, for runs where the report file can't be opened.
      const line = w => `${[w.year, w.producer, w.varietal].filter(Boolean).join(' ')}: ${prices(w)}`;
      pairs.filter(([a, b]) => !samePrices(a, b)).forEach(([a, b]) => console.log(`  price differs: ${line(b)} (saved: ${prices(a)})`));
      onlyA.forEach(w => console.log(`  only in saved: ${line(w)}`));
      onlyB.forEach(w => console.log(`  only in new: ${line(w)}`));
    }
  }
  const out = path.join(BACKEND, 'model-comparison', 'reports');
  fs.mkdirSync(out, { recursive: true });
  const name = path.join(out, new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-'));
  fs.writeFileSync(`${name}.html`, renderReport(results, models, summary, parser, saved));
  fs.writeFileSync(`${name}.json`, JSON.stringify({ summary, saved, results }, null, 2));
  console.log(`\nTotal spent: ${usd(budget.spent)}\nReport: ${name}.html`);
  if (results.some(r => r.error)) process.exitCode = 1;
}

main().catch(err => {
  console.error(err.message);
  process.exitCode = 1;
});
