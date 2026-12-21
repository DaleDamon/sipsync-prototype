import { createParseSnapshot, parseExportFilename, downloadParseSnapshot } from './parseExport';

const backendWines = () => ([
  { year: '2024', producer: 'Renardat-Fâche', varietal: 'Initiale (Gamay)', type: 'sparkling', price: 64, glassPrice: null, flavorProfile: ['berry'], lowConfidence: [] },
  { year: '2017', producer: 'Dom Pérignon', varietal: 'Dom Pérignon', type: 'sparkling', price: 548, glassPrice: 25, extraBackendKey: { kept: true } },
]);

test('snapshot keeps backend rows verbatim, including keys the UI does not show', () => {
  const wines = backendWines();
  const snap = createParseSnapshot({ wines, accounting: { final: 2 }, restaurant: { id: 'r1', name: 'Trivoli Tavern' }, source: { path: 'parse-menu' }, parsedAt: '2026-12-21T20:00:00.000Z' });
  expect(snap.wines).toEqual(wines);
  expect(snap.wines[1].extraBackendKey).toEqual({ kept: true });
  expect(snap.accounting).toEqual({ final: 2 });
});

test('later review edits, deletions, and mutation of the response cannot change the snapshot', () => {
  const wines = backendWines();
  const snap = createParseSnapshot({ wines });
  wines[0].producer = 'Edited Name';
  wines[0].flavorProfile.push('oak');
  wines.pop();
  wines.push({ producer: 'Added In Review' });
  expect(snap.wines).toHaveLength(2);
  expect(snap.wines[0].producer).toBe('Renardat-Fâche');
  expect(snap.wines[0].flavorProfile).toEqual(['berry']);
  expect(Object.isFrozen(snap.wines)).toBe(true);
  expect(Object.isFrozen(snap.wines[0])).toBe(true);
});

test('non-array wines and missing metadata are handled without inventing rows', () => {
  const snap = createParseSnapshot({ wines: undefined });
  expect(snap.wines).toEqual([]);
  expect(snap.restaurant).toBeNull();
  expect(snap.accounting).toBeNull();
});

test('filename carries restaurant slug and parse timestamp', () => {
  const snap = createParseSnapshot({ wines: [], restaurant: { id: 'r1', name: 'LÝRA — Chicago!' }, parsedAt: '2026-12-21T20:01:02.345Z' });
  expect(parseExportFilename(snap)).toBe('sipsync-parse-lyra-chicago-2026-12-21_20-01-02-345.json');
});

test('download writes the snapshot JSON to a .json file', async () => {
  const snap = createParseSnapshot({ wines: backendWines(), restaurant: { id: 'r1', name: 'Trivoli Tavern' }, parsedAt: '2026-12-21T20:00:00.000Z' });
  let blob;
  URL.createObjectURL = jest.fn((b) => { blob = b; return 'blob:parse'; });
  URL.revokeObjectURL = jest.fn();
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
    expect(this.download).toMatch(/^sipsync-parse-trivoli-tavern-.*\.json$/);
  });
  downloadParseSnapshot(snap);
  expect(click).toHaveBeenCalledTimes(1);
  const text = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsText(blob);
  });
  const parsed = JSON.parse(text);
  expect(parsed.wines).toEqual(backendWines());
  expect(parsed.exportType).toBe('sipsync-raw-parse');
  click.mockRestore();
});
