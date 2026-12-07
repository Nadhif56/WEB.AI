const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const test = require('node:test');

process.env.SESSION_SECRET = 'local-test-secret-with-at-least-thirty-two-bytes';

const auth = require('../auth');

test('OAuth state is signed and bound to its original value', () => {
  const state = crypto.randomBytes(32).toString('base64url');
  const nonce = crypto.randomBytes(32).toString('base64url');
  const cookie = auth.createSignedState(state, nonce);

  assert.equal(auth.verifyState(state, cookie), true);
  assert.equal(auth.verifyState(`${state}tampered`, cookie), false);
  assert.equal(auth.verifyState(state, `${state}.forged`), false);
  assert.equal(auth.verifyState(null, cookie), false);
});

test('cookie parser tolerates malformed values without losing valid cookies', () => {
  const cookies = auth.parseCookies('ai_gen_session=abc%2F123; broken=%E0%A4%A; theme=dark');

  assert.equal(cookies.get('ai_gen_session'), 'abc/123');
  assert.equal(cookies.get('theme'), 'dark');
  assert.equal(cookies.has('broken'), false);
});

test('mutating API origin check requires the exact browser origin', () => {
  const request = {
    headers: {
      origin: 'https://app.example.test',
      host: 'internal-function.local',
      'x-forwarded-host': 'app.example.test',
      'x-forwarded-proto': 'https'
    },
    socket: {}
  };

  assert.equal(auth.isSameOriginRequest(request), true);
  assert.equal(auth.isSameOriginRequest({
    ...request,
    headers: { ...request.headers, origin: 'https://attacker.example' }
  }), false);
  assert.equal(auth.isSameOriginRequest({
    ...request,
    headers: { ...request.headers, origin: undefined }
  }), false);
});

test('JSON body parser only accepts an object payload', async () => {
  const body = await auth.readJsonBody(Readable.from([Buffer.from('{"email":"person@example.com"}')]));
  assert.equal(body.email, 'person@example.com');

  await assert.rejects(
    auth.readJsonBody(Readable.from([Buffer.from('null')])),
    (error) => error.code === 'invalid_request'
  );
  await assert.rejects(
    auth.readJsonBody(Readable.from([Buffer.from('[]')])),
    (error) => error.code === 'invalid_request'
  );
});
