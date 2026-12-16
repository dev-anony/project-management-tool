import assert from 'node:assert/strict';
import test from 'node:test';
import { describeMongoConnectionError } from '../src/config/db.js';

test('describes authentication and connection string errors without logging the URI', () => {
  const secret = 'mongodb+srv://user:private-password@example.com';
  const auth = describeMongoConnectionError({ name: 'MongoServerError', code: 18, message: secret });
  assert.match(auth, /Authentication failed/);
  assert.doesNotMatch(auth, /private-password/);
  assert.match(describeMongoConnectionError({ name: 'MongoParseError', message: secret }), /Invalid MongoDB connection string/);
  assert.doesNotMatch(describeMongoConnectionError({ message: secret }), /private-password/);
});

test('recognizes DNS and TLS errors wrapped in a server selection failure', () => {
  const error = { reason: { servers: new Map([
    ['first', { error: { cause: { code: 'ECONNREFUSED', syscall: 'querySrv' } } }],
    ['second', { error: { cause: { code: 'ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR' } } }],
  ]) } };
  error.cause = error.reason;
  error.reason.cause = error;

  const message = describeMongoConnectionError(error);
  assert.match(message, /DNS lookup failed/);
  assert.match(message, /TLS handshake failed/);
});

test('an inconclusive timeout recommends checking reachability, not resetting credentials', () => {
  assert.match(describeMongoConnectionError({ cause: { code: 'ETIMEDOUT' } }), /Atlas.*IP Access List/);
});
