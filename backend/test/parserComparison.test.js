const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { PDFDocument } = require('pdf-lib');
const { CURRENT, callCost } = require('../services/parserModels');
const { pageEvidence, parseCsv } = require('../services/parserComparison');

test('Haiku 5.5 uses the higher price only above 100,000 input tokens', () => {
  assert.strictEqual(callCost('claude-haiku-5-5', { input_tokens: 100000, output_tokens: 1000 }).toFixed(5), '0.01050');
  assert.strictEqual(callCost('claude-haiku-5-5', { input_tokens: 200000, output_tokens: 1000 }).toFixed(5), '0.10250');
});

test('page evidence ignores accents and thousands separators, and flags invented rows', () => {
  const page = 'CHÂTEAU MARGAUX 2015 1,200\nCaymus Cabernet 25 | 98';
  assert.deepStrictEqual(pageEvidence({ producer: 'Chateau Margaux', price: 1200 }, page), { nameOnPage: true, pricesOnPage: true });
  assert.deepStrictEqual(pageEvidence({ producer: 'Caymus', price: 95, glassPrice: 25 }, page), { nameOnPage: true, pricesOnPage: false });
  assert.strictEqual(pageEvidence({ producer: 'Silver Oak', price: 98 }, page).nameOnPage, false);
});

test('answer key CSV handles quotes, dollar signs and blank lines', () => {
  assert.deepStrictEqual(parseCsv('producer,varietal,price\r\n"A, ""B""",Merlot,$50\r\n\r\n'),
    [{ producer: 'A, "B"', varietal: 'Merlot', price: '50' }]);
});

// A stand-in for the Anthropic API that enforces the documented rules for
// newer models: sampling settings are a 400, and replies start with thinking.
const wine = (producer, price, glassPrice = null) => ({ year: '2020', producer, varietal: 'Merlot', region: '', type: 'red', price, glassPrice });
const REPLIES = {
  'claude-sonnet-4-6': [wine('Caymus', 98, 25), wine('Duckhorn', 110)],
  'claude-haiku-5-5': [wine('Caymus', 89, 25), wine('Silver Oak', 210)],
  'claude-sonnet-5-6': [wine('Caymus', 98, 25), wine('Duckhorn', 110)],
};

function startFakeApi(seen) {
  const server = http.createServer(async (req, res) => {
    if (req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(req.url === '/restaurants'
        ? { restaurants: [{ id: 'r1', name: 'Trivoli Tavern' }, { id: 'r2', name: 'Other' }] }
        : { wines: [wine('Caymus', 95, 25), wine('Duckhorn', 110), wine('Opus One', 500)] }));
    }
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    seen.push(body);
    const old = /4-[56]/.test(body.model);
    if (!old && 'temperature' in body) {
      res.writeHead(400, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'temperature' } }));
    }
    const text = body.stream ? JSON.stringify(REPLIES[body.model]) : 'No column table.';
    const usage = { input_tokens: 5000, output_tokens: 1000 };
    if (!body.stream) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text }], stop_reason: 'end_turn', usage }));
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = event => res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    send({ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, usage: { ...usage, output_tokens: 1 } } });
    let index = 0;
    if (!old) {
      send({ type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '', signature: '' } });
      send({ type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: 'x' } });
      send({ type: 'content_block_stop', index: index++ });
    }
    send({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } });
    send({ type: 'content_block_delta', index, delta: { type: 'text_delta', text } });
    send({ type: 'content_block_stop', index });
    send({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1000 } });
    send({ type: 'message_stop' });
    res.end();
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

