// One-off, read only: each saved wine against the text of the file it was read from.
// node srcCompare.js "name regex" [detail]
const { files, lines, fold, db } = require('/tmp/s.js');
const DULL = new Set('domaine chateau winery vineyard vineyards cellar cellars family estate estates the wine wines company del della dei des les and los las von van bodegas bodega tenuta cantina weingut maison casa azienda agricola fattoria podere castello champagne brut rose blanc rouge red white blend cuvee reserve reserva riserva nv california france italy spain valley'.split(' '));
const words = (s) => fold(s).replace(/['’`]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 2);
const nums = (s) => (s.match(/\d{1,3}(?:,\d{3})+(?:\.\d\d)?|\d+(?:\.\d\d?)?/g) || []).map((x) => parseFloat(x.replace(/,/g, '')));
const numbersOnly = (s) => !/[a-z]{2,}/i.test(s.replace(/\b(ml|oz|btl|gls|usd)\b/gi, ''));
(async () => {
  const [, , name, detail] = process.argv; const byR = new Map();
  for (const f of await files(new RegExp(name, 'i'))) if (f.at >= '2026-11-27') { if (!byR.has(f.r.id)) byR.set(f.r.id, []); byR.get(f.r.id).push(f); }
  for (const fs of byR.values()) {
    const L = []; let bad = 0; const seen = new Set();
    for (const f of fs) { try { const t = await lines(f.p); const k = t.bytes + '/' + t.lines.length; if (!seen.has(k)) { seen.add(k); L.push(...t.lines.map((l) => l.text), ''); } } catch (e) { bad++; } }
    const nm = fs[0].name.slice(0, 22);
    if (L.join('').length < 400) { console.log(nm, '| no readable text, files', fs.length); continue; }
    const W = L.map((t) => new Set(words(t)));
    const wines = (await fs[0].r.ref.collection('wines').get()).docs.map((d) => d.data()); const noName = []; const wrong = []; let ok = 0;
    for (const w of wines) {
      const p = words(w.producer || w.name); const keen = p.filter((x) => !DULL.has(x)); const key = keen.length ? keen : p;
      const extra = [...words(w.varietal).filter((x) => !DULL.has(x)), ...words(w.region), String(w.year || '').slice(0, 4)].filter(Boolean);
      let best = [];
      L.forEach((t, i) => {
        const near = new Set([...W[i], ...(W[i + 1] || [])]);
        const hit = key.filter((x) => near.has(x)).length / key.length; if (hit < 0.6 || !key.some((x) => W[i].has(x))) return;
        const wide = new Set([...(W[i - 1] || []), ...near]);
        best.push({ i, s: hit * 3 + extra.filter((x) => wide.has(x) || (/^\d{4}$/.test(x) && L[i].includes(x))).length / Math.max(1, extra.length) * 2 + (w.year && new RegExp(w.year).test(L[i]) ? 1 : 0) });
      });
      if (!best.length) { noName.push(w); continue; }
      best.sort((a, b) => b.s - a.s); const top = best[0].s; best = best.filter((b) => b.s >= top - 0.35);
      const got = best.map(({ i }) => { // the wine's own line, then what follows up to the next wine
        const n = [...nums(L[i])]; for (let j = i + 1; j < Math.min(i + 6, L.length); j++) { if (numbersOnly(L[j])) n.push(...nums(L[j])); else if (j === i + 1 && !n.some((x) => x < 1900 || x > 2030)) n.push(...nums(L[j])); else break; }
        if (!n.some((x) => x < 1900 || x > 2030) && i) n.push(...nums(L[i - 1])); return n; });
      const has = (v) => !(v > 0) || got.some((n) => n.some((x) => Math.abs(x - v) < 0.011));
      if (has(w.price) && has(w.glassPrice)) ok++; else wrong.push([w, L[best[0].i].slice(0, 80), got[0].filter((x) => x < 1900 || x > 2030).slice(0, 5)]);
    }
    console.log(nm, '| saved', wines.length, '| agree', ok, '| price differs', wrong.length, '| not found', noName.length, bad ? 'unread ' + bad : '');
    if (detail) { wrong.forEach(([w, t, n]) => console.log(' P', (w.producer || '').slice(0, 22), '/', (w.varietal || '').slice(0, 24), w.year, 'b' + w.price, 'g' + (w.glassPrice || 0), '=>', t, n.join(','))); noName.forEach((w) => console.log(' N', w.producer, '/', (w.varietal || '').slice(0, 30), w.year, 'b' + w.price, 'g' + (w.glassPrice || 0))); }
  }
  console.log('CMP' + 'DONE'); process.exit(0);
})().catch((e) => { console.log('ERR', e.stack.slice(0, 300), 'CMP' + 'DONE'); process.exit(1); });
