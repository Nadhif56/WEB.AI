const auth = require('./auth');
const path = require('path');
const { AppsScriptError, callAppsScript } = require('./apps-script-client');
const storage = require('./storage');
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(data));
}

function validationError(message, status = 400) {
  const error = new Error(message);
  error.statusCode = status;
  return error;
}

function normalizeText(value, maxLength, label, required = false) {
  if (typeof value !== 'string') throw validationError(`${label} tidak valid.`);
  const normalized = value.trim();
  if ((required && !normalized) || normalized.length > maxLength) {
    throw validationError(`${label} wajib diisi dan maksimal ${maxLength} karakter.`);
  }
  return normalized;
}

function normalizeSlug(value) {
  const slug = normalizeText(value, 120, 'Slug', true).toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw validationError('Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung.');
  }
  return slug;
}

function safeUser(user) {
  const { password_hash: _passwordHash, ...safe } = user;
  return safe;
}

async function ensureAdmin(req, res) {
  if (req.method !== 'GET' && !auth.isSameOriginRequest(req)) {
    sendJson(res, 403, { error: 'Permintaan tidak diizinkan.' });
    return null;
  }
  return auth.requireRole(req, res, 'admin');
}

async function listUsers() {
  const [users, roles] = await Promise.all([
    callAppsScript('users.list'),
    callAppsScript('roles.list')
  ]);
  return users.map((user) => ({
    ...safeUser(user),
    role_name: roles.find((role) => role.id === user.role_id)?.name || ''
  }));
}

async function updateUser(req, body, id) {
  if (!UUID_PATTERN.test(id)) throw validationError('ID pengguna tidak valid.');
  const users = await listUsers();
  const target = users.find((user) => user.id === id);
  if (!target) throw validationError('Pengguna tidak ditemukan.', 404);
  const nextStatus = body.status === undefined ? target.status : body.status;
  if (body.status !== undefined && !['active', 'blocked'].includes(body.status)) {
    throw validationError('Status pengguna tidak valid.');
  }
  if (target.id === req.currentUser.id && nextStatus !== 'active') {
    throw validationError('Anda tidak dapat menonaktifkan akun sendiri.', 400);
  }
  const patch = {};
  if (body.status !== undefined) {
    patch.status = body.status;
  }
  let nextRoleName = target.role_name;
  if (body.role_id !== undefined) {
    const roles = await callAppsScript('roles.list');
    const nextRole = roles.find((role) => role.id === body.role_id);
    if (!nextRole) throw validationError('Role tidak ditemukan.');
    nextRoleName = nextRole.name;
    patch.role_id = body.role_id;
  }
  if (target.role_name === 'admin' && target.status === 'active' &&
      (nextRoleName !== 'admin' || nextStatus !== 'active') &&
      users.filter((user) => user.role_name === 'admin' && user.status === 'active').length <= 1) {
    throw validationError('Administrator aktif terakhir tidak dapat dinonaktifkan atau diubah rolenya.');
  }
  const updated = await callAppsScript('auth.updateUser', { id, patch });
  return { ...safeUser(updated), role_name: (await callAppsScript('roles.list')).find((role) => role.id === updated.role_id)?.name || '' };
}

async function deleteUser(req, id) {
  if (!UUID_PATTERN.test(id)) throw validationError('ID pengguna tidak valid.');
  const users = await listUsers();
  const target = users.find((user) => user.id === id);
  if (!target) throw validationError('Pengguna tidak ditemukan.', 404);
  if (target.id === req.currentUser.id) throw validationError('Anda tidak dapat menghapus akun sendiri.');
  if (target.role_name === 'admin' && target.status === 'active' &&
      users.filter((user) => user.role_name === 'admin' && user.status === 'active').length <= 1) {
    throw validationError('Administrator aktif terakhir tidak dapat dihapus.');
  }
  return callAppsScript('users.delete', { id });
}

function validateRole(body) {
  const name = normalizeText(body.name, 40, 'Nama role', true).toLowerCase();
  if (!/^[a-z][a-z0-9_-]{1,39}$/.test(name)) {
    throw validationError('Nama role harus 2-40 karakter dan memakai huruf kecil, angka, _ atau -.');
  }
  return {
    name,
    description: normalizeText(body.description || '', 240, 'Deskripsi role'),
    permissions: ['chat.use', 'users.manage', 'roles.manage', 'news.manage']
      .filter((permission) => Array.isArray(body.permissions) && body.permissions.includes(permission))
  };
}

