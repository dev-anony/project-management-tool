const priorities = { High: 0, Medium: 1, Low: 2 }

export function groupMyWork(items, today) {
  const groups = { Overdue: [], Upcoming: [], 'No due date': [], Completed: [] }
  for (const item of items) {
    const name = item.completed ? 'Completed' : !item.dueDate ? 'No due date' : item.dueDate < today ? 'Overdue' : 'Upcoming'
    groups[name].push(item)
  }

  const compare = (a, b) => a.dueDate.localeCompare(b.dueDate)
    || priorities[a.priority] - priorities[b.priority]
    || a.project.name.localeCompare(b.project.name)
    || a.number - b.number
  return Object.entries(groups).map(([name, issues]) => ({ name, issues: issues.sort(compare) }))
}
