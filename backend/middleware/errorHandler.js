const multer = require('multer');

function notFoundHandler(req, res) {
  res.status(404).json({ success: false, message: `Route not found: ${req.originalUrl}` });
}

function errorHandler(err, _req, res, _next) {
  console.error('Error:', err);

  if (err instanceof multer.MulterError) {
    return res.status(400).json({ success: false, message: `Upload error: ${err.message}` });
  }

  if (err.message && err.message.includes('Only JPEG, PNG, WEBP')) {
    return res.status(400).json({ success: false, message: err.message });
  }

  const status = err.status || 500;
  res.status(status).json({
    success: false,
    message: process.env.NODE_ENV === 'production' && status === 500
      ? 'Internal server error.'
      : err.message || 'Internal server error.'
  });
}

module.exports = { notFoundHandler, errorHandler };
