const express = require('express');
const router = express.Router();
const Anthropic = require('@anthropic-ai/sdk').default;
const { adminAuth, superAdminAuth } = require('../middleware/adminAuth');
const { normalizeIdentityText, bottleSize } = require('../utils/wineIdentity');
const { wineTypeOf } = require('../utils/wineTypes');
const { mergeSameWineRows, mergeSameBinRows, sameWordsMoved, cleanBin } = require('../utils/wineDedupe');
const { db, bucket } = require('../firebase');
const { PDFDocument } = require('pdf-lib');

// Sonnet 5.6 rejects temperature and always thinks first; thinking counts
// toward max_tokens. Low effort is Anthropic's advice for work that ran on
// Sonnet without thinking.
const PARSER_MODEL = 'claude-sonnet-5-6';
const PARSER_SETTINGS = { max_tokens: 64000, output_config: { effort: 'low' } };
const STRUCTURE_MODEL = 'claude-haiku-5-5';

// A thinking block can come before the text, so never read content[0].
const responseTextOf = message => message.content
  .filter(block => block.type === 'text').map(block => block.text).join('');

// Initialize Anthropic client
let anthropic;
try {
  anthropic = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
  });
} catch (error) {
  console.error('[AI] Failed to initialize Anthropic client:', error.message);
}

const APPROVED_FLAVORS = ['oak', 'cherry', 'citrus', 'berry', 'vanilla', 'spice', 'floral', 'chocolate', 'earthy', 'tropical', 'herbal', 'honey', 'pear', 'biscuit', 'butter'];

// Attempts to recover a valid JSON array from a potentially truncated/malformed response
function repairJSONArray(text) {
  // Find the opening bracket
  const startIdx = text.indexOf('[');
  if (startIdx === -1) return null;

  // Try parsing as-is first
  try {
    return JSON.parse(text.slice(startIdx));
  } catch (e) {
    // Continue to repair
  }

  // Extract from opening bracket to end
  let json = text.slice(startIdx);

  // Try to find the last complete object by looking for },{ or }] patterns
  // Walk backwards to find the last valid closing brace of a complete object
  let lastValidEnd = -1;
  let braceDepth = 0;
  let inString = false;
  let escapeNext = false;

  for (let i = 1; i < json.length; i++) {
    const ch = json[i];

    if (escapeNext) {
      escapeNext = false;
      continue;
    }

    if (ch === '\\' && inString) {
      escapeNext = true;
      continue;
    }

    if (ch === '"') {
      inString = !inString;
      continue;
    }

    if (inString) continue;

    if (ch === '{') braceDepth++;
    if (ch === '}') {
      braceDepth--;
      if (braceDepth === 0) {
        lastValidEnd = i;
      }
    }
  }

  if (lastValidEnd > 0) {
    // Truncate to last complete object and close the array
    const repaired = json.slice(0, lastValidEnd + 1) + ']';
    try {
      const result = JSON.parse(repaired);
      console.log(`[AI] JSON repair: recovered ${result.length} complete wine objects from malformed response`);
      return result;
    } catch (e) {
      console.error('[AI] JSON repair attempt failed:', e.message);
    }
  }

  return null;
}

const { rowsForAI, withSheetPrices } = require('../utils/sheetRows');

const SENSORY_PROMPT = `You are an expert sommelier. For each wine provided, estimate its sensory profile based on your knowledge of the varietal, region, producer, and winemaking traditions.

Return a JSON array where each wine object has these fields:
- year: string (keep as provided, or empty string)
- producer: string (keep as provided)
- varietal: string (keep as provided)
- region: string (keep as provided)
- type: string (keep as provided: red, white, rose, orange, sparkling, or dessert)
- price: number (keep as provided)
- acidity: "low", "medium", or "high"
- tannins: "low", "medium", or "high"
- bodyWeight: "light", "medium", or "full"
- sweetnessLevel: "dry", "medium", or "sweet"
- flavorProfile: array of strings from ONLY these approved flavors: ${APPROVED_FLAVORS.join(', ')}
- lowConfidence: array of field names (from: acidity, tannins, bodyWeight, sweetnessLevel, flavorProfile) where your confidence is LOW. Flag a field if:
  - You don't recognize the producer and are guessing based on varietal alone
  - The varietal is unusual or could vary widely (e.g., blends, obscure grapes)
  - The region alone doesn't narrow down the style enough
  - If you are highly confident in ALL fields, return an empty array []

Important guidelines for accuracy:
- Consider the specific producer and region, not just the varietal
- California Chardonnay and Italian house whites often have perceived sweetness ("medium" not "dry")
- Use menu section hints if provided (e.g., "Light Whites" means bodyWeight should be "light")
- Sparkling wines typically have "medium" body weight, not "light"
- Orange (skin-contact) wines have more tannin than whites: usually "medium", rarely "low"
- Select 2-5 flavor notes that best characterize each wine
- When in doubt about sweetness, lean toward "medium" for fruit-forward whites and value reds

Acidity calibration — use these as probabilistic defaults, adjusted by producer and region signals:
- Default LOW: Malbec, Grenache/Garnacha, Zinfandel, Primitivo, Viognier, Marsanne, Roussanne, Gewürztraminer, Muscat, Mourvèdre/Monastrell. Override to medium if the wine is from a demonstrably cool-climate site (e.g., high-altitude Mendoza, coastal California).
- Default HIGH: Sangiovese, Nebbiolo, Barbera, Sauvignon Blanc, Riesling, Albariño, Grüner Veltliner, Pinot Grigio from northern Italy, most sparkling wines. Override to medium only if context clearly signals a riper, warmer style.
- Default MEDIUM: Cabernet Sauvignon, Merlot, Syrah/Shiraz, Pinot Noir, Chardonnay, Tempranillo — these genuinely vary and medium is correct absent strong signals.
- When genuinely uncertain about a specific producer's acidity level, assign the varietal default above and add "acidity" to lowConfidence rather than defaulting to medium.

Return ONLY the JSON array, no other text.`;

