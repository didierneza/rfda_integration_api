const config = require('../config');
const { upstream } = require('../utils/rfc7807');

let cachedToken = null; // { token, expiresAt }

async function getOutboundToken() {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 5000) {
    return cachedToken.token;
  }
  let res;
  try {
    res = await fetch(`${config.irims.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'client_credentials',
        client_id: config.irims.clientId,
        client_secret: config.irims.clientSecret,
        scope: 'certificate.write'
      })
    });
  } catch (err) {
    throw upstream(`Could not reach IRIMS at ${config.irims.baseUrl}: ${err.message}`);
  }
  if (!res.ok) throw upstream(`IRIMS token request failed with status ${res.status}.`);
  const data = await res.json();
  cachedToken = { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return cachedToken.token;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * POST with retry + exponential backoff. API 2 Option B is explicit that
 * pushes are "retried with backoff" against the Idempotency-Key, so retries
 * are safe to repeat verbatim.
 */
async function postWithRetry(path, body, { idempotencyKey, maxAttempts = 4 } = {}) {
  const token = await getOutboundToken();
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(`${config.irims.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {})
        },
        body: JSON.stringify(body)
      });

      if (res.status >= 500 && attempt < maxAttempts) {
        await sleep(2 ** attempt * 250); // 500ms, 1s, 2s, ...
        continue;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw upstream(`IRIMS rejected the push (status ${res.status}): ${JSON.stringify(data)}`);
      return data;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await sleep(2 ** attempt * 250);
      }
    }
  }
  if (lastError && lastError.status) throw lastError; // already a ProblemError
  throw upstream(
    `IRIMS push to ${path} failed after ${maxAttempts} attempt(s): ${lastError ? lastError.message : 'unknown error'}.`
  );
}

/** API 2 Option A -- POST /ethical-clearance-decisions [us -> IRIMS] */
function pushDecision(decisionPayload) {
  const idempotencyKey = `${decisionPayload.rnec_reference}:v${decisionPayload.decision_version}`;
  return postWithRetry('/ethical-clearance-decisions', decisionPayload, { idempotencyKey });
}

/** API 2 Option B -- POST /ethical-clearances [us -> IRIMS] */
function pushCertificate(certificatePayload, idempotencyKey) {
  return postWithRetry('/ethical-clearances', certificatePayload, {
    idempotencyKey: idempotencyKey || certificatePayload.certificate.certificate_number
  });
}

module.exports = { pushDecision, pushCertificate };
