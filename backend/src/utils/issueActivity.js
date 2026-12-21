import User from '../models/Users.js';

export const commentLimit = 2000;
export const projectCommentLimit = 1000;
export const projectActivityLimit = 500;

const trackedFields = {
  title: 'Title',
  columnId: 'Status',
  assignee: 'Assignee',
  priority: 'Priority',
  type: 'Issue type',
  label: 'Label',
  dueDate: 'Due date',
  sprintId: 'Sprint',
  description: 'Description',
};

export async function recordIssueChanges(previous, next, authorName) {
  const issuesById = new Map(previous.issues.map((issue) => [issue.id, issue]));
  const previousColumns = new Map(previous.columns.map((column) => [column.id, column.name]));
  const nextColumns = new Map(next.columns.map((column) => [column.id, column.name]));
  const previousSprints = new Map((previous.sprints ?? []).map((sprint) => [sprint.id, sprint.name]));
  const nextSprints = new Map((next.sprints ?? []).map((sprint) => [sprint.id, sprint.name]));
  const assignees = new Set();
  for (const issue of next.issues) {
    const old = issuesById.get(issue.id);
    if (!old || old.assignee === issue.assignee) continue;
    for (const id of [old.assignee, issue.assignee]) {
      if (id && /^[a-f0-9]{24}$/.test(id)) assignees.add(id);
    }
  }
  const people = assignees.size ? await User.find({ _id: { $in: [...assignees] } }).select('name').lean() : [];
  const names = new Map(people.map((person) => [String(person._id), person.name]));
  function value(field, text, columns, sprints) {
    if (field === 'columnId') return columns.get(text) ?? text;
    if (field === 'sprintId') return text ? sprints.get(text) ?? text : 'Backlog';
    if (field === 'assignee') return text ? names.get(text) ?? 'Team member' : 'Unassigned';
    return text;
  }

  const createdAt = new Date();
  return next.issues.flatMap((issue) => {
    const old = issuesById.get(issue.id);
    const changes = !old || old.number !== issue.number ? [{ field: 'Created issue' }] : Object.entries(trackedFields).flatMap(([key, field]) => {
      const from = old[key] ?? '';
      const to = issue[key] ?? '';
      if (from === to) return [];
      return key === 'description' ? [{ field }] : [{ field, from: value(key, from, previousColumns, previousSprints), to: value(key, to, nextColumns, nextSprints) }];
    });
    if (old && JSON.stringify(old.checklist ?? []) !== JSON.stringify(issue.checklist ?? [])) changes.push({ field: 'Checklist' });
    return changes.length ? [{ issueId: issue.id, issueNumber: issue.number, authorName, createdAt, changes }] : [];
  });
}