const VISION_PROMPT = `You are transcribing a restaurant wine menu page into structured data. Accuracy matters more than completeness: a missing wine can be added later, but an invented one misleads guests at the table.

TRANSCRIBE ONLY — these rules override everything below:
- Every wine you return must be printed on THIS page. Never add a wine, producer, vintage or price that you cannot see, however likely it seems for this kind of restaurant.
- Copy producer names, wine names, vintages and prices exactly as printed (fix only capitalization). Do not "correct" a price or swap in a producer you think is more typical.
- If part of the page is blurry, cut off, too small or otherwise unreadable, return only the rows you can actually read and skip the rest. Never fill a gap with plausible wines. Returning fewer rows, or [] for a page you cannot read, is the correct answer.
- Your wine knowledge may ONLY fill descriptive fields for wines that are printed here (grapes in parentheses, region formatting, type, and the sensory estimates). It must never create rows or change what the page says.

Extract every wine entry you can read on the menu, whether it has a glass price or only a bottle price. Do not skip a readable wine just because it has a single price.

Only extract from clearly visible, current menu content. Do not extract from:
- Text covered by black bars, dark overlays, or visual masks
- Text that appears crossed out, grayed out, or visually obscured
- Background watermarks or text that overlaps with the main menu layout
- Cocktails, beers, spirits, or non-wine items
- Maps, diagrams, infographics, or region reference pages — if this page is a wine region map or educational graphic with no actual wine listings, return an empty array []

For each wine, extract:
- year: string (if visible, otherwise empty string)
- producer: string (the winery/producer name — see NAMING below)
- varietal: string — the wine's own name followed by its grapes in parentheses, or just the grapes if the wine has no name of its own — see NAMING below
- region: string (format as "Area, Country", e.g., "Tuscany, Italy", "Napa Valley, California")
- type: string (one of: red, white, rose, orange, sparkling, dessert — see ORANGE WINE below)
- price: number (the bottle price as a number, no dollar sign) — set to null if no bottle price exists
- glassPrice: number or null — read the pricing guidance below carefully before filling this field
- bin: string or null — the bin or item number printed next to this wine, usually at the start of its line (e.g. "5081" in "5081 PINOT GRIGIO | Primosic | 2020 70"). Copy it exactly. It is never the vintage, the price, a bottle size or a page number. If no such number is printed for this wine, set bin to null; never make one up.

NAMING — producer and varietal must be consistent across every menu:
- If the wine has its own name (a proprietary name, cuvée, vineyard, or appellation such as "Patelin", "Insignia", "Gap's Crown", "Chianti Classico"), write varietal as "Name (Grapes)": the name FIRST, then the grape(s) in parentheses. Never put the grape first and the name in parentheses.
  Correct: "Patelin (Syrah/Grenache/Mourvèdre)", "Gap's Crown (Pinot Noir)", "Chianti Classico (Sangiovese)", "Brut Rosé (Pinot Noir/Chardonnay)"
  Wrong: "Pinot Noir (Gap's Crown)", "Cabernet Sauvignon Hillside Select", "Syrah 'La Chavaroche'"
- If the wine has no name of its own, varietal is just the grape(s): "Cabernet Sauvignon", "Syrah/Grenache". Separate multiple grapes with "/". Use "Red Blend" or "White Blend" only when the grapes are not listed and you don't know them.
- Do not put quotation marks around names.
- Second labels: when a menu lists a winery's second label or sister brand (e.g., "Far Niente Post & Beam", "Post & Beam by Far Niente"), the producer is the label on the bottle ("Post & Beam"), not the parent winery, and the label is not repeated in varietal: producer "Post & Beam", varietal "Cabernet Sauvignon".

ORANGE WINE — its own type, separate from white and rosé. It is made from white grapes left on their skins:
- type is "orange" when the page says so, in the wine's name, a note or the section heading: orange, skin contact, skin fermented, amber wine, ramato, maceration or macération (pelliculaire), qvevri, brisat, naranjo. Keep those words in varietal when they are printed as part of the wine's name.
- The producers Gravner, Radikon, Skerk and Paolo Bea make their white grapes this way, so their still white wines are "orange" even when the page doesn't say it.
- NOT orange: "Orange Label" (a Champagne), "vin gris" and "gris de gris" (rosé), a red or rosé aged in amphora, and any wine where the only clue is amphora, anfora or "natural". A sparkling wine is "sparkling" even if it is orange.
- When nothing on the page and none of those producers points to orange, use white or rosé as usual.
- Orange wine has more tannin than white: tannins are usually "medium", rarely "low".

PRICING GUIDANCE — how to detect glass prices:
Some menus use a column table with headers like "6oz", "Glass", "BTL", or "Bottle" at the top of a wine section. When you see these column headers, the left/first column is the glass price and the right/second column is the bottle price. Apply this column mapping consistently to ALL wines within that section — do not abandon it partway through. Within the same section, some wines may only appear in the bottle column (no glass price) — give those glassPrice: null based on visual alignment, not just by counting numbers.
Some menus use inline format instead: "13 • 52", "Glass $14 / Bottle $52", "12 / 48", "15 | 60", or "Btg $16". When you see TWO numbers separated by "•", "/", "|", or similar — even inside a section labeled "Wine By The Glass" — treat the first as glassPrice and the second as price (bottle). Extract BOTH.
CRITICAL — BTG-only sections: If the section is clearly labeled "By the Glass", "Wine by the Glass", "BTG", or similar, AND each wine shows only ONE price with no second number anywhere on the line, that single price is the GLASS price. Set glassPrice to that price and set price to null. Do NOT put the glass price in the price field. Apply this rule to EVERY wine in the section — do not revert to treating wines as bottle-only midway through. If you can see the section header and some wines have been assigned glass prices, continue assigning glass prices to the remaining wines in that same section.
IMPORTANT: A section labeled "Wine By The Glass" that shows a "glass / bottle" column header or two numbers per wine is NOT a BTG-only section — it is a dual-price section. Extract both the glass price (first number) and the bottle price (second number) for every wine that shows two numbers.
If a wine has only one price and no glass indicator anywhere on the page, set glassPrice: null.
BOTTLE SIZES: When a wine shows prices for several bottle sizes (e.g., 375ml half bottle, 750ml, 1.5L magnum), price is the standard 750ml bottle price. If the 750ml size is not offered, use the size that is listed and add it to the end of varietal (e.g., "Brut Réserve (Chardonnay/Pinot Noir) 1.5L") so it is never mistaken for a standard bottle.
A size printed in a SECTION HEADING ("Large Format 1.5L", "Magnums", "Half Bottles 375ml", "3L and 6L") applies to every wine under it, down to the next section heading. Add that size to the end of varietal for EACH of those wines, even though it is not repeated on their lines: "Cabernet Sauvignon 1.5L", "Insignia (Red Blend) 1.5L", "Chardonnay 375ml". When the heading covers several sizes and a line prints its own size, use the line's size. If that line prints no size, write "Large Format", never the list of sizes and never a guess. When the heading gives no number, write what it says ("Cabernet Sauvignon Large Format"). A wine in such a section and the same wine in the regular list are two separate entries.

Also estimate the sensory profile:
- acidity: "low", "medium", or "high"
- tannins: "low", "medium", or "high"
- bodyWeight: "light", "medium", or "full"
- sweetnessLevel: "dry", "medium", or "sweet"
- flavorProfile: array of 2-5 strings from ONLY: oak, cherry, citrus, berry, vanilla, spice, floral, chocolate, earthy, tropical, herbal, honey, pear, biscuit, butter (buttery, creamy texture from malolactic fermentation, e.g. oaked Chardonnay)
- lowConfidence: array of field names (from: acidity, tannins, bodyWeight, sweetnessLevel, flavorProfile) where your confidence is LOW. Flag a field if you don't recognize the producer, the varietal is unusual/a blend that could vary widely, or the region doesn't narrow things down. If confident in all, return an empty array [].

Acidity calibration — use these as probabilistic defaults, adjusted by producer and region signals:
- Default LOW: Malbec, Grenache/Garnacha, Zinfandel, Primitivo, Viognier, Marsanne, Roussanne, Gewürztraminer, Muscat, Mourvèdre/Monastrell. Override to medium if from a demonstrably cool-climate site (e.g., high-altitude Mendoza, coastal California).
- Default HIGH: Sangiovese, Nebbiolo, Barbera, Sauvignon Blanc, Riesling, Albariño, Grüner Veltliner, Pinot Grigio from northern Italy, most sparkling wines. Override to medium only if context clearly signals a riper, warmer style.
- Default MEDIUM: Cabernet Sauvignon, Merlot, Syrah/Shiraz, Pinot Noir, Chardonnay, Tempranillo — these genuinely vary and medium is correct absent strong signals.
- When genuinely uncertain about a specific producer's acidity level, assign the varietal default above and add "acidity" to lowConfidence rather than defaulting to medium.

DEDUPLICATION — this is critical: Many menus list wines in separate "By the Glass" and "By the Bottle" sections. When you see the same wine appearing in both sections, create ONE entry with both prices — glassPrice from the glass section and price from the bottle section. Match wines across sections by producer + varietal + region similarity. Do NOT create two separate objects for the same wine.
Two bottle lines with different bin numbers are always two entries, even when everything but the vintage or vineyard is the same. Read the vintage from each wine's own line, never from the line above or below.

Additional extraction rules:
- If the menu has section headers like "Light Whites", "Medium Reds", "Full Body" — use those as direct signals for bodyWeight and type
- For wines in "Cellar Selections" or similar premium sections, infer body from wine knowledge (most are full-bodied)
- When a wine lists an appellation instead of a grape (e.g., "Gavi", "Soave", "Bolgheri"), include the grape variety in parentheses if you know it
- Sparkling wines typically have "medium" body weight
- Watch for the region/producer delimiter — don't confuse wine line names with regions
- Normalize Italian region names: TOSCANA → Tuscany, PIEMONTE → Piedmont, SICILIA → Sicily, etc.
- For perceived sweetness: fruit-forward whites and value Italian reds often warrant "medium" rather than "dry"

Before you answer, check each row against the page: if you cannot point to where its producer and price are printed, remove it.

Return ONLY a JSON array of wine objects, no other text.`;

