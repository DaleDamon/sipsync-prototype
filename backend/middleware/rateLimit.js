// Minimal in-memory fixed-window rate limiter (Phase 0.5).
// The backend runs as a single instance, so per-process counters are
// sufficient; keys are the visitor's address and path unless keyBy says otherwise.

// The visitor's own address. On Render every request arrives through
// Cloudflare and then one of many internal proxies, so req.ip is the proxy's
// address and changes from one request to the next. Cloudflare names the
// visitor in CF-Connecting-IP and overwrites whatever the visitor sent there.
// One home or phone on IPv6 holds a whole /64 of addresses, so those count
// as one visitor.
const clientAddress = (req) => {
  const address = String(req.headers['cf-connecting-ip'] || req.ip || 'unknown').trim();
  if (!address.includes(':') || address.includes('.')) return address;
  const [head, tail = ''] = address.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const gap = address.includes('::') ? 8 - left.length - right.length : 0;
  return [...left, ...Array(Math.max(gap, 0)).fill('0'), ...right]
    .slice(0, 4).map((part) => parseInt(part, 16).toString(16)).join(':');
};

// keyBy(req) replaces the default key (the caller's address and path), for
// limits that must hold however many addresses the requests come from.
// skip(req) names requests the limit does not count.
// missesOnly counts only the requests that found nothing (404), all under one
// count for the visitor: for codes and links that could be guessed. A table of
// friends on one Wi-Fi using a real code is never slowed by it.
const rateLimit = ({ windowMs, max, keyBy, skip, missesOnly, message } = {}) => {
  const hits = new Map();

  return (req, res, next) => {
    if (skip && skip(req)) return next();
    const now = Date.now();

    // Opportunistic cleanup so the map cannot grow without bound
    if (hits.size > 5000) {
      for (const [k, v] of hits) {
        if (now - v.start >= windowMs) hits.delete(k);
      }
    }

    const key = keyBy ? keyBy(req) : missesOnly ? clientAddress(req) : `${clientAddress(req)}:${req.baseUrl || ''}${req.path || ''}`;

    let entry = hits.get(key);
    if (!entry || now - entry.start >= windowMs) {
      entry = { start: now, count: 0 };
      hits.set(key, entry);
    }
    entry.count += 1;

    if (entry.count > max) {
      return res.status(429).json({
        error: message || 'Too many requests. Please try again later.',
      });
    }
    // Counted up front, so many at once can't slip through, and given back
    // when the answer wasn't a miss.
    if (missesOnly) res.on('finish', () => { if (res.statusCode !== 404) entry.count -= 1; });
    next();
  };
};

module.exports = { rateLimit, clientAddress };
