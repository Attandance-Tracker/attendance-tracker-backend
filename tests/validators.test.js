const test = require('node:test');
const assert = require('node:assert/strict');
const { validationResult } = require('express-validator');
const {
  createStudentValidator,
  updateStudentValidator
} = require('../src/validators/studentValidator');
const { isValidDate } = require('../src/validators/dateValidator');

async function validate(chains, { body = {}, params = {}, query = {} } = {}) {
  const req = { body, params, query };
  await Promise.all(chains.map((chain) => chain.run(req)));
  return validationResult(req).array().map((error) => error.msg);
}

test('student creation requires student ID and name but accepts optional contact fields', async () => {
  const missingRequired = await validate(createStudentValidator);
  assert.ok(missingRequired.includes('Student ID is required'));
  assert.ok(missingRequired.includes('Full name is required'));
  assert.equal(missingRequired.includes('Email must be valid'), false);

  const valid = await validate(createStudentValidator, {
    body: { student_id: 'ST-1', full_name: 'Student One' }
  });
  assert.deepEqual(valid, []);
});

test('student update requires at least one supported field and accepts a partial update', async () => {
  const emptyUpdate = await validate(updateStudentValidator, { params: { id: '1' } });
  assert.ok(emptyUpdate.includes('At least one student field is required'));

  const partialUpdate = await validate(updateStudentValidator, {
    params: { id: '1' },
    body: { phone: '012345678' }
  });
  assert.deepEqual(partialUpdate, []);
});

test('date validation accepts real ISO dates only', () => {
  assert.equal(isValidDate('2026-02-28'), true);
  assert.equal(isValidDate('2026-02-30'), false);
  assert.equal(isValidDate('2026/02/28'), false);
});
