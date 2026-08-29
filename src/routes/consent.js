const express = require('express');
const crypto = require('crypto');
const { v4: uuid } = require('uuid');
const config = require('../config');
const store = require('../data/store');
const { requireScopes } = require('../middleware/auth');
const { badRequest, notFound, unauthorized } = require('../utils/rfc7807');

const router = express.Router();

function generateOtp() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

function maskEmail(email) {
  const [user, domain] = String(email).split('@');
  if (!domain) return '***';
  const visible = user.slice(0, 1);
  return `${visible}${'*'.repeat(Math.max(user.length - 1, 3))}@${domain}`;
}

/**
 * API 1 -- Flow 1 (step 1)
 * POST /applications/consent-request  [IRIMS -> us]
 * The applicant authorises each share with an OTP sent to their D-RNEC
 * email; nothing is released without it.
 */
router.post('/applications/consent-request', requireScopes('application.read'), (req, res, next) => {
  const { reference } = req.body || {};
  if (!reference) return next(badRequest('reference is required.'));

  const application = store.findApplicationByAnyReference(reference);
  if (!application) return next(notFound(`No application found for reference "${reference}".`));

  const requestId = uuid();
  const otp = generateOtp();
  const email = application.principal_investigator?.email || 'unknown@d-rnec.rw';

  store.consentRequests.set(requestId, {
    requestId,
    reference: application.rnec_reference,
    otp,
    verified: false,
    createdAt: Date.now(),
    expiresAt: Date.now() + config.otpTtlSeconds * 1000
  });

  // In production this triggers a real email send; the OTP is logged here
  // only because this is a sandbox/demo build.
  // eslint-disable-next-line no-console
  console.log(`[consent] OTP for ${application.rnec_reference} (request ${requestId}): ${otp}`);

  res.status(200).json({
    request_id: requestId,
    otp_sent_to: maskEmail(email)
  });
});

/**
 * API 1 -- Flow 1 (step 2)
 * POST /applications/consent-verify  [IRIMS -> us]
 * Exchanges a verified OTP for a short-lived access_grant that authorises
 * one pull of the application's data via GET /applications/{reference}.
 */
router.post('/applications/consent-verify', requireScopes('application.read'), (req, res, next) => {
  const { request_id, otp } = req.body || {};
  if (!request_id || !otp) return next(badRequest('request_id and otp are required.'));

  const consentRequest = store.consentRequests.get(request_id);
  if (!consentRequest) return next(notFound(`No consent request found for id "${request_id}".`));

  if (Date.now() > consentRequest.expiresAt) {
    return next(unauthorized('OTP has expired; request a new consent-request.'));
  }
  if (consentRequest.otp !== String(otp)) {
    return next(unauthorized('Incorrect OTP.'));
  }

  consentRequest.verified = true;
  const accessGrant = uuid();
  store.accessGrants.set(accessGrant, {
    reference: consentRequest.reference,
    createdAt: Date.now(),
    expiresAt: Date.now() + config.accessGrantTtlSeconds * 1000,
    used: false
  });

  res.status(200).json({ access_grant: accessGrant });
});

module.exports = router;
