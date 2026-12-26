const fs = require('fs');
const path = require('path');
const multer = require('multer');
require('dotenv').config();

const uploadDir = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `dish-${unique}${ext}`);
  }
});

const allowedMime = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const maxSize = Number(process.env.MAX_FILE_SIZE_MB || 5) * 1024 * 1024;

const uploadMenuImage = multer({
  storage,
  limits: { fileSize: maxSize },
  fileFilter: (_req, file, cb) => {
    if (!allowedMime.has(file.mimetype)) {
      return cb(new Error('Only JPEG, PNG, WEBP, and GIF images are allowed.'));
    }
    cb(null, true);
  }
});

module.exports = { uploadMenuImage, uploadDir };
