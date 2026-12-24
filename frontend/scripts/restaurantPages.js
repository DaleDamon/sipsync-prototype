// Runs after the build. Apps that preview links (Messages, Instagram,
// Facebook) don't run the site's code, so each restaurant gets a copy of the
// built page with its own title, description and address. The app itself is
// the same. A restaurant added later shows the general SipSync preview until
// the next deploy. This must never fail a deploy: on any problem the site
// ships with the general preview.
const fs = require('fs');
const path = require('path');

const API_URL = process.env.REACT_APP_API_URL || 'https://sipsync-backend-vo57.onrender.com/api';
const SITE = 'https://sipsync.tech';

const escapeHtml = (value) => String(value)
  .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Replacements are functions so a "$" in a name is never special.
function pageFor(template, restaurant) {
  const name = String(restaurant.name).trim();
  const url = `${SITE}/restaurant/${restaurant.restaurantId}`;
  const title = escapeHtml(`${name} wine list | SipSync`);
  const description = escapeHtml(`Browse the wine list at ${name}, prices included, and find the wine that fits your taste.`);
  const swap = (html, pattern, replacement) => {
    if (!pattern.test(html)) throw new Error(`index.html has no match for ${pattern}`);
    return html.replace(pattern, () => replacement);
  };
  let html = template;
  html = swap(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`);
  html = swap(html, /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/, `<meta name="description" content="${description}"/>`);
  html = swap(html, /<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${title}"/><meta property="og:url" content="${url}"/>`);
  html = swap(html, /<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${description}"/>`);
  return html;
}

async function loadRestaurants(fetchImpl = fetch, tries = 3, waitMs = 5000) {
  for (let i = 1; ; i++) {
    try {
      const response = await fetchImpl(`${API_URL}/restaurants`, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()).restaurants || [];
    } catch (error) {
      if (i >= tries) throw error;
      await new Promise(resolve => setTimeout(resolve, waitMs));
    }
  }
}

function writePages(buildDir, restaurants) {
  const template = fs.readFileSync(path.join(buildDir, 'index.html'), 'utf8');
  let count = 0;
  for (const restaurant of restaurants) {
    // The id becomes a folder name, so only plain ids are used.
    if (!restaurant.name || !/^[A-Za-z0-9_-]+$/.test(restaurant.restaurantId || '')) continue;
    const dir = path.join(buildDir, 'restaurant', restaurant.restaurantId);
    fs.mkdirSync(dir, { recursive: true });
    const html = pageFor(template, restaurant);
    fs.writeFileSync(path.join(dir, 'index.html'), html);
    // The host sends /restaurant/<id> to the general page unless this exists.
    fs.writeFileSync(`${dir}.html`, html);
    count++;
  }
  // Temporary: does the host serve a page saved without a file ending?
  if (restaurants.length) fs.writeFileSync(path.join(buildDir, 'restaurant', 'preview-check'), pageFor(template, { ...restaurants[0], name: 'Preview check' }));
  return count;
}

if (require.main === module) {
  loadRestaurants()
    .then(restaurants => console.log(`[previews] wrote ${writePages(path.join(__dirname, '..', 'build'), restaurants)} restaurant pages`))
    .catch(error => console.warn(`[previews] skipped, links use the general preview: ${error.message}`));
}

module.exports = { pageFor, writePages, loadRestaurants };
