class AppError extends Error {
  constructor(statusCode, message, code = 'INTERNAL_ERROR', fieldErrors = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

function notFoundHandler(req, res, next) {
  next(new AppError(404, "We couldn't find the requested resource.", 'NOT_FOUND'));
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = err.statusCode || 500;
  let error = err.message || 'Something went wrong on our end. Please try again in a moment.';
  let code = err.code || 'INTERNAL_ERROR';
  let fieldErrors = err.fieldErrors || undefined;

  if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    error = 'Please check the submitted details and try again.';
    code = 'INVALID_JSON';
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    error = 'The submitted data is too large. Please shorten your input and try again.';
    code = 'PAYLOAD_TOO_LARGE';
  } else if (err.name === 'CastError') {
    statusCode = 404;
    error = "We couldn't find the requested booking or record.";
    code = 'NOT_FOUND';
  } else if (err.code === 11000) {
    statusCode = 409;
    const keys = Object.keys(err.keyPattern || {});
    if (keys.includes('email')) {
      error = 'An account with this email already exists. Please log in instead.';
      code = 'EMAIL_EXISTS';
      fieldErrors = { email: 'An account with this email already exists.' };
    } else {
      error = 'A record with these details already exists. Please try again.';
      code = 'DUPLICATE_KEY';
    }
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    error = 'Please check the highlighted fields and try again.';
    code = 'VALIDATION_ERROR';
    fieldErrors = {};
    for (const [key, detail] of Object.entries(err.errors || {})) {
      fieldErrors[key] = detail.message || 'Invalid value.';
    }
  } else if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    code = 'TOKEN_EXPIRED';
    error =
      err.isQRToken
        ? "This QR code has expired. Tap 'Refresh QR' to get a new one."
        : 'Your sign-in session has expired. Please log in again.';
  } else if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    code = 'INVALID_TOKEN';
    error =
      err.isQRToken
        ? "This QR code couldn't be verified. Tap 'Refresh QR' to get a new one."
        : "We couldn't verify your sign-in session. Please log in again.";
  } else if (code === 'ADAPTER_FAILURE') {
    statusCode = 500;
    error = "We couldn't complete your booking right now. Nothing was charged—please try again.";
  } else if (statusCode >= 500 && !err.isOperational) {
    statusCode = 500;
    code = 'INTERNAL_ERROR';
    error = 'Something went wrong on our end. Please try again in a moment.';
  }

  if (statusCode >= 500 && process.env.NODE_ENV !== 'test') {
    console.error('[ErrorHandler]', err);
  }

  const response = {
    success: false,
    code,
    error,
  };
  if (fieldErrors && Object.keys(fieldErrors).length > 0) {
    response.fieldErrors = fieldErrors;
  }

  return res.status(statusCode).json(response);
}

module.exports = { AppError, notFoundHandler, errorHandler };
