import { apiRequest } from './projectApi.js'

export const types = ['Story', 'Task', 'Bug']
export const priorities = ['High', 'Medium', 'Low']

export const fetchWorkspace = (id, signal) => apiRequest(`projects/${id}`, { signal })
export const putWorkspace = (id, workspace, revision) => apiRequest(`projects/${id}`, { method: 'PUT', body: { workspace, revision } })

export function issueKey(issue, projectKey) {
  return `${projectKey}-${issue.number}`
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

export function rebaseIssueMove(previous, latest, id, columnId, beforeId) {
  const before = previous.issues.find((issue) => issue.id === id)
  const current = latest.issues.find((issue) => issue.id === id)
  if (!before || !current || JSON.stringify(before) !== JSON.stringify(current)) return null
  if (!latest.columns.some((column) => column.id === columnId)) return null
  if (beforeId && !latest.issues.some((issue) => issue.id === beforeId && issue.columnId === columnId)) return null
  return { ...latest, issues: moveIssue(latest.issues, id, columnId, beforeId) }
}
