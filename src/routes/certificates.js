const express = require('express');
const store = require('../data/store');
const { requireScopes } = require('../middleware/auth');
const { notFound } = require('../utils/rfc7807');

const router = express.Router();

/**
 * API 2 -- GET /certificates/{reference}  [IRIMS -> us]  scope: certificate.read
 * Mirrors the public /verify page so RFDA can fetch or re-verify a
 * certificate already pushed via API 2. {reference} may be the
 * rnec_reference, rfda_reference, or the certificate_number itself.
 */
router.get('/certificates/:reference', requireScopes('certificate.read'), (req, res, next) => {
  const { reference } = req.params;

  let certNumber = store.certificateByReference.get(reference);
  if (!certNumber && store.certificates.has(reference)) certNumber = reference;
  if (!certNumber) {
    const application = store.findApplicationByAnyReference(reference);
    if (application) certNumber = store.certificateByReference.get(application.rnec_reference);
  }

  const certificate = certNumber ? store.certificates.get(certNumber) : undefined;
  if (!certificate) return next(notFound(`No certificate found for reference "${reference}".`));

  res.status(200).json(certificate);
});

module.exports = router;
