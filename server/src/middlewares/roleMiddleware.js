const { AppError } = require('./errorHandler');

function roleMiddleware(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'Please sign in to continue.', 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          403,
          "You don't have permission to access this section.",
          'FORBIDDEN'
        )
      );
    }
    return next();
  };
}

module.exports = roleMiddleware;
