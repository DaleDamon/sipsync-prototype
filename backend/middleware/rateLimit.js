// Minimal in-memory fixed-window rate limiter (Phase 0.5).
// The backend runs as a single instance, so per-process counters are
// sufficient; keys are the client IP and path unless keyBy says otherwise.

// keyBy(req) replaces the default key (the caller's address and path), for
// limits that must hold however many addresses the requests come from.
const rateLimit = ({ windowMs, max, keyBy, message } = {}) => {
  const hits = new Map();

  return (req, res, next) => {
    const now = Date.now();

    // Opportunistic cleanup so the map cannot grow without bound
    if (hits.size > 5000) {
      for (const [k, v] of hits) {
        if (now - v.start >= windowMs) hits.delete(k);
      }
    }

    const key = keyBy ? keyBy(req) : `${req.ip}:${req.baseUrl || ''}${req.path || ''}`;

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
    next();
  };
};

module.exports = { rateLimit };
