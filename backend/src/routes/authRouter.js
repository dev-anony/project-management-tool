import express from 'express';
import bcrypt from 'bcryptjs';
import User from '../models/Users.js';
import Workspace, { primaryProjectId } from '../models/Workspace.js';
import { canCreateProjects, listProjects } from '../utils/projectDirectory.js';
import { authThrottle, digest, endSession, normalizeEmail, requireSession, startSession, validEmail, validToken } from '../utils/projectAuth.js';

const router = express.Router();
const throttle = authThrottle();
const dummyHash = bcrypt.hashSync('not a user password', 12);
const publicUser = (user) => ({ id: String(user._id), name: user.name, email: user.email });

router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.get('/me', requireSession, async (req, res) => {
  const [projects, canCreate] = await Promise.all([listProjects(req.user._id), canCreateProjects(req.user._id)]);
  res.json({ user: publicUser(req.user), projects, canCreateProjects: canCreate });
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
  if (!validToken(token) || typeof name !== 'string' || !name.trim() || name.trim().length > 80
    || typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ message: 'Enter a name and a password of at least 12 characters (maximum 72 bytes).' });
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
  const update = {
    $pull: { invites: { digest: key } }, $push: { members: { userId: invite.userId, role: invite.role } },
  };
  let accepted;
  if (project._id === primaryProjectId && invite.role === 'admin') {
    accepted = await Workspace.updateOne({ ...guard, workspaceAdmins: { $exists: false }, 'members.0': { $exists: false } }, {
      ...update, $set: { workspaceAdmins: [invite.userId] },
    });
  }
  if (!accepted?.modifiedCount) accepted = await Workspace.updateOne(guard, update);
  if (!accepted.modifiedCount) return res.status(410).json({ message: 'This setup link is no longer valid.' });
  await startSession(req, res, invite.userId);
  return res.status(201).json({ success: true });
});

export default router;
