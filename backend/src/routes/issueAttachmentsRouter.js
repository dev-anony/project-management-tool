import express from 'express';
import mongoose from 'mongoose';
import Workspace from '../models/Workspace.js';
import IssueAttachment from '../models/IssueAttachment.js';
import { publishProjectCommentRevision } from '../utils/projectEvents.js';

const router = express.Router();
const maxBytes = 5 * 1024 * 1024;
const issueIdPattern = /^[a-zA-Z0-9-]{1,64}$/;
const fileIdPattern = /^[a-f0-9]{24}$/;
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'issueAttachments' });
const publicFile = (file) => ({ id: String(file._id), name: file.name, size: file.size, uploadedBy: file.uploadedBy, createdAt: file.createdAt });

async function announceChange(projectId) {
  const project = await Workspace.findByIdAndUpdate(projectId, { $inc: { commentRevision: 1 } }, { returnDocument: 'after' }).select('commentRevision').lean();
  if (project) publishProjectCommentRevision(projectId, project.commentRevision);
}

export async function removeIssueAttachments(projectId, issueIds) {
  if (!issueIds.length) return;
  const files = await IssueAttachment.find({ projectId, issueId: { $in: issueIds } }).lean();
  for (const file of files) await bucket().delete(file.fileId);
  await IssueAttachment.deleteMany({ projectId, issueId: { $in: issueIds } });
}

export function validAttachmentName(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 160 && !/[\\/\x00-\x1f\x7f]/.test(value);
}

async function loadIssue(req, res, next) {
  if (!issueIdPattern.test(req.params.issueId)) return res.status(404).json({ message: 'This issue is no longer available.' });
  const project = await Workspace.findOne({ _id: req.projectId, 'members.userId': req.user._id })
    .select('members archivedAt workspace.issues.id workspace.issues.number').lean();
  if (!project) return res.status(403).json({ message: 'You do not have access to this project.' });
  const issue = project.workspace.issues.find((item) => item.id === req.params.issueId);
  if (!issue) return res.status(404).json({ message: 'This issue is no longer available.' });
  req.attachmentContext = { issue, archived: Boolean(project.archivedAt), role: project.members.find((item) => item.userId.equals(req.user._id))?.role };
  return next();
}

function canWrite(req, res, next) {
  const { archived, role } = req.attachmentContext;
  if (archived) return res.status(423).json({ message: 'This project is archived and read-only.' });
  if (!['admin', 'member'].includes(role)) return res.status(403).json({ message: 'Your project role does not allow this action.' });
  return next();
}

router.get('/:issueId/attachments', loadIssue, async (req, res) => {
  const { issue } = req.attachmentContext;
  const files = await IssueAttachment.find({ projectId: req.projectId, issueId: issue.id, issueNumber: issue.number }).sort({ createdAt: -1 }).lean();
  return res.set('Cache-Control', 'no-store').json({ items: files.map(publicFile) });
});

router.post('/:issueId/attachments', loadIssue, canWrite, express.raw({ type: 'application/octet-stream', limit: maxBytes }), async (req, res) => {
  const { issue } = req.attachmentContext;
  const name = req.query.name;
  if (!validAttachmentName(name) || !Buffer.isBuffer(req.body) || !req.body.length || req.body.length > maxBytes) {
    return res.status(400).json({ message: 'Choose a file up to 5 MB with a valid name.' });
  }
  const filter = { projectId: req.projectId, issueId: issue.id, issueNumber: issue.number };
  if (await IssueAttachment.countDocuments(filter) >= 20) return res.status(409).json({ message: 'This issue already has 20 attachments.' });
  const storage = bucket();
  const fileId = await new Promise((resolve, reject) => {
    const stream = storage.openUploadStream(name);
    stream.once('finish', () => resolve(stream.id));
    stream.once('error', reject);
    stream.end(req.body);
  });
  try {
    const stillAvailable = await Workspace.exists({ _id: req.projectId, archivedAt: null,
      members: { $elemMatch: { userId: req.user._id, role: { $in: ['admin', 'member'] } } },
      'workspace.issues': { $elemMatch: { id: issue.id, number: issue.number } } });
    if (!stillAvailable) {
      await storage.delete(fileId);
      return res.status(409).json({ message: 'This issue or project changed during the upload.' });
    }
    const file = await IssueAttachment.create({ ...filter, fileId, name, size: req.body.length, uploadedBy: req.user.name });
    await announceChange(req.projectId).catch(() => {});
    return res.status(201).json({ item: publicFile(file) });
  } catch (error) {
    await storage.delete(fileId).catch(() => {});
    throw error;
  }
});

router.get('/:issueId/attachments/:attachmentId/file', loadIssue, async (req, res) => {
  const { issue } = req.attachmentContext;
  if (!fileIdPattern.test(req.params.attachmentId)) return res.status(404).end();
  const file = await IssueAttachment.findOne({ _id: req.params.attachmentId, projectId: req.projectId, issueId: issue.id, issueNumber: issue.number }).lean();
  if (!file) return res.status(404).end();
  res.set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
  bucket().openDownloadStream(file.fileId).on('error', () => {
    if (!res.headersSent) res.status(404).end();
    else res.destroy();
  }).pipe(res);
});

router.delete('/:issueId/attachments/:attachmentId', loadIssue, canWrite, async (req, res) => {
  const { issue } = req.attachmentContext;
  if (!fileIdPattern.test(req.params.attachmentId)) return res.status(404).json({ message: 'Attachment not found.' });
  const filter = { _id: req.params.attachmentId, projectId: req.projectId, issueId: issue.id, issueNumber: issue.number };
  const file = await IssueAttachment.findOne(filter).lean();
  if (!file) return res.status(404).json({ message: 'Attachment not found.' });
  await bucket().delete(file.fileId).catch((error) => { if (error.name !== 'MongoGridFSFileNotFoundError') throw error; });
  await IssueAttachment.deleteOne(filter);
  await announceChange(req.projectId).catch(() => {});
  return res.status(204).end();
});

export default router;
