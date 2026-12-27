
// size leads from the older checks that the strict match did not accept
const F = require('fs'); const A = new Set(JSON.parse(F.readFileSync('/tmp/sz3.json')).map((o) => o.id)); const seen = new Set(); const o = []; const c = (t) => String(t).replace(/[… .]{4,}/g, '… ').replace(/\s+/g, ' ');
JSON.parse(F.readFileSync('/tmp/sz2.json')).filter((s) => s.how !== 'head' && !A.has(s.id) && !/Village|Sepia/.test(s.N)).forEach((s) => { seen.add(s.id); o.push(`${s.N.slice(0, 9)} ${s.size}${s.how[0]} ${s.t.slice(-46)} | ${c(s.l).slice(0, 135)}`); });
for (const f of F.readdirSync('/tmp/res')) { const N = JSON.parse(F.readFileSync('/tmp/tx/' + f)).name; if (/Hugo|El Che|Tavern on|Perilla|Terrace 16|Siena Tav|Porcell|RL Rest|Gibson/.test(N)) continue; for (const s of JSON.parse(F.readFileSync('/tmp/res/' + f)).S || []) { const w = s[0]; if (A.has(w.id) || seen.has(w.id)) continue; o.push(`R ${N.slice(0, 9)} ${w.producer} / ${w.varietal} ${w.year} ${w.price}`.slice(0, 70) + ' | ' + c(s[1]).slice(0, 120)); } }
console.log(o.join('\n'));
