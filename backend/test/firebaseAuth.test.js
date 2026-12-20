import assert from 'node:assert/strict';
import test from 'node:test';
import { configureFirebaseAuth } from '../src/config/firebaseAuth.js';

const workspaceUrl = 'https://laneform.example.com/';
const email = 'user@example.test';
const password = 'a long test password';

test('Firebase signup stays disabled without a web API key', () => {
  assert.equal(configureFirebaseAuth(workspaceUrl, {}), null);
});

test('registers with Firebase, sends verification, and checks the signed-in account', async () => {
  let verified = false;
  const operations = [];
  const firebase = configureFirebaseAuth(workspaceUrl, { FIREBASE_API_KEY: 'test-key' }, async (url, options) => {
    assert.equal(url.origin, 'https://identitytoolkit.googleapis.com');
    assert.equal(url.searchParams.get('key'), 'test-key');
    assert.equal(options.method, 'POST');
    const operation = url.pathname.split(':')[1];
    operations.push(operation);
    const body = JSON.parse(options.body);
    switch (operation) {
      case 'signUp':
        assert.deepEqual(body, { email, password, displayName: 'New user', returnSecureToken: true });
        return Response.json({ idToken: 'test-id-token', localId: 'test-uid' });
      case 'sendOobCode':
        assert.deepEqual(body, { idToken: 'test-id-token', requestType: 'VERIFY_EMAIL', continueUrl: workspaceUrl });
        return Response.json({ email });
      case 'signInWithPassword':
        assert.deepEqual(body, { email, password, returnSecureToken: true });
        return Response.json({ idToken: 'test-id-token', localId: 'test-uid' });
      case 'lookup':
        assert.deepEqual(body, { idToken: 'test-id-token' });
        return Response.json({ users: [{ localId: 'test-uid', email, displayName: 'New user', emailVerified: verified }] });
      default:
        assert.fail(`Unexpected Firebase operation: ${operation}`);
    }
  });
  const registration = await firebase.register({ email, name: 'New user', password });
  await firebase.sendVerification(registration.idToken);
  assert.equal((await firebase.authenticate(email, password)).verified, false);
  verified = true;
  assert.deepEqual(await firebase.authenticate(email, password), {
    uid: 'test-uid', idToken: 'test-id-token', email, name: 'New user', verified: true,
  });
  assert.deepEqual(operations, ['signUp', 'sendOobCode', 'signInWithPassword', 'lookup', 'signInWithPassword', 'lookup']);
});

test('Firebase errors are translated without returning raw provider responses', async () => {
  const errors = ['EMAIL_EXISTS', 'INVALID_LOGIN_CREDENTIALS', 'TOO_MANY_ATTEMPTS_TRY_LATER : Retry later.', 'API_KEY_INVALID'];
  const firebase = configureFirebaseAuth(workspaceUrl, { FIREBASE_API_KEY: 'test-key' }, async () =>
    Response.json({ error: { message: errors.shift() } }, { status: 400 }));
  assert.deepEqual(await firebase.register({ email, password, name: 'New user' }), { outcome: 'duplicate' });
  assert.deepEqual(await firebase.authenticate(email, password), { outcome: 'invalid' });
  assert.deepEqual(await firebase.sendVerification('test-id-token'), { outcome: 'limited' });
  await assert.rejects(firebase.authenticate(email, password), /^Error: Firebase Authentication request failed\.$/);
});

test('requests a Firebase password reset without returning account details', async () => {
  const firebase = configureFirebaseAuth(workspaceUrl, { FIREBASE_API_KEY: 'test-key' }, async (url, options) => {
    assert.equal(url.pathname, '/v1/accounts:sendOobCode');
    assert.deepEqual(JSON.parse(options.body), { requestType: 'PASSWORD_RESET', email });
    return Response.json({ email });
  });
  assert.deepEqual(await firebase.sendPasswordReset(email), { email });
});
