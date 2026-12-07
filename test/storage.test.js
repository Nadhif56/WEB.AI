const assert = require('node:assert/strict');
const test = require('node:test');
const storage = require('../storage');

test('storage rejects unsupported formats and unsafe deletion paths', async () => {
  await assert.rejects(storage.saveFile(Buffer.from('not an image'), 'svg'), {
    statusCode: 400
  });
  await assert.rejects(storage.deleteFile('/public/uploads/../../.env'), {
    statusCode: 400
  });
});
