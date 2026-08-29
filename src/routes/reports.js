const express = require('express');
const store = require('../data/store');
const { requireScopes } = require('../middleware/auth');
const { badRequest, notFound } = require('../utils/rfc7807');

const router = express.Router();

const REPORT_TYPES = ['progress_report', 'sae', 'deviation', 'study_closure', 'amendment_notice'];
const SAE_SEVERITIES = ['mild', 'moderate', 'serious', 'life_threatening', 'death'];

function validateReportBody(body) {
  const required = ['report_id', 'rnec_reference', 'rfda_reference', 'type', 'reported_at', 'reporter', 'summary'];
  const missing = required.filter((k) => body[k] === undefined || body[k] === null);
  if (missing.length) throw badRequest(`Missing required field(s): ${missing.join(', ')}.`);
  if (!REPORT_TYPES.includes(body.type)) {
    throw badRequest(`type must be one of: ${REPORT_TYPES.join(', ')}.`);
  }
  if (body.type === 'sae' && !SAE_SEVERITIES.includes(body.severity)) {
    throw badRequest(`SAE reports require severity to be one of: ${SAE_SEVERITIES.join(', ')}.`);
  }
}

/**
 * API 3 -- POST /applications/{reference}/reports  [IRIMS -> us]  scope: postapproval.write
 * One shared envelope for progress_report | sae | deviation | study_closure
 * | amendment_notice. Idempotent by report_id -- a resubmission with the
 * same report_id updates the stored record rather than duplicating it.
 *
 * NOTE on deadlines: SAE deadlines (7 / 8 calendar days) run in calendar
 * days, unlike most other GDL/008 deadlines which run in working days --
 * any reminder/escalation job built on top of this store must not conflate
 * the two clocks.
 */
router.post('/applications/:reference/reports', requireScopes('postapproval.write'), (req, res, next) => {
  const application = store.findApplicationByAnyReference(req.params.reference);
  if (!application) return next(notFound(`No application found for reference "${req.params.reference}".`));

  try {
    validateReportBody(req.body);
  } catch (err) {
    return next(err);
  }

  const report = { ...req.body, received_at: new Date().toISOString() };
  store.reports.set(report.report_id, report);

  const list = store.reportsByApplication.get(application.rnec_reference) || [];
  if (!list.includes(report.report_id)) {
    list.push(report.report_id);
    store.reportsByApplication.set(application.rnec_reference, list);
  }

  res.status(202).json({ received: true, report_id: report.report_id });
});

/**
 * API 3 -- GET /applications/{reference}/reports  [IRIMS -> us]  scope: postapproval.read
 * Lists every report captured against a study, optionally filtered by type.
 */
router.get('/applications/:reference/reports', requireScopes('postapproval.read'), (req, res, next) => {
  const application = store.findApplicationByAnyReference(req.params.reference);
  if (!application) return next(notFound(`No application found for reference "${req.params.reference}".`));

  const ids = store.reportsByApplication.get(application.rnec_reference) || [];
  let list = ids.map((id) => store.reports.get(id));
  if (req.query.type) list = list.filter((r) => r.type === req.query.type);

  res.status(200).json({ reference: application.rnec_reference, reports: list });
});

/**
 * API 3 -- GET /applications/{reference}/reports/{report_id}  [IRIMS -> us]  scope: postapproval.read
 */
router.get('/applications/:reference/reports/:reportId', requireScopes('postapproval.read'), (req, res, next) => {
  const application = store.findApplicationByAnyReference(req.params.reference);
  if (!application) return next(notFound(`No application found for reference "${req.params.reference}".`));

  const report = store.reports.get(req.params.reportId);
  if (!report || report.rnec_reference !== application.rnec_reference) {
    return next(notFound(`No report "${req.params.reportId}" on this application.`));
  }

  res.status(200).json(report);
});

module.exports = router;
