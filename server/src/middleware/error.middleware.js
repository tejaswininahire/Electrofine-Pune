function notFoundHandler(req, res, next) {
  res.status(404).json({
    status: 'error',
    message: 'Route not found',
  });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const statusCode = err.statusCode || err.status || 500;
  const isServerError = statusCode >= 500;

  if (isServerError) {
    console.error(`[Error] ${req.method} ${req.originalUrl}:`, err.message);
  }

  let clientMessage = err.message || 'Request failed';
  if (isServerError) {
    clientMessage = 'Internal server error';
  } else if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && statusCode === 400)) {
    clientMessage = 'Invalid JSON request payload.';
  } else if (err.type === 'entity.too.large' || statusCode === 413) {
    clientMessage = 'Request payload exceeds allowed size limit.';
  }

  return res.status(statusCode).json({
    status: 'error',
    message: clientMessage,
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
