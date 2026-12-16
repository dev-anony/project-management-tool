import Workspace, { primaryProjectId } from '../models/Workspace.js';

export const defaultColumns = [
  { id: 'todo', name: 'To do', tone: 'neutral' },
  { id: 'progress', name: 'In progress', tone: 'blue' },
  { id: 'review', name: 'In review', tone: 'violet' },
  { id: 'done', name: 'Done', tone: 'green' },
];

export const describeProject = (project, role) => ({
  id: project._id,
  key: project.key ?? 'PS',
  name: project.workspace.name,
  role,
});

export async function canCreateProjects(userId) {
  return Boolean(await Workspace.exists({ _id: primaryProjectId, workspaceAdmins: userId }));
}

export async function listProjects(userId) {
  const projects = await Workspace.find({ 'members.userId': userId })
    .select('key workspace.name').select({ members: { $elemMatch: { userId } } })
    .sort({ createdAt: 1, _id: 1 }).lean();
  return projects.map((project) => describeProject(project, project.members[0].role));
}

export async function initializeWorkspaceAdmins() {
  const guard = { _id: primaryProjectId, workspaceAdmins: { $exists: false }, members: { $elemMatch: { role: 'admin' } } };
  // Grandfather the original admins once, without promoting future project admins.
  await Workspace.updateOne(guard, [{ $set: { workspaceAdmins: { $map: {
    input: { $filter: { input: '$members', cond: { $eq: ['$$this.role', 'admin'] } } }, in: '$$this.userId',
  } } } }], { updatePipeline: true, timestamps: false });
}
