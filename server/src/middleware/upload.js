const fs = require('fs');
const path = require('path');
const multer = require('multer');
const ApiError = require('../utils/ApiError');
const { generateRandomToken } = require('../utils/crypto');

const PRODUCT_UPLOAD_DIR = path.resolve(__dirname, '../../uploads/products');
const EXPENSE_UPLOAD_DIR = path.resolve(__dirname, '../../uploads/expenses');
const ASSISTANT_UPLOAD_DIR = path.resolve(__dirname, '../../uploads/assistant');
fs.mkdirSync(PRODUCT_UPLOAD_DIR, { recursive: true });
fs.mkdirSync(EXPENSE_UPLOAD_DIR, { recursive: true });
fs.mkdirSync(ASSISTANT_UPLOAD_DIR, { recursive: true });

const ALLOWED_IMAGE_MIME = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
]);

const imageStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, PRODUCT_UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = ALLOWED_IMAGE_MIME.get(file.mimetype);
    if (!ext) {
      return cb(new ApiError(400, 'Unsupported image type'));
    }
    return cb(null, `${Date.now()}-${generateRandomToken(10)}${ext}`);
  },
});

const uploadProductImage = multer({
  storage: imageStorage,
  limits: {
    fileSize: 2 * 1024 * 1024, // 2 MB max
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
      return cb(
        new ApiError(400, 'Only JPEG, PNG, and WebP images are allowed')
      );
    }
    return cb(null, true);
  },
});

const uploadCsvMemory = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB max
  },
  fileFilter: (_req, file, cb) => {
    const isCsv =
      file.mimetype === 'text/csv' ||
      file.mimetype === 'application/vnd.ms-excel' ||
      file.originalname.toLowerCase().endsWith('.csv');
    if (!isCsv) {
      return cb(new ApiError(400, 'Only CSV files are allowed'));
    }
    return cb(null, true);
  },
});

const ALLOWED_ATTACHMENT_MIME = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['application/pdf', '.pdf'],
]);

const uploadExpenseAttachment = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, EXPENSE_UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = ALLOWED_ATTACHMENT_MIME.get(file.mimetype);
      if (!ext) return cb(new ApiError(400, 'Unsupported attachment type'));
      return cb(null, `${Date.now()}-${generateRandomToken(10)}${ext}`);
    },
  }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_ATTACHMENT_MIME.has(file.mimetype)) {
      return cb(new ApiError(400, 'Only JPEG, PNG, WebP, or PDF attachments are allowed'));
    }
    return cb(null, true);
  },
});

function matchesMagicBytes(buf, mimeType) {
  if (!buf || buf.length < 4) return false;
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  if (mimeType === 'application/pdf') {
    return buf.length >= 5 && buf.toString('ascii', 0, 5) === '%PDF-';
  }
  return false;
}

function validateUploadedMagicBytes(allowedMimes) {
  return async (req, _res, next) => {
    if (!req.file || !req.file.path) {
      return next();
    }
    try {
      const fh = await fs.promises.open(req.file.path, 'r');
      const header = Buffer.alloc(12);
      try {
        await fh.read(header, 0, 12, 0);
      } finally {
        await fh.close();
      }

      if (
        !allowedMimes.has(req.file.mimetype) ||
        !matchesMagicBytes(header, req.file.mimetype)
      ) {
        await fs.promises.unlink(req.file.path).catch(() => {});
        return next(
          new ApiError(
            400,
            'Uploaded file contents do not match an allowed file signature'
          )
        );
      }
      return next();
    } catch (err) {
      await fs.promises.unlink(req.file.path).catch(() => {});
      return next(err);
    }
  };
}

const ALLOWED_ASSISTANT_MIME = new Map([
  ['application/pdf', '.pdf'],
  [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.docx',
  ],
  ['text/plain', '.txt'],
  ['text/csv', '.csv'],
  ['application/vnd.ms-excel', '.csv'],
]);

function resolveAssistantExt(file) {
  const origExt = path.extname(file.originalname || '').toLowerCase();
  if (origExt === '.csv' && ['text/csv', 'text/plain', 'application/vnd.ms-excel', 'application/csv'].includes(file.mimetype)) {
    return '.csv';
  }
  if (origExt === '.txt' && file.mimetype === 'text/plain') {
    return '.txt';
  }
  return ALLOWED_ASSISTANT_MIME.get(file.mimetype) || null;
}

const uploadAssistantDocument = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, ASSISTANT_UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = resolveAssistantExt(file);
      if (!ext) {
        return cb(new ApiError(400, 'Only PDF, DOCX, TXT, and CSV documents are allowed'));
      }
      return cb(null, `${Date.now()}-${generateRandomToken(10)}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = resolveAssistantExt(file);
    if (!ext) {
      return cb(
        new ApiError(400, 'Only PDF, DOCX, TXT, and CSV documents are allowed')
      );
    }
    return cb(null, true);
  },
});

async function validateAssistantDocumentSignature(req, _res, next) {
  if (!req.file || !req.file.path) return next();
  try {
    const ext = path.extname(req.file.filename).toLowerCase();
    const fh = await fs.promises.open(req.file.path, 'r');
    const sample = Buffer.alloc(512);
    let bytesRead = 0;
    try {
      const res = await fh.read(sample, 0, 512, 0);
      bytesRead = res.bytesRead;
    } finally {
      await fh.close();
    }

    const buf = sample.subarray(0, bytesRead);
    let valid = false;
    if (ext === '.pdf') {
      valid = bytesRead >= 5 && buf.toString('ascii', 0, 5) === '%PDF-';
    } else if (ext === '.docx') {
      valid =
        bytesRead >= 4 &&
        buf[0] === 0x50 &&
        buf[1] === 0x4b &&
        buf[2] === 0x03 &&
        buf[3] === 0x04;
    } else if (ext === '.txt' || ext === '.csv') {
      const hasNull = buf.includes(0x00);
      const isExeOrElf =
        (bytesRead >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) ||
        (bytesRead >= 4 && buf.toString('ascii', 0, 4) === '\x7fELF') ||
        (bytesRead >= 4 && buf[0] === 0x50 && buf[1] === 0x4b);
      valid = bytesRead > 0 && !hasNull && !isExeOrElf;
    }

    if (!valid) {
      await fs.promises.unlink(req.file.path).catch(() => {});
      return next(
        new ApiError(
          400,
          'Uploaded document contents do not match an allowed file signature'
        )
      );
    }
    return next();
  } catch (err) {
    await fs.promises.unlink(req.file.path).catch(() => {});
    return next(err);
  }
}

module.exports = {
  PRODUCT_UPLOAD_DIR,
  EXPENSE_UPLOAD_DIR,
  ASSISTANT_UPLOAD_DIR,
  uploadProductImage,
  uploadCsvMemory,
  uploadExpenseAttachment,
  uploadAssistantDocument,
  validateImageMagicBytes: validateUploadedMagicBytes(ALLOWED_IMAGE_MIME),
  validateAttachmentMagicBytes: validateUploadedMagicBytes(ALLOWED_ATTACHMENT_MIME),
  validateAssistantDocumentSignature,
};
