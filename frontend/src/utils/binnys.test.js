import { binnysQueryForWine, binnysUrlForWine, binnysUrlForDisplayName } from './binnys';

const w = (x = {}) => ({ producer: 'Caymus', varietal: 'Cabernet Sauvignon', region: 'Napa Valley', year: '2021', price: 180, ...x });

test('query is producer and grapes for a varietal-only wine, never the vintage', () => {
  expect(binnysQueryForWine(w())).toBe('Caymus Cabernet Sauvignon');
});

test('query is producer and the wine name when it has one', () => {
  const wine = w({ producer: 'Tablas Creek', varietal: 'Patelin (Syrah/Grenache/Mourvèdre/Counoise)', year: '2023' });
  expect(binnysQueryForWine(wine)).toBe('Tablas Creek Patelin');
});

test('url is the Binny\'s search address, encoded', () => {
  expect(binnysUrlForWine(w())).toBe('https://www.binnys.com/search/?query=Caymus%20Cabernet%20Sauvignon');
  expect(binnysUrlForWine({})).toBeNull();
});

test('display-name url strips the leading year and any grape list in parentheses', () => {
  expect(binnysUrlForDisplayName('2021 Caymus Cabernet Sauvignon'))
    .toBe('https://www.binnys.com/search/?query=Caymus%20Cabernet%20Sauvignon');
  expect(binnysUrlForDisplayName('2023 Tablas Creek Patelin (Syrah/Grenache/Mourvèdre/Counoise)'))
    .toBe('https://www.binnys.com/search/?query=Tablas%20Creek%20Patelin');
  expect(binnysUrlForDisplayName('NV Louis Roederer Collection 246 Brut'))
    .toBe('https://www.binnys.com/search/?query=Louis%20Roederer%20Collection%20246%20Brut');
  expect(binnysUrlForDisplayName('')).toBeNull();
});