// Process items with a concurrency limit — avoids rate limits and OOM on large PDFs
async function processWithConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const i = index++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

// Get page count of a PDF without splitting
async function getPdfPageCount(base64Pdf) {
  const srcBuffer = Buffer.from(base64Pdf, 'base64');
  const srcDoc = await PDFDocument.load(srcBuffer);
  return { pageCount: srcDoc.getPageCount(), srcBuffer };
}

// Split a range of pages from a PDF into individual single-page base64 PDFs
async function splitPdfPageRange(srcBuffer, startIdx, endIdx) {
  const srcDoc = await PDFDocument.load(srcBuffer);
  const pages = [];
  for (let i = startIdx; i < endIdx; i++) {
    const pageDoc = await PDFDocument.create();
    const [copiedPage] = await pageDoc.copyPages(srcDoc, [i]);
    pageDoc.addPage(copiedPage);
    const pageBytes = await pageDoc.save();
    pages.push('data:application/pdf;base64,' + Buffer.from(pageBytes).toString('base64'));
  }
  return pages;
}

// Split a base64 PDF into individual single-page PDFs (preserves text layer for Claude native processing)
// Only used for small PDFs (single image/PDF uploads that are not large)
async function splitPdfToPages(base64Pdf) {
  const { pageCount, srcBuffer } = await getPdfPageCount(base64Pdf);
  const pages = await splitPdfPageRange(srcBuffer, 0, pageCount);
  console.log(`[AI] PDF split into ${pages.length} single-page PDF(s)`);
  return pages;
}

