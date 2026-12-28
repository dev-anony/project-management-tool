import { isCompletedColumn } from './columnTones.js'

export function localDateKey(date) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function summarizeBoard(issues, columns, people, today) {
  const weekEnd = new Date(`${today}T12:00:00`)
  weekEnd.setDate(weekEnd.getDate() + 7)
  const weekKey = localDateKey(weekEnd)
  const completedColumns = new Set(columns.filter(isCompletedColumn).map((column) => column.id))
  const completed = issues.filter((issue) => completedColumns.has(issue.columnId)).length
  const open = issues.filter((issue) => !completedColumns.has(issue.columnId))
  const overdue = open.filter((issue) => issue.dueDate && issue.dueDate < today).length
  const dueSoon = open.filter((issue) => issue.dueDate && issue.dueDate >= today && issue.dueDate <= weekKey).length
  const unassigned = open.filter((issue) => !issue.assignee).length
  const highPriority = open.filter((issue) => issue.priority === 'High').length
  const attentionRank = (issue) => issue.dueDate && issue.dueDate < today ? 0 : issue.dueDate && issue.dueDate <= weekKey ? 1 : 2
  const attention = open.filter((issue) => attentionRank(issue) < 2 || issue.priority === 'High').sort((a, b) =>
    attentionRank(a) - attentionRank(b)
    || (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31')
    || (a.priority === 'High' ? -1 : 0) - (b.priority === 'High' ? -1 : 0)
    || a.number - b.number)
  const counts = new Map(people.map((person) => [person.id, 0]))
  let formerMember = 0
  for (const issue of open) {
    if (issue.assignee && counts.has(issue.assignee)) counts.set(issue.assignee, counts.get(issue.assignee) + 1)
    else if (issue.assignee) formerMember++
  }
  const workload = [...people.map((person) => ({ id: person.id, name: person.name, count: counts.get(person.id) })),
    { id: '', name: 'Unassigned', count: unassigned },
    ...(formerMember ? [{ id: 'former', name: 'Former member', count: formerMember }] : [])]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  return {
    total: issues.length, completed, open: open.length, overdue, dueSoon, unassigned, highPriority, weekEnd: weekKey,
    completionRate: issues.length ? Math.round(completed / issues.length * 100) : 0,
    status: columns.map((column) => ({ ...column, count: issues.filter((issue) => issue.columnId === column.id).length })),
    attention, workload,
  }
}
