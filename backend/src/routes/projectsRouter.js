import express from 'express';
import { randomUUID } from 'node:crypto';
import Workspace, { projectKeyPattern } from '../models/Workspace.js';
import { requireSession } from '../utils/projectAuth.js';
import { canCreateProjects, defaultColumns, describeProject, listProjects } from '../utils/projectDirectory.js';
import workspaceRouter from './workspaceRouter.js';

const router = express.Router();

router.get('/', requireSession, async (req, res) => {
  return res.set('Cache-Control', 'no-store').json({ projects: await listProjects(req.user._id) });
});

router.post('/', requireSession, express.json({ limit: '8kb' }), async (req, res) => {
  if (!await canCreateProjects(req.user._id)) return res.status(403).json({ message: 'Only workspace admins can create projects.' });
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

router.use('/:projectId', workspaceRouter);

export default router;