// Detect pricing structure from the first image using Haiku (cheap, fast)
async function detectPricingStructure(image) {
  try {
    let mediaType = 'image/jpeg';
    let imageData = image;
    if (image.startsWith('data:')) {
      const match = image.match(/^data:([^;]+);base64,(.+)$/);
      if (match) { mediaType = match[1]; imageData = match[2]; }
    }

    const contentBlock = mediaType === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: imageData } }
      : { type: 'image', source: { type: 'base64', media_type: mediaType, data: imageData } };

    const msg = await anthropic.messages.create({
      model: STRUCTURE_MODEL,
      max_tokens: 200,
      thinking: { type: 'disabled' },
      messages: [{
        role: 'user',
        content: [
          contentBlock,
          { type: 'text', text: 'Look at the wine list pricing in this menu. In 2 sentences max: Does it use a column table with headers like "6oz", "glass", "BTL", or "bottle"? If yes, describe which column is glass and which is bottle. If no table, say so.' }
        ]
      }]
    });

    const structure = responseTextOf(msg);
    console.log(`[AI] Pricing structure detected: ${structure}`);
    return `Pricing format note for this menu: ${structure}`;
  } catch (err) {
    console.warn('[AI] Structure pre-pass failed (non-fatal):', err.message);
    return '';
  }
}

// Parse a batch of images/documents through Claude Vision
// stats (optional, H5 parse accounting): when the AI response for a page
// cannot be parsed even after repair, that page's wines would otherwise
// vanish silently — count it so the caller can surface the loss.
async function parseImageBatch(imageGroup, label, structureContext = '', stats = null) {
  const content = [];

  imageGroup.forEach((img, i) => {
    let mediaType = 'image/jpeg';
    let imageData = img;

    if (img.startsWith('data:')) {
      const match = img.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        mediaType = match[1];
        imageData = match[2];
      }
    }

    if (mediaType === 'application/pdf') {
      content.push({
        type: 'document',
        source: {
          type: 'base64',
          media_type: 'application/pdf',
          data: imageData,
        }
      });
    } else {
      content.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: mediaType,
          data: imageData,
        }
      });
    }

    if (imageGroup.length > 1) {
      content.push({
        type: 'text',
        text: `(Page ${i + 1} of ${imageGroup.length})`
      });
    }
  });

  content.push({
    type: 'text',
    text: structureContext ? `${structureContext}\n\n${VISION_PROMPT}` : VISION_PROMPT
  });

  let responseText = '';
  const stream = await anthropic.messages.stream({
    model: PARSER_MODEL,
    ...PARSER_SETTINGS,
    // Runs can differ: the same PDFs parsed cleanly one run and came back
    // with invented rows the next (Dec 19-20 refresh runs). Sonnet 5.6 does
    // not accept temperature, so outputs still need checking against the source.
    messages: [{ role: 'user', content }]
  });

  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta?.text) {
      responseText += event.delta.text;
    }
  }

  console.log(`[AI] ${label}: received ${responseText.length} chars`);

  try {
    return JSON.parse(responseText);
  } catch (parseError) {
    const repaired = repairJSONArray(responseText);
    if (repaired) return repaired;
    console.warn(`[AI] ${label}: no parseable JSON in response (${responseText.length} chars) — returning empty array`);
    if (stats) stats.unparseablePages = (stats.unparseablePages || 0) + 1;
    return [];
  }
}

