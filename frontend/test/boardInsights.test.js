import assert from 'node:assert/strict'
import test from 'node:test'
import { localDateKey, summarizeBoard } from '../src/services/boardInsights.js'
import { columnTones, isCompletedColumn } from '../src/services/columnTones.js'

const columns = [{ id: 'todo', name: 'To do', tone: 'neutral' }, { id: 'done', name: 'Done', tone: 'green' }]
const people = [{ id: 'a', name: 'Ava' }, { id: 'b', name: 'Ben' }]
const issue = (number, extra = {}) => ({ id: `issue-${number}`, number, columnId: 'todo', priority: 'Medium', assignee: '', dueDate: '', ...extra })

test('summarizes only open work for attention and workload', () => {
  const issues = [
    issue(1, { dueDate: '2026-07-23', assignee: 'a' }),
    issue(2, { dueDate: '2026-07-24', priority: 'High', assignee: 'a' }),
    issue(3, { dueDate: '2026-07-31', assignee: 'b' }),
    issue(4, { priority: 'High' }),
    issue(5, { columnId: 'done', dueDate: '2026-07-20', priority: 'High' }),
  ]
  const result = summarizeBoard(issues, columns, people, '2026-07-24')
  assert.deepEqual([result.total, result.completed, result.open, result.completionRate], [5, 1, 4, 20])
  assert.deepEqual([result.overdue, result.dueSoon, result.unassigned, result.highPriority], [1, 2, 1, 2])
  assert.deepEqual(result.attention.map((item) => item.number), [1, 2, 3, 4])
  assert.deepEqual(result.workload.map(({ name, count }) => [name, count]), [['Ava', 2], ['Ben', 1], ['Unassigned', 1]])
  assert.deepEqual(result.status.map(({ count }) => count), [4, 1])
})

test('empty boards and week boundaries stay valid', () => {
  assert.equal(summarizeBoard([], columns, people, '2026-12-28').completionRate, 0)
  assert.equal(summarizeBoard([issue(1, { dueDate: '2027-01-04' })], columns, people, '2026-12-28').dueSoon, 1)
  assert.equal(localDateKey(new Date(2026, 0, 2)), '2026-01-02')
})

test('column colors do not change completion semantics', () => {
  assert.equal(new Set(columnTones.map(({ id }) => id)).size, 9)
  assert.equal(isCompletedColumn({ tone: 'green' }), true)
  const recolored = [{ id: 'todo', name: 'To do', tone: 'green', completed: false }, { id: 'done', name: 'Done', tone: 'rose', completed: true }]
  const issues = [issue(1, { dueDate: '2026-07-23' }), issue(2, { columnId: 'done', dueDate: '2026-07-23' })]
  const result = summarizeBoard(issues, recolored, people, '2026-07-24')
  assert.deepEqual([result.completed, result.open, result.overdue], [1, 1, 1])
})
