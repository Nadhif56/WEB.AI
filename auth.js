const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { OAuth2Client } = require('google-auth-library');
const { AppsScriptError, callAppsScript } = require('./apps-script-client');

const SESSION_COOKIE = 'ai_gen_session';
const STATE_COOKIE = 'ai_gen_oauth_state';
const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
const STATE_MAX_AGE_SECONDS = 5 * 60;
const GOOGLE_SCOPES = ['openid', 'email', 'profile'];
const PASSWORD_MIN_LENGTH = 12;

function isProduction() {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
}

function appendCookie(res, cookie) {
  const current = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', current
    ? [...(Array.isArray(current) ? current : [current]), cookie]
    : cookie);
}

function makeCookie(name, value, maxAge) {
  const options = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`
  ];
  if (isProduction()) options.push('Secure');
  return options.join('; ');
}

function clearCookie(res, name) {
  appendCookie(res, `${makeCookie(name, '', 0)}; Expires=Thu, 01 Jan 1970 00:00:00 GMT`);
}

function parseCookies(header = '') {
  const cookies = new Map();
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 1) continue;
    const name = part.slice(0, separator).trim();
    try {
      cookies.set(name, decodeURIComponent(part.slice(separator + 1).trim()));
    } catch {
      continue;
    }
  }
  return cookies;
}

function getSessionToken(req) {
  const value = parseCookies(req.headers.cookie).get(SESSION_COOKIE);
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}

function getOAuthClient() {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, REDIRECT_URI } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !REDIRECT_URI) {
    throw new AuthError('oauth_not_configured');
  }
  return new OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, REDIRECT_URI);
}

function getSessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new AuthError('session_not_configured');
  }
  return secret;
}

function signState(state, issuedAt, nonce) {
  return crypto.createHmac('sha256', getSessionSecret())
    .update(`${state}.${issuedAt}.${nonce}`)
    .digest('base64url');
}

function createSignedState(state, nonce) {
  const issuedAt = Date.now().toString();
  return `${state}.${issuedAt}.${nonce}.${signState(state, issuedAt, nonce)}`;
}

function verifyState(state, cookieValue) {
  if (typeof state !== 'string' || typeof cookieValue !== 'string') return false;
  const parts = cookieValue.split('.');
  if (parts.length !== 4 || parts[0] !== state || !/^\d+$/.test(parts[1])) return false;
  const age = Date.now() - Number(parts[1]);
  if (age < 0 || age > STATE_MAX_AGE_SECONDS * 1000) return false;
  const supplied = Buffer.from(parts[3]);
  const expected = Buffer.from(signState(state, parts[1], parts[2]));
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

function getVerifiedNonce(state, cookieValue) {
  if (!verifyState(state, cookieValue)) return null;
  return cookieValue.split('.')[2];
}

function getRequestOrigin(req) {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const forwardedHost = req.headers['x-forwarded-host'];
  const protocol = String(forwardedProto || (req.socket.encrypted ? 'https' : 'http'))
    .split(',')[0].trim();
  const host = String(forwardedHost || req.headers.host || '').split(',')[0].trim();
  if (!host || !['http', 'https'].includes(protocol)) return null;
  return `${protocol}://${host}`;
}

function isSameOriginRequest(req) {
  const origin = req.headers.origin;
  const expectedOrigin = getRequestOrigin(req);
  if (typeof origin !== 'string' || !expectedOrigin) return false;
  try {
    return new URL(origin).origin === expectedOrigin;
  } catch {
    return false;
  }
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(data));
}

function redirect(res, location, cookies = []) {
  const headers = { Location: location, 'Cache-Control': 'no-store' };
  if (cookies.length) headers['Set-Cookie'] = cookies;
  res.writeHead(302, headers);
  res.end();
}

function callbackErrorLocation(code) {
  return `/login?error=${encodeURIComponent(code)}`;
}

function mapUser(record) {
  if (!record) return null;
  return {
    id: String(record.id),
    name: String(record.name || ''),
    email: String(record.email || ''),
    picture: String(record.avatar_url || ''),
    role: String(record.role_name || ''),
    roleId: String(record.role_id || ''),
    status: String(record.status || ''),
    emailVerified: record.email_verified === true || String(record.email_verified).toLowerCase() === 'true',
    forcePasswordChange: record.force_password_change === true || String(record.force_password_change).toLowerCase() === 'true'
  };
}

async function findUserByEmail(email) {
  return callAppsScript('auth.findByEmail', { email: String(email).trim().toLowerCase() });
}

