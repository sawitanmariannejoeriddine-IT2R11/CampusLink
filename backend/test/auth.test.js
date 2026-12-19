import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { authenticate, requireRole } from '../src/auth.js';

test('authenticate accepts a valid JWT bearer token', () => {
  process.env.JWT_SECRET = 'test-secret';
  const token = jwt.sign({ sub: 'user-1', role: 'student' }, process.env.JWT_SECRET);
  const request = { headers: { authorization: `Bearer ${token}` } };
  const response = { statusCode: null, status(code) { this.statusCode = code; return this; }, json() { return this; } };
  let nextCalled = false;

  authenticate(request, response, () => { nextCalled = true; });

  assert.equal(nextCalled, true);
  assert.equal(request.auth.sub, 'user-1');
});

test('requireRole rejects an unauthorized role', () => {
  const request = { auth: { role: 'student' } };
  const response = { statusCode: null, status(code) { this.statusCode = code; return this; }, json() { return this; } };
  let nextCalled = false;

  requireRole(['admin', 'administrator'])(request, response, () => { nextCalled = true; });

  assert.equal(nextCalled, false);
  assert.equal(response.statusCode, 403);
});
