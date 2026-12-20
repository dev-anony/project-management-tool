import assert from 'node:assert/strict'
import test from 'node:test'
import { backgroundOptions, projectBackground } from '../src/services/projectBackground.js'

test('automatic backgrounds are stable per project and explicit colors take precedence', () => {
  const automatic = projectBackground('studio', 'auto')
  assert.equal(projectBackground('studio'), automatic)
  assert.equal(projectBackground('studio', 'invalid'), automatic)
  assert.notEqual(projectBackground('studio', 'auto'), projectBackground('team', 'auto'))
  for (const { id } of backgroundOptions.slice(1)) assert.equal(projectBackground('studio', id), id)
})
