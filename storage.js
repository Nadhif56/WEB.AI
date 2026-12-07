const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const UPLOAD_DIRECTORY = path.join(ROOT, 'public', 'uploads');
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const UPLOAD_PATH_PATTERN = /^\/public\/uploads\/[a-f0-9-]{36}\.(?:jpg|png|webp)$/i;

async function saveFile(bytes, extension) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_FILE_BYTES) {
    const error = new Error('Ukuran gambar maksimal 5 MB.');
    error.statusCode = 413;
    throw error;
  }
  if (!['jpg', 'png', 'webp'].includes(extension)) {
    const error = new Error('Format gambar tidak didukung.');
    error.statusCode = 400;
    throw error;
  }

  const filename = `${crypto.randomUUID()}.${extension}`;
  const target = path.join(UPLOAD_DIRECTORY, filename);
  try {
    await fs.promises.mkdir(UPLOAD_DIRECTORY, { recursive: true });
    await fs.promises.writeFile(target, bytes, { flag: 'wx', mode: 0o644 });
  } catch (error) {
    if (error.code === 'EROFS' || error.code === 'EACCES') {
      const storageError = new Error('Penyimpanan file lokal tidak tersedia di hosting ini. Gunakan penyimpanan cloud sebelum deploy.');
      storageError.statusCode = 503;
      throw storageError;
    }
    throw error;
  }
  return { path: `/public/uploads/${filename}`, name: filename };
}

async function deleteFile(publicPath) {
  if (typeof publicPath !== 'string' || !UPLOAD_PATH_PATTERN.test(publicPath)) {
    const error = new Error('Path file tidak valid.');
    error.statusCode = 400;
    throw error;
  }
  const target = path.join(UPLOAD_DIRECTORY, path.basename(publicPath));
  try {
    await fs.promises.unlink(target);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

module.exports = { saveFile, deleteFile };
