import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import Workspace from '../src/models/Workspace.js';
import workspaceRouter from '../src/routes/workspaceRouter.js';

const board = {
  name: 'Test project',
  nextIssue: 2,
  columns: [{ id: 'todo', name: 'To do', tone: 'neutral' }, { id: 'done', name: 'Done', tone: 'green' }],
  issues: [{ id: 'issue-1', number: 1, columnId: 'todo', title: 'First issue', type: 'Task', priority: 'Medium' }],
};

test('validates board structure and issue references', async () => {
  const validate = (workspace) => new Workspace({ _id: 'studio', revision: 1, workspace }).validate();
  await validate(board);
  await assert.rejects(validate({ ...board, columns: [] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...board, columns: [...board.columns, { id: 'dupe', name: 'DONE', tone: 'blue' }] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...board, issues: [{ ...board.issues[0], columnId: 'missing' }] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...board, issues: [{ ...board.issues[0], dueDate: '2026-02-30' }] }), { name: 'ValidationError' });
});

const mongoUri = process.env.WORKSPACE_TEST_MONGO_URI;
test('persists edits and rejects a stale or invalid snapshot', { skip: !mongoUri }, async (t) => {
  const dbName = `stride_test_${randomUUID().replaceAll('-', '')}`;
  await mongoose.connect(mongoUri, { dbName, serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    try { await mongoose.connection.dropDatabase(); }
    finally { await mongoose.disconnect(); }
  });
  const app = express();
  app.use('/api/workspace', workspaceRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api/workspace`;
  const put = (workspace, revision) => fetch(url, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace, revision }),
  });
  assert.deepEqual(await (await fetch(url)).json(), { revision: 0, workspace: null });
  const created = await put(board, 0);
  assert.equal(created.status, 200);
  assert.equal((await created.json()).revision, 1);
  assert.equal((await put(board, 0)).status, 409);
  const moved = { ...board, columns: board.columns.toReversed(), issues: [{ ...board.issues[0], columnId: 'done' }] };
  const results = await Promise.all([put(moved, 1), put(moved, 1)]);
  assert.deepEqual(results.map((response) => response.status).sort(), [200, 409]);
  await Promise.all(results.map((response) => response.json()));
  assert.equal((await put({ ...moved, columns: [] }, 2)).status, 400);
  const snapshot = await (await fetch(url)).json();
  assert.equal(snapshot.revision, 2);
  assert.equal(snapshot.workspace.columns[0].id, 'done');
  assert.equal(snapshot.workspace.issues[0].columnId, 'done');
});
