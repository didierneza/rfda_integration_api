const express = require('express');
const morgan = require('morgan');
const config = require('./config');

const oauthRoutes = require('./routes/oauth');
const consentRoutes = require('./routes/consent');
const applicationRoutes = require('./routes/applications');
const certificateRoutes = require('./routes/certificates');
const reportRoutes = require('./routes/reports');
const internalRoutes = require('./routes/internal');
const webhookRoutes = require('./routes/webhooks');

const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const app = express();

app.disable('x-powered-by');
app.use(morgan(process.env.NODE_ENV === 'test' ? 'tiny' : 'dev'));

// The webhook route needs the raw body for HMAC verification, so its raw
// parser is scoped to that exact path only -- everything else uses the
// normal JSON parser registered below.
app.use(`${config.basePath}/webhooks/irims`, express.raw({ type: 'application/json' }), webhookRoutes);

app.use(express.json({ limit: '10mb' }));

app.get('/healthz', (req, res) => res.status(200).json({ status: 'ok' }));

// Everything below lives under the briefing's Base URL path,
// e.g. https://drnec.streamlinexperts.rw/api/integration/v1
const api = express.Router();
api.use(oauthRoutes);
api.use(consentRoutes);
api.use(applicationRoutes);
api.use(certificateRoutes);
api.use(reportRoutes);
api.use(internalRoutes);
app.use(config.basePath, api);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
