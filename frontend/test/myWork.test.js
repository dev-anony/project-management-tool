import assert from 'node:assert/strict'
import test from 'node:test'
import { groupMyWork } from '../src/services/myWork.js'

test('groups assigned issues by due date before completed work', () => {
  const project = { name: 'Laneform' }
  const issue = (number, dueDate, priority = 'Medium', completed = false) => ({ number, dueDate, priority, completed, project })
  const items = [issue(1, ''), issue(2, '2026-06-03'), issue(3, '2026-06-01'), issue(4, '2026-06-01', 'Low', true),
    issue(5, '2026-06-02'), issue(6, '2026-06-01', 'High')]
  assert.deepEqual(groupMyWork(items, '2026-06-02').map(({ name, issues }) => [name, issues.map(({ number }) => number)]), [
    ['Overdue', [6, 3]],
    ['Upcoming', [5, 2]],
    ['No due date', [1]],
    ['Completed', [4]],
  ])
  assert.equal(items[0].number, 1)
})