async function findOrCreateGoogleUser(profile) {
  const byGoogleId = await callAppsScript('auth.findByGoogleId', { google_id: profile.googleId });
  if (byGoogleId) {
    if (byGoogleId.status !== 'active') throw new AuthError('account_blocked');
    return callAppsScript('auth.updateUser', {
      id: byGoogleId.id,
      patch: {
        name: profile.name,
        avatar_url: profile.picture || '',
        email_verified: true
      }
    });
  }

  const byEmail = await findUserByEmail(profile.email);
  if (byEmail) {
    if (byEmail.status !== 'active') throw new AuthError('account_blocked');
    if (byEmail.google_id && byEmail.google_id !== profile.googleId) {
      throw new AuthError('account_conflict');
    }
    return callAppsScript('auth.updateUser', {
      id: byEmail.id,
      patch: {
        google_id: profile.googleId,
        name: profile.name,
        avatar_url: profile.picture || '',
        email_verified: true
      }
    });
  }

  const roles = await callAppsScript('roles.list');
  const userRole = roles.find((role) => role.name === 'user');
  if (!userRole) throw new AuthError('service_not_configured');
  return callAppsScript('auth.createUser', {
    name: profile.name,
    email: profile.email.toLowerCase(),
    password_hash: '',
    google_id: profile.googleId,
    avatar_url: profile.picture || '',
    role_id: userRole.id,
    email_verified: true,
    force_password_change: false
  });
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  await callAppsScript('session.create', {
    token_hash: tokenHash,
    user_id: userId,
    expires_at: new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000).toISOString()
  });
  return token;
}

async function getUserForRequest(req) {
  const token = getSessionToken(req);
  if (!token) return null;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const result = await callAppsScript('session.get', { token_hash: tokenHash });
  return result ? mapUser(result.user) : null;
}

async function destroySession(req) {
  const token = getSessionToken(req);
  if (!token) return;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  await callAppsScript('session.delete', { token_hash: tokenHash });
}

function safeErrorMessage(error) {
  if (error instanceof AuthError) {
    const messages = {
      account_blocked: 'Akun ini tidak aktif. Hubungi administrator.',
      account_conflict: 'Akun Google ini sudah terhubung ke akun lain.',
      email_exists: 'Email ini sudah terdaftar. Silakan masuk.',
      invalid_credentials: 'Email atau kata sandi tidak cocok.',
      weak_password: `Kata sandi harus memiliki minimal ${PASSWORD_MIN_LENGTH} karakter.`,
      current_password_invalid: 'Kata sandi saat ini tidak cocok.',
      unauthorized: 'Sesi Anda berakhir. Silakan masuk kembali.',
      service_not_configured: 'Layanan autentikasi belum dikonfigurasi.',
      service_unavailable: 'Layanan sedang tidak tersedia. Coba lagi sebentar.'
    };
    return messages[error.code] || 'Permintaan autentikasi tidak dapat diproses.';
  }
  if (error instanceof AppsScriptError) return error.message;
  return 'Terjadi kesalahan. Silakan coba kembali.';
}

class AuthError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

async function readJsonBody(req, maxBytes = 32 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new AuthError('payload_too_large');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid request body');
    return body;
  } catch {
    throw new AuthError('invalid_request');
  }
}

function validateCredentials(email, password) {
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizedEmail) || normalizedEmail.length > 254) {
    throw new AuthError('invalid_request');
  }
  if (typeof password !== 'string' || password.length > 256) throw new AuthError('invalid_request');
  return normalizedEmail;
}

async function registerAccount(body) {
  const email = validateCredentials(body.email, body.password);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 100 || body.password.length < PASSWORD_MIN_LENGTH) {
    throw new AuthError(body.password.length < PASSWORD_MIN_LENGTH ? 'weak_password' : 'invalid_request');
  }
  const existing = await findUserByEmail(email);
  if (existing) throw new AuthError('email_exists');
  const roles = await callAppsScript('roles.list');
  const userRole = roles.find((role) => role.name === 'user');
  if (!userRole) throw new AuthError('service_not_configured');
  const passwordHash = await bcrypt.hash(body.password, 12);
  const user = await callAppsScript('auth.createUser', {
    name,
    email,
    password_hash: passwordHash,
    role_id: userRole.id,
    email_verified: false,
    force_password_change: false
  });
  return mapUser(user);
}

async function authenticatePassword(body) {
  const email = validateCredentials(body.email, body.password);
  const record = await findUserByEmail(email);
  if (!record || !record.password_hash || !(await bcrypt.compare(body.password, record.password_hash))) {
    throw new AuthError('invalid_credentials');
  }
  if (record.status !== 'active') throw new AuthError('account_blocked');
  return mapUser(record);
}

