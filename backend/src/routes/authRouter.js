import express from 'express';
import bcrypt from 'bcryptjs';
import User from '../models/Users.js';
import Workspace from '../models/Workspace.js';
import { listProjects } from '../utils/projectDirectory.js';
import { authThrottle, digest, endSession, normalizeEmail, requireSession, startSession, validEmail, validToken } from '../utils/projectAuth.js';

const router = express.Router();
const throttle = authThrottle();
const signupThrottle = authThrottle();
const dummyHash = bcrypt.hashSync('not a user password', 12);
const publicUser = (user) => ({ id: String(user._id), name: user.name, email: user.email });
const validName = (name) => typeof name === 'string' && Boolean(name.trim()) && name.trim().length <= 80;
const validPassword = (password) => typeof password === 'string' && password.length > 0 && Buffer.byteLength(password) <= 72;
const validProfile = (name, password) => validName(name) && validPassword(password) && password.length >= 12;
const profileMessage = 'Enter a name and a password of at least 12 characters (maximum 72 bytes).';
const invalidLogin = (res) => res.status(401).json({ message: 'Email or password is incorrect.' });
const limited = (res) => res.status(429).json({ message: 'Too many attempts. Try again later.' });
const unavailable = (res) => res.status(503).json({ message: 'Email verification is temporarily unavailable. Try again later.' });

async function sendVerification(firebase, idToken, res) {
  try {
    const result = await firebase.sendVerification(idToken);
    if (result.outcome === 'limited') return limited(res);
    if (!result.outcome) return res.status(202).json({ accepted: true });
  } catch {
    // Do not log credentials, Firebase tokens, or provider responses.
  }
  return res.status(503).json({ message: 'Could not send the verification email. Sign in with the password you chose to try sending it again.' });
}

async function saveFirebaseUser(existing, identity, email) {
  if (existing?.isVerified) return existing.firebaseUid === identity.uid ? existing : null;
  if (!validName(identity.name)) return null;
  const profile = { email, name: identity.name.trim(), firebaseUid: identity.uid, isVerified: true };
  try {
    const user = existing
      ? await User.findOneAndUpdate({ _id: existing._id, isVerified: { $ne: true }, firebaseUid: { $exists: false } }, {
        $set: profile,
        $unset: { password: '', verificationToken: '', verificationExpires: '', resetPasswordToken: '', resetPasswordExpires: '' },
      }, { returnDocument: 'after' })
      : await User.create(profile);
    if (user) return user;
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  // A concurrent first sign-in may have created the same account.
  return User.findOne({ email, firebaseUid: identity.uid, isVerified: true }).select('name email').lean();
}

router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.get('/me', requireSession, async (req, res) => {
  const projects = await listProjects(req.user._id);
  res.json({ user: publicUser(req.user), projects, canCreateProjects: true });
});

router.post('/signup', signupThrottle, async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const { name, password } = req.body ?? {};
  if (!validEmail(email)) return res.status(400).json({ message: 'Enter a valid email address.' });
  if (!validProfile(name, password)) return res.status(400).json({ message: profileMessage });
  const firebase = req.app.locals.firebaseAuth;
  if (!firebase) return res.status(503).json({ message: 'Account signup is unavailable until Firebase is configured.' });
  if (await User.exists({ email, isVerified: true })) return res.status(202).json({ accepted: true });

  const registration = await firebase.register({ email, name: name.trim(), password });
  if (registration.outcome === 'duplicate') return res.status(202).json({ accepted: true });
  if (registration.outcome === 'limited') return limited(res);
  if (registration.outcome === 'weak') return res.status(400).json({ message: 'Choose a stronger password.' });
  if (!registration.idToken) return unavailable(res);
  return sendVerification(firebase, registration.idToken, res);
});

