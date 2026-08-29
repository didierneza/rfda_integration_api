/**
 * RFC 7807 "Problem Details for HTTP APIs" -- every error response in this
 * integration uses this shape, per the briefing's "RFC 7807 errors" pillar.
 */
class ProblemError extends Error {
  constructor({ status, title, detail, type, errors }) {
    super(detail || title);
    this.status = status;
    this.title = title;
    this.detail = detail;
    this.type = type || `https://drnec.streamlinexperts.rw/problems/${slug(title)}`;
    this.errors = errors; // optional field-level validation detail
  }
}

function slug(title) {
  return String(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

const badRequest = (detail, errors) =>
  new ProblemError({ status: 400, title: 'Bad Request', detail, errors });

const unauthorized = (detail) =>
  new ProblemError({ status: 401, title: 'Unauthorized', detail });

const forbidden = (detail) =>
  new ProblemError({ status: 403, title: 'Forbidden', detail });

const notFound = (detail) =>
  new ProblemError({ status: 404, title: 'Not Found', detail });

const conflict = (detail) =>
  new ProblemError({ status: 409, title: 'Conflict', detail });

const unprocessable = (detail, errors) =>
  new ProblemError({ status: 422, title: 'Unprocessable Entity', detail, errors });

const upstream = (detail) =>
  new ProblemError({ status: 502, title: 'Upstream Error', detail });

function toProblemJson(err, instance) {
  if (err instanceof ProblemError) {
    return {
      status: err.status,
      body: {
        type: err.type,
        title: err.title,
        status: err.status,
        detail: err.detail,
        instance,
        ...(err.errors ? { errors: err.errors } : {})
      }
    };
  }
  // Unexpected error -- never leak internals, but keep the shape consistent.
  return {
    status: 500,
    body: {
      type: 'https://drnec.streamlinexperts.rw/problems/internal-server-error',
      title: 'Internal Server Error',
      status: 500,
      detail: 'An unexpected error occurred.',
      instance
    }
  };
}

module.exports = {
  ProblemError,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  conflict,
  unprocessable,
  upstream,
  toProblemJson
};
