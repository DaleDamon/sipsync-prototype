const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const path = require('node:path');

const stub = (file, exports) => {
  const id = require.resolve(path.join(__dirname, '..', file));
  require.cache[id] = { id, filename: id, loaded: true, exports };
};

test('parse-csv reads the text after a thinking block', async t => {
  const fake = http.createServer((req, res) => {
    req.resume();
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = e => res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
    send({ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } });
    send({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } });
    send({ type: 'content_block_stop', index: 0 });
    send({ type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } });
    send({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: '[{"producer":"Caymus","varietal":"Merlot","price":98}]' } });
    send({ type: 'content_block_stop', index: 1 });
    send({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 9 } });
    send({ type: 'message_stop' });
    res.end();
  });
  await new Promise(done => fake.listen(0, '127.0.0.1', done));
  process.env.ANTHROPIC_API_KEY = 'test';
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${fake.address().port}`;
  const pass = (req, res, next) => next();
  stub('firebase.js', { db: null, bucket: null });
  stub('middleware/adminAuth.js', { adminAuth: pass, superAdminAuth: pass });
  const express = require('express');
  const server = express().use(express.json()).use(require('../routes/ai')).listen(0, '127.0.0.1');
  await new Promise(done => server.once('listening', done));
  t.after(() => { server.close(); fake.close(); });
  const res = await fetch(`http://127.0.0.1:${server.address().port}/parse-csv`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wines: [{ producer: 'Caymus' }] }),
  });
  const body = await res.json();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(body.wines[0].price, 98);
  assert.strictEqual(body.model, 'claude-sonnet-5-6');
});