test('full comparison run: same prompt, right settings, scores, costs and report', async t => {
  const seen = [];
  const server = await startFakeApi(seen);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lists-'));
  let report;
  t.after(() => {
    server.close();
    fs.rmSync(dir, { recursive: true });
    if (report) for (const ext of ['html', 'json']) fs.rmSync(report.replace(/html$/, ext), { force: true });
  });
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 2; i++) pdf.addPage().drawText('Caymus Merlot 2020  25 | 98\nDuckhorn Merlot 2020  110\nPrinted wine list for testing', { x: 40, y: 600, size: 12 });
  fs.writeFileSync(path.join(dir, 'menu.pdf'), await pdf.save());
  fs.writeFileSync(path.join(dir, 'menu.key.csv'), 'year,producer,varietal,price,glassPrice\n2020,Caymus,Merlot,98,25\n2020,Duckhorn,Merlot,110,\n');

  const env = { ...process.env, ANTHROPIC_API_KEY: 'test', ANTHROPIC_BASE_URL: `http://127.0.0.1:${server.address().port}`, SIPSYNC_API_URL: `http://127.0.0.1:${server.address().port}` };
  const run = (...extra) => new Promise(resolve => execFile(process.execPath,
    [path.join(__dirname, '..', 'scripts', 'compareParserModels.js'), '--lists', dir, ...extra], { env },
    (err, stdout, stderr) => resolve({ code: err ? err.code : 0, stdout, stderr })));

  const { code, stdout, stderr } = await run();
  assert.strictEqual(code, 0, stdout + stderr);
  report = stdout.match(/Report: (.*\.html)/)[1];
  const { results } = JSON.parse(fs.readFileSync(report.replace(/html$/, 'json')));
  const by = Object.fromEntries(results.map(r => [r.model, r]));

  assert.strictEqual(by['sonnet-4.6'].score.correct, 2);
  assert.strictEqual(by['sonnet-5.6'].score.correct, 2);
  assert.strictEqual(by['haiku-5.5'].score.wrongPrice.length, 1);
  assert.strictEqual(by['haiku-5.5'].score.missed[0].producer, 'Duckhorn');
  assert.strictEqual(by['haiku-5.5'].score.extra[0].producer, 'Silver Oak');
  assert.strictEqual(by['sonnet-4.6'].suspect.length, 0);
  assert.strictEqual(by['haiku-5.5'].suspect.length, 4);
  assert.strictEqual(by['sonnet-4.6'].cost.toFixed(4), '0.0700'); // 2 pages Sonnet 4.6 + 1 Haiku 4.5 check
  assert.ok(results.every(r => r.warnings.length === 0 && r.cutOff === 0));

  // Sonnet 4.6 requests must match what the live site sent before the switch.
  const live = seen.find(b => b.model === 'claude-sonnet-4-6');
  assert.deepStrictEqual(Object.keys(live).sort(), ['max_tokens', 'messages', 'model', 'stream', 'temperature']);
  assert.strictEqual(live.max_tokens, 32000);
  assert.strictEqual(live.temperature, 0);
  const check = seen.find(b => b.model.startsWith('claude-haiku-4-5'));
  assert.deepStrictEqual([check.max_tokens, check.temperature], [150, 0]);

  // The new setup: no sampling settings, effort set, room for thinking.
  const next = seen.find(b => b.model === 'claude-sonnet-5-6');
  assert.deepStrictEqual([next.max_tokens, next.output_config, 'temperature' in next], [64000, { effort: 'low' }, false]);
  assert.strictEqual(CURRENT.parser.model, 'claude-sonnet-5-6');
  assert.strictEqual(CURRENT.structure.model, 'claude-haiku-5-5');

  const html = fs.readFileSync(report, 'utf8');
  assert.match(html, /Silver Oak/);

  const vs = await run('--restaurant', 'trivoli');
  const vsReport = vs.stdout.match(/Report: (.*)\.html/)[1];
  for (const ext of ['.html', '.json']) t.after(() => fs.rmSync(vsReport + ext, { force: true }));
  assert.match(vs.stdout, /Sonnet 5\.6 \+ Haiku 5\.5: 1 same, 1 price differs, 1 only in saved, 0 only in new/);
  assert.match(vs.stdout, /price differs: 2020 Caymus Merlot: \$25 glass, \$98 bottle \(saved: \$25 glass, \$95 bottle\)/);
  assert.match(vs.stdout, /only in saved: 2020 Opus One/);
  assert.match(fs.readFileSync(`${vsReport}.html`, 'utf8'), /Opus One/);

  // A list longer than one chunk: every page is parsed exactly once.
  const long = await PDFDocument.create();
  for (let i = 0; i < 23; i++) long.addPage();
  const longDir = fs.mkdtempSync(path.join(os.tmpdir(), 'long-'));
  t.after(() => fs.rmSync(longDir, { recursive: true }));
  fs.writeFileSync(path.join(longDir, 'long.pdf'), await long.save());
  const start = seen.length;
  const longRun = await run('--lists', longDir, '--models', 'haiku-5.5');
  const longReport = longRun.stdout.match(/Report: (.*)\.html/)[1];
  for (const ext of ['.html', '.json']) t.after(() => fs.rmSync(longReport + ext, { force: true }));
  assert.strictEqual(seen.slice(start).filter(b => b.stream).length, 23);

  const before = seen.length;
  const limited = await run('--max-cost', '0.001', '--models', 'sonnet-4.6');
  fs.rmSync(limited.stdout.match(/Report: (.*\.html)/)[1], { force: true });
  fs.rmSync(limited.stdout.match(/Report: (.*)\.html/)[1] + '.json', { force: true });
  assert.strictEqual(limited.code, 1);
  assert.match(limited.stdout, /reached the \$0.001 limit/);
  assert.strictEqual(seen.length - before, 1);
});
