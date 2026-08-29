const express = require('express');
const config = require('../config');
const { verifyHmacSignature } = require('../utils/hash');
const { unauthorized, badRequest } = require('../utils/rfc7807');

const router = express.Router();

/**
 * Inbound HMAC webhook receiver -- listed under API 4's build item
 * ("outbound HTTP client + inbound HMAC webhook receiver"). Handles events
 * IRIMS may push at us, e.g. an eventual decision.updated acknowledgement.
 * Requires the raw body, so this route is mounted with express.raw() in
 * app.js ahead of the JSON body parser.
 */
router.post('/', (req, res, next) => {
  const signature = req.get('X-Signature');
  const rawBody = req.body; // Buffer, thanks to express.raw()

  if (!verifyHmacSignature(rawBody, signature, config.irims.webhookHmacSecret)) {
    return next(unauthorized('Invalid webhook signature.'));
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return next(badRequest('Webhook payload is not valid JSON.'));
  }

  // eslint-disable-next-line no-console
  console.log('[webhook] received from IRIMS:', event.type || '(untyped event)', event);

  // Dispatch by event.type here (decision.updated, certificate.issued, ...)
  // as those integrations are implemented.

  res.status(202).json({ received: true });
});

module.exports = router;
