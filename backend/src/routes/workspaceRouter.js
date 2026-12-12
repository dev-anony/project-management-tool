import express from 'express';
import Workspace from '../models/Workspace.js';

const router = express.Router();
const id = 'studio';
const snapshot = (record) => ({ revision: record?.revision ?? 0, workspace: record?.workspace ?? null });

router.use(express.json({ limit: '2mb' }));

router.get('/', async (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store').json(snapshot(await Workspace.findById(id).lean()));
  } catch {
    res.status(503).json({ message: 'The workspace database is unavailable.' });
  }
});

router.put('/', async (req, res) => {
  const { revision, workspace } = req.body ?? {};
  if (!Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER || !workspace || typeof workspace !== 'object' || Array.isArray(workspace)) {
    return res.status(400).json({ message: 'A workspace snapshot and valid revision are required.' });
  }

  try {
    const candidate = new Workspace({ _id: id, revision: revision + 1, workspace });
    await candidate.validate();
    // The expected revision prevents concurrent saves from overwriting one another.
    const saved = revision === 0
      ? await Workspace.create(candidate.toObject())
      : await Workspace.findOneAndUpdate({ _id: id, revision }, {
        $set: { revision: candidate.revision, workspace: candidate.workspace.toObject() },
      }, { returnDocument: 'after' }).lean();

    if (saved) return res.json(snapshot(saved));
  } catch (error) {
    if (['ValidationError', 'StrictModeError', 'CastError'].includes(error.name)) {
      return res.status(400).json({ message: 'The workspace contains invalid columns or issues.' });
    }
    if (error.code !== 11000) return res.status(503).json({ message: 'The workspace could not be saved to the database.' });
  }
  return res.status(409).json({ message: 'This board changed in another tab. Reload before making more changes.' });
});

router.use((error, _req, res, next) => {
  if (error.type === 'entity.too.large') return res.status(413).json({ message: 'This board is too large to save.' });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ message: 'The workspace snapshot is not valid JSON.' });
  return next(error);
});

export default router;