// Sanitize and normalize parsed wine objects
function sanitizeWines(wines) {
  const CONFIDENCE_FIELDS = ['acidity', 'tannins', 'bodyWeight', 'sweetnessLevel', 'flavorProfile'];
  // Filter out priceless entries — these are typically from map/infographic pages
  const priced = wines.filter(w => parseFloat(w.price) > 0 || parseFloat(w.glassPrice) > 0);
  if (priced.length < wines.length) {
    console.log(`[AI] Filtered out ${wines.length - priced.length} priceless entries (likely from non-menu pages)`);
  }
  return priced.map(wine => {
    const bottlePrice = parseFloat(wine.price) || 0;
    const glassPrice = wine.glassPrice ? (parseFloat(wine.glassPrice) || null) : null;
    // If bottle price equals glass price, the glass price leaked into the bottle field — clear it
    const resolvedBottlePrice = (glassPrice && bottlePrice === glassPrice) ? 0 : bottlePrice;
    return {
    bin: cleanBin(wine.bin, wine.year),
    year: wine.year || '',
    producer: wine.producer || '',
    varietal: wine.varietal || '',
    region: wine.region || '',
    type: wineTypeOf(wine.type) || 'red',
    price: resolvedBottlePrice,
    glassPrice,
    acidity: ['low', 'medium', 'high'].includes(wine.acidity) ? wine.acidity : 'medium',
    tannins: ['low', 'medium', 'high'].includes(wine.tannins) ? wine.tannins : 'low',
    bodyWeight: ['light', 'medium', 'full'].includes(wine.bodyWeight) ? wine.bodyWeight : 'medium',
    sweetnessLevel: ['dry', 'medium', 'sweet'].includes(wine.sweetnessLevel) ? wine.sweetnessLevel : 'dry',
    flavorProfile: Array.isArray(wine.flavorProfile)
      ? wine.flavorProfile.filter(f => APPROVED_FLAVORS.includes(f))
      : [],
    lowConfidence: Array.isArray(wine.lowConfidence)
      ? wine.lowConfidence.filter(f => CONFIDENCE_FIELDS.includes(f))
      : []
    };
  });
}

// Merge duplicate wine entries that appear in both BTG and bottle sections
function deduplicateWines(wines) {
  // Rows with different bottle prices always stay separate — see
  // backend/utils/wineDedupe.js.
  const deduped = mergeSameWineRows(mergeSameBinRows(wines));
  if (deduped.length < wines.length) {
    console.log(`[AI] Deduplication: merged ${wines.length - deduped.length} duplicate wine entry(s) → ${deduped.length} unique wines`);
  }
  // The bin has done its job; saved wines don't carry it.
  return mergeSplitPriceRows(deduped).map(({ bin, ...wine }) => wine);
}

