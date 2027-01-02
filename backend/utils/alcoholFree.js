// Wines the menu itself calls alcohol-free, whichever way it puts it. "Zero"
// alone is not enough: Brut Zero and Zero Dosage are ordinary sparkling wines.
// Mirrored in frontend/src/utils/alcoholFree.js.
const WORDS = /\balcohol[-\s]*(free|removed)\b|\b(non|zero|no|without|liberated from)[-\s]*alcohol(ic)?\b|\bde-?alcoholi[sz]ed\b|\bzero point five\b/i;

const isAlcoholFree = (wine) => WORDS.test([wine.producer, wine.varietal, wine.name].filter(Boolean).join(' '));

module.exports = { isAlcoholFree };
