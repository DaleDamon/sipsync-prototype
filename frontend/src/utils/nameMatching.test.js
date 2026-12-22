import { matchWineLists, winesNotInList, getChangedFields } from './wineMatching';
import { nameMatchDoubts } from './nameMatching';

const w = (producer, varietal, region, price = 72, extra = {}) => ({ year: '2021', producer, varietal, region, price, type: 'red', ...extra });
const CAB = 'Cabernet Sauvignon';
const run = (saved, incoming) => {
  const r = matchWineLists(saved.map((x, i) => ({ ...x, wineId: `s${i}` })), incoming);
  return {
    pairs: r.pairs.map(p => [p.existing && p.existing.wineId, p.wine.varietal, !!p.nameKept]),
    possible: r.possible.map(p => p.options.map(o => [o.existing.wineId, ...o.doubts])),
    gone: r.unmatchedExisting.map(e => e.wineId),
  };
};

test('a clear match keeps the saved name and region', () => {
  expect(run([w('Favia', `Cerro Sur (${CAB})`, 'Napa Valley')], [w('Favia Cerro Sur', CAB, 'Napa')]))
    .toEqual({ pairs: [['s0', `Cerro Sur (${CAB})`, true]], possible: [], gone: [] });
});
test('clearly different regions, prices, vintages or producers never match', () => {
  const s = w('Favia', `Estate (${CAB})`, 'Oakville');
  [w('Favia', CAB, 'Coombsville'), w('Favia', CAB, 'Oakville', 80), w('Favia', CAB, 'Oakville', 72, { year: '2020' }), w('Realm', CAB, 'Oakville')]
    .forEach(x => expect(run([s], [x])).toEqual({ pairs: [[null, CAB, false]], possible: [], gone: ['s0'] }));
});
test('doubts go to a person', () => {
  const doubt = (a, b) => run([a], [b]).possible;
  expect(doubt(w('Favia', `Estate (${CAB})`, 'Oakville, Napa Valley'), w('Favia', CAB, 'Napa Valley'))).toEqual([[['s0', 'region less specific']]]);
  expect(doubt(w('Favia', `Estate (${CAB})`, ''), w('Favia', CAB, 'Napa Valley'))).toEqual([[['s0', 'region missing']]]);
  expect(doubt(w('Kistler', 'Laguna Ridge (Pinot Noir)', 'Sonoma'), w('Kistler', 'Laguna Ridge (Chardonnay)', 'Sonoma'))).toEqual([[['s0', 'different grape']]]);
  expect(doubt(w('Favia', `Estate (${CAB})`, 'Napa'), w('Favia', `Reserve (${CAB})`, 'Napa'))).toEqual([[['s0', 'different name']]]);
});
test('two saved wines that both fit are not guessed between', () => {
  const r = run([w('Favia', `Estate (${CAB})`, 'Napa'), w('Favia', `Reserve (${CAB})`, 'Napa')], [w('Favia', CAB, 'Napa')]);
  expect(r).toEqual({ pairs: [], possible: [[['s0'], ['s1']]], gone: [] });
});
test('a reworded wine is not mistaken for a price change of its neighbour', () => {
  const r = run([w('Peay', 'Pinot Noir', 'Sonoma Coast', 90), w('Peay', 'Ama (Pinot Noir)', 'Sonoma Coast', 219)], [w('Peay', 'Pinot Noir', 'Sonoma Coast', 219)]);
  expect(r).toEqual({ pairs: [['s1', 'Ama (Pinot Noir)', true]], possible: [], gone: ['s0'] });
});
test('adding to a list skips clear matches and still offers doubtful ones', () => {
  const saved = [w('Favia', `Estate (${CAB})`, 'Napa')];
  expect(winesNotInList(saved, [w('Favia', CAB, 'Napa Valley')])).toEqual([]);
  expect(winesNotInList(saved, [w('Favia', `Reserve (${CAB})`, 'Napa')]).length).toBe(1);
});
test('wording quirks are not doubts', () => {
  const sure = (a, b) => expect(run([a], [b]).pairs[0][2]).toBe(true);
  sure(w('Colgin Cellars', `${CAB} (Cariad)`, 'Napa'), w('Colgin Cellars', 'Cariad (Red Blend)', 'Napa'));
  sure(w('Tablas Creek', 'Esprit de Tablas (Rhône Blend)', 'Paso Robles'), w('Tablas Creek', 'Esprit de Tablas (Syrah/Counoise)', 'Paso Robles'));
  sure(w('Patz & Hall', 'Chardonnay', 'Los Carneros, California'), w('Patz & Hall', 'Hyde Vyd (Chardonnay)', 'Carneros, California'));
  sure(w('Roederer Estate', 'Brut (375ml)', 'Anderson Valley'), w('Roederer Estate', 'Brut (Chardonnay/Pinot Noir) Half Bottle', 'Anderson Valley'));
  sure(w('Tyler', 'Blanc de Noirs Mae Estate (Pinot Noir)', 'Sta. Rita Hills'), w('Tyler', 'BdN: Mae Estate (Pinot Noir)', 'Santa Rita Hills'));
});
test('blank and NV vintages are not shown as a change', () => {
  const r = matchWineLists([w('Roederer Estate', 'Brut', 'Anderson Valley', 60, { year: '' })], [w('Roederer Estate', 'Brut (Chardonnay)', 'Anderson Valley', 60, { year: 'NV' })]);
  expect(r.pairs[0].wine.year).toBe('');
});
test('a re-upload adds a missing bottle size to the saved wine', () => {
  const r = matchWineLists([w('Caymus', CAB, 'Napa Valley', 550)], [w('Caymus', `${CAB} 1.5L`, 'Napa Valley', 550)]);
  expect(r.pairs[0].wine.varietal).toBe(`${CAB} 1.5L`);
  expect(getChangedFields(r.pairs[0].existing, r.pairs[0].wine)).toEqual([{ field: 'size', oldVal: '', newVal: '1.5L' }]);
});
test('the same size written two ways is not a different name', () => {
  const base = { producer: 'Caymus', year: '2023', price: 270, region: 'Napa Valley, California' };
  expect(nameMatchDoubts({ ...base, varietal: 'Cabernet Sauvignon (1 Liter)' }, { ...base, varietal: 'Cabernet Sauvignon 1L' })).toEqual([]);
});

test('two different bottle sizes are never the same wine', () => {
  expect(run([w('Caymus', `${CAB} 1L`, 'Napa')], [w('Caymus', `${CAB} 1.5L`, 'Napa')])).toEqual({ pairs: [[null, `${CAB} 1.5L`, false]], possible: [], gone: ['s0'] });
});
