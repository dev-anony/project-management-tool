import express from 'express';
import bcrypt from 'bcryptjs';
import User from '../models/Users.js';
import Workspace from '../models/Workspace.js';
import SignupRequest from '../models/SignupRequest.js';
import { listProjects } from '../utils/projectDirectory.js';
import { authThrottle, digest, endSession, newToken, normalizeEmail, requireSession, startSession, validEmail, validToken } from '../utils/projectAuth.js';

const router = express.Router();
const throttle = authThrottle();
const signupThrottle = authThrottle();
const dummyHash = bcrypt.hashSync('not a user password', 12);
const publicUser = (user) => ({ id: String(user._id), name: user.name, email: user.email });
const validProfile = (name, password) => typeof name === 'string' && Boolean(name.trim()) && name.trim().length <= 80
  && typeof password === 'string' && password.length >= 12 && Buffer.byteLength(password) <= 72;
const profileMessage = 'Enter a name and a password of at least 12 characters (maximum 72 bytes).';

router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.get('/me', requireSession, async (req, res) => {
  const projects = await listProjects(req.user._id);
  res.json({ user: publicUser(req.user), projects, canCreateProjects: true });
});

router.post('/signup', signupThrottle, async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  if (!validEmail(email)) return res.status(400).json({ message: 'Enter a valid email address.' });
  const send = req.app.locals.sendSignupEmail;
  if (!send) return res.status(503).json({ message: 'Account signup is unavailable until email delivery is configured.' });
  if (await User.exists({ email, isVerified: true })) return res.status(202).json({ accepted: true });

  const now = new Date();
  const token = newToken();
  const tokenDigest = digest(token);
  try {
    await SignupRequest.updateOne({ _id: email, requestedAt: { $lte: new Date(now.getTime() - 60000) } }, {
      $set: { digest: tokenDigest, requestedAt: now, expiresAt: new Date(now.getTime() + 30 * 60000) },
    }, { upsert: true });
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?._id) return res.status(202).json({ accepted: true });
    throw error;
  }

  try {
    await send(email, token);
  } catch {
    await SignupRequest.deleteOne({ _id: email, digest: tokenDigest });
    return res.status(503).json({ message: 'Could not send the setup email. Try again later.' });
  }
  return res.status(202).json({ accepted: true });
});

router.post('/complete-signup', signupThrottle, async (req, res) => {
  const { token, name, password } = req.body ?? {};
  if (!validToken(token)) return res.status(400).json({ message: 'Invalid account setup link.' });
  if (!validProfile(name, password)) return res.status(400).json({ message: profileMessage });

  const signup = await SignupRequest.findOneAndDelete({ digest: digest(token), expiresAt: { $gt: new Date() } });
  if (!signup) return res.status(410).json({ message: 'This setup link has expired or already been used. Request a new link.' });
  const existing = await User.findOne({ email: signup._id }).select('isVerified').lean();
  if (existing?.isVerified) return res.status(409).json({ message: 'An account already uses this address. Sign in instead.' });
  const profile = { email: signup._id, name: name.trim(), password: await bcrypt.hash(password, 12), isVerified: true };
  let user;

  try {
    if (existing) {
      user = await User.findOneAndUpdate({ _id: existing._id, isVerified: { $ne: true } }, {
        $set: profile,
        $unset: { verificationToken: '', verificationExpires: '', resetPasswordToken: '', resetPasswordExpires: '' },
      }, { returnDocument: 'after' });
    } else {
      user = await User.create(profile);
    }
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  if (!user) return res.status(409).json({ message: 'An account already uses this address. Sign in instead.' });
  await startSession(req, res, user._id);
  return res.status(201).json({ user: publicUser(user) });
});

router.post('/login', throttle, async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const { password } = req.body ?? {};
  if (!validEmail(email) || typeof password !== 'string' || Buffer.byteLength(password) > 72 || !password.length) {
    return res.status(400).json({ message: 'Enter a valid email and password.' });
  }
  const user = await User.findOne({ email }).select('name email password isVerified').lean();
  const matches = await bcrypt.compare(password, user?.password || dummyHash);
  if (!user?.isVerified || !matches) return res.status(401).json({ message: 'Email or password is incorrect.' });
  await startSession(req, res, user._id);
  return res.json({ user: publicUser(user) });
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
    if (!existing._id.equals(invite.userId) || !await bcrypt.compare(password, existing.password)) {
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
