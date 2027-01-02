// A name someone gives themselves or a taste profile: one line of plain text,
// up to 40 characters. Anything that isn't text comes back empty.
const cleanName = (value) => (typeof value === 'string'
  ? [...value.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').trim()].slice(0, 40).join('').trim() : '');

module.exports = { cleanName };
