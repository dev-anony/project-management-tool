import express from 'express';
import { isObjectIdOrHexString } from 'mongoose';
import Workspace from '../models/Workspace.js';
import SavedView from '../models/SavedView.js';

const router = express.Router();
const publicView = (view) => ({ id: String(view._id), name: view.name, query: view.query, filters: view.filters,
  view: view.view, boardScope: view.boardScope });

router.use(async (req, res, next) => {
  if (!await Workspace.exists({ _id: req.projectId, 'members.userId': req.user._id })) {
    return res.status(403).json({ message: 'You do not have access to this project.' });
  }
  return next();
});

router.get('/', async (req, res) => {
  const views = await SavedView.find({ userId: req.user._id, projectId: req.projectId }).sort({ createdAt: 1 }).lean();
  return res.set('Cache-Control', 'no-store').json({ items: views.map(publicView) });
});

router.post('/', async (req, res) => {
  const { name, query = '', filters, view, boardScope = 'all' } = req.body ?? {};
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const valid = cleanName.length > 0 && cleanName.length <= 40 && typeof query === 'string' && query.length <= 120
    && filters && typeof filters === 'object' && !Array.isArray(filters)
    && ['', 'Story', 'Task', 'Bug'].includes(filters.type)
    && ['', 'High', 'Medium', 'Low'].includes(filters.priority)
    && typeof filters.assignee === 'string' && (filters.assignee === '' || filters.assignee === 'unassigned' || /^[a-f0-9]{24}$/.test(filters.assignee))
    && ['Board', 'List', 'Insights'].includes(view) && ['all', 'active'].includes(boardScope);
  if (!valid) return res.status(400).json({ message: 'Choose a name and valid view filters.' });
  const owner = { userId: req.user._id, projectId: req.projectId };
  if (await SavedView.countDocuments(owner) >= 20) return res.status(409).json({ message: 'You can save up to 20 views per project.' });
  try {
    const saved = await SavedView.create({ ...owner, name: cleanName, normalizedName: cleanName.toLowerCase(), query, filters, view, boardScope });
    return res.status(201).json({ item: publicView(saved) });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'A saved view with this name already exists.' });
    throw error;
  }
});

router.delete('/:id', async (req, res) => {
  if (!isObjectIdOrHexString(req.params.id)) return res.status(404).json({ message: 'Saved view not found.' });
  const deleted = await SavedView.deleteOne({ _id: req.params.id, userId: req.user._id, projectId: req.projectId });
  if (!deleted.deletedCount) return res.status(404).json({ message: 'Saved view not found.' });
  return res.status(204).end();
});

export default router;
