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

module.exports = { WINE_TYPES, wineTypeOf };