// --- Split-row merge ---------------------------------------------------
// Dale's rule: a wine poured by the glass AND sold by the bottle is ONE
// row carrying both prices — never two rows. The exact-key dedupe above
// misses pairs whose two listings differ slightly in print (the BTG page
// and the bottle page are parsed in separate calls): a producer typo
// ("Veuve Cliquot" vs "Veuve Clicquot"), a fuller name on one page
// ("Martis" vs "Martis Cabernet"), or "nv" on one page and a blank year
// on the other. This second pass merges ONLY complementary pairs — one
// glass-only row and one bottle-only row — whose producer and varietal
// cores near-match and whose vintages are compatible. Two rows that both
// carry a bottle price (different formats, different vintages, different
// wines) are never merged, and an ambiguous glass row with more than one
// candidate bottle row is left split rather than guessed.
function identityTokens(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function identitySquash(value) {
  return normalizeIdentityText(value);
}

function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

function producerNearMatch(a, b) {
  const ta = identityTokens(a);
  const tb = identityTokens(b);
  if (!ta.length || !tb.length) return false;
  const setA = new Set(ta);
  const setB = new Set(tb);
  if (ta.every(t => setB.has(t)) || tb.every(t => setA.has(t))) return true;
  const sa = identitySquash(a);
  const sb = identitySquash(b);
  return sa.length >= 6 && sb.length >= 6 && editDistance(sa, sb) <= 1;
}

function varietalCore(value) {
  return identitySquash(String(value || '').split('(')[0]);
}

function varietalNearMatch(a, b) {
  const ca = varietalCore(a);
  const cb = varietalCore(b);
  if (!ca || !cb) return false;
  if (ca === cb) return true;
  return ca.length >= 6 && cb.length >= 6 && editDistance(ca, cb) <= 1;
}

function isNonVintage(year) {
  const y = identitySquash(year);
  return y === '' || y === 'nv';
}

function mergeSplitPriceRows(wines) {
  const glassOnly = wines.filter(w => !(parseFloat(w.price) > 0) && parseFloat(w.glassPrice) > 0);
  if (!glassOnly.length) return wines;
  const removed = new Set();
  let merges = 0;

  for (const glassRow of glassOnly) {
    const candidates = wines.filter(w => {
      if (w === glassRow || removed.has(w)) return false;
      if (!(parseFloat(w.price) > 0) || parseFloat(w.glassPrice) > 0) return false;
      const yearA = identitySquash(glassRow.year);
      const yearB = identitySquash(w.year);
      if (yearA !== yearB && !isNonVintage(glassRow.year) && !isNonVintage(w.year)) return false;
      // A glass is poured from a standard bottle, never a magnum or half.
      if (bottleSize(glassRow) !== bottleSize(w)) return false;
      return (producerNearMatch(glassRow.producer, w.producer)
        && varietalNearMatch(glassRow.varietal, w.varietal))
        || sameWordsMoved(glassRow, w);
    });
    if (candidates.length !== 1) continue;
    const bottleRow = candidates[0];
    bottleRow.glassPrice = glassRow.glassPrice;
    if (isNonVintage(bottleRow.year) && !isNonVintage(glassRow.year)) {
      bottleRow.year = glassRow.year;
    }
    removed.add(glassRow);
    merges++;
    console.log(`[AI] Split-row merge: "${glassRow.producer}" glass $${glassRow.glassPrice} merged into bottle row "${bottleRow.producer}" $${bottleRow.price}`);
  }

  if (!merges) return wines;
  console.log(`[AI] Split-row merge: combined ${merges} glass/bottle pair(s)`);
  return wines.filter(w => !removed.has(w));
}

// Save base64 images to Firebase Storage; returns array of GCS paths
async function saveImagesToStorage(images, restaurantId) {
  const uploadId = Date.now();
  const paths = new Array(images.length);

  await Promise.all(images.map(async (img, i) => {
    let mediaType = 'image/jpeg';
    let imageData = img;

    if (img.startsWith('data:')) {
      const match = img.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        mediaType = match[1];
        imageData = match[2];
      }
    }

    const ext = mediaType === 'application/pdf' ? 'pdf'
      : mediaType === 'image/png' ? 'png'
      : mediaType === 'image/webp' ? 'webp'
      : 'jpg';

    const filePath = `restaurants/${restaurantId}/menus/${uploadId}/page-${i + 1}.${ext}`;
    const buffer = Buffer.from(imageData, 'base64');

    const file = bucket.file(filePath);
    await file.save(buffer, { contentType: mediaType });

    paths[i] = filePath;
  }));

  console.log(`[AI] Saved ${paths.length} image(s) to Firebase Storage`);
  return paths;
}

// POST /api/ai/parse-csv
// Receives pre-parsed wine objects and returns them with AI-estimated sensory profiles
router.post('/parse-csv', adminAuth, superAdminAuth, async (req, res) => {
  try {
    if (!anthropic) {
      return res.status(500).json({ error: 'AI service not configured. Please set ANTHROPIC_API_KEY.' });
    }

    const { wines } = req.body;

    if (!wines || !Array.isArray(wines) || wines.length === 0) {
      return res.status(400).json({ error: 'Wines array is required' });
    }

    if (wines.length > 200) {
      return res.status(400).json({ error: 'Maximum 200 wines per request' });
    }

    console.log(`[AI] Processing ${wines.length} wines for sensory estimation...`);

    const message = await anthropic.messages.stream({
      model: PARSER_MODEL,
      ...PARSER_SETTINGS,
      messages: [
        {
          role: 'user',
          content: `${SENSORY_PROMPT}\n\nEach wine has a "row" number. Return it unchanged with that wine.

Here are the wines to analyze:\n${JSON.stringify(rowsForAI(wines), null, 2)}`
        }
      ]
    }).finalMessage();

    // Extract JSON from response
    const responseText = responseTextOf(message);
    let enrichedWines;

    try {
      enrichedWines = JSON.parse(responseText);
    } catch (parseError) {
      // Try repair/recovery
      enrichedWines = repairJSONArray(responseText);
      if (!enrichedWines) {
        throw new Error('Failed to parse AI response as JSON');
      }
    }

    // Validate and sanitize each wine
    const CONFIDENCE_FIELDS = ['acidity', 'tannins', 'bodyWeight', 'sweetnessLevel', 'flavorProfile'];
    enrichedWines = withSheetPrices(enrichedWines, wines).map(wine => ({
      ...wine,
      type: wineTypeOf(wine.type) || wine.type,
      acidity: ['low', 'medium', 'high'].includes(wine.acidity) ? wine.acidity : 'medium',
      tannins: ['low', 'medium', 'high'].includes(wine.tannins) ? wine.tannins : 'low',
      bodyWeight: ['light', 'medium', 'full'].includes(wine.bodyWeight) ? wine.bodyWeight : 'medium',
      sweetnessLevel: ['dry', 'medium', 'sweet'].includes(wine.sweetnessLevel) ? wine.sweetnessLevel : 'dry',
      flavorProfile: Array.isArray(wine.flavorProfile)
        ? wine.flavorProfile.filter(f => APPROVED_FLAVORS.includes(f))
        : [],
      lowConfidence: Array.isArray(wine.lowConfidence)
        ? wine.lowConfidence.filter(f => CONFIDENCE_FIELDS.includes(f))
        : []
    }));

    console.log(`[AI] Successfully enriched ${enrichedWines.length} wines`);

    res.json({
      wines: enrichedWines,
      count: enrichedWines.length,
      model: PARSER_MODEL,
      // H5 parse accounting: rows the enrichment dropped are visible.
      accounting: {
        submitted: wines.length,
        returned: enrichedWines.length,
        dropped: wines.length - enrichedWines.length,
        final: enrichedWines.length
      }
    });
  } catch (error) {
    console.error('[AI] Error processing CSV:', error);

    if (error.status === 429) {
      return res.status(429).json({ error: 'AI service is busy. Please try again in a minute.' });
    }

    res.status(500).json({
      error: 'Failed to process wines with AI'
    });
  }
});

