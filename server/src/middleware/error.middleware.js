function notFoundHandler(req, res, next) {
  res.status(404).json({
    status: 'error',
    message: 'Route not found',
  });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const statusCode = err.statusCode || err.status || 500;
  const isServerError = statusCode >= 500;

  if (isServerError) {
    console.error(`[Error] ${req.method} ${req.originalUrl}:`, err.message);
  }

  res.status(statusCode).json({
    status: 'error',
    message: isServerError
      ? 'Internal server error'
      : err.message || 'Request failed',
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
