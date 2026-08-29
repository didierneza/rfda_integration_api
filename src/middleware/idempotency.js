const store = require('../data/store');

/**
 * Generic Idempotency-Key replay guard. API 2 Option B explicitly requires
 * "Idempotent by certificate_number with an Idempotency-Key header; retried
 * with backoff." Attach this ahead of a route; if the same key is replayed
 * for the same route, the originally recorded response is re-served instead
 * of re-running the handler.
 */
function idempotent(routeName) {
  return (req, res, next) => {
    const key = req.get('Idempotency-Key');
    if (!key) return next(); // header is optional on routes that don't require it

    const cacheKey = `${routeName}:${key}`;
    const cached = store.idempotencyCache.get(cacheKey);
    if (cached) {
      res.set('Idempotent-Replay', 'true');
      return res.status(cached.status).json(cached.body);
    }

    // Wrap res.json so the first real response gets cached for replay.
    const originalJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode < 500) {
        store.idempotencyCache.set(cacheKey, { status: res.statusCode, body });
      }
      return originalJson(body);
    };
    next();
  };
}

module.exports = { idempotent };
