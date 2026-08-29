const { toProblemJson } = require('../utils/rfc7807');

function notFoundHandler(req, res, next) {
  res.status(404);
  res.type('application/problem+json');
  return res.json({
    type: 'https://drnec.streamlinexperts.rw/problems/not-found',
    title: 'Not Found',
    status: 404,
    detail: `No route matches ${req.method} ${req.originalUrl}`,
    instance: req.originalUrl
  });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const { status, body } = toProblemJson(err, req.originalUrl);
  if (status >= 500) {
    // eslint-disable-next-line no-console
    console.error(err);
  }
  res.status(status);
  res.type('application/problem+json');
  res.json(body);
}

module.exports = { notFoundHandler, errorHandler };
