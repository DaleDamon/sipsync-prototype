// One-off. `node x.js` lists; `node x.js save` writes prices; `node x.js redirect` points the old site at sipsync.tech.
const R = process.env.BK || '/opt/render/project/src/backend';
const { db, admin } = require(R + '/firebase');
const { buildEntry, HISTORY_COLLECTION } = require(R + '/utils/wineHistory');
const mode = process.argv[2];

async function prices() {
  const rs = await db.collection('restaurants').get();
  const todo = [];
  for (const r of rs.docs) {
    const name = r.data().name || '';
    const op = /ocean prime/i.test(name);
    const wines = await r.ref.collection('wines').get();
    for (const d of wines.docs) {
      const w = d.data(); const ch = {};
      if (typeof w.glassPrice === 'string') { const g = parseFloat(w.glassPrice); ch.glassPrice = g > 0 ? g : null; }
      const g = parseFloat(w.glassPrice); const p = Number(w.price);
      if (op && g > 0 && p > 0 && p < g * 2) ch.price = 0;
      if (Object.keys(ch).length) todo.push({ r, d, w, ch, name });
    }
  }
  const s = (x) => String(x || '').slice(0, 26);
  const by = {};
  for (const t of todo) {
    if ('price' in t.ch) console.log('OP', s(t.w.producer), '|', s(t.w.varietal), t.w.year, '| g', t.w.glassPrice, '| b', t.w.price, '-> none');
    if ('glassPrice' in t.ch) (by[t.name] = by[t.name] || []).push(t.w.glassPrice + '>' + t.ch.glassPrice);
  }
  for (const n in by) console.log(s(n), by[n].length + ':', by[n].join(' '));
  console.log('TOTAL', todo.length, 'price', todo.filter((t) => 'price' in t.ch).length, 'glass', todo.filter((t) => 'glassPrice' in t.ch).length);
  if (mode !== 'save') return;
  const h = db.collection(HISTORY_COLLECTION); const batch = db.batch();
  const context = { source: 'price-fix-2026-12-25', batchId: h.doc().id, by: 'script', at: admin.firestore.FieldValue.serverTimestamp() };
  for (const t of todo) {
    batch.update(t.d.ref, { ...t.ch, updatedAt: new Date() }, { lastUpdateTime: t.d.updateTime });
    const e = buildEntry({ action: 'changed', restaurantId: t.r.id, wineId: t.d.id, before: t.w, after: { ...t.w, ...t.ch }, context });
    if (e) batch.set(h.doc(), e);
  }
  await batch.commit(); console.log('SAVED', todo.length, context.batchId);
}

async function redirect() {
  const axios = require(R + '/node_modules/axios');
  const S = 'sipsync-b400e'; const B = 'https://firebasehosting.googleapis.com/v1beta1/';
  const { access_token } = await admin.app().options.credential.getAccessToken();
  const headers = { Authorization: 'Bearer ' + access_token };
  const old = await axios.get(B + `sites/${S}/releases?pageSize=1`, { headers });
  console.log('PREVIOUS', old.data.releases && old.data.releases[0].version.name);
  const v = await axios.post(B + `sites/${S}/versions`, { config: { redirects: [{ glob: '**', statusCode: 301, location: 'https://sipsync.tech' }] } }, { headers });
  await axios.patch(B + v.data.name + '?update_mask=status', { status: 'FINALIZED' }, { headers });
  await axios.post(B + `sites/${S}/releases?versionName=${v.data.name}`, {}, { headers });
  console.log('RELEASED', v.data.name);
}
(mode === 'redirect' ? redirect() : prices()).then(() => process.exit(0), (e) => { console.log('FAILED', JSON.stringify(e.response ? e.response.data : e.message).slice(0, 500)); process.exit(1); });
