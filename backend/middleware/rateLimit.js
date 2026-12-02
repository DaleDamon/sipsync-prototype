// Minimal in-memory fixed-window rate limiter (Phase 0.5).
// The backend runs as a single instance, so per-process counters are
// sufficient; keys are client IP plus an optional per-account component.

const rateLimit = ({ windowMs, max, keyByPhone = false, message } = {}) => {
  const hits = new Map();

  return (req, res, next) => {
    const now = Date.now();

    // Opportunistic cleanup so the map cannot grow without bound
    if (hits.size > 5000) {
      for (const [k, v] of hits) {
        if (now - v.start >= windowMs) hits.delete(k);
      }
    }

    let key = `${req.ip}:${req.baseUrl || ''}${req.path || ''}`;
    if (keyByPhone && req.body && req.body.phoneNumber) {
      key += `:${req.body.phoneNumber}`;
    }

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
