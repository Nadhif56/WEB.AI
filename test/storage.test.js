const assert = require('node:assert/strict');
const test = require('node:test');
const storage = require('../storage');

test('storage rejects unsupported formats and unsafe deletion paths', async () => {
  await assert.rejects(storage.saveFile(Buffer.from('not an image'), 'svg'), {
    statusCode: 400
  });

  test('only public Vercel Blob URLs are accepted as cloud media paths', () => {
    assert.equal(storage.isPublicBlobUrl('https://store.public.blob.vercel-storage.com/avatars/user.webp'), true);
    assert.equal(storage.isPublicBlobUrl('https://example.com/avatar.webp'), false);
    assert.equal(storage.isPublicBlobUrl('http://store.public.blob.vercel-storage.com/avatar.webp'), false);
  });
  await assert.rejects(storage.deleteFile('/public/uploads/../../.env'), {
    statusCode: 400
  });
});
