// How would an upload of this parse compare with the saved list? Every match
// is checked against the menu's own printed lines.
//   node scripts/measureMatches.js <frontend utils folder> <text.json> <report.json> <saved wines URL> [show]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readLines, score } = require('./scoreAgainstText');

(async () => {
  const [utils, textFile, report, url, show = ''] = process.argv.slice(2);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm-'));
  for (const f of ['wineIdentity', 'nameMatching', 'wineMatching']) {
    fs.writeFileSync(path.join(dir, `${f}.mjs`), fs.readFileSync(path.join(utils, `${f}.js`), 'utf8').replace(/from '(\.\/\w+)'/g, "from '$1.mjs'"));
  }
  const { matchWineLists, getChangedFields } = await import(path.join(dir, 'wineMatching.mjs'));
  fs.rmSync(dir, { recursive: true });
  const lines = readLines(JSON.parse(fs.readFileSync(textFile)));
  const wines = JSON.parse(fs.readFileSync(report)).results.find(r => r.model === 'now').wines;
  const saved = (await (await fetch(url)).json()).wines;
  const lineOf = list => new Map([...score(lines, list).matched].map(([l, w]) => [w, l]));
  const newLine = lineOf(wines);
  const oldLine = lineOf(saved);
  const r = matchWineLists(saved, wines);
  const say = w => `${w.year} ${w.producer} / ${w.varietal} [${w.region}] $${w.price || w.glassPrice}`;
  const out = { same: 0, kept: 0, wrong: [], unknown: 0, added: [], fields: {}, regionOnly: [], reasons: {}, kept_: [] };
  // pairs follow incoming order without the undecided ones
  const undecided = new Set(r.possible.map(p => p.wine));
  const order = wines.filter(w => !undecided.has(w));
  r.pairs.forEach((p, i) => {
    const w = order[i];
    if (!p.existing) { out.added.push(say(w)); return; }
    if (p.nameKept) { out.kept++; out.kept_.push(`${say(w)} => ${say(p.existing)}`); } else out.same++;
    const [a, b] = [newLine.get(w), oldLine.get(p.existing)];
    if (!a || !b) out.unknown++;
    else if (a !== b) out.wrong.push(`${p.nameKept ? 'NAME ' : ''}${say(w)} => ${say(p.existing)} | menu: ${a.row}`);
    const ch = getChangedFields(p.existing, p.wine);
    const k = ch.map(c => c.field).join('+') || 'none';
    out.fields[k] = (out.fields[k] || 0) + 1;
    if (k === 'region') out.regionOnly.push(`${ch[0].oldVal} -> ${ch[0].newVal}`);
  });
  let hasTrue = 0;
  r.possible.forEach(p => {
    if (p.options.some(o => oldLine.get(o.existing) === newLine.get(p.wine))) hasTrue++;
    const k = p.options.length > 1 ? `${p.options.length} fit` : p.options[0].doubts.join('+') || 'shared';
    out.reasons[k] = (out.reasons[k] || 0) + 1;
  });
  console.log(`saved ${saved.length}, new ${wines.length} | same name ${out.same} | name kept ${out.kept} | WRONG pairs ${out.wrong.length} | uncheckable ${out.unknown} | to decide ${r.possible.length} (true match offered ${hasTrue}) | new ${out.added.length} | removed ${r.unmatchedExisting.length}`);
  console.log('changes', JSON.stringify(out.fields));
  console.log('reasons', JSON.stringify(out.reasons));
  const lists = { wrong: out.wrong, added: out.added, removed: r.unmatchedExisting.map(say), region: out.regionOnly, kept: out.kept_, possible: r.possible.map(p => `${say(p.wine)} ?? ${p.options.map(o => `${say(o.existing)} {${o.doubts}}`).join(' || ')}`) };
  show.split(',').filter(Boolean).forEach(s => { const [k, from = 0, n = 15] = s.split(':'); console.log(`-- ${k} ${lists[k].length}`); lists[k].slice(+from, +from + +n).forEach(x => console.log(x)); });
})();
