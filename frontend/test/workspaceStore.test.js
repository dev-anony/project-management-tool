import assert from 'node:assert/strict'
import test from 'node:test'
import { groupIssuesByColumn, rebaseIssueMove, sortIssues } from '../src/services/workspaceStore.js'

const columns = [{ id: 'todo' }, { id: 'done' }]
const previous = { columns, issues: [
  { id: 'a', columnId: 'todo', title: 'Move me' },
  { id: 'b', columnId: 'todo', title: 'Other work' },
] }

test('rebases a move over an unrelated issue edit without discarding it', () => {
  const latest = { ...previous, issues: [previous.issues[0], { ...previous.issues[1], title: 'Updated by a teammate' }] }
  const result = rebaseIssueMove(previous, latest, 'a', 'done')
  assert.equal(result.issues.find((issue) => issue.id === 'a').columnId, 'done')
  assert.equal(result.issues.find((issue) => issue.id === 'b').title, 'Updated by a teammate')
  assert.equal(latest.issues[0].columnId, 'todo')
})

test('does not overwrite a concurrent edit to the moved issue', () => {
  const latest = { ...previous, issues: [{ ...previous.issues[0], title: 'Changed by a teammate' }, previous.issues[1]] }
  assert.equal(rebaseIssueMove(previous, latest, 'a', 'done'), null)
})

test('refuses a move when its destination or insertion point disappeared', () => {
  assert.equal(rebaseIssueMove(previous, { ...previous, columns: [columns[0]] }, 'a', 'done'), null)
  assert.equal(rebaseIssueMove(previous, { ...previous, issues: [previous.issues[0]] }, 'a', 'todo', 'b'), null)
})

test('sorts issues by project status, priority, assignee, and title without mutating the board', () => {
  const work = [
    { id: 'a', number: 1, title: 'Zebra', columnId: 'done', priority: 'Low', assignee: '' },
    { id: 'b', number: 2, title: 'Alpha', columnId: 'todo', priority: 'High', assignee: 'member' },
    { id: 'c', number: 3, title: 'Beta', columnId: 'todo', priority: 'Medium', assignee: '' },
  ]
  const team = [{ id: 'member', name: 'Ava' }]
  const ids = (field, direction = 'asc') => sortIssues(work, { field, direction }, columns, team).map((issue) => issue.id)
  assert.deepEqual(ids('columnId'), ['b', 'c', 'a'])
  assert.deepEqual(ids('priority'), ['b', 'c', 'a'])
  assert.deepEqual(ids('priority', 'desc'), ['a', 'c', 'b'])
  assert.deepEqual(ids('assignee'), ['b', 'a', 'c'])
  assert.deepEqual(ids('title'), ['b', 'c', 'a'])
  assert.deepEqual(work.map((issue) => issue.id), ['a', 'b', 'c'])
})

test('groups visible issues once while retaining their board order', () => {
  const work = [previous.issues[0], { id: 'c', columnId: 'done' }, previous.issues[1]]
  const groups = groupIssuesByColumn(work, columns)
  assert.deepEqual(groups.get('todo').map((issue) => issue.id), ['a', 'b'])
  assert.deepEqual(groups.get('done').map((issue) => issue.id), ['c'])
  assert.deepEqual(work.map((issue) => issue.id), ['a', 'c', 'b'])
})
