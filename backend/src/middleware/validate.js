const { validationResult } = require("express-validator");

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errorMessages = errors.array().map((err) => err.msg);
    const err = new Error(errorMessages.join(", "));
    err.statusCode = 400;
    return next(err);
  }
  next();
};

module.exports = validate;
