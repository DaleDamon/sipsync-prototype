import { looksLikePour } from './pourPrice';

const glass = (p) => ({ producer: 'G', varietal: 'Pinot Noir', type: 'red', price: p * 4, glassPrice: p });
const boka = [17, 20, 22].map(glass);
const wine = (varietal, price, over = {}) => ({ producer: 'Lustau', varietal, type: 'white', region: 'Jerez, Spain', price, glassPrice: null, ...over });

test('a pour read as a bottle is caught', () => {
  expect(looksLikePour(wine('Palo Cortado Peninsula (Palomino)', 10), boka)).toBe(true);
  expect(looksLikePour(wine('Malmsey 20yr Madeira', '35', { type: 'dessert' }), boka)).toBe(true);
  expect(looksLikePour(wine('Fantastique Rosé', 29, { type: 'rosé' }), boka)).toBe(true);
});

test('real bottles, small bottles and wines with a glass price are left alone', () => {
  expect(looksLikePour(wine('Pinot Noir', 45), boka)).toBe(false);
  expect(looksLikePour(wine('Prosecco Split 187mL', 12), boka)).toBe(false);
  expect(looksLikePour(wine('Sancerre 375ml', 30), boka)).toBe(false);
  expect(looksLikePour(wine('Manzanilla', 10, { glassPrice: 10 }), boka)).toBe(false);
  expect(looksLikePour(wine('Sauvignon Blanc', 0), boka)).toBe(false);
  // A place with $8 glasses can sell a $24 bottle.
  expect(looksLikePour(wine('Bianco', 24), [8, 10, 10].map(glass))).toBe(false);
});