router.post('/login', throttle, async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const { password } = req.body ?? {};
  if (!validEmail(email) || !validPassword(password)) {
    return res.status(400).json({ message: 'Enter a valid email and password.' });
  }
  let user = await User.findOne({ email }).select('name email password isVerified firebaseUid').lean();
  const firebase = req.app.locals.firebaseAuth;
  if (user?.isVerified && !user.firebaseUid) {
    if (!user.password || !await bcrypt.compare(password, user.password)) return invalidLogin(res);
  } else if (firebase) {
    const identity = await firebase.authenticate(email, password);
    if (identity.outcome === 'limited') return limited(res);
    if (!identity.uid || normalizeEmail(identity.email) !== email || (user?.firebaseUid && user.firebaseUid !== identity.uid)) {
      return invalidLogin(res);
    }
    if (!identity.verified) {
      return res.status(403).json({ code: 'EMAIL_NOT_VERIFIED', message: 'Verify your email before signing in.' });
    }
    user = await saveFirebaseUser(user, identity, email);
    if (!user) return invalidLogin(res);
  } else {
    if (user?.firebaseUid) return unavailable(res);
    await bcrypt.compare(password, dummyHash);
    return invalidLogin(res);
  }
  await startSession(req, res, user._id);
  return res.json({ user: publicUser(user) });
});

router.post('/resend-verification', signupThrottle, async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const { password } = req.body ?? {};
  if (!validEmail(email) || !validPassword(password)) {
    return res.status(400).json({ message: 'Enter a valid email and password.' });
  }
  const firebase = req.app.locals.firebaseAuth;
  if (!firebase) return unavailable(res);
  if (await User.exists({ email, isVerified: true, firebaseUid: { $exists: false } })) return invalidLogin(res);
  const identity = await firebase.authenticate(email, password);
  if (identity.outcome === 'limited') return limited(res);
  if (!identity.idToken || normalizeEmail(identity.email) !== email) return invalidLogin(res);
  if (identity.verified) return res.status(409).json({ message: 'This email is already verified. Sign in to continue.' });
  return sendVerification(firebase, identity.idToken, res);
});

router.post('/password-reset', signupThrottle, async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  if (!validEmail(email)) return res.status(400).json({ message: 'Enter a valid email address.' });
  const firebase = req.app.locals.firebaseAuth;
  if (!firebase) return res.status(503).json({ message: 'Password reset is temporarily unavailable.' });
  try {
    const result = await firebase.sendPasswordReset(email);
    if (result.outcome === 'limited') return limited(res);
    return res.status(202).json({ accepted: true });
  } catch {
    return res.status(503).json({ message: 'Could not send a reset email. Try again later.' });
  }
});

router.post('/logout', async (req, res) => {
  await endSession(req, res);
  res.status(204).end();
});

router.post('/accept-invite', throttle, async (req, res) => {
  const { token, password, name } = req.body ?? {};
  if (!validToken(token) || !validProfile(name, password)) {
    return res.status(400).json({ message: profileMessage });
  }

  const key = digest(token);
  const activeInvite = () => ({ digest: key, expiresAt: { $gt: new Date() } });
  const project = await Workspace.findOne({ invites: { $elemMatch: activeInvite() } }).select('invites').lean();
  const invite = project?.invites.find((entry) => entry.digest === key);
  if (!invite) return res.status(410).json({ message: 'This setup link has expired or is no longer valid.' });

  const existing = await User.findOne({ email: invite.email }).select('password').lean();
  if (existing) {
    if (!existing._id.equals(invite.userId) || !existing.password || !await bcrypt.compare(password, existing.password)) {
      return res.status(409).json({ message: 'An account already uses this address. Ask an admin to add the existing account.' });
    }
  } else {
    try {
      await User.create({ _id: invite.userId, name: name.trim(), email: invite.email, password: await bcrypt.hash(password, 12), isVerified: true });
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ message: 'An account already uses this address. Sign in or ask an admin for access.' });
      throw error;
    }
  }

  // Consume the invite and add its fixed role together, even when requests race.
  const guard = { _id: project._id, invites: { $elemMatch: activeInvite() }, 'members.userId': { $ne: invite.userId } };
  const accepted = await Workspace.updateOne(guard, {
    $pull: { invites: { digest: key } }, $push: { members: { userId: invite.userId, role: invite.role } },
  });
  if (!accepted.modifiedCount) return res.status(410).json({ message: 'This setup link is no longer valid.' });
  await startSession(req, res, invite.userId);
  return res.status(201).json({ success: true });
});

export default router;
