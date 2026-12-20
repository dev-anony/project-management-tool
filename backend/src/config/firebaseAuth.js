const invalidCredentials = new Set([
  'EMAIL_NOT_FOUND', 'INVALID_PASSWORD', 'INVALID_LOGIN_CREDENTIALS', 'USER_DISABLED',
  'INVALID_ID_TOKEN', 'TOKEN_EXPIRED', 'USER_NOT_FOUND',
]);
const tooManyRequests = new Set(['TOO_MANY_ATTEMPTS_TRY_LATER', 'QUOTA_EXCEEDED']);

export function configureFirebaseAuth(workspaceUrl, env = process.env, fetcher = fetch) {
  const key = env.FIREBASE_API_KEY?.trim();
  if (!key) return null;

  async function request(operation, body) {
    const url = new URL(`https://identitytoolkit.googleapis.com/v1/accounts:${operation}`);
    url.searchParams.set('key', key);
    const response = await fetcher(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(3500),
    });
    const data = await response.json();
    if (response.ok) return data;
    const reason = data.error?.message?.split(' : ')[0];
    if (response.status === 429 || tooManyRequests.has(reason)) return { outcome: 'limited' };
    if (invalidCredentials.has(reason)) return { outcome: 'invalid' };
    if (reason === 'EMAIL_EXISTS') return { outcome: 'duplicate' };
    if (reason === 'WEAK_PASSWORD' || reason === 'PASSWORD_DOES_NOT_MEET_REQUIREMENTS') return { outcome: 'weak' };
    throw new Error('Firebase Authentication request failed.');
  }

  return {
    async register({ email, password, name }) {
      return request('signUp', { email, password, displayName: name, returnSecureToken: true });
    },
    async authenticate(email, password) {
      const signIn = await request('signInWithPassword', { email, password, returnSecureToken: true });
      if (signIn.outcome) return signIn;
      if (!signIn.idToken || !signIn.localId) throw new Error('Firebase did not return the signed-in identity.');
      const lookup = await request('lookup', { idToken: signIn.idToken });
      if (lookup.outcome) return lookup;
      const user = lookup.users?.find((entry) => entry.localId === signIn.localId);
      if (!user || user.disabled) return { outcome: 'invalid' };
      return {
        uid: user.localId,
        idToken: signIn.idToken,
        email: user.email,
        name: user.displayName,
        verified: user.emailVerified === true,
      };
    },
    async sendVerification(idToken) {
      return request('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken, continueUrl: workspaceUrl });
    },
    async sendPasswordReset(email) {
      return request('sendOobCode', { requestType: 'PASSWORD_RESET', email });
    },
  };
}
