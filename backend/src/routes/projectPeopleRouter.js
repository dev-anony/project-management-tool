import express from 'express';
import { isObjectIdOrHexString } from 'mongoose';
import Workspace, { projectRoles } from '../models/Workspace.js';
import User from '../models/Users.js';
import { makeInvite, normalizeEmail, validEmail } from '../utils/projectAuth.js';

const router = express.Router();
const actor = (req) => ({ userId: req.user._id, role: 'admin' });
const adminGuard = (req) => ({ _id: req.projectId, members: { $elemMatch: actor(req) } });
const adminProject = (req) => Workspace.findOne(adminGuard(req)).select('members invites').lean();

export async function projectPeople(project) {
  const members = project.members ?? [];
  const accounts = await User.find({ _id: { $in: members.map((member) => member.userId) }, isVerified: true }).select('name email').lean();
  const roles = new Map(members.map((entry) => [String(entry.userId), entry.role]));
  return accounts.map(({ _id, name, email }) => ({ id: String(_id), name, email, role: roles.get(String(_id)) })).sort((a, b) => a.name.localeCompare(b.name));
}

router.get('/', async (req, res) => {
  const project = await adminProject(req);
  if (!project) return res.status(403).json({ message: 'Only project admins can manage people.' });
  return res.json({
    members: await projectPeople(project),
    invites: project.invites.filter(({ expiresAt }) => expiresAt > new Date()).map(({ email, role, expiresAt }) => ({ email, role, expiresAt })),
  });
});

router.post('/', async (req, res) => {
  const project = await adminProject(req);
  if (!project) return res.status(403).json({ message: 'Only project admins can add people.' });
  const email = normalizeEmail(req.body?.email);
  const { role } = req.body ?? {};
  if (!validEmail(email) || !projectRoles.includes(role)) return res.status(400).json({ message: 'Enter a valid email and project role.' });
  const account = await User.findOne({ email }).select('isVerified').lean();
  const guard = adminGuard(req);
  if (account) {
    if (!account.isVerified) return res.status(409).json({ message: 'This existing account must finish verification first.' });
    const added = await Workspace.updateOne({ ...guard, 'members.userId': { $ne: account._id } }, {
      $push: { members: { userId: account._id, role } }, $pull: { invites: { email } },
    });
    if (!added.modifiedCount) return res.status(409).json({ message: 'This account already has access, or your role changed.' });
    return res.status(201).json({ token: null });
  }

  const { token, invite } = makeInvite(email, role);
  // Reissuing a link replaces the previous one for this email.
  const updated = await Workspace.updateOne(guard, [{ $set: {
    invites: { $concatArrays: [{ $filter: { input: { $ifNull: ['$invites', []] }, cond: { $ne: ['$$this.email', { $literal: email }] } } }, [{ $literal: invite }]] },
  } }], { updatePipeline: true });
  if (!updated.modifiedCount) return res.status(403).json({ message: 'You no longer have admin access.' });
  return res.status(201).json({ token });
});

router.delete('/invite', async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  if (!validEmail(email)) return res.status(400).json({ message: 'Enter a valid email.' });
  const result = await Workspace.updateOne(adminGuard(req), { $pull: { invites: { email } } });
  if (!result.matchedCount) return res.status(403).json({ message: 'Only admins can revoke invitations.' });
  return res.status(204).end();
});

router.patch('/:id', async (req, res) => {
  const { id } = req.params;
  const { role } = req.body ?? {};
  if (!isObjectIdOrHexString(id) || !projectRoles.includes(role) || req.user._id.equals(id)) return res.status(400).json({ message: 'Choose another person and a valid project role.' });
  const result = await Workspace.updateOne({ ...adminGuard(req), 'members.userId': id }, {
    $set: { 'members.$[target].role': role },
  }, { arrayFilters: [{ 'target.userId': id }], runValidators: true });
  if (!result.matchedCount) return res.status(403).json({ message: 'The member or your admin access is no longer available.' });
  return res.status(204).end();
});

router.delete('/:id', async (req, res) => {
  const { id } = req.params;
  if (!isObjectIdOrHexString(id) || req.user._id.equals(id)) return res.status(400).json({ message: 'You cannot remove your own access.' });
  const result = await Workspace.updateOne({ ...adminGuard(req), 'members.userId': id }, {
    $pull: { members: { userId: id } },
    $set: { 'workspace.issues.$[issue].assignee': '' },
    $inc: { revision: 1 },
  }, { arrayFilters: [{ 'issue.assignee': id }] });
  if (!result.matchedCount) return res.status(403).json({ message: 'The member or your admin access is no longer available.' });
  return res.status(204).end();
});

export default router;
