'use strict';

const { AppError } = require('../utils/AppError');

function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      const err = new AppError('Validation failed', 400, 'VALIDATION_ERROR');
      err.details = parsed.error.flatten();
      return next(err);
    }
    req[source] = parsed.data;
    next();
  };
}

module.exports = { validate };
