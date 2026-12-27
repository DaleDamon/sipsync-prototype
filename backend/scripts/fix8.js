// Menu corrections of 27 Dec 2026. Dry run unless "save". Every add must be found on today's menu; every removal must not be.
const R = '/opt/render/project/src/backend/'; const { db, admin } = require(R + 'firebase'); const F = require('fs');
const { HISTORY_COLLECTION, buildEntry } = require(R + 'utils/wineHistory'); const { markChanged } = require(R + 'utils/wineCache'); const { bottleSize } = require(R + 'utils/wineIdentity');
const { layouts } = require('/tmp/lcs.js'); const { DATA, SECTIONS } = require('./fix8data.js');
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); const sq = (s) => fold(s).replace(/[^a-z0-9]/g, '');
const DULL = new Set('domaine chateau winery vineyard vineyards cellar cellars family estate estates the wine wines company del della dei des les los las von van bodegas bodega tenuta maison casa vina champagne'.split(' '));
const toks = (p) => { const a = fold(p).replace(/['’.]/g, '').split(/[^a-z0-9]+/).filter((x) => x.length > 1); const k = a.filter((x) => x.length > 2 && !DULL.has(x)); return k.length ? k : a; };
const has = (z, n) => new RegExp(`(^|[^\\d.])${String(n).replace('.', '[. ]')}(?!\\d)`).test(z.replace(/(\d),(\d{3})/g, '$1$2'));
const yr = (y) => (!y || y === 'NV' ? '' : y); const nm = (w) => `${w.producer} / ${w.varietal}`; const sh = (w) => `${nm(w)} ${w.year || '-'} ${w.price}${w.glassPrice ? ' g' + w.glassPrice : ''}`;
const FIELDS = ['acidity', 'tannins', 'bodyWeight', 'sweetnessLevel', 'flavorProfile'];
(async () => {
  const save = process.argv[2] === 'save'; const only = process.argv[3]; const S = admin.firestore.FieldValue; const batchId = db.collection(HISTORY_COLLECTION).doc().id;
  if (!F.existsSync('/tmp/cat.json')) { const q = await db.collectionGroup('wines').get(); F.writeFileSync('/tmp/cat.json', JSON.stringify(q.docs.map((d) => d.data()).filter((w) => w.producer && FIELDS.every((k) => w[k] !== undefined)))); }
  const cat = JSON.parse(F.readFileSync('/tmp/cat.json')).map((w) => ({ w, p: toks(w.producer), v: fold(w.varietal).split(/[^a-z]+/).filter((x) => x.length > 3), r: fold(w.region).split(/[^a-z]+/).filter((x) => x.length > 3) }));
  let bad = 0; const warn = (...a) => { bad++; console.log('!!', ...a); };
  for (const f of F.readdirSync('/tmp/now')) {
    const D = JSON.parse(F.readFileSync('/tmp/now/' + f)); const key = Object.keys(DATA).find((k) => D.name.includes(k)); if (!key || (only && !key.includes(only))) continue;
    const rid = f.replace('.json', ''); const docs = (await db.collection(`restaurants/${rid}/wines`).get()).docs; const cur = new Map(docs.map((d) => [d.id, { ref: d.ref, was: d.data(), now: { ...d.data() } }]));
    const L = []; D.files.forEach((x, a) => x.pages.forEach((pg, b) => layouts(pg)[0].lines.filter((t) => t.trim()).forEach((t) => L.push({ t, z: fold(t), s: sq(t), at: `${a}.${b + 1}` }))));
    const T = { fix: 0, rem: 0, add: 0, size: 0, have: 0 }; console.log(`\n== ${D.name} ${docs.length}`);
    const find = (pat, y, p) => [...cur.values()].filter((x) => !x.gone && new RegExp(fold(pat).replace(/\\\//g, '/'), 'i').test(fold(nm(x.now))) && yr(x.was.year) === yr(y) && x.was.price === Number(p));
    for (const line of DATA[key].split('\n').map((x) => x.trim()).filter(Boolean)) {
      const op = line[0]; const rest = line.slice(2);
      if (op === '-') { const [p, y, pr] = rest.split('|'); const m = find(p, y, pr); if (m.length !== 1) { warn(m.length, 'matches:', line); continue; }
        const x = m[0]; const k = toks(x.was.producer); const on = L.filter((l) => k.filter((q) => l.s.includes(q)).length >= k.length * 0.6 && has(l.z, pr) && (!y || l.z.includes(y))); if (on.length) warn('still on menu?', line, '«', on[0].t.slice(0, 90));
        x.gone = true; T.rem++; }
      else if (op === '~') { const [a, b] = rest.split(' > '); const [p, y, pr] = a.split('|'); const m = find(p, y, pr); if (m.length !== 1) { warn(m.length, 'matches:', line); continue; }
        for (const kv of b.split(';')) { const i = kv.indexOf('='); const k = kv.slice(0, i); const v = kv.slice(i + 1); if (v === '') delete m[0].now[k]; else m[0].now[k] = k === 'price' || k === 'glassPrice' ? Number(v) : v; }
        const w = m[0].now; const k = toks(w.producer); if (!L.some((l, i) => { const n = [i - 1, i, i + 1, i + 2, i + 3].map((j) => (L[j] || { z: '' }).z).join(' ~ '); return k.some((q) => l.s.includes(q)) && has(n, w.price) && (!w.glassPrice || has(n, w.glassPrice)) && (!yr(w.year) || n.includes(w.year)); })) warn('new values not seen on menu:', sh(w)); T.fix++; }
      else { const [producer, varietal, region, year, type, price, glass, word] = rest.split('|'); const w = { producer, varietal, region, year, type, price: Number(price) }; if (glass) w.glassPrice = Number(glass); const k = toks(producer); const sz = bottleSize(w);
        const at = L.findIndex((l, i) => { const n = [i - 1, i, i + 1, i + 2, i + 3].map((j) => (L[j] || { z: '' }).z).join(' ~ '); return l.s.includes(sq(word)) && (!w.price || has(n, w.price)) && (!w.glassPrice || has(n, w.glassPrice)) && (!yr(year) || n.includes(year)); }); if (at < 0) { warn('not found on menu:', line); continue; }
        const near = [...cur.values()].filter((x) => !x.gone && toks(x.now.producer).some((q) => k.includes(q))); const same = near.filter((x) => (w.price ? x.now.price === w.price : x.now.glassPrice === w.glassPrice) && yr(x.now.year) === yr(year));
        if (same.length) { T.have++; console.log('  have', sh(w), '=', same.map((x) => sh(x.now)).join(' ; ')); const x = same[0]; if (w.glassPrice && !x.now.glassPrice) { x.now.glassPrice = w.glassPrice; T.fix++; } if (sz && !bottleSize(x.now) && same.length === 1) { x.now.varietal += ' ' + sz; T.size++; } continue; }
        const v = fold(varietal).split(/[^a-z]+/).filter((x) => x.length > 3); const r = fold(region).split(/[^a-z]+/).filter((x) => x.length > 3); const tp = type === 'dessert' ? null : type; let best = null;
        for (const c of cat) { if (tp && c.w.type !== tp) continue; const vs = v.filter((q) => c.v.includes(q)).length; const s = (c.p.filter((q) => k.includes(q)).length === Math.max(1, k.length) ? 3 : 0) + vs * 2 + r.filter((q) => c.r.includes(q)).length + (yr(year) && c.w.year === year ? 0.4 : 0) - Math.abs(Math.log((c.w.price || 60) / (w.price || 60))) * 0.5; if (!best || s > best.s) best = { s, w: c.w }; }
        if (type === 'dessert') w.type = best.w.type; for (const q of FIELDS) w[q] = best.w[q]; const y2 = near.filter((x) => yr(x.now.year) === yr(year)); cur.set('new' + cur.size, { now: w, isNew: true }); T.add++;
        console.log(`  + ${sh(w)} «${L[at].t.slice(0, 60)}» like ${sh(best.w)} ${best.w.type}${y2.length ? ' ?? ' + y2.map((x) => sh(x.now)).join(' ; ') : ''}`); }
    }
    // sizes: whole sections first, then lines that print one
    const sized = []; for (const [k, at, a, b, size] of SECTIONS) if (k === key) { let on = false; for (const l of L) if (l.at === at) { const h = l.t.replace(/(\d) \./, '$1.').trim(); if (b && new RegExp(b).test(h)) on = false; if (on) sized.push([l, size, L.indexOf(l)]); if (h.includes(a) || new RegExp(a).test(h)) on = true; } }
    L.forEach((l, i) => { const m = l.t.match(/\(?\b(375|500|187) ?ml\b|\((1\.5|3|6|1) ?L\)|\b(1\.5) ?L\b|half[- ]bottle|\bmagnum\b/i); if (m && l.t.length > 14 && !sized.some((x) => x[0] === l)) sized.push([l, m[1] ? m[1] + 'ml' : m[2] || m[3] ? (m[2] || m[3]) + 'L' : /half/i.test(m[0]) ? '375ml' : '1.5L', i]); });
    for (const [l, size, i] of sized) { const n = l.z + ' ~ ' + (L[i + 1] || { z: '' }).z; const c = [...cur.values()].filter((x) => !x.gone && x.now.price > 0 && (has(l.z, x.now.price) || has((L[i + 1] || { z: '' }).z, x.now.price) || has((L[i - 1] || { z: '' }).z, x.now.price)) && toks(x.now.producer).filter((q) => l.s.includes(q)).length >= Math.max(1, toks(x.now.producer).length * 0.6)); const e = c.filter((x) => !yr(x.now.year) || n.includes(x.now.year)); const u = e.length ? e : c;
      if (u.length > 1) warn('several for', l.t.slice(0, 80), u.map((x) => sh(x.now)).join(' ; ')); if (u.length !== 1) { if (!u.length && /\d{2,}\W*$/.test(l.t)) console.log('  no wine for', size, l.t.slice(0, 90)); continue; } const x = u[0]; const s0 = bottleSize(x.now); if (s0) { if (s0 !== size) warn('size differs', sh(x.now), size, l.t.slice(0, 60)); continue; } x.now.varietal = `${x.now.varietal || ''} ${size}`.trim(); T.size++; if (!x.isNew) console.log(`  size ${sh(x.now)} «${l.t.slice(0, 70)}»`); }
    // writes
    const ops = []; const ctx = () => ({ source: 'script', batchId, by: 'claude (menu check)', at: S.serverTimestamp() }); let n = 0;
    for (const [id, x] of cur) { if (x.isNew) { const ref = db.collection(`restaurants/${rid}/wines`).doc(); ops.push((b) => { b.set(ref, { ...x.now, createdAt: new Date(), updatedAt: new Date() }); b.set(db.collection(HISTORY_COLLECTION).doc(), buildEntry({ action: 'added', restaurantId: rid, wineId: ref.id, before: null, after: x.now, context: ctx() })); }); n++; continue; }
      if (x.gone) { ops.push((b) => { b.delete(x.ref); b.set(db.collection(HISTORY_COLLECTION).doc(), buildEntry({ action: 'removed', restaurantId: rid, wineId: id, before: x.was, after: null, context: ctx() })); }); continue; }
      n++; const e = buildEntry({ action: 'changed', restaurantId: rid, wineId: id, before: x.was, after: x.now, context: ctx() }); if (!e) continue; const u = { updatedAt: new Date() }; for (const k of new Set([...Object.keys(x.was), ...Object.keys(x.now)])) if (JSON.stringify(x.was[k]) !== JSON.stringify(x.now[k])) u[k] = k in x.now ? x.now[k] : S.delete(); ops.push((b) => { b.update(x.ref, u); b.set(db.collection(HISTORY_COLLECTION).doc(), e); }); }
    console.log(`== ${D.name}: ${docs.length} -> ${n}`, JSON.stringify(T), 'writes', ops.length);
    if (save) { for (let i = 0; i < ops.length; i += 200) { const b = db.batch(); ops.slice(i, i + 200).forEach((o) => o(b)); if (i + 200 >= ops.length) b.update(db.doc(`restaurants/${rid}`), { wineCount: n }); await b.commit(); } if (ops.length) await markChanged(db, rid); console.log('SAVED', D.name); }
  }
  console.log('warnings', bad, save ? 'saved' : 'dry run'); process.exit(0);
})().catch((e) => { console.log('STOPPED', e.stack); process.exit(1); });
