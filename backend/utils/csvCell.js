// One cell of a CSV download. Excel runs a cell that starts with = + - or @ as
// a formula, and some of these cells hold what visitors typed, so those get a
// leading apostrophe, which marks them as plain text.
const csvCell = (value) => {
  const text = value == null ? '' : String(value);
  const safe = /^[\s]*[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

module.exports = { csvCell };
