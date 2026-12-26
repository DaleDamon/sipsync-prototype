// One-off, read only: saved wines against their original uploads, allowing for two columns and for prices printed above, beside or below the name.
const R = '/opt/render/project/src/backend';
const { files, fold } = require('/tmp/s.js'); const { bucket } = require(R + '/firebase');
const pdfjs = require('/tmp/pj/node_modules/pdfjs-dist/legacy/build/pdf.js');
const DULL = new Set('domaine chateau winery vineyard vineyards cellar cellars family estate estates the wine wines company del della dei des les and los las von van bodegas bodega tenuta cantina weingut maison casa azienda agricola fattoria podere castello champagne brut rose blanc rouge red white blend cuvee reserve reserva riserva nv california france italy spain valley sonoma napa'.split(' '));
const words = (s) => fold(s).replace(/['’`]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 2);
const money = (s) => (s.replace(/\b(19|20)\d\d\b/g, ' ').replace(/['’‘]\d\d\b/g, ' ').replace(/(\d{1,3}) ?\. ?(\d\d)\b/g, '$1.$2').replace(/\b(\d{1,3}) (99|95|50)\b/g, '$1.$2').match(/\d{1,3}(?:,\d{3})+|\d+(?:\.\d\d?)?/g) || []).map((x) => parseFloat(x.replace(/,/g, '')));
const bare = (s) => !/[a-z]{3,}/i.test(s.replace(/\b(btl|gls|usd|glass|bottle|carafe)\b/gi, ''));
async function read(path) {
  const [buf] = await bucket.file(path).download(); const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), verbosity: 0, isEvalSupported: false }).promise; const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i); const wide = page.getViewport({ scale: 1 }).width; const seen = new Set();
    const items = (await page.getTextContent()).items.filter((t) => t.str.trim()).map((t) => ({ s: t.str, x: t.transform[4], y: t.transform[5], w: t.width })).filter((t) => { const k = [t.s, Math.round(t.x), Math.round(t.y)].join(); if (seen.has(k)) return false; seen.add(k); return true; });
    const row = (list) => { const rows = []; for (const t of list) { let q = rows.find((r) => Math.abs(r.y - t.y) < 3); if (!q) rows.push(q = { y: t.y, t: [] }); q.t.push(t); } rows.forEach((r) => r.t.sort((a, b) => a.x - b.x)); return rows.sort((a, b) => b.y - a.y); };
    const all = row(items); const starts = {}; // where a second column would begin
    for (const r of all) r.t.forEach((t, k) => { const p = r.t[k - 1]; if (t.x > wide * 0.35 && t.x < wide * 0.7 && (!p || t.x - p.x - p.w > 8) && /[a-z]{3}/i.test(t.s + (r.t[k + 1] ? r.t[k + 1].s : ''))) { const b = Math.round(t.x / 4); starts[b] = (starts[b] || 0) + 1; } });
    const top = Object.entries(starts).sort((a, b) => b[1] - a[1])[0]; const cut = top && top[1] >= 6 && top[1] >= all.length * 0.12 ? top[0] * 4 - 6 : null;
    const cols = cut ? [items.filter((t) => t.x < cut), items.filter((t) => t.x >= cut)] : [items];
    cols.forEach((c) => pages.push(row(c).map((r) => r.t.map((t) => t.s).join(' ').replace(/\s+/g, ' ').replace(/(\. ?){3,}/g, ' … '))));
  }
  const n = buf.length + '/' + pages.flat().length; await doc.destroy(); return { n, pages };
}
const WAYS = {
  beside: (P, i) => money(P[i]),
  below: (P, i) => { const n = [...money(P[i])]; for (let j = i + 1; j < Math.min(i + 5, P.length); j++) { const m = money(P[j]); if (n.length && !bare(P[j])) break; n.push(...m); } return n; },
  below2: (P, i) => { const n = []; for (let j = i + 1; j < Math.min(i + 5, P.length); j++) { const m = money(P[j]); if (n.length && !bare(P[j])) break; n.push(...m); } return n; },
  above: (P, i) => { const n = []; for (let j = i - 1; j >= Math.max(0, i - 3); j--) { const m = money(P[j]); if (n.length && !bare(P[j])) break; n.push(...m); if (n.length && !bare(P[j])) break; } return n; },
};
(async () => {
  const [, , name, detail] = process.argv; const by = new Map(); let T = [0, 0, 0, 0];
  for (const f of await files(new RegExp(name, 'i'))) if (f.at >= '2026-11-27') by.set(f.r.id, [...(by.get(f.r.id) || []), f]);
  for (const fs of by.values()) {
    const nm = fs[0].name.slice(0, 24); let pages = []; const got = new Set();
    for (const f of fs) { try { const t = await read(f.p); if (!got.has(t.n)) { got.add(t.n); pages.push(...t.pages); } } catch (e) { /* unreadable */ } }
    if (pages.flat().join('').length < 400) { console.log(nm, '| no text in file'); continue; }
    const W = pages.map((P) => P.map((t) => new Set(words(t)))); const wines = (await fs[0].r.ref.collection('wines').get()).docs.map((d) => d.data()); const rows = []; const none = [];
    for (const w of wines) {
      const p = words(w.producer || w.name); const keen = p.filter((x) => !DULL.has(x)); const key = keen.length ? keen : p; const extra = [...new Set([...words(w.varietal), ...words(w.region)])].filter((x) => !key.includes(x) && !['blend', 'wine'].includes(x)); const yy = String(w.year || '').slice(0, 4); let best = [];
      pages.forEach((P, a) => P.forEach((t, i) => {
        if (!key.some((x) => W[a][i].has(x))) return; const near = new Set([...W[a][i], ...(W[a][i + 1] || [])]); const hit = key.filter((x) => near.has(x)).length / Math.max(1, key.length); if (hit < 0.6) return;
        const zone = [P[i - 1], t, P[i + 1], P[i + 2]].join(' '); const wide = new Set(words(zone)); const y = !yy ? 0.5 : zone.includes(yy) || new RegExp(`['’‘]${yy.slice(2)}\\b`).test(zone) ? 1 : 0;
        best.push({ a, i, s: hit * 3 + (extra.length ? extra.filter((x) => wide.has(x)).length / extra.length : 0) * 2 + y * 1.5 });
      }));
      if (!best.length) { none.push(w); continue; } best.sort((x, y) => y.s - x.s); rows.push({ w, at: best.filter((b) => b.s >= best[0].s - 0.3) });
    }
    const fits = (w, n) => { const h = (v) => !(v > 0) || n.some((x) => Math.abs(x - v) < 0.011); return h(w.price) && h(w.glassPrice); };
    const part = (w, n) => [w.price, w.glassPrice].some((v) => v > 0 && n.some((x) => Math.abs(x - v) < 0.011));
    const way = pages.map((P, a) => { const c = Object.keys(WAYS).map((k) => [k, rows.filter((r) => r.at.some((b) => b.a === a && fits(r.w, WAYS[k](P, b.i)))).length]); return c.sort((x, y) => y[1] - x[1])[0][0]; });
    const bad = []; let ok = 0; const split = [];
    for (const r of rows) {
      const seen = r.at.map((b) => WAYS[way[b.a]](pages[b.a], b.i)); if (seen.some((n) => fits(r.w, n)) || (r.w.price > 0 && r.w.glassPrice > 0 && fits({ price: r.w.price }, seen.flat()) && fits({ price: r.w.glassPrice }, seen.flat()))) { ok++; continue; }
      const b = r.at[0]; (seen.some((n) => part(r.w, n)) ? split : bad).push([r.w, pages[b.a].slice(Math.max(0, b.i - (way[b.a] === 'above' ? 1 : 0)), b.i + 2).join(' // ').slice(0, 105), seen[0].slice(0, 4), way[b.a]]);
    }
    if (process.argv[4]) {
      const keys = wines.map((w) => { const p = words(w.producer || w.name); const k = p.filter((x) => !DULL.has(x)); return k.length ? k : p; }); const miss = [];
      pages.forEach((P) => P.forEach((t, i) => { if (!/(19|20)\d\d|\bNV\b|['’‘]\d\d\b/i.test(t) || words(t).length < 2) return; const z = new Set(words([P[i - 1], t, P[i + 1]].join(' '))); if (!keys.some((k) => k.filter((x) => z.has(x)).length / k.length >= 0.6)) miss.push([P[i - 1] || '', t, P[i + 1] || ''].map((x) => x.slice(0, 60)).join(' // ')); }));
      console.log(nm, 'MENU LINES WITH NO SAVED WINE', miss.length); miss.slice(0, 14).forEach((m) => console.log('  M', m));
      const re = new RegExp(process.argv[4], 'i'); pages.forEach((P) => P.forEach((t, i) => { if (re.test(fold(t))) console.log('  G', P.slice(Math.max(0, i - 1), i + 5).map((x) => x.slice(0, 46)).join(' // ')); }));
    }
    T = [T[0] + wines.length, T[1] + ok, T[2] + bad.length + split.length, T[3] + none.length];
    console.log(nm, '| saved', wines.length, '| agree', ok, '| differ', bad.length, '| one price differs', split.length, '| not in file', none.length, '|', [...new Set(way)].join(','));
    if (detail) { const show = (k) => ([w, t, n]) => console.log(k, (w.producer || '').slice(0, 20), '/', (w.varietal || '').slice(0, 18), w.year, 'b' + w.price, 'g' + (w.glassPrice || 0), '=>', n.join(','), '«', t); bad.forEach(show(' D')); split.forEach(show(' H')); none.forEach((w) => console.log(' N', w.producer, '/', (w.varietal || '').slice(0, 30), w.year, 'b' + w.price, 'g' + (w.glassPrice || 0))); }
  }
  console.log('TOTAL saved/agree/differ/none', T.join(' '), 'CMP' + 'DONE'); process.exit(0);
})().catch((e) => { console.log('ERR', e.stack.slice(0, 300), 'CMP' + 'DONE'); process.exit(1); });
