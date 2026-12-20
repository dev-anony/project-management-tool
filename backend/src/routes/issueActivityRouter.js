import express from 'express';
import { Types } from 'mongoose';
import Workspace from '../models/Workspace.js';
import User from '../models/Users.js';
import { commentLimit, projectActivityLimit, projectCommentLimit } from '../utils/issueActivity.js';
import { publishProjectCommentRevision } from '../utils/projectEvents.js';
import { appendNotifications } from '../utils/notifications.js';

const router = express.Router();
const pageSize = 30;
const issueIdPattern = /^[a-zA-Z0-9-]{1,64}$/;
const notFound = (res) => res.status(404).json({ message: 'This issue is no longer available.' });

router.get('/:issueId/activity', async (req, res) => {
  const { issueId } = req.params;
  if (!issueIdPattern.test(issueId)) return notFound(res);
  const rawLimit = req.query.limit;
  const limit = typeof rawLimit === 'string' && /^\d{1,4}$/.test(rawLimit)
    ? Math.min(Math.max(pageSize, Number(rawLimit)), projectCommentLimit + projectActivityLimit) : pageSize;
  const forIssue = (field) => ({
    $slice: [{ $filter: {
      input: { $ifNull: [`$${field}`, []] },
      cond: { $and: [{ $eq: ['$$this.issueId', issueId] }, { $eq: ['$$this.issueNumber', '$issue.number'] }] },
    } }, -(limit + 1)],
  });
  const [project] = await Workspace.aggregate([
    { $match: { _id: req.projectId, 'members.userId': req.user._id } },
    { $project: {
      issueComments: 1, issueActivity: 1,
      issue: { $first: { $filter: { input: '$workspace.issues', cond: { $eq: ['$$this.id', issueId] } } } },
    } },
    { $project: { issue: 1, comments: forIssue('issueComments'), history: forIssue('issueActivity') } },
  ]);
  if (!project) return res.status(403).json({ message: 'You do not have access to this project.' });
  if (!project.issue) return notFound(res);
  const comments = project.comments.map(({ _id, authorName, createdAt, body, mentions }) => ({
    id: String(_id), authorName, createdAt, body, mentions: (mentions ?? []).map(({ name }) => name),
  }));
  const history = project.history.map(({ _id, authorName, createdAt, changes }) => ({ id: String(_id), authorName, createdAt, changes }));
  const entries = [...comments, ...history].sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
  return res.json({ entries: entries.slice(0, limit), hasMore: entries.length > limit });
});

router.post('/:issueId/comments', async (req, res) => {
  const { issueId } = req.params;
  if (!issueIdPattern.test(issueId)) return notFound(res);
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  if (!body || body.length > commentLimit) return res.status(400).json({ message: 'Enter a comment of 1 to 2000 characters.' });
  const requestedMentions = req.body?.mentions ?? [];
  if (!Array.isArray(requestedMentions) || requestedMentions.length > 8 || requestedMentions.some((id) => typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id))) {
    return res.status(400).json({ message: 'Choose up to eight project members to mention.' });
  }
  const mentionIds = [...new Set(requestedMentions)].filter((id) => id !== String(req.user._id));
  const membership = { _id: req.projectId, archivedAt: null, members: { $elemMatch: { userId: req.user._id, role: { $in: ['admin', 'member'] } } } };
  const project = await Workspace.findOne(membership).select('members.userId workspace.issues.id workspace.issues.number').lean();
  if (!project) return res.status(403).json({ message: 'Only project admins and members can post comments.' });
  const issue = project.workspace.issues.find((candidate) => candidate.id === issueId);
  if (!issue) return notFound(res);
  const issueNumber = issue.number;
  const memberIds = new Set(project.members.map(({ userId }) => String(userId)));
  if (mentionIds.some((id) => !memberIds.has(id))) return res.status(400).json({ message: 'You can only mention people in this project.' });
  const mentionedUsers = mentionIds.length ? await User.find({ _id: { $in: mentionIds }, isVerified: true }).select('name').lean() : [];
  if (mentionedUsers.length !== mentionIds.length) return res.status(400).json({ message: 'A mentioned account is no longer available.' });
  const mentions = mentionedUsers.map(({ _id, name }) => ({ userId: _id, name }));
  const entry = { _id: new Types.ObjectId(), issueId, issueNumber, authorName: req.user.name, createdAt: new Date(), body, mentions };
  const update = { $push: { issueComments: entry }, $inc: { commentRevision: 1 } };
  appendNotifications(update, mentions.map(({ userId }) => ({
    issueId, issueNumber, recipientId: userId, kind: 'mention', authorName: entry.authorName, createdAt: entry.createdAt,
  })));
  const saved = await Workspace.findOneAndUpdate({
    ...membership,
    ...(mentionIds.length ? { 'members.userId': { $all: mentionIds } } : {}),
    'workspace.issues': { $elemMatch: { id: issueId, number: issueNumber } },
    [`issueComments.${projectCommentLimit - 1}`]: { $exists: false },
  }, update, { returnDocument: 'after' }).select('commentRevision').lean();
  if (!saved) return res.status(409).json({ message: 'The issue, your access, or the project comment limit has changed.' });
  publishProjectCommentRevision(req.projectId, saved.commentRevision);
  return res.status(201).json({ entry: { id: String(entry._id), authorName: entry.authorName, createdAt: entry.createdAt, body, mentions: mentions.map(({ name }) => name) } });
});

export default router;
