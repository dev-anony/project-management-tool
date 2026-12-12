const storageKey = 'stride.workspace.v1'

export const people = [
  { id: 'maya', name: 'Maya Chen', initials: 'MC', tone: 'lavender' },
  { id: 'jordan', name: 'Jordan Lee', initials: 'JL', tone: 'mint' },
  { id: 'sara', name: 'Sara Patel', initials: 'SP', tone: 'peach' },
  { id: 'alex', name: 'Alex Morgan', initials: 'AM', tone: 'sky' },
]

export const types = ['Story', 'Task', 'Bug']
export const priorities = ['High', 'Medium', 'Low']

function seedIssue(number, columnId, title, type, priority, assignee, label, description) {
  return { id: `issue-${number}`, number, columnId, title, type, priority, assignee, label, description, dueDate: '' }
}

const initialWorkspace = {
  name: 'Product Studio',
  nextIssue: 129,
  columns: [
    { id: 'todo', name: 'To do', tone: 'neutral' },
    { id: 'progress', name: 'In progress', tone: 'blue' },
    { id: 'review', name: 'In review', tone: 'violet' },
    { id: 'done', name: 'Done', tone: 'green' },
  ],
  issues: [
    seedIssue(118, 'todo', 'Design empty states for the dashboard', 'Story', 'Medium', 'maya', 'Design', 'Design the first-run and no-results states for the dashboard.'),
    seedIssue(121, 'todo', 'Set up checkout analytics events', 'Task', 'Low', 'jordan', 'Analytics', 'Track the key checkout steps so the team can measure funnel drop-off.'),
    seedIssue(126, 'todo', 'Fix spacing in mobile navigation', 'Bug', 'High', 'sara', 'Frontend', 'Check the spacing between navigation items on narrow screens.'),
    seedIssue(114, 'progress', 'Build the project settings page', 'Story', 'High', 'alex', 'Frontend', 'Create a project settings screen with editable project details.'),
    seedIssue(119, 'progress', 'Update shared button components', 'Task', 'Medium', 'maya', 'Design system', 'Align button sizes, states, and variants with the shared design system.'),
    seedIssue(127, 'progress', 'Refine the signup flow copy', 'Task', 'Low', 'sara', 'Content', 'Review the onboarding copy for clarity and consistency.'),
    seedIssue(112, 'review', 'Review onboarding illustrations', 'Story', 'Medium', 'maya', 'Design', 'Review the latest illustration set in context on desktop and mobile.'),
    seedIssue(123, 'review', 'Handle expired session redirects', 'Bug', 'High', 'jordan', 'Platform', 'Return users to their original page after signing back in.'),
    seedIssue(105, 'done', 'Connect the feedback widget', 'Task', 'Low', 'alex', 'Frontend', 'Connect the feedback widget to the product feedback inbox.'),
    seedIssue(109, 'done', 'Publish the new typography scale', 'Story', 'Medium', 'sara', 'Design system', 'Publish the updated type scale in the shared component library.'),
  ],
}

export function loadWorkspace() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    if (saved?.columns?.length && Array.isArray(saved.issues) && Number.isInteger(saved.nextIssue)) return saved
  } catch {
    // A blocked browser store or invalid snapshot should not prevent opening the board.
  }
  return initialWorkspace
}

export function saveWorkspace(workspace) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(workspace))
    return true
  } catch {
    return false
  }
}

async function workspaceRequest(method, body, signal) {
  const timeout = AbortSignal.timeout(12000)
  const response = await fetch('/api/workspace', {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data || !Number.isSafeInteger(data.revision)) {
    const error = new Error(data?.message || 'Could not connect to the workspace server.')
    error.status = response.status
    throw error
  }
  return data
}

export function putWorkspace(workspace, revision, signal) {
  return workspaceRequest('PUT', { workspace, revision }, signal)
}

export async function fetchWorkspace(signal) {
  const snapshot = await workspaceRequest('GET', null, signal)
  if (snapshot.workspace) return snapshot
  try {
    return await putWorkspace(loadWorkspace(), 0, signal)
  } catch (error) {
    if (error.status !== 409) throw error
    return workspaceRequest('GET', null, signal)
  }
}

export function issueKey(issue) {
  return `PS-${issue.number}`
}

export function moveIssue(issues, id, columnId, beforeId) {
  const issue = issues.find((item) => item.id === id)
  if (!issue || id === beforeId) return issues
  const next = issues.filter((item) => item.id !== id)
  const beforeIndex = next.findIndex((item) => item.id === beforeId && item.columnId === columnId)
  const index = beforeIndex >= 0 ? beforeIndex : next.length
  next.splice(index, 0, { ...issue, columnId })
  return next
}
