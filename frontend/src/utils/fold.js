// Accents and capitals don't matter in a name search: "lyra" finds LÝRA.
export const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
