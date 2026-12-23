const test = require('node:test');
const assert = require('node:assert/strict');
const asyncHandler = require('../src/utils/asyncHandler');

function getForwardedError(handler) {
  return new Promise((resolve) => {
    asyncHandler(handler)({}, {}, resolve);
  });
}

test('async handler forwards synchronous exceptions', async () => {
  const error = new Error('sync failure');
  assert.equal(await getForwardedError(() => {
    throw error;
  }), error);
});

test('async handler forwards rejected promises', async () => {
  const error = new Error('async failure');
  assert.equal(await getForwardedError(() => Promise.reject(error)), error);
});
