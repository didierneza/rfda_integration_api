const crypto = require('crypto');

/** SHA-256 hex digest of a Buffer/string -- used for document & certificate integrity. */
function sha256(bufferOrString) {
  return crypto.createHash('sha256').update(bufferOrString).digest('hex');
}

/** Constant-time HMAC-SHA256 verification for inbound webhooks (Flow/API 4). */
function verifyHmacSignature(payloadRawBody, signatureHeader, secret) {
  if (!signatureHeader) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(payloadRawBody)
    .digest('hex');
  const provided = signatureHeader.replace(/^sha256=/, '');
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(provided, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

module.exports = { sha256, verifyHmacSignature };
