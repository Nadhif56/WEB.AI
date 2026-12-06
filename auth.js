const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const { Pool } = require('pg');

const SESSION_COOKIE = 'ai_gen_session';
const STATE_COOKIE = 'ai_gen_oauth_state';
const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
const STATE_MAX_AGE_SECONDS = 5 * 60;
const GOOGLE_SCOPES = ['openid', 'email', 'profile'];

const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      max: process.env.VERCEL ? 2 : 10,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
      ssl: process.env.NODE_ENV === 'production' || process.env.VERCEL
        ? { rejectUnauthorized: true }
        : undefined
    })
  : null;

if (pool) {
  pool.on('error', (error) => {
    console.error('Unexpected PostgreSQL pool error:', error?.name || 'Error');
  });
}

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
    const rawValue = part.slice(separator + 1).trim();
    try {
      cookies.set(name, decodeURIComponent(rawValue));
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
  const issuedAt = Number(parts[1]);
  const age = Date.now() - issuedAt;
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
  const headers = {
    Location: location,
    'Cache-Control': 'no-store'
  };
  if (cookies.length) headers['Set-Cookie'] = cookies;
  res.writeHead(302, headers);
  res.end();
}

function getPool() {
  if (!pool) throw new AuthError('database_not_configured');
  return pool;
}

class AuthError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

async function findOrCreateGoogleUser(profile) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const lockKeys = [
      `google:${profile.googleId}`,
      `email:${profile.email.toLowerCase()}`
    ].sort();
    for (const key of lockKeys) {
      await client.query('SELECT pg_advisory_xact_lock(0, hashtext($1))', [key]);
    }

    let result = await client.query(
      'SELECT id, email, full_name, avatar_url, google_id, status FROM users WHERE google_id = $1 FOR UPDATE',
      [profile.googleId]
    );
    if (result.rowCount) {
      if (result.rows[0].status !== 'active') throw new AuthError('account_blocked');
      result = await client.query(
        `UPDATE users
         SET full_name = $2, avatar_url = $3, email_verified = TRUE, updated_at = NOW()
         WHERE id = $1
         RETURNING id, email, full_name, avatar_url`,
        [result.rows[0].id, profile.name, profile.picture]
      );
    } else {
      result = await client.query(
        'SELECT id, email, full_name, avatar_url, google_id, status FROM users WHERE LOWER(email) = LOWER($1) FOR UPDATE',
        [profile.email]
      );
      if (result.rowCount) {
        const existingUser = result.rows[0];
        if (existingUser.status !== 'active') throw new AuthError('account_blocked');
        if (existingUser.google_id && existingUser.google_id !== profile.googleId) {
          throw new AuthError('account_conflict');
        }
        result = await client.query(
          `UPDATE users
           SET google_id = $2, full_name = $3, avatar_url = $4,
               email_verified = TRUE, updated_at = NOW()
           WHERE id = $1
           RETURNING id, email, full_name, avatar_url`,
          [existingUser.id, profile.googleId, profile.name, profile.picture]
        );
      } else {
        result = await client.query(
          `INSERT INTO users (email, full_name, avatar_url, google_id, email_verified)
           VALUES ($1, $2, $3, $4, TRUE)
           RETURNING id, email, full_name, avatar_url`,
          [profile.email, profile.name, profile.picture, profile.googleId]
        );
      }
    }

    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  await getPool().query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, NOW() + INTERVAL '7 days')`,
    [tokenHash, userId]
  );
  await getPool().query('DELETE FROM sessions WHERE expires_at <= NOW()');
  return token;
}

async function getUserForRequest(req) {
  const token = getSessionToken(req);
  if (!token) return null;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const result = await getPool().query(
    `SELECT u.id, u.email, u.full_name, u.avatar_url, u.email_verified
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW() AND u.status = 'active'`,
    [tokenHash]
  );
  if (!result.rowCount) return null;
  const user = result.rows[0];
  return {
    id: user.id,
    email: user.email,
    name: user.full_name,
    picture: user.avatar_url,
    emailVerified: user.email_verified
  };
}

function callbackErrorLocation(code) {
  return `/login?error=${encodeURIComponent(code)}`;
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
    if (!payload?.sub || payload.nonce !== nonce || !payload.email || payload.email_verified !== true) {
      throw new AuthError('unverified_google_profile');
    }

    const user = await findOrCreateGoogleUser({
      googleId: payload.sub,
      email: payload.email,
      name: payload.name || payload.email,
      picture: payload.picture || null
    });
    const sessionToken = await createSession(user.id);
    const sessionCookie = makeCookie(SESSION_COOKIE, sessionToken, SESSION_MAX_AGE_SECONDS);
    redirect(res, '/dashboard', [
      clearState,
      sessionCookie
    ]);
  } catch (error) {
    console.error('Google OAuth callback failed:', error?.name || 'Error');
    const code = error instanceof AuthError && error.code === 'account_blocked'
      ? 'account_blocked'
      : error instanceof AuthError && error.code === 'account_conflict'
        ? 'account_conflict'
        : error instanceof AuthError && error.code === 'oauth_not_configured'
          ? 'not_configured'
          : error instanceof AuthError && ['database_not_configured', 'session_not_configured'].includes(error.code)
            ? 'service_unavailable'
            : 'auth_failed';
    redirect(res, callbackErrorLocation(code), [clearState]);
  }
}

async function handleAuthRequest(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/auth/google') {
    try {
      getPool();
      getSessionSecret();
      const state = crypto.randomBytes(32).toString('base64url');
      const nonce = crypto.randomBytes(32).toString('base64url');
      const stateCookie = createSignedState(state, nonce);
      const location = getOAuthClient().generateAuthUrl({
        scope: GOOGLE_SCOPES,
        state,
        nonce,
        access_type: 'online'
      });
      redirect(res, location, [
        makeCookie(STATE_COOKIE, stateCookie, STATE_MAX_AGE_SECONDS)
      ]);
    } catch (error) {
      const code = error instanceof AuthError && ['session_not_configured', 'database_not_configured'].includes(error.code)
        ? 'service_unavailable'
        : 'not_configured';
      redirect(res, callbackErrorLocation(code));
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
      console.error('Session lookup failed:', error?.name || 'Error');
      sendJson(res, 503, { error: 'Layanan autentikasi sedang tidak tersedia.' });
    }
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
    if (!isSameOriginRequest(req)) {
      sendJson(res, 403, { error: 'Permintaan tidak diizinkan.' });
      return true;
    }
    try {
      const token = getSessionToken(req);
      if (token) {
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        await getPool().query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
      }
      res.writeHead(204, {
        'Cache-Control': 'no-store',
        'Set-Cookie': makeCookie(SESSION_COOKIE, '', 0) + '; Expires=Thu, 01 Jan 1970 00:00:00 GMT'
      });
      res.end();
    } catch (error) {
      console.error('Logout failed:', error?.name || 'Error');
      clearCookie(res, SESSION_COOKIE);
      sendJson(res, 503, { error: 'Tidak dapat mengakhiri sesi saat ini.' });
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
      return false;
    }
    return true;
  } catch (error) {
    console.error('Authentication middleware failed:', error?.name || 'Error');
    sendJson(res, 503, { error: 'Layanan autentikasi sedang tidak tersedia.' });
    return false;
  }
}

module.exports = {
  handleAuthRequest,
  requireAuthenticatedUser,
  isSameOriginRequest,
  getUserForRequest,
  parseCookies,
  createSignedState,
  verifyState
};