async function updatePassword(userId, body) {
  if (typeof body.currentPassword !== 'string' || typeof body.newPassword !== 'string' ||
      body.newPassword.length < PASSWORD_MIN_LENGTH || body.newPassword.length > 256) {
    throw new AuthError(body.newPassword?.length < PASSWORD_MIN_LENGTH ? 'weak_password' : 'invalid_request');
  }
  const record = await callAppsScript('auth.findById', { id: userId });
  if (!record?.password_hash || !(await bcrypt.compare(body.currentPassword, record.password_hash))) {
    throw new AuthError('current_password_invalid');
  }
  const hash = await bcrypt.hash(body.newPassword, 12);
  const updated = await callAppsScript('auth.updateUser', {
    id: userId,
    patch: { password_hash: hash, force_password_change: false }
  });
  return mapUser(updated);
}

async function issueLoginResponse(res, user, destination) {
  const token = await createSession(user.id);
  res.setHeader('Set-Cookie', makeCookie(SESSION_COOKIE, token, SESSION_MAX_AGE_SECONDS));
  sendJson(res, 200, {
    user,
    redirect: user.forcePasswordChange ? '/change-password' : destination
  });
}

async function handleGoogleCallback(req, res, url) {
  const cookies = parseCookies(req.headers.cookie);
  const stateCookie = cookies.get(STATE_COOKIE);
  const clearState = makeCookie(STATE_COOKIE, '', 0) + '; Expires=Thu, 01 Jan 1970 00:00:00 GMT';
  const state = url.searchParams.get('state');
  const nonce = getVerifiedNonce(state, stateCookie);
  if (!nonce) {
    redirect(res, callbackErrorLocation('csrf'), [clearState]);
    return;
  }
  if (url.searchParams.get('error') === 'access_denied') {
    redirect(res, callbackErrorLocation('cancelled'), [clearState]);
    return;
  }

  const code = url.searchParams.get('code');
  if (!code) {
    redirect(res, callbackErrorLocation('auth_failed'), [clearState]);
    return;
  }

  try {
    const oauthClient = getOAuthClient();
    const { tokens } = await oauthClient.getToken(code);
    if (!tokens.id_token) throw new AuthError('invalid_id_token');
    const ticket = await oauthClient.verifyIdToken({
      idToken: tokens.id_token,
      audience: process.env.GOOGLE_CLIENT_ID
    });
    const payload = ticket.getPayload();
    if (!payload?.sub || !['accounts.google.com', 'https://accounts.google.com'].includes(payload.iss) ||
        payload.nonce !== nonce || !payload.email || payload.email_verified !== true) {
      throw new AuthError('unverified_google_profile');
    }
    const record = await findOrCreateGoogleUser({
      googleId: payload.sub,
      email: payload.email,
      name: payload.name || payload.email,
      picture: payload.picture || null
    });
    const user = mapUser(record);
    const sessionToken = await createSession(user.id);
    redirect(res, user.forcePasswordChange ? '/change-password' : (user.role === 'admin' ? '/admin' : '/dashboard'), [
      clearState,
      makeCookie(SESSION_COOKIE, sessionToken, SESSION_MAX_AGE_SECONDS)
    ]);
  } catch (error) {
    console.error('Google OAuth callback failed:', error?.name || 'Error');
    const code = error instanceof AuthError && ['account_blocked', 'account_conflict'].includes(error.code)
      ? error.code
      : error instanceof AuthError && error.code === 'oauth_not_configured'
        ? 'not_configured'
        : error instanceof AppsScriptError && error.code === 'service_not_configured'
          ? 'not_configured'
          : error instanceof AppsScriptError && error.code === 'service_unavailable'
            ? 'service_unavailable'
            : 'auth_failed';
    redirect(res, callbackErrorLocation(code), [clearState]);
  }
}

