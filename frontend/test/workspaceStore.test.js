import assert from 'node:assert/strict'
import test from 'node:test'
import { rebaseIssueMove } from '../src/services/workspaceStore.js'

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