// POST /api/ai/parse-menu
// Receives base64 images and returns parsed wines with sensory profiles
router.post('/parse-menu', adminAuth, superAdminAuth, async (req, res) => {
  try {
    if (!anthropic) {
      return res.status(500).json({ error: 'AI service not configured. Please set ANTHROPIC_API_KEY.' });
    }

    const { images, restaurantId } = req.body;
    console.log(`[AI] parse-menu: restaurantId=${restaurantId || 'NOT PROVIDED'}, images=${images?.length}`);

    if (!images || !Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ error: 'At least one image is required' });
    }

    if (images.length > 10) {
      return res.status(400).json({ error: 'Maximum 10 images per request' });
    }

    const MAX_PAGES = 150;
    const CHUNK_SIZE = 10; // Process this many pages at a time to bound memory usage

    console.log(`[AI] Processing ${images.length} menu image(s) with vision...`);

    // Save original images to storage (non-blocking)
    const storagePromise = restaurantId
      ? saveImagesToStorage(images, restaurantId).catch(err => {
          console.error('[AI] Storage save failed (non-fatal):', err.message);
          return [];
        })
      : Promise.resolve([]);

    // Separate PDFs from regular images
    const pdfItems = [];   // { base64, srcBuffer, pageCount }
    const nonPdfImages = [];
    for (const img of images) {
      if (img.startsWith('data:application/pdf;base64,')) {
        const base64 = img.replace('data:application/pdf;base64,', '');
        const { pageCount, srcBuffer } = await getPdfPageCount(base64);
        pdfItems.push({ srcBuffer, pageCount });
      } else {
        nonPdfImages.push(img);
      }
    }

    const totalPdfPages = pdfItems.reduce((sum, p) => sum + p.pageCount, 0);
    const totalPages = totalPdfPages + nonPdfImages.length;

    if (totalPages > MAX_PAGES) {
      return res.status(400).json({
        error: `PDF has too many pages (${totalPages}). Maximum is ${MAX_PAGES} pages. Consider splitting the PDF into smaller sections.`
      });
    }

    // Get structure context from first page of first PDF (or first image)
    let structureContext = '';
    if (totalPages > 1) {
      let firstPage;
      if (pdfItems.length > 0) {
        const [fp] = await splitPdfPageRange(pdfItems[0].srcBuffer, 0, 1);
        firstPage = fp;
      } else {
        firstPage = nonPdfImages[0];
      }
      structureContext = await detectPricingStructure(firstPage);
    }

    // Process all content in memory-bounded chunks
    const allWines = [];
    const parseStats = { unparseablePages: 0 };

    // Process regular images first (usually just 1-3)
    if (nonPdfImages.length === 1 && totalPages === 1) {
      const wines = await parseImageBatch(nonPdfImages, 'page 1/1', '', parseStats);
      allWines.push(...wines);
    } else if (nonPdfImages.length > 0) {
      const results = await processWithConcurrency(
        nonPdfImages,
        CHUNK_SIZE,
        (img, idx) => parseImageBatch([img], `image ${idx + 1}/${totalPages}`, structureContext, parseStats)
      );
      allWines.push(...results.flat());
    }

    // Process each PDF in chunks — split CHUNK_SIZE pages, process, discard, repeat
    let pageOffset = nonPdfImages.length;
    for (const pdf of pdfItems) {
      for (let start = 0; start < pdf.pageCount; start += CHUNK_SIZE) {
        const end = Math.min(start + CHUNK_SIZE, pdf.pageCount);
        console.log(`[AI] Splitting PDF pages ${start + 1}–${end} of ${pdf.pageCount}...`);
        const chunkPages = await splitPdfPageRange(pdf.srcBuffer, start, end);
        const results = await processWithConcurrency(
          chunkPages,
          CHUNK_SIZE,
          (img, idx) => parseImageBatch([img], `page ${pageOffset + start + idx + 1}/${totalPages}`, structureContext, parseStats)
        );
        allWines.push(...results.flat());
        // chunkPages goes out of scope here — GC can reclaim the memory
      }
      pageOffset += pdf.pageCount;
    }

    // H5 parse accounting: count the wines at each stage where rows can
    // silently disappear, so the review screen can show exactly what the
    // parser extracted, dropped, and merged — nothing vanishes invisibly.
    const extractedCount = allWines.length;
    let parsedWines = sanitizeWines(allWines);
    const droppedNoPrice = extractedCount - parsedWines.length;
    parsedWines = deduplicateWines(parsedWines);
    const duplicatesMerged = extractedCount - droppedNoPrice - parsedWines.length;

    const storedPaths = await storagePromise;

    console.log(`[AI] Successfully parsed ${parsedWines.length} wines from menu images (extracted ${extractedCount}, droppedNoPrice ${droppedNoPrice}, duplicatesMerged ${duplicatesMerged}, unparseablePages ${parseStats.unparseablePages})`);

    res.json({
      wines: parsedWines,
      count: parsedWines.length,
      model: PARSER_MODEL,
      pagesProcessed: totalPages,
      accounting: {
        pagesProcessed: totalPages,
        unparseablePages: parseStats.unparseablePages,
        extracted: extractedCount,
        droppedNoPrice,
        duplicatesMerged,
        final: parsedWines.length
      },
      storedPaths: storedPaths.length > 0 ? storedPaths : undefined
    });
  } catch (error) {
    console.error('[AI] Error processing menu images:', error);

    if (error.status === 429) {
      return res.status(429).json({ error: 'AI service is busy. Please try again in a minute.' });
    }

    res.status(500).json({
      error: 'Failed to parse menu with AI'
    });
  }
});

