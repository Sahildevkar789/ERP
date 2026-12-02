function integerPaiseValidator(fieldName) {
  return {
    validator: Number.isInteger,
    message: `${fieldName} must be an integer value in paise`,
  };
}

module.exports = {
  integerPaiseValidator,
};
