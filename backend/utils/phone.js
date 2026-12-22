// Phone numbers, in one format.
//
// Sign-in is US/Canada-style numbers only: ten digits, stored without
// punctuation or the leading 1, so one phone is one account however it
// is typed. Accounts made before this kept whatever the person typed as
// their ID, so sign-in also looks for the other common ways to write it.

function normalizePhone(input) {
  if (typeof input !== 'string' && typeof input !== 'number') return null;
  const text = String(input).trim();
  // Digits and ordinary phone punctuation only
  if (!/^\+?[\d\s().\-\u2010-\u2015]+$/.test(text)) return null;
  let digits = text.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
  else if (text.startsWith('+')) return null; // another country
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits) ? digits : null;
}

const toE164 = (ten) => `+1${ten}`;

// Every account ID this phone may have been stored under, best first.
function accountIdsFor(ten) {
  const a = ten.slice(0, 3);
  const b = ten.slice(3, 6);
  const c = ten.slice(6);
  const local = [ten, `${a}-${b}-${c}`, `(${a}) ${b}-${c}`, `(${a})${b}-${c}`, `(${a}) ${b} ${c}`,
    `${a}.${b}.${c}`, `${a} ${b} ${c}`, `${a} ${b}-${c}`];
  return [...local, ...local.flatMap(n => [`1${n}`, `+1${n}`, `1 ${n}`, `+1 ${n}`, `1-${n}`, `+1-${n}`])];
}

module.exports = { normalizePhone, toE164, accountIdsFor };
