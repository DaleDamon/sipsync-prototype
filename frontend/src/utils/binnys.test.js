import { binnysQueryForWine, binnysUrlForWine, binnysUrlForDisplayName } from './binnys';

const w = (x = {}) => ({ producer: 'Caymus', varietal: 'Cabernet Sauvignon', region: 'Napa Valley', year: '2021', price: 180, ...x });

test('query is producer, grapes and vintage for a varietal-only wine', () => {
  expect(binnysQueryForWine(w())).toBe('Caymus Cabernet Sauvignon 2021');
});

test('query carries the wine name and drops an NV year', () => {
  const wine = w({ producer: 'Far Niente', varietal: 'Post & Beam (Cabernet Sauvignon)', year: 'NV' });
  expect(binnysQueryForWine(wine)).toBe('Far Niente Post & Beam Cabernet Sauvignon');
});

test('url is the Binny\'s search address, encoded', () => {
  expect(binnysUrlForWine(w())).toBe('https://www.binnys.com/search/?query=Caymus%20Cabernet%20Sauvignon%202021');
  expect(binnysUrlForWine({})).toBeNull();
});

test('display-name url strips the leading year', () => {
  expect(binnysUrlForDisplayName('2021 Caymus Cabernet Sauvignon'))
    .toBe('https://www.binnys.com/search/?query=Caymus%20Cabernet%20Sauvignon');
  expect(binnysUrlForDisplayName('NV Louis Roederer Collection 246 Brut'))
    .toBe('https://www.binnys.com/search/?query=Louis%20Roederer%20Collection%20246%20Brut');
  expect(binnysUrlForDisplayName('')).toBeNull();
});
