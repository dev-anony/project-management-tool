import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import authRouter from '../src/routes/authRouter.js';

test('password reset validates input and does not disclose account existence', async (t) => {
  const app = express();
  const sent = [];
  app.locals.firebaseAuth = { async sendPasswordReset(email) { sent.push(email); return email === 'missing@example.test' ? { outcome: 'invalid' } : { email }; } };
  app.use(express.json(), authRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/password-reset`;
  const request = (email) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
  assert.equal((await request('invalid')).status, 400);
  const known = await request(' User@Example.Test ');
  const missing = await request('missing@example.test');
  assert.equal(known.status, 202);
  assert.equal(missing.status, 202);
  assert.deepEqual(await known.json(), await missing.json());
  assert.deepEqual(sent, ['user@example.test', 'missing@example.test']);
});
