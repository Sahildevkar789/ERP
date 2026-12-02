const env = require('../config/environment');

function requestLogger(req, res, next) {
  if (env.NODE_ENV === 'test') {
    return next();
  }

  const start = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - start;
    // Log only safe request metadata; never log headers, cookies, tokens, or bodies
    const safePath = req.originalUrl.split('?')[0];
    console.info(
      `[${new Date().toISOString()}] ${req.method} ${safePath} ${res.statusCode} ${durationMs}ms`
    );
  });

  return next();
}

module.exports = requestLogger;