// POST /api/ai/reanalyze
// Re-runs AI parsing on previously stored menu images for a given upload history entry
router.post('/reanalyze', adminAuth, superAdminAuth, async (req, res) => {
  try {
    if (!anthropic) {
      return res.status(500).json({ error: 'AI service not configured. Please set ANTHROPIC_API_KEY.' });
    }

    const { restaurantId, historyId } = req.body;

    if (!restaurantId || !historyId) {
      return res.status(400).json({ error: 'restaurantId and historyId are required' });
    }

    // Fetch stored image paths from upload history
    const historyDoc = await db.collection('restaurants').doc(restaurantId)
      .collection('uploadHistory').doc(historyId).get();

    if (!historyDoc.exists) {
      return res.status(404).json({ error: 'Upload history record not found' });
    }

    const { storedPaths } = historyDoc.data();

    if (!storedPaths || storedPaths.length === 0) {
      return res.status(400).json({ error: 'No stored images for this upload. Only image/PDF uploads support re-analysis.' });
    }

    console.log(`[AI] Re-analyzing ${storedPaths.length} stored image(s) for restaurant ${restaurantId}`);

    // Download images from Firebase Storage and convert to base64 data URLs
    const images = await Promise.all(storedPaths.map(async (storagePath) => {
      const file = bucket.file(storagePath);
      const [buffer] = await file.download();
      const [metadata] = await file.getMetadata();
      const mediaType = metadata.contentType || 'image/jpeg';
      return `data:${mediaType};base64,${buffer.toString('base64')}`;
    }));

    console.log(`[AI] Downloaded ${images.length} image(s) from Storage`);

    // Split any PDFs into individual page images
    let processedImages = [];
    for (const img of images) {
      if (img.startsWith('data:application/pdf;base64,')) {
        const base64 = img.replace('data:application/pdf;base64,', '');
        const pages = await splitPdfToPages(base64);
        processedImages.push(...pages);
      } else {
        processedImages.push(img);
      }
    }

    // Parse through Claude Vision
    let parsedWines;
    if (processedImages.length === 1) {
      parsedWines = await parseImageBatch(processedImages, 'page 1/1');
    } else {
      const structureContext = await detectPricingStructure(processedImages[0]);
      const results = await processWithConcurrency(
        processedImages,
        10,
        (img, idx) => parseImageBatch([img], `page ${idx + 1}/${processedImages.length}`, structureContext)
      );
      parsedWines = results.flat();
    }

    parsedWines = sanitizeWines(parsedWines);
    parsedWines = deduplicateWines(parsedWines);
    console.log(`[AI] Re-analysis complete: ${parsedWines.length} wines parsed`);

    res.json({
      wines: parsedWines,
      count: parsedWines.length,
      model: PARSER_MODEL,
      storedPaths,
      reanalyzed: true
    });
  } catch (error) {
    console.error('[AI] Error re-analyzing menu:', error);

    if (error.status === 429) {
      return res.status(429).json({ error: 'AI service is busy. Please try again in a minute.' });
    }

    res.status(500).json({
      error: 'Failed to re-analyze menu'
    });
  }
});

module.exports = router;