function validateNews(body) {
  const title = normalizeText(body.title, 150, 'Judul', true);
  const slugInput = typeof body.slug === 'string' && body.slug.trim()
    ? body.slug
    : title.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const thumbnailPath = typeof body.thumbnail_path === 'string' ? body.thumbnail_path.trim() : '';
  if (thumbnailPath && !/^\/public\/uploads\/[a-f0-9-]{36}\.(?:jpg|png|webp)$/i.test(thumbnailPath) &&
      !storage.isPublicBlobUrl(thumbnailPath)) {
    throw validationError('Path thumbnail tidak valid.');
  }
  const status = body.status === 'published' ? 'published' : body.status === 'draft' ? 'draft' : null;
  if (!status) throw validationError('Status berita harus draft atau published.');
  return {
    title,
    slug: normalizeSlug(slugInput),
    excerpt: normalizeText(body.excerpt, 280, 'Ringkasan', true),
    content: normalizeText(body.content, 50000, 'Konten', true),
    thumbnail_path: thumbnailPath,
    status
  };
}

function decodeUpload(body) {
  const fileName = normalizeText(body.name, 180, 'Nama file', true);
  if (!/^[\w .()-]+$/.test(fileName)) throw validationError('Nama file tidak valid.');
  const data = typeof body.dataBase64 === 'string' ? body.dataBase64 : '';
  if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw validationError('Data gambar tidak valid.');
  const bytes = Buffer.from(data, 'base64');
  if (!bytes.length || bytes.length > MAX_UPLOAD_BYTES) {
    throw validationError('Ukuran gambar maksimal 3 MB.', bytes.length > MAX_UPLOAD_BYTES ? 413 : 400);
  }
  const signatures = [
    { extension: 'jpg', matches: bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
    { extension: 'png', matches: bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
    { extension: 'webp', matches: bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' }
  ];
  const signature = signatures.find((candidate) => candidate.matches);
  const extension = path.extname(fileName).toLowerCase();
  const expectedExtension = extension === '.jpeg' ? 'jpg' : extension.slice(1);
  const mimeType = body.mimeType;
  const expectedMime = signature?.extension === 'jpg' ? 'image/jpeg' : `image/${signature?.extension}`;
  if (!signature || signature.extension !== expectedExtension || mimeType !== expectedMime) {
    throw validationError('File harus gambar JPG, PNG, atau WebP yang valid.');
  }
  return { bytes, extension: signature.extension };
}

async function saveUpload(req, res) {
  const body = await auth.readJsonBody(req, Math.ceil(MAX_UPLOAD_BYTES * 1.4) + 32 * 1024);
  const file = decodeUpload(body);
  return storage.saveFile(file.bytes, file.extension, { contentType: `image/${file.extension === 'jpg' ? 'jpeg' : file.extension}` });
}

function validateRedeemCode(body) {
  const code = normalizeText(body.code, 64, 'Kode redeem', true).toUpperCase();
  const plan = normalizeText(body.plan, 10, 'Paket', true).toLowerCase();
  if (!/^[A-Z0-9][A-Z0-9-]{2,63}$/.test(code)) {
    throw validationError('Kode hanya boleh berisi huruf, angka, dan tanda hubung.');
  }
  if (!['basic', 'pro', 'ultra'].includes(plan)) throw validationError('Pilih paket Basic, Pro, atau Ultra.');
  return { code, plan };
}

async function handleAdminApi(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/news') {
    try {
      const news = await callAppsScript('news.list', { status: 'published' });
      sendJson(res, 200, { news });
    } catch (error) {
      sendJson(res, error.statusCode || 503, { error: error.message || 'Berita belum tersedia.' });
    }
    return true;
  }
  if (!url.pathname.startsWith('/api/admin/')) return false;

  const user = await ensureAdmin(req, res);
  if (!user) return true;
  req.currentUser = user;
  try {
    if (url.pathname === '/api/admin/users' && req.method === 'GET') {
      sendJson(res, 200, { users: await listUsers(), roles: await callAppsScript('roles.list') });
      return true;
    }
    if (url.pathname === '/api/admin/users' && req.method === 'PATCH') {
      const body = await auth.readJsonBody(req);
      sendJson(res, 200, { user: await updateUser(req, body, body.id) });
      return true;
    }
    const userId = url.pathname.match(/^\/api\/admin\/users\/([^/]+)$/)?.[1];
    if (userId && req.method === 'DELETE') {
      sendJson(res, 200, await deleteUser(req, userId));
      return true;
    }
    if (url.pathname === '/api/admin/roles' && req.method === 'GET') {
      sendJson(res, 200, { roles: await callAppsScript('roles.list') });
      return true;
    }
    if (url.pathname === '/api/admin/roles' && req.method === 'POST') {
      const role = validateRole(await auth.readJsonBody(req));
      sendJson(res, 201, { role: await callAppsScript('roles.create', role) });
      return true;
    }
    const roleId = url.pathname.match(/^\/api\/admin\/roles\/([^/]+)$/)?.[1];
    if (roleId && req.method === 'PATCH') {
      if (!UUID_PATTERN.test(roleId)) throw validationError('ID role tidak valid.');
      const body = await auth.readJsonBody(req);
      const role = await callAppsScript('roles.update', {
        id: roleId,
        patch: {
          description: normalizeText(body.description || '', 240, 'Deskripsi role'),
          permissions: ['chat.use', 'users.manage', 'roles.manage', 'news.manage']
            .filter((permission) => Array.isArray(body.permissions) && body.permissions.includes(permission))
        }
      });
      sendJson(res, 200, { role });
      return true;
    }
    if (roleId && req.method === 'DELETE') {
      if (!UUID_PATTERN.test(roleId)) throw validationError('ID role tidak valid.');
      sendJson(res, 200, await callAppsScript('roles.delete', { id: roleId }));
      return true;
    }
    if (url.pathname === '/api/admin/news' && req.method === 'GET') {
      sendJson(res, 200, { news: await callAppsScript('news.list') });
      return true;
    }
    if (url.pathname === '/api/admin/news' && req.method === 'POST') {
      const news = validateNews(await auth.readJsonBody(req));
      sendJson(res, 201, {
        news: await callAppsScript('news.create', { ...news, author_id: user.id })
      });
      return true;
    }
    if (url.pathname === '/api/admin/redeems' && req.method === 'GET') {
      const [redeems, users] = await Promise.all([
        callAppsScript('redeem.list'),
        listUsers()
      ]);
      const usersById = new Map(users.map((item) => [String(item.id), item]));
      sendJson(res, 200, {
        redeems: redeems.map((item) => ({
          ...item,
          redeemed_by_email: usersById.get(String(item.redeemed_by_user_id))?.email || ''
        }))
      });
      return true;
    }
    if (url.pathname === '/api/admin/redeems' && req.method === 'POST') {
      sendJson(res, 201, { redeem: await callAppsScript('redeem.create', validateRedeemCode(await auth.readJsonBody(req))) });
      return true;
    }
    const redeemCode = url.pathname.match(/^\/api\/admin\/redeems\/([A-Z0-9-]{3,64})$/i)?.[1];
    if (redeemCode && req.method === 'DELETE') {
      sendJson(res, 200, await callAppsScript('redeem.delete', { code: redeemCode }));
      return true;
    }
    const newsId = url.pathname.match(/^\/api\/admin\/news\/([^/]+)$/)?.[1];
    if (newsId && req.method === 'PATCH') {
      if (!UUID_PATTERN.test(newsId)) throw validationError('ID berita tidak valid.');
      const news = validateNews(await auth.readJsonBody(req));
      sendJson(res, 200, { news: await callAppsScript('news.update', { id: newsId, patch: news }) });
      return true;
    }
    if (newsId && req.method === 'DELETE') {
      if (!UUID_PATTERN.test(newsId)) throw validationError('ID berita tidak valid.');
      sendJson(res, 200, await callAppsScript('news.delete', { id: newsId }));
      return true;
    }
    if (url.pathname === '/api/admin/upload' && req.method === 'POST') {
      sendJson(res, 201, await saveUpload(req, res));
      return true;
    }
    sendJson(res, 404, { error: 'Endpoint admin tidak ditemukan.' });
  } catch (error) {
    console.error('Admin API failed:', error?.name || 'Error');
    const status = error.statusCode || (
      ['email_exists', 'slug_exists', 'role_exists', 'role_in_use', 'system_role', 'last_admin', 'not_found', 'redeem_code_exists'].includes(error.code)
        ? error.code === 'not_found' ? 404 : 409
        : ['invalid_request', 'invalid_redeem_code', 'invalid_plan'].includes(error.code) ? 400
          : error.code === 'payload_too_large' ? 413
            : error instanceof AppsScriptError && ['service_unavailable', 'service_not_configured'].includes(error.code) ? 503 : 500
    );
    sendJson(res, status, { error: error.message || 'Permintaan admin gagal.', code: error.code || 'admin_error' });
  }
  return true;
}

module.exports = { handleAdminApi };
