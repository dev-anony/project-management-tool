import express from 'express';
import { Types } from 'mongoose';
import Workspace from '../models/Workspace.js';
import { requireSession } from '../utils/projectAuth.js';

const router = express.Router();
const inboxLimit = 50;
router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, requireSession);

router.get('/', async (req, res) => {
  const recipientId = req.user._id;
  const projects = await Workspace.aggregate([
    { $match: { 'members.userId': recipientId, 'notifications.recipientId': recipientId } },
    { $project: {
      key: 1, name: '$workspace.name',
      issues: { $map: { input: '$workspace.issues', as: 'issue', in: { id: '$$issue.id', number: '$$issue.number', title: '$$issue.title' } } },
      notifications: { $filter: { input: '$notifications', cond: { $eq: ['$$this.recipientId', recipientId] } } },
    } },
  ]);
  const items = projects.flatMap((project) => {
    const issues = new Map(project.issues.map((issue) => [issue.id, issue]));
    return project.notifications.flatMap((entry) => {
      const issue = issues.get(entry.issueId);
      if (!issue || issue.number !== entry.issueNumber) return [];
      return [{
        id: String(entry._id), kind: entry.kind, authorName: entry.authorName, createdAt: entry.createdAt, read: Boolean(entry.readAt),
        issue, project: { id: project._id, key: project.key ?? 'PS', name: project.name },
      }];
    });
  });
  items.sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
  return res.json({ items: items.slice(0, inboxLimit), unread: items.filter((item) => !item.read).length });
});

router.post('/read-all', async (req, res) => {
  const recipientId = req.user._id;
  await Workspace.updateMany({ 'members.userId': recipientId, notifications: { $elemMatch: { recipientId, readAt: null } } },
    { $set: { 'notifications.$[entry].readAt': new Date() } },
    { arrayFilters: [{ 'entry.recipientId': recipientId, 'entry.readAt': null }], timestamps: false });
  return res.status(204).end();
});

router.post('/:projectId/:notificationId/read', async (req, res) => {
  const { projectId, notificationId } = req.params;
  if (!/^[a-f0-9]{24}$/.test(notificationId)) return res.status(404).json({ message: 'Notification not found.' });
  const id = new Types.ObjectId(notificationId);
  const recipientId = req.user._id;
  const result = await Workspace.updateOne({
    _id: projectId, 'members.userId': recipientId, notifications: { $elemMatch: { _id: id, recipientId } },
  }, { $set: { 'notifications.$[entry].readAt': new Date() } },
  { arrayFilters: [{ 'entry._id': id, 'entry.recipientId': recipientId, 'entry.readAt': null }], timestamps: false });
  if (!result.matchedCount) return res.status(404).json({ message: 'Notification not found.' });
  return res.status(204).end();
});

export default router;
