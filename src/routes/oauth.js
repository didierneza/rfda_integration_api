const express = require('express');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { badRequest, unauthorized } = require('../utils/rfc7807');

const router = express.Router();

/**
 * API 4 -- Authentication (Flow 0)
 * POST /oauth/token  [IRIMS -> us]
 * OAuth2 "client_credentials" grant. Each system is a scoped client of the
 * other; the response is a short-lived, scoped bearer token sent as
 * Authorization: Bearer <token> on every subsequent call.
 */
router.post('/oauth/token', (req, res, next) => {
  const { grant_type, client_id, client_secret, scope } = req.body || {};

  if (grant_type !== 'client_credentials') {
    return next(badRequest('grant_type must be "client_credentials".'));
  }
  if (!client_id || !client_secret) {
    return next(badRequest('client_id and client_secret are required.'));
  }

  const client = config.clients.find((c) => c.clientId === client_id);
  if (!client || client.clientSecret !== client_secret) {
    return next(unauthorized('Unknown client_id or invalid client_secret.'));
  }

  const requested = scope ? String(scope).split(' ').filter(Boolean) : client.allowedScopes;
  const granted = requested.filter((s) => client.allowedScopes.includes(s));
  if (requested.length && granted.length === 0) {
    return next(badRequest('None of the requested scopes are allowed for this client.'));
  }

  const expiresIn = config.jwt.accessTokenTtlSeconds;
  const token = jwt.sign(
    { sub: client.clientId, scope: granted.join(' ') },
    config.jwt.secret,
    { issuer: config.jwt.issuer, expiresIn }
  );

  res.status(200).json({
    access_token: token,
    token_type: 'Bearer',
    expires_in: expiresIn,
    scope: granted.join(' ')
  });
});

module.exports = router;
