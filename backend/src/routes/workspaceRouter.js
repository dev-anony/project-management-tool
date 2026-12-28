import express from 'express';
import Workspace, { primaryProjectId } from '../models/Workspace.js';
import peopleRouter, { projectPeople } from './projectPeopleRouter.js';
import issueActivityRouter from './issueActivityRouter.js';
import issueAttachmentsRouter, { removeIssueAttachments } from './issueAttachmentsRouter.js';
import savedViewsRouter from './savedViewsRouter.js';
import { requireSession } from '../utils/projectAuth.js';
import { publishProjectRevision, streamProject } from '../utils/projectEvents.js';
import { projectActivityLimit, recordIssueChanges } from '../utils/issueActivity.js';
import { appendNotifications, assignmentNotifications } from '../utils/notifications.js';

const router = express.Router({ mergeParams: true });
const member = (project, req) => project?.members?.find((entry) => entry.userId.equals(req.user._id));
const snapshot = (record) => ({ revision: record.revision, workspace: record.workspace, archived: Boolean(record.archivedAt) });
const forbidden = (res) => res.status(403).json({ message: 'Your project role does not allow this action.' });
const conflict = (res) => res.status(409).json({ message: 'This board changed elsewhere. Reload before making more changes.' });

function canEditIssues(current, next) {
  if (current.name !== next.name || current.columns.length !== next.columns.length) return false;
  if (JSON.stringify(current.sprints ?? []) !== JSON.stringify(next.sprints ?? [])) return false;
  if (current.columns.some((col, index) => {
    const other = next.columns[index];
    return col.id !== other.id || col.name !== other.name || col.tone !== other.tone || col.completed !== other.completed;
  })) return false;

  const byId = new Map(next.issues.map((issue) => [issue.id, issue]));
  if (current.issues.some((issue) => byId.get(issue.id)?.number !== issue.number)) return false;
  const previousIds = new Set(current.issues.map((issue) => issue.id));
  const added = next.issues.filter((issue) => !previousIds.has(issue.id)).map((issue) => issue.number).sort((a, b) => a - b);
  return next.nextIssue === current.nextIssue + added.length && added.every((number, index) => number === current.nextIssue + index);
}

router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.use(requireSession, express.json({ limit: '2mb' }));
router.use((req, res, next) => {
  req.projectId = req.params.projectId ?? primaryProjectId;
  if (req.projectId !== primaryProjectId && !/^[a-f0-9-]{36}$/.test(req.projectId)) return forbidden(res);
  return next();
});
router.use(async (req, res, next) => {
  if (['GET', 'HEAD'].includes(req.method)) return next();
  const project = await Workspace.findById(req.projectId).select('archivedAt').lean();
  if (project?.archivedAt) return res.status(423).json({ message: 'This project is archived and read-only.' });
  return next();
});
router.use('/people', peopleRouter);
router.use('/saved-views', savedViewsRouter);
router.use('/issues', issueAttachmentsRouter);
router.use('/issues', issueActivityRouter);
router.get('/events', streamProject);

router.get('/', async (req, res) => {
  try {
    const project = await Workspace.findById(req.projectId).select('workspace revision members archivedAt').lean();
    const access = member(project, req);
    if (!access) return forbidden(res);
    const people = (await projectPeople(project)).map(({ id, name }) => ({ id, name }));
    return res.json({ ...snapshot(project), role: access.role, people });
  } catch {
    res.status(503).json({ message: 'The workspace database is unavailable.' });
  }
});

router.put('/', async (req, res) => {
  const { revision, workspace } = req.body ?? {};
  if (!Number.isSafeInteger(revision) || revision < 1 || revision >= Number.MAX_SAFE_INTEGER || !workspace || typeof workspace !== 'object' || Array.isArray(workspace)) {
    return res.status(400).json({ message: 'A workspace snapshot and valid revision are required.' });
  }

  try {
    const project = await Workspace.findById(req.projectId).select('workspace revision members archivedAt').lean();
    const access = member(project, req);
    if (!access || access.role === 'viewer') return forbidden(res);
    if (project.archivedAt) return res.status(423).json({ message: 'This project is archived and read-only.' });
    if (project.revision !== revision) return conflict(res);

    // Older clients omit the background. Keep the saved choice for those writes.
    const background = project.workspace.background ?? 'auto';
    if (access.role !== 'admin' && Object.hasOwn(workspace, 'background') && workspace.background !== background) return forbidden(res);
    const candidate = new Workspace({
      _id: req.projectId,
      revision: revision + 1,
      workspace: { background, ...workspace },
    });
    await candidate.validate();
    const next = candidate.workspace.toObject();
    if (access.role === 'member' && !canEditIssues(project.workspace, next)) return forbidden(res);
    const completedSprints = new Set(next.sprints.filter((sprint) => sprint.state === 'completed').map((sprint) => sprint.id));
    const previousSprints = new Map(project.workspace.issues.map((issue) => [issue.id, issue.sprintId ?? '']));
    if (next.issues.some((issue) => completedSprints.has(issue.sprintId) && previousSprints.get(issue.id) !== issue.sprintId)) {
      return res.status(400).json({ message: 'You cannot add issues to a completed sprint.' });
    }

    const members = new Set(project.members.map((entry) => String(entry.userId)));
    const previous = new Map(project.workspace.issues.map((issue) => [issue.id, issue.assignee]));
    if (next.issues.some(({ id, assignee }) => assignee && !members.has(assignee) && previous.get(id) !== assignee)) {
      return res.status(400).json({ message: 'Assign issues to a project member.' });
    }

    const activity = await recordIssueChanges(project.workspace, next, req.user.name);
    // Persist the history and board in the same revision-checked write.
    const update = { $set: { revision: candidate.revision, workspace: next } };
    if (activity.length) update.$push = { issueActivity: { $each: activity, $slice: -projectActivityLimit } };
    appendNotifications(update, assignmentNotifications(project.workspace, next, req.user, members));
    const saved = await Workspace.findOneAndUpdate({ _id: req.projectId, archivedAt: null, revision, members: { $elemMatch: access } },
      update, { returnDocument: 'after' }).select('workspace revision archivedAt').lean();

    if (saved) {
      const remainingIds = new Set(next.issues.map((issue) => issue.id));
      const deletedIds = project.workspace.issues.filter((issue) => !remainingIds.has(issue.id)).map((issue) => issue.id);
      await removeIssueAttachments(req.projectId, deletedIds).catch(() => console.warn('Could not remove attachments for a deleted issue.'));
      publishProjectRevision(req.projectId, saved.revision);
      return res.json(snapshot(saved));
    }
  } catch (error) {
    if (['ValidationError', 'StrictModeError', 'CastError'].includes(error.name)) {
      return res.status(400).json({ message: 'The workspace contains invalid columns or issues.' });
    }
    if (error.code !== 11000) return res.status(503).json({ message: 'The workspace could not be saved to the database.' });
  }
  return conflict(res);
});

router.use((error, _req, res, next) => {
  if (error.type === 'entity.too.large') return res.status(413).json({ message: 'This board is too large to save.' });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ message: 'The workspace snapshot is not valid JSON.' });
  return next(error);
});

export default router;
