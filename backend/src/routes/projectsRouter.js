import express from 'express';
import { randomUUID } from 'node:crypto';
import Workspace, { primaryProjectId, projectKeyPattern } from '../models/Workspace.js';
import { requireSession } from '../utils/projectAuth.js';
import { publishProjectRevision } from '../utils/projectEvents.js';
import { defaultColumns, describeProject, isCompletedColumn, listProjects } from '../utils/projectDirectory.js';
import workspaceRouter from './workspaceRouter.js';

const router = express.Router();

router.get('/', requireSession, async (req, res) => {
  return res.set('Cache-Control', 'no-store').json({ projects: await listProjects(req.user._id) });
});

router.get('/mine', requireSession, async (req, res) => {
  const assigned = String(req.user._id);
  const projects = await Workspace.aggregate([
    { $match: { archivedAt: null, 'members.userId': req.user._id, 'workspace.issues.assignee': assigned } },
    { $project: {
      key: 1, name: '$workspace.name', columns: '$workspace.columns',
      issues: { $filter: { input: '$workspace.issues', cond: { $eq: ['$$this.assignee', assigned] } } },
    } },
  ]);
  const items = projects.flatMap((project) => {
    const statuses = new Map(project.columns.map((column) => [column.id, column]));
    return project.issues.map(({ id, number, title, priority, dueDate, columnId }) => ({
      id, number, title, priority, dueDate: dueDate || '',
      status: statuses.get(columnId)?.name ?? 'Unknown status',
      completed: isCompletedColumn(statuses.get(columnId)),
      project: { id: project._id, name: project.name, key: project.key ?? 'PS' },
    }));
  });
  return res.set('Cache-Control', 'no-store').json({ items });
});

router.post('/', requireSession, express.json({ limit: '8kb' }), async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const key = typeof req.body?.key === 'string' ? req.body.key.trim().toUpperCase() : '';
  if (!name || name.length > 42 || !projectKeyPattern.test(key)) {
    return res.status(400).json({ message: 'Enter a project name and a 2-8 character key starting with a letter.' });
  }
  if (key === 'PS') return res.status(409).json({ message: 'That project key is already reserved for the original project.' });
  try {
    const project = await Workspace.create({
      _id: randomUUID(), key, revision: 1,
      workspace: { name, nextIssue: 1, issues: [], columns: defaultColumns },
      members: [{ userId: req.user._id, role: 'admin' }],
    });
    return res.status(201).json({ project: describeProject(project, 'admin') });
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.key) return res.status(409).json({ message: 'That project key is already in use.' });
    throw error;
  }
});

router.patch('/:projectId/archive', requireSession, express.json({ limit: '1kb' }), async (req, res) => {
  const { projectId } = req.params;
  const { archived } = req.body ?? {};
  if (typeof archived !== 'boolean' || (projectId !== primaryProjectId && !/^[a-f0-9-]{36}$/.test(projectId))) {
    return res.status(400).json({ message: 'Choose a valid project and archive state.' });
  }
  const project = await Workspace.findOneAndUpdate({ _id: projectId, members: { $elemMatch: { userId: req.user._id, role: 'admin' } } },
    { $set: { archivedAt: archived ? new Date() : null }, $inc: { revision: 1 } },
    { returnDocument: 'after' }).select('revision archivedAt').lean();
  if (!project) return res.status(403).json({ message: 'Only project admins can archive or restore a project.' });
  publishProjectRevision(projectId, project.revision);
  return res.json({ archived: Boolean(project.archivedAt) });
});

router.use('/:projectId', workspaceRouter);

export default router;
