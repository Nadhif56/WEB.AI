const assert = require('node:assert/strict');
const test = require('node:test');
const { filterModels, hasFeature, modelAllowed, publicSubscription } = require('../plans');

const models = [
  { id: 'gemini-2.5-flash-lite' },
  { id: 'gemini-2.5-flash' },
  { id: 'gemini-2.5-pro' }
];

test('model access follows the active subscription tier', () => {
  assert.deepEqual(filterModels('free', models).map((model) => model.id), ['gemini-2.5-flash-lite']);
  assert.deepEqual(filterModels('basic', models).map((model) => model.id), [
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash'
  ]);
  assert.deepEqual(filterModels('pro', models).map((model) => model.id), [
    'gemini-2.5-flash',
    'gemini-2.5-pro'
  ]);
  assert.equal(modelAllowed('free', 'gemini-2.5-pro'), false);
  assert.deepEqual(filterModels('ultra', models), models);
});

test('image and coding features are reserved for Pro and Ultra', () => {
  assert.equal(hasFeature('free', 'imageGeneration'), false);
  assert.equal(hasFeature('basic', 'codingMode'), false);
  assert.equal(hasFeature('pro', 'imageGeneration'), true);
  assert.equal(hasFeature('ultra', 'codingMode'), true);
});

test('expired subscriptions fall back to Free while admin access can be permanent', () => {
  const expired = publicSubscription({
    plan: 'pro',
    expires_at: new Date(Date.now() - 1000).toISOString()
  });
  assert.equal(expired.plan, 'free');
  assert.equal(expired.expiresAt, null);

  const admin = publicSubscription({ plan: 'ultra' }, { permanent: true });
  assert.equal(admin.plan, 'ultra');
  assert.equal(admin.permanentAccess, true);
});
