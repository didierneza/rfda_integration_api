require('dotenv').config();

module.exports = {
  port: process.env.PORT || 3000,
  // The briefing's Base URL is https://drnec.streamlinexperts.rw/api/integration/v1
  // -- everything below is mounted under this prefix.
  basePath: process.env.BASE_PATH || '/api/integration/v1',

  jwt: {
    secret: process.env.JWT_SECRET || 'dev-only-change-me',
    issuer: process.env.JWT_ISSUER || 'd-rnec',
    // "short-lived scoped bearer" per Flow 0
    accessTokenTtlSeconds: Number(process.env.ACCESS_TOKEN_TTL || 900) // 15 min
  },

  // Registered OAuth2 clients (client-credentials grant). In production this
  // would live in a database with hashed secrets, not in source.
  clients: [
    {
      clientId: process.env.IRIMS_CLIENT_ID || 'irims-sandbox',
      clientSecret: process.env.IRIMS_CLIENT_SECRET || 'irims-sandbox-secret',
      allowedScopes: [
        'application.read',
        'certificate.read',
        'postapproval.read',
        'postapproval.write'
      ]
    }
  ],

  // Outbound calls WE make to IRIMS (API 2, Option A / B) -- "us -> IRIMS"
  // per the briefing's direction column.
  irims: {
    baseUrl: process.env.IRIMS_BASE_URL || 'https://irims.rfda.gov.rw/api/v1',
    clientId: process.env.OUR_IRIMS_CLIENT_ID || 'd-rnec',
    clientSecret: process.env.OUR_IRIMS_CLIENT_SECRET || 'd-rnec-secret',
    webhookHmacSecret: process.env.IRIMS_WEBHOOK_SECRET || 'dev-webhook-secret'
  },

  // Consent OTPs (Flow 1) expire quickly -- they gate a single data release.
  otpTtlSeconds: Number(process.env.OTP_TTL || 600), // 10 min
  accessGrantTtlSeconds: Number(process.env.ACCESS_GRANT_TTL || 1800) // 30 min
};
