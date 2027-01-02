// The wine types SipSync stores. Orange is white grapes left on their skins,
// kept apart from white and rosé.
const WINE_TYPES = ['red', 'white', 'rosé', 'orange', 'sparkling', 'dessert'];
const OTHER_NAMES = { rose: 'rosé', 'orange wine': 'orange', amber: 'orange', 'skin contact': 'orange', 'skin-contact': 'orange', ramato: 'orange' };

// The stored spelling of a type, or '' when it isn't one.
function wineTypeOf(value) {
  const text = String(value || '').trim().toLowerCase();
  const type = OTHER_NAMES[text] || text;
  return WINE_TYPES.includes(type) ? type : '';
}

// Sherry goes with the dessert wines, dry ones included, so one filter finds
// them all. Menus and the AI often call the dry ones white.
const SHERRY = /\b(sherry|manzanilla|amontillado|oloroso|palo cortado)\b/i;
function menuWineType(wine) {
  const type = wineTypeOf(wine.type);
  return type === 'white' && SHERRY.test(`${wine.producer || ''} ${wine.varietal || ''}`) ? 'dessert' : type;
}

module.exports = { WINE_TYPES, wineTypeOf, menuWineType };
