const express = require('express');
const store = require('../data/store');
const irimsClient = require('../services/irimsClient');
const { idempotent } = require('../middleware/idempotency');
const { badRequest, conflict } = require('../utils/rfc7807');

const router = express.Router();

/**
 * These two routes are D-RNEC-internal -- they represent "the chair records
 * a decision" (the trigger described in Flow 2/3), not something IRIMS
 * calls. Recording locally, then relaying to IRIMS with the exact payload
 * shape from API 2, keeps our own store and IRIMS's in sync even if the
 * outbound push has to be retried later.
 */

const DECISION_VALUES = new Set(['pending', 'approved', 'conditional', 'suspended', 'withdrawn', 'expired', 'rejected']);

function validateDecisionBody(body) {
  const required = ['rnec_reference', 'rfda_reference', 'decision', 'decision_version', 'clearance_status', 'decided_at'];
  const missing = required.filter((k) => body[k] === undefined || body[k] === null);
  if (missing.length) throw badRequest(`Missing required field(s): ${missing.join(', ')}.`);
  if (!DECISION_VALUES.has(body.decision)) {
    throw badRequest(`decision must be one of: ${[...DECISION_VALUES].join(', ')}.`);
  }
  if (!Number.isInteger(body.decision_version) || body.decision_version < 1) {
    throw badRequest('decision_version must be a positive integer.');
  }
}

/**
 * API 2 Option A -- decision only, updatable.
 * Upsert -- idempotent on (rnec_reference, decision_version): re-pushing
 * the same version returns the same stored record instead of erroring.
 */
router.post('/internal/ethical-clearance-decisions', async (req, res, next) => {
  try {
    validateDecisionBody(req.body);
    const { rnec_reference: rnecRef, decision_version: version } = req.body;

    const history = store.decisions.get(rnecRef) || [];
    const existing = history.find((d) => d.decision_version === version);
    if (existing && JSON.stringify(existing) !== JSON.stringify(req.body)) {
      return next(conflict(`decision_version ${version} for ${rnecRef} already exists with different content.`));
    }
    if (!existing) {
      history.push(req.body);
      history.sort((a, b) => a.decision_version - b.decision_version);
      store.decisions.set(rnecRef, history);
    }

    const irimsResponse = await irimsClient.pushDecision(req.body);
    res.status(202).json({ received: true, irims: irimsResponse });
  } catch (err) {
    next(err);
  }
});

function validateCertificateBody(body) {
  validateDecisionBody(body);
  const cert = body.certificate;
  if (!cert) throw badRequest('certificate object is required for Option B.');
  const required = ['certificate_number', 'issued_at', 'expires_at', 'status', 'pdf'];
  const missing = required.filter((k) => cert[k] === undefined || cert[k] === null);
  if (missing.length) throw badRequest(`Missing required certificate field(s): ${missing.join(', ')}.`);
  if (!cert.pdf.sha256) throw badRequest('certificate.pdf.sha256 is required for integrity verification.');
}

/**
 * API 2 Option B -- decision + signed certificate artefact.
 * Idempotent by certificate_number, additionally guarded by the
 * Idempotency-Key header via the `idempotent` middleware.
 */
router.post('/internal/ethical-clearances', idempotent('internal.ethical-clearances'), async (req, res, next) => {
  try {
    validateCertificateBody(req.body);
    const { rnec_reference: rnecRef, certificate } = req.body;

    store.certificates.set(certificate.certificate_number, certificate);
    store.certificateByReference.set(rnecRef, certificate.certificate_number);

    const idempotencyKey = req.get('Idempotency-Key') || certificate.certificate_number;
    const irimsResponse = await irimsClient.pushCertificate(req.body, idempotencyKey);

    res.status(202).json({
      received: true,
      irims_reference: irimsResponse.irims_reference || req.body.rfda_reference,
      irims: irimsResponse
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
