const express = require('express');
const store = require('../data/store');
const { requireScopes } = require('../middleware/auth');
const { notFound, forbidden, badRequest } = require('../utils/rfc7807');
const { sha256 } = require('../utils/hash');

const router = express.Router();

/**
 * Consumes the access_grant issued by POST /applications/consent-verify
 * (Flow 1) and confirms it authorises a pull of this exact reference.
 * Grants are single-use: once spent, they can't be replayed.
 */
function consumeAccessGrant(reference) {
  const header = 'x-access-grant';
  return (req, res, next) => {
    const grantToken = req.get(header);
    if (!grantToken) {
      return next(badRequest(`Missing ${header} header -- complete the Flow 1 consent OTP exchange first.`));
    }
    const grant = store.accessGrants.get(grantToken);
    if (!grant || Date.now() > grant.expiresAt) {
      return next(forbidden('Access grant is invalid or has expired.'));
    }
    if (grant.used) {
      return next(forbidden('Access grant has already been used.'));
    }

    const application = store.findApplicationByAnyReference(req.params.reference);
    if (!application) return next(notFound(`No application found for reference "${req.params.reference}".`));
    if (grant.reference !== application.rnec_reference) {
      return next(forbidden('Access grant does not authorise this reference.'));
    }

    grant.used = true;
    req.application = application;
    next();
  };
}

/**
 * API 1 -- Application details
 * GET /applications/{reference}  [IRIMS -> us]  scope: application.read
 * {reference} may be either the rnec_reference or the rfda_reference --
 * both point at the same underlying record (Correlation Keys table).
 */
router.get(
  '/applications/:reference',
  requireScopes('application.read'),
  consumeAccessGrant(),
  (req, res) => {
    res.status(200).json(req.application);
  }
);

/**
 * API 1 -- Document retrieval
 * GET /applications/{reference}/documents/{documentId}  [IRIMS -> us]
 * Returns file bytes directly, or a 302 to a short-lived signed URL --
 * this reference implementation streams bytes and sets the sha256 the
 * client can use to verify integrity against the manifest entry.
 */
router.get('/applications/:reference/documents/:documentId', requireScopes('application.read'), (req, res, next) => {
  const application = store.findApplicationByAnyReference(req.params.reference);
  if (!application) return next(notFound(`No application found for reference "${req.params.reference}".`));

  const key = `${application.rnec_reference}:${req.params.documentId}`;
  const doc = store.documents.get(key);
  if (!doc) return next(notFound(`No document "${req.params.documentId}" on this application.`));

  const digest = sha256(doc.bytes);
  res.set('Content-Type', doc.contentType);
  res.set('X-Content-SHA256', digest);
  res.status(200).send(doc.bytes);
});

module.exports = router;
