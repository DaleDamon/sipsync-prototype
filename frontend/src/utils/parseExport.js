// Raw parse export (2026-12-21): isolate which layer invents wines.
//
// The Admin Portal had no way to export a parse, so the refresh job's
// compare gate only ever checked a browser agent's transcription of the
// review screen — never the backend's actual output. When batched job
// runs produced wine names that were not in the source documents, there
// was no way to tell whether the parser or the transcription invented
// them.
//
// createParseSnapshot is called the moment a parse response arrives,
// before the rows reach any review/edit state. It deep-copies the
// backend's wines array exactly as returned (JSON values verbatim — no
// field mapping, no case changes, no dropped keys) and deep-freezes the
// copy, so later review-screen edits, deletions, sorting, or append
// filtering cannot alter what the download contains.

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

export function createParseSnapshot({ wines, accounting, restaurant, source, parsedAt }) {
  return deepFreeze({
    exportType: 'sipsync-raw-parse',
    exportVersion: 1,
    parsedAt: parsedAt || new Date().toISOString(),
    restaurant: restaurant || null,
    source: source || null,
    accounting: accounting ? JSON.parse(JSON.stringify(accounting)) : null,
    // Verbatim backend rows. The JSON round-trip is a deep copy only;
    // the response was JSON to begin with, so no value changes.
    wines: Array.isArray(wines) ? JSON.parse(JSON.stringify(wines)) : [],
  });
}

export function parseExportFilename(snapshot) {
  const slug = (snapshot.restaurant?.name || 'restaurant')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'restaurant';
  const stamp = (snapshot.parsedAt || new Date().toISOString())
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .replace(/Z$/, '');
  return `sipsync-parse-${slug}-${stamp}.json`;
}

export function downloadParseSnapshot(snapshot) {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = parseExportFilename(snapshot);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
