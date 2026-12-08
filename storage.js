const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const UPLOAD_DIRECTORY = path.join(ROOT, 'public', 'uploads');
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const UPLOAD_PATH_PATTERN = /^\/public\/uploads\/[a-f0-9-]{36}\.(?:jpg|png|webp)$/i;

function isPublicBlobUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.endsWith('.public.blob.vercel-storage.com');
  } catch {
    return false;
  }
}

async function saveFile(bytes, extension, options = {}) {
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
  if (process.env.VERCEL || process.env.BLOB_READ_WRITE_TOKEN) {
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      const storageError = new Error('BLOB_READ_WRITE_TOKEN belum dikonfigurasi untuk upload production.');
      storageError.statusCode = 503;
      throw storageError;
    }
    try {
      const { put } = await import('@vercel/blob');
      const blob = await put(`${options.prefix || 'uploads'}/${filename}`, bytes, {
        access: 'public',
        addRandomSuffix: false,
        contentType: options.contentType || `image/${extension === 'jpg' ? 'jpeg' : extension}`
      });
      return { url: blob.url, name: filename };
    } catch (error) {
      if (error.code === 'BLOB_READ_WRITE_TOKEN_REQUIRED' ||
          error.code === 'store_not_found' ||
          error.name === 'BlobStoreNotFoundError') {
        const storageError = new Error('Vercel Blob belum dikonfigurasi untuk project ini.');
        storageError.statusCode = 503;
        throw storageError;
      }
      throw error;
    }
  }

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
  if (isPublicBlobUrl(publicPath)) {
    const { del } = await import('@vercel/blob');
    await del(publicPath);
    return true;
  }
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

module.exports = { saveFile, deleteFile, isPublicBlobUrl };
