import Workspace from '../models/Workspace.js';

export const defaultColumns = [
  { id: 'todo', name: 'To do', tone: 'neutral', completed: false },
  { id: 'progress', name: 'In progress', tone: 'blue', completed: false },
  { id: 'review', name: 'In review', tone: 'violet', completed: false },
  { id: 'done', name: 'Done', tone: 'green', completed: true },
];

export const isCompletedColumn = (column) => column?.completed ?? column?.tone === 'green';

export const describeProject = (project, role) => ({
  id: project._id,
  key: project.key ?? 'PS',
  name: project.workspace.name,
  role,
  archived: Boolean(project.archivedAt),
});

export async function listProjects(userId) {
  const projects = await Workspace.find({ 'members.userId': userId })
    .select('key archivedAt workspace.name').select({ members: { $elemMatch: { userId } } })
    .sort({ createdAt: 1, _id: 1 }).lean();
  return projects.map((project) => describeProject(project, project.members[0].role));
}
