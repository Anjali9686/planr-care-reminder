class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
  }
}

function notFoundHandler(req, res, next) {
  if (req.path.startsWith('/api/')) {
    return next(new AppError(`API endpoint not found: ${req.method} ${req.originalUrl}`, 404));
  }
  return next();
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || 500;
  let message = err.isOperational ? err.message : 'An internal server error occurred.';

  if (err && err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Invalid JSON request body.';
  } else if (err && err.code === 'ERR_SQLITE_ERROR') {
    if (String(err.message).includes('UNIQUE')) {
      statusCode = 409;
      message = 'A record with that value already exists.';
    } else if (String(err.message).includes('FOREIGN KEY') || String(err.message).includes('CHECK')) {
      statusCode = 400;
      message = 'Invalid reference or field constraint.';
    }
  }

  if (statusCode >= 500) {
    console.error('[Error]', err);
  }

  res.status(statusCode).json({
    success: false,
    message
  });
}

module.exports = {
  AppError,
  notFoundHandler,
  errorHandler
};
