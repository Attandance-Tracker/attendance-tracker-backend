'use strict';

const { api } = require('./client');
const roleEnv = {
  admin: ['TEST_ADMIN_USERNAME', 'TEST_ADMIN_PASSWORD'],
  teacher: ['TEST_TEACHER_USERNAME', 'TEST_TEACHER_PASSWORD'],
  student: ['TEST_STUDENT_USERNAME', 'TEST_STUDENT_PASSWORD']
};
const cache = new Map();

async function login(role) {
  if (cache.has(role)) return cache.get(role);
  const [usernameKey, passwordKey] = roleEnv[role] || [];
  if (!usernameKey || !process.env[usernameKey] || !process.env[passwordKey]) throw new Error(`Missing TEST_ credentials for ${role}`);
  const result = await api('POST', '/auth/login', { body: { username: process.env[usernameKey], password: process.env[passwordKey] } });
  const token = result.body?.token || result.body?.data?.token;
  if (result.status !== 200 || !token) throw new Error(`TEST_${role.toUpperCase()} login failed (${result.status})`);
  const session = { token, user: result.body.user || result.body.data?.user, response: result };
  cache.set(role, session);
  return session;
}

module.exports = { login };
