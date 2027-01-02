// Wines the menu itself calls alcohol-free, whichever way it puts it. "Zero"
// alone is not enough: Brut Zero and Zero Dosage are ordinary sparkling wines.
// Mirrored in backend/utils/alcoholFree.js.
const WORDS = /\balcohol[-\s]*(free|removed)\b|\b(non|zero|no|without|liberated from)[-\s]*alcohol(ic)?\b|\bde-?alcoholi[sz]ed\b|\bzero point five\b/i;

export const isAlcoholFree = (wine) => WORDS.test(
  [wine.producer, wine.varietal, wine.name, wine.displayName].filter(Boolean).join(' ')
);
