const auth = require('./auth');
const storage = require('./storage');
const { AppsScriptError, callAppsScript } = require('./apps-script-client');
const { publicSubscription } = require('./plans');

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const AVATAR_MIME_TYPES = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp'
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(data));
}

function requestError(code, message, statusCode = 400) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
}

async function requireAccount(req, res) {
  if (req.method !== 'GET' && !auth.isSameOriginRequest(req)) {
    sendJson(res, 403, { error: 'Permintaan tidak diizinkan.' });
    return null;
  }
  return auth.requireAuthenticatedUser(req, res);
}

function decodeAvatar(body) {
  const extension = typeof body.name === 'string'
    ? body.name.split('.').pop().toLowerCase()
    : '';
  const mimeType = AVATAR_MIME_TYPES[extension];
  if (!mimeType || body.mimeType !== mimeType || typeof body.dataBase64 !== 'string' ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(body.dataBase64)) {
    throw requestError('invalid_avatar', 'Gunakan gambar JPG, PNG, atau WebP yang valid.');
  }
  const bytes = Buffer.from(body.dataBase64, 'base64');
  if (!bytes.length || bytes.length > MAX_AVATAR_BYTES) {
    throw requestError('avatar_too_large', 'Foto profil maksimal 2 MB.', 413);
  }
  const validSignature = extension === 'jpg'
    ? bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    : extension === 'png'
      ? bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!validSignature) throw requestError('invalid_avatar', 'Isi file bukan gambar yang valid.');
  return { bytes, extension, mimeType };
}

async function handleAccountApi(req, res, url) {
  if (!['/api/account', '/api/account/avatar', '/api/account/redeem'].includes(url.pathname)) return false;
  const user = await requireAccount(req, res);
  if (!user) return true;

  try {
    if (url.pathname === '/api/account' && req.method === 'GET') {
      const subscription = user.role === 'admin'
        ? publicSubscription({ plan: 'ultra' }, { permanent: true })
        : publicSubscription(await callAppsScript('subscription.current', { user_id: user.id }));
      sendJson(res, 200, {
        user,
        subscription
      });
      return true;
    }

    if (url.pathname === '/api/account/avatar' && req.method === 'POST') {
      const body = await auth.readJsonBody(req, Math.ceil(MAX_AVATAR_BYTES * 1.4) + 32 * 1024);
      const image = decodeAvatar(body);
      const uploaded = await storage.saveFile(image.bytes, image.extension, {
        contentType: image.mimeType,
        prefix: 'avatars'
      });
      const updated = await callAppsScript('auth.updateUser', {
        id: user.id,
        patch: { avatar_url: uploaded.url || uploaded.path }
      });
      sendJson(res, 200, {
        picture: updated.avatar_url,
        message: 'Foto profil berhasil diperbarui.'
      });
      return true;
    }

    if (url.pathname === '/api/account/redeem' && req.method === 'POST') {
      const body = await auth.readJsonBody(req);
      if (typeof body.code !== 'string' || body.code.trim().length < 3 || body.code.trim().length > 64) {
        throw requestError('invalid_redeem_code', 'Masukkan kode redeem yang valid.');
      }
      const subscription = await callAppsScript('subscription.redeem', {
        user_id: user.id,
        code: body.code
      });
      sendJson(res, 200, {
        subscription: publicSubscription(subscription),
        message: `Paket ${publicSubscription(subscription).label} berhasil diaktifkan.`
      });
      return true;
    }

    sendJson(res, 405, { error: 'Metode permintaan tidak didukung.' });
  } catch (error) {
    const status = error.statusCode ||
      (['invalid_redeem_code', 'invalid_request'].includes(error.code) ? 400 :
        error.code === 'payload_too_large' ? 413 :
          error.code === 'redeem_code_used' ? 409 :
            error.code === 'redeem_code_not_found' ? 400 :
              error instanceof AppsScriptError ? 503 : 500);
    sendJson(res, status, {
      error: error.message || 'Permintaan akun tidak dapat diproses.',
      code: error.code || 'account_error'
    });
  }
  return true;
}

module.exports = { handleAccountApi };
