// Runs after the build. Apps that preview links (Messages, Instagram,
// Facebook) don't run the site's code, so each restaurant gets a copy of the
// built page with its own title, description and address. The app itself is
// the same. The host only serves these at /restaurant/<id>.html (the plain
// address gets the general page), so Share sends that one. A restaurant added later shows the general SipSync preview until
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
  const url = `${SITE}/restaurant/${restaurant.restaurantId}.html`;
  const title = escapeHtml(`${name} wine list | SipSync`);
  const description = escapeHtml(`Browse the wine list at ${name}, prices included, and find the wine that fits your taste.`);
  const swap = (html, pattern, replacement) => {
    if (!pattern.test(html)) throw new Error(`index.html has no match for ${pattern}`);
    return html.replace(pattern, () => replacement);
  };
  let html = template;
  html = swap(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`);
  html = swap(html, /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/, `<meta name="description" content="${description}"/>`);
  html = swap(html, /<\/title>/, `</title><link rel="canonical" href="${url}"/>`);
  html = swap(html, /<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${title}"/><meta property="og:url" content="${url}"/>`);
  html = swap(html, /<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${description}"/>`);
  return html;
}

// The list of pages for search engines (public/robots.txt points here).
function sitemapFor(restaurants) {
  const entry = (address, changedAt) => {
    const day = /^\d{4}-\d{2}-\d{2}/.exec(changedAt || '');
    return `  <url><loc>${SITE}${address}</loc>${day ? `<lastmod>${day[0]}</lastmod>` : ''}</url>`;
  };
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...['/', '/map', '/about', '/privacy', '/terms'].map((address) => entry(address)),
    ...restaurants.map((r) => entry(`/restaurant/${r.restaurantId}.html`, r.lastUpdated)),
    '</urlset>', '',
  ].join('\n');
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
  // The host answers a missing .html address with this file, so a link to a
  // restaurant without a page still opens the app.
  fs.writeFileSync(path.join(buildDir, '404.html'), template);
  const folder = path.join(buildDir, 'restaurant');
  fs.mkdirSync(folder, { recursive: true });
  // The id becomes a file name, so only plain ids are used.
  const listed = restaurants.filter((r) => r.name && /^[A-Za-z0-9_-]+$/.test(r.restaurantId || ''));
  for (const restaurant of listed) {
    fs.writeFileSync(path.join(folder, `${restaurant.restaurantId}.html`), pageFor(template, restaurant));
  }
  fs.writeFileSync(path.join(buildDir, 'sitemap.xml'), sitemapFor(listed));
  return listed.length;
}

if (require.main === module) {
  const build = path.join(__dirname, '..', 'build');
  Promise.resolve()
    .then(() => writePages(build, [])) // 404.html and a site map are needed even if the list can't be read
    .then(() => loadRestaurants())
    .then(restaurants => console.log(`[previews] wrote ${writePages(build, restaurants)} restaurant pages`))
    .catch(error => console.warn(`[previews] skipped, links use the general preview: ${error.message}`));
}

module.exports = { pageFor, writePages, loadRestaurants };
