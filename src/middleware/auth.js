const jwt = require('jsonwebtoken');
const config = require('../config');
const { unauthorized, forbidden } = require('../utils/rfc7807');

/**
 * requireScopes(...scopes) -- verifies the Bearer access token (issued by
 * POST /oauth/token, Flow 0 / API 4) and checks it carries every scope
 * listed. Each endpoint below is annotated in the briefing with the scope
 * it requires (application.read, certificate.write, ...).
 */
function requireScopes(...requiredScopes) {
  return (req, res, next) => {
    const header = req.get('authorization') || '';
    const [scheme, token] = header.split(' ');

    if (scheme !== 'Bearer' || !token) {
      return next(unauthorized('Missing or malformed Authorization: Bearer <token> header.'));
    }

    let claims;
    try {
      claims = jwt.verify(token, config.jwt.secret, { issuer: config.jwt.issuer });
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return next(unauthorized('Access token has expired.'));
      }
      return next(unauthorized('Access token is invalid.'));
    }

    const grantedScopes = String(claims.scope || '').split(' ').filter(Boolean);
    const missing = requiredScopes.filter((s) => !grantedScopes.includes(s));
    if (missing.length) {
      return next(forbidden(`Token is missing required scope(s): ${missing.join(', ')}.`));
    }

    req.auth = { clientId: claims.sub, scopes: grantedScopes };
    next();
  };
}

module.exports = { requireScopes };
