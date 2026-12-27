const { AppError } = require('./errorHandler');

function validate(schema, source = 'body') {
  return (req, res, next) => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      const fieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.') || 'form';
        if (!fieldErrors[key]) {
          fieldErrors[key] = issue.message;
        }
      }
      return next(
        new AppError(
          400,
          'Please check the highlighted fields and try again.',
          'VALIDATION_ERROR',
          fieldErrors
        )
      );
    }
    req[source] = parsed.data;
    return next();
  };
}

module.exports = validate;
