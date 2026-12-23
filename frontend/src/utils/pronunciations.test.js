import { pronunciationsFor, plainName, WINERIES, GRAPES_AND_PLACES } from './pronunciations';

const terms = (wine) => pronunciationsFor(wine).map((p) => p.term);

test('gives the winery, the grape and the place, in that order', () => {
  expect(pronunciationsFor({ producer: 'Gaja', varietal: 'Nebbiolo', region: 'Barbaresco, Piedmont, Italy' })).toEqual([
    { term: 'Gaja', say: 'GAH-yah' },
    { term: 'Nebbiolo', say: 'neb-bee-OH-loh' },
    { term: 'Barbaresco', say: 'bar-bah-RESS-koh' },
  ]);
});

test('missing accents, hyphens and St. do not hide a name', () => {
  expect(terms({ varietal: 'Gruner Veltliner' })).toEqual(['Grüner Veltliner']);
  expect(terms({ region: 'Cote Rotie, France' })).toEqual(['Côte-Rôtie']);
  expect(terms({ region: 'St. Emilion' })).toEqual(['Saint-Émilion']);
  expect(terms({ region: 'St.Julien, Bordeaux' })).toEqual(['Saint-Julien']);
  expect(terms({ producer: 'Billecart Salmon' })).toEqual(['Billecart-Salmon']);
});

test('matches whole words only, longest name first', () => {
  expect(terms({ varietal: 'Pinot Noir' })).toEqual(['Pinot Noir']);
  expect(terms({ region: 'Puligny-Montrachet' })).toEqual(['Puligny-Montrachet']);
  expect(terms({ producer: 'Krugerrand Cellars' })).toEqual([]);
  expect(terms({ producer: 'Palmer & Co' })).toEqual([]);
});

test('a name with no entry is left out, not guessed', () => {
  expect(pronunciationsFor({ producer: 'Domaine Inconnu', varietal: 'Red Blend', region: 'California' })).toEqual([]);
  expect(pronunciationsFor({})).toEqual([]);
  expect(pronunciationsFor(null)).toEqual([]);
});

test('names each thing once and shows three at most', () => {
  expect(terms({ varietal: 'Barolo (Nebbiolo)', region: 'Barolo, Italy' })).toEqual(['Barolo', 'Nebbiolo']);
  expect(terms({ producer: 'Vietti', varietal: 'Syrah/Grenache/Mourvèdre', region: 'Langhe' })).toHaveLength(3);
});

test('every winery has a published source, and no list has a name twice', () => {
  WINERIES.forEach(([, , source]) => expect(source).toMatch(/^[DWSGCNT]( [DWSGCNT])*$/));
  GRAPES_AND_PLACES.forEach(([, , source]) => expect(source).toMatch(/^(-|[DWSGCNT]( [DWSGCNT])*)$/));
  [WINERIES, GRAPES_AND_PLACES].forEach((list) => {
    const keys = list.map(([term]) => plainName(term));
    expect(new Set(keys).size).toBe(keys.length);
  });
});
