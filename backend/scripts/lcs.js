// Offline check of saved wines against menu text in /tmp/tx. node lcs.js "name" [detail]
const fsx = require('fs'); let bottleSize; try { ({ bottleSize } = require('/opt/render/project/src/backend/utils/wineIdentity')); } catch (e) { ({ bottleSize } = require('../utils/wineIdentity')); }
const DIR = process.env.TX || '/tmp/tx'; const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ø/g, 'o').replace(/ß/g, 'ss').replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl');
const DULL = new Set('domaine chateau winery vineyard vineyards cellar cellars family estate estates the wine wines company del della dei des les and los las von van bodegas bodega tenuta cantina weingut maison casa azienda agricola fattoria podere castello champagne brut rose blanc rouge red white blend cuvee reserve reserva riserva nv california france italy spain valley sonoma napa'.split(' '));
const words = (s) => fold(s).replace(/['’`‘]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 2);
const strip = (s) => s.replace(/\b(19|20)\d\d\s*[-\/]\s*(19|20)?\d\d\b/g, ' ').replace(/\b(19|20)\d\d\b/g, ' ').replace(/['’‘`]\d\d\b/g, ' ').replace(/\b\d+(\.\d+)?\s?(ml|cl|l|lt|liters?|litres?|oz|yr|year|years|%)\b/gi, ' ').replace(/(\d{1,3}) ?\. ?(\d\d)\b/g, '$1.$2').replace(/\b(\d{1,3}) (99|95|50)\b/g, '$1.$2');
const money = (s) => (strip(s).match(/\d{1,3}(?:,\d{3})+(?:\.\d\d)?|\d+(?:\.\d\d?)?/g) || []).map((x) => parseFloat(x.replace(/,/g, '')));
const rowsOf = (list) => { const rows = []; for (const t of [...list].sort((a, b) => b[2] - a[2])) { const q = rows[rows.length - 1]; if (q && Math.abs(q.y - t[2]) < 4) q.t.push(t); else rows.push({ y: t[2], t: [t] }); } return rows.map((r) => { r.t.sort((a, b) => a[1] - b[1]); let s = ''; let e = null; for (const t of r.t) { s += (e === null || t[1] - e > 1.2 ? ' ' : '') + t[0]; e = t[1] + t[3]; } return s.replace(/\s+/g, ' ').replace(/(\. ?){3,}/g, ' … ').trim(); }); };
const rowsLoose = (list) => { const rows = []; for (const t of [...list].sort((a, b) => b[2] - a[2])) { const q = rows[rows.length - 1]; if (q && Math.abs(q.y - t[2]) < 4) q.t.push(t); else rows.push({ y: t[2], t: [t] }); } return rows.map((r) => r.t.sort((a, b) => a[1] - b[1]).map((t) => t[0]).join(' ').replace(/\s+/g, ' ').replace(/(\. ?){3,}/g, ' … ').trim()); };
function layouts(pg) {
  const L = []; const add = (cuts) => { const c = [0, ...cuts, 1e9]; const cols = []; for (let i = 0; i + 1 < c.length; i++) { const part = pg.t.filter((t) => t[1] >= c[i] && t[1] < c[i + 1]); if (part.length) cols.push(part); } for (const f of [rowsLoose, rowsOf]) L.push({ cuts, lines: cols.flatMap((x) => [...f(x), '']) }); };
  add([]); const st = {}; pg.t.forEach((t) => { if (/[a-z]{3}/i.test(t[0]) && t[1] > pg.w * 0.2 && t[1] < pg.w * 0.85) { const b = Math.round(t[1] / 6); st[b] = (st[b] || 0) + 1; } });
  const tops = Object.entries(st).filter((e) => e[1] >= 5).sort((a, b) => b[1] - a[1]).slice(0, 4).map((e) => e[0] * 6 - 7); tops.forEach((x) => add([x])); add([pg.w / 2]);
  for (let i = 0; i < tops.length; i++) for (let j = i + 1; j < tops.length; j++) if (Math.abs(tops[i] - tops[j]) > pg.w * 0.15) add([tops[i], tops[j]].sort((a, b) => a - b)); return L;
}
function align(ent, tok) { // monotone matching, nearer is better
  const n = ent.length; const m = tok.length; if (!n || !m) return new Set(); const S = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) { let b = Math.max(S[i + 1][j], S[i][j + 1]); const d = Math.abs(ent[i].l - tok[j].l); if (d <= 5 && Math.abs(ent[i].v - tok[j].v) < 0.011) b = Math.max(b, S[i + 1][j + 1] + 1 - d * 0.03); S[i][j] = b; }
  const hit = new Set(); let i = 0; let j = 0; while (i < n && j < m) { const d = Math.abs(ent[i].l - tok[j].l); if (d <= 5 && Math.abs(ent[i].v - tok[j].v) < 0.011 && Math.abs(S[i][j] - (S[i + 1][j + 1] + 1 - d * 0.03)) < 1e-9) { hit.add(i); tok[j].used = 1; ent[i].at = tok[j].l; i++; j++; } else if (S[i][j] === S[i + 1][j]) i++; else j++; } return hit;
}
const yearIn = (z, y) => z.includes(y) || new RegExp(`(^|[^\\d.$])['’‘\`]?${y.slice(2)}([^\\d.]|$)`).test(z.replace(/\d{3,}/g, ' '));
function check(D) {
  const W = D.wines.map((w) => { const p = words(w.producer); const k = p.filter((x) => !DULL.has(x)); const key = [...new Set(k.length ? k : p)]; return { w, key, extra: [...new Set([...words(w.varietal), ...words(w.region)])].filter((x) => !key.includes(x) && !['blend', 'wine'].includes(x)), b: w.price > 0 ? 0 : 1, g: w.glassPrice > 0 ? 0 : 1, y: 0, top: -9, any: 0, where: '' }; });
  const miss = []; let chars = 0; const cand = [];
  for (const F of D.files) for (const pg of F.pages) { chars += pg.t.reduce((s, t) => s + t[0].length, 0); let best = null;
    for (const L of layouts(pg)) { const P = L.lines; const ws = P.map((t) => new Set(words(t))); const fl = P.map(fold); const sq = fl.map((t) => t.replace(/[^a-z]/g, '')); const anchors = [];
      W.forEach((x, wi) => { const c = []; for (let i = 0; i < P.length; i++) { const has = (q) => ws[i].has(q) || (q.length > 5 && sq[i].includes(q)); const h0 = x.key.filter(has).length; if (!h0) continue; const h = x.key.filter((q) => has(q) || (ws[i + 1] && ws[i + 1].has(q))).length / x.key.length; if (h < 0.55) continue; const z = [P[i - 1], P[i], P[i + 1], P[i + 2]].join(' '); const zw = new Set(words(z)); const own = new Set([...ws[i], ...(ws[i + 1] || [])]);
          const e = x.extra.length ? (x.extra.filter((q) => own.has(q)).length * 0.7 + x.extra.filter((q) => zw.has(q)).length * 0.3) / x.extra.length : 0.5; const y = !/^\d{4}$/.test(x.w.year) ? 0.5 : yearIn(P[i], x.w.year) ? 1 : yearIn([P[i], P[i + 1], P[i + 2]].join(' '), x.w.year) ? 0.9 : 0; c.push({ wi, l: i, s: h * 3 + e * 2 + y * 1.5, y, z: '^' + (P[i - 1] || '').slice(-28) + ' » ' + P.slice(i, i + 3).join(' // '), o: P[i] + (money(P[i]).length ? '' : ' ' + (P[i + 1] || '')) }); }
        if (c.length) { const t = Math.max(...c.map((q) => q.s)); c.filter((q) => q.s >= t - 0.25).forEach((q) => anchors.push(q)); } });
      anchors.sort((a, b) => a.l - b.l || P[a.l].length - P[b.l].length); const tk = () => { const o = []; P.forEach((t, l) => money(t).forEach((v) => o.push({ l, v }))); return o; };
      const eb = anchors.filter((a) => W[a.wi].w.price > 0).map((a) => ({ ...a, v: W[a.wi].w.price })); const eg = anchors.filter((a) => W[a.wi].w.glassPrice > 0).map((a) => ({ ...a, v: W[a.wi].w.glassPrice })); const tb = tk(); const tg = tk(); const hb = align(eb, tb); const hg = align(eg, tg); const score = hb.size + hg.size - L.cuts.length * 0.5; if (!best || score > best.score) best = { score, P, anchors, eb, eg, hb, hg, tb, tg }; }
    if (!best) continue; const bs = [...best.hb].map((i) => best.eb[i]); const gs = [...best.hg].map((i) => best.eg[i]);
    best.anchors.forEach((a) => { const x = W[a.wi]; x.any = 1; if (a.s > x.top) { x.top = a.s; x.where = a.z; x.wo = a.o; x.near = money(a.z).slice(0, 6); } }); cand.push({ bs, gs });
    const cover = new Set(best.anchors.flatMap((a) => [a.l, a.l + 1])); best.tb.forEach((t, k) => { if (!t.used && !best.tg[k].used && t.v >= 25 && !cover.has(t.l) && !cover.has(t.l - 1) && !cover.has(t.l + 1) && words(best.P[t.l]).length >= 2) miss.push(best.P[t.l]); });
  }
  for (const { bs, gs } of cand) { bs.forEach((a) => { const x = W[a.wi]; if (a.s >= x.top - 1.6) { x.b = 1; if (a.y) x.y = 1; x.bz = x.bz || a.z; x.bo = x.bo || a.o; } }); gs.forEach((a) => { const x = W[a.wi]; if (a.s >= x.top - 1.6) { x.g = 1; if (a.y) x.y = 1; x.gz = a.z; } }); }
  const out = { chars, N: [], B: [], G: [], V: [], S: [], M: [...new Set(miss)] };
  for (const x of W) { const q = [x.w, x.where, x.near || []]; if (!x.any) { out.N.push(q); continue; } if (!x.b) out.B.push(q); if (!x.g) out.G.push(q); if (x.b && x.g && !x.y && /^\d{4}$/.test(x.w.year)) out.V.push([x.w, x.bz || x.gz || x.where, []]);
    const own = x.bo || x.wo; if (!bottleSize(x.w) && /magnum|\b1\.5 ?l\b|\b3 ?l\b|half.?bottle|\b375|\b500 ?ml|jeroboam|\b1 ?l(iter)?\b/i.test(own)) out.S.push([x.w, x.bz || x.where, []]); }
  return out;
}
module.exports = { check, layouts };
if (require.main === module) {
  const [, , name, detail] = process.argv; const T = {}; const only = detail && detail.length > 1 ? detail : '';
  for (const f of fsx.readdirSync(DIR)) { const D = JSON.parse(fsx.readFileSync(DIR + '/' + f)); if (!new RegExp(name, 'i').test(D.name)) continue; const o = check(D);
    console.log(`${D.name.slice(0, 26)} s${D.wines.length} f${D.files.length}:${[...new Set(D.files.map((x) => String(x.at).slice(5, 10)))].join(',')} c${o.chars} ` + ['N', 'B', 'G', 'V', 'S', 'M'].map((k) => k + o[k].length).join(' ')); ['N', 'B', 'G', 'V', 'S', 'M'].forEach((k) => { T[k] = (T[k] || 0) + o[k].length; });
    if (detail) for (const k of ['N', 'B', 'G', 'V', 'S']) if (!only || only.includes(k)) o[k].forEach(([w, z, n]) => console.log(` ${k} ${w.producer.slice(0, 20)}/${w.varietal.slice(0, 22)} ${w.year} b${w.price} g${w.glassPrice} « ${z.slice(0, 150)}`)); if (detail && (!only || only.includes('M'))) o.M.slice(0, 25).forEach((m) => console.log(' M ' + m.slice(0, 150))); }
  console.log('ALL', JSON.stringify(T), 'LCSDONE');
}