async function handleAuthRequest(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/auth/google') {
    try {
      getSessionSecret();
      getOAuthClient();
      if (!process.env.APPS_SCRIPT_URL || !process.env.APPS_SCRIPT_SECRET) throw new AuthError('service_not_configured');
      const state = crypto.randomBytes(32).toString('base64url');
      const nonce = crypto.randomBytes(32).toString('base64url');
      const location = getOAuthClient().generateAuthUrl({
        scope: GOOGLE_SCOPES,
        state,
        nonce,
        access_type: 'online'
      });
      redirect(res, location, [
        makeCookie(STATE_COOKIE, createSignedState(state, nonce), STATE_MAX_AGE_SECONDS)
      ]);
    } catch (error) {
      redirect(res, callbackErrorLocation(
        error.code === 'session_not_configured' || error.code === 'service_not_configured'
          ? 'service_unavailable'
          : 'not_configured'
      ));
    }
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/auth/google/callback') {
    try {
      await handleGoogleCallback(req, res, url);
    } catch (error) {
      console.error('Google OAuth callback failed:', error?.name || 'Error');
      redirect(res, callbackErrorLocation('service_unavailable'));
    }
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/auth/me') {
    try {
      const user = await getUserForRequest(req);
      if (!user) {
        sendJson(res, 401, { error: 'Sesi tidak valid atau telah berakhir.', code: 'unauthenticated' });
        return true;
      }
      sendJson(res, 200, { user });
    } catch (error) {
      sendJson(res, 503, { error: safeErrorMessage(error), code: error.code || 'service_unavailable' });
    }
    return true;
  }

  if (req.method === 'POST' && url.pathname.startsWith('/api/auth/')) {
    if (!isSameOriginRequest(req)) {
      sendJson(res, 403, { error: 'Permintaan tidak diizinkan.' });
      return true;
    }

    try {
      const body = await readJsonBody(req);
      if (url.pathname === '/api/auth/login') {
        const user = await authenticatePassword(body);
        await issueLoginResponse(res, user, user.role === 'admin' ? '/admin' : '/dashboard');
        return true;
      }
      if (url.pathname === '/api/auth/register') {
        const user = await registerAccount(body);
        await issueLoginResponse(res, user, '/dashboard');
        return true;
      }
      if (url.pathname === '/api/auth/change-password') {
        const user = await getUserForRequest(req);
        if (!user) {
          sendJson(res, 401, { error: 'Sesi tidak valid atau telah berakhir.', code: 'unauthenticated' });
          return true;
        }
        const updatedUser = await updatePassword(user.id, body);
        sendJson(res, 200, { user: updatedUser, redirect: updatedUser.role === 'admin' ? '/admin' : '/dashboard' });
        return true;
      }
      if (url.pathname === '/api/auth/logout') {
        try {
          await destroySession(req);
        } catch (error) {
          clearCookie(res, SESSION_COOKIE);
          throw error;
        }
        res.writeHead(204, {
          'Cache-Control': 'no-store',
          'Set-Cookie': makeCookie(SESSION_COOKIE, '', 0) + '; Expires=Thu, 01 Jan 1970 00:00:00 GMT'
        });
        res.end();
        return true;
      }
      sendJson(res, 404, { error: 'Endpoint tidak ditemukan.' });
    } catch (error) {
      const status = error.code === 'email_exists' ? 409
        : ['invalid_request', 'payload_too_large', 'weak_password'].includes(error.code) ? 400
          : ['invalid_credentials', 'current_password_invalid', 'account_blocked'].includes(error.code) ? 401
            : error instanceof AppsScriptError && error.code === 'service_unavailable' ? 503
              : error instanceof AppsScriptError && error.code === 'service_not_configured' ? 503
                : 500;
      sendJson(res, status, {
        error: safeErrorMessage(error),
        code: error.code || 'auth_error'
      });
    }
    return true;
  }

  return false;
}

async function requireAuthenticatedUser(req, res) {
  try {
    const user = await getUserForRequest(req);
    if (!user) {
      sendJson(res, 401, { error: 'Sesi tidak valid atau telah berakhir.', code: 'unauthenticated' });
      return null;
    }
    if (user.forcePasswordChange) {
      sendJson(res, 403, { error: 'Ganti kata sandi sebelum melanjutkan.', code: 'password_change_required' });
      return null;
    }
    return user;
  } catch (error) {
    console.error('Authentication middleware failed:', error?.name || 'Error');
    sendJson(res, 503, { error: safeErrorMessage(error), code: error.code || 'service_unavailable' });
    return null;
  }
}

async function requireRole(req, res, requiredRole) {
  const user = await requireAuthenticatedUser(req, res);
  if (!user) return null;
  if (user.role !== requiredRole) {
    sendJson(res, 403, { error: 'Anda tidak memiliki izin untuk membuka halaman ini.', code: 'forbidden' });
    return null;
  }
  return user;
}

module.exports = {
  handleAuthRequest,
  requireAuthenticatedUser,
  requireRole,
  isSameOriginRequest,
  getUserForRequest,
  parseCookies,
  createSignedState,
  verifyState,
  safeErrorMessage,
  AuthError,
  readJsonBody
};
