import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import Workspace from '../src/models/Workspace.js';
import User from '../src/models/Users.js';
import Session from '../src/models/Session.js';
import authRouter from '../src/routes/authRouter.js';
import workspaceRouter from '../src/routes/workspaceRouter.js';
import projectsRouter from '../src/routes/projectsRouter.js';
import { browserWrites, makeInvite } from '../src/utils/projectAuth.js';
import { initializeWorkspaceAdmins } from '../src/utils/projectDirectory.js';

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
test('project access, account setup, role enforcement, and board persistence', { skip: !mongoUri }, async (t) => {
  const dbName = `stride_test_${randomUUID().replaceAll('-', '')}`;
  await mongoose.connect(mongoUri, { dbName, serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    try { await mongoose.connection.dropDatabase(); }
    finally { await mongoose.disconnect(); }
  });
  const app = express();
  app.use('/api', cookieParser(), browserWrites);
  app.use('/api/workspace', workspaceRouter);
  app.use('/api/projects', projectsRouter);
  app.use('/api/auth', express.json(), authRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api`;
  const request = (path, { method = 'GET', body, cookie, guard = true } = {}) => fetch(`${url}/${path}`, {
    method, headers: { ...(guard ? { 'X-Stride-Request': '1' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const post = (path, body, cookie) => request(path, { method: 'POST', body, cookie });
  const put = (workspace, revision, cookie) => request('workspace', { method: 'PUT', body: { workspace, revision }, cookie });
  const cookieOf = (response) => response.headers.getSetCookie().find((value) => value.startsWith('stride_session=') && !value.startsWith('stride_session=;'))?.split(';')[0];
  const password = 'a long test password';
  const adminEmail = 'admin@example.test';
  const memberEmail = 'member@example.test';
  const viewerEmail = 'viewer@example.test';
  await Promise.all([Workspace.init(), User.init(), Session.init()]);
  const { token, invite } = makeInvite(adminEmail, 'admin');
  await Workspace.create({ _id: 'studio', revision: 1, workspace: board, invites: [invite] });
  assert.equal((await request('workspace')).status, 401);
  assert.equal((await request('auth/me')).status, 401);
  const accept = (setupToken, name) => post('auth/accept-invite', { token: setupToken, password, name, role: 'admin' });
  const owner = await accept(token, 'Project Admin');
  assert.equal(owner.status, 201);
  const admin = cookieOf(owner);
  assert.ok(admin);
  assert.match(owner.headers.getSetCookie().at(-1), /HttpOnly; SameSite=Strict/i);
  assert.equal((await accept(token, 'Replay')).status, 410);
  const me = await (await request('auth/me', { cookie: admin })).json();
  assert.deepEqual(me.projects, [{ id: 'studio', key: 'PS', name: 'Test project', role: 'admin' }]);
  assert.equal(me.canCreateProjects, true);
  assert.equal((await request('auth/logout', { method: 'POST', cookie: admin, guard: false })).status, 403);
  const createInvite = (email, role, cookie = admin) => post('workspace/people', { email, role }, cookie);
  const memberInvite = await (await createInvite(memberEmail, 'member')).json();
  const member = cookieOf(await accept(memberInvite.token, 'Project Member'));
  const memberData = await (await request('auth/me', { cookie: member })).json();
  assert.equal(memberData.projects[0].role, 'member');
  assert.equal(memberData.canCreateProjects, false);
  assert.equal((await createInvite('other@example.test', 'admin', member)).status, 403);
  const setupViewer = await (await createInvite(viewerEmail, 'viewer')).json();
  const viewer = cookieOf(await accept(setupViewer.token, 'Project Viewer'));
  assert.equal((await post('projects', { name: 'Forbidden', key: 'NO' }, member)).status, 403);
  assert.equal((await post('projects', { name: 'Also forbidden', key: 'NV' }, viewer)).status, 403);
  assert.equal((await post('projects', { name: 'Invalid key', key: '1' }, admin)).status, 400);
  assert.equal((await post('projects', { name: 'Reserved key', key: 'ps' }, admin)).status, 409);
  const create = await post('projects', { name: 'Platform Team', key: 'plat' }, admin);
  assert.equal(create.status, 201);
  const { project: platform } = await create.json();
  assert.equal(platform.key, 'PLAT');
  assert.equal(platform.role, 'admin');
  assert.notEqual(platform.id, 'studio');
  assert.equal((await post('projects', { name: 'Duplicate key', key: 'PlAt' }, admin)).status, 409);
  const projectPath = `projects/${platform.id}`;
  const platformBoard = await (await request(projectPath, { cookie: admin })).json();
  assert.equal(platformBoard.workspace.columns.length, 4);
  assert.equal(platformBoard.workspace.issues.length, 0);
  assert.deepEqual(platformBoard.people.map((person) => person.id), [me.user.id]);
  const adminDirectory = await (await request('projects', { cookie: admin })).json();
  assert.deepEqual(adminDirectory.projects.map(({ id }) => id).sort(), [platform.id, 'studio'].sort());
  const memberDirectory = await (await request('projects', { cookie: member })).json();
  assert.deepEqual(memberDirectory.projects.map(({ id }) => id), ['studio']);
  assert.equal((await request(projectPath, { cookie: member })).status, 403);
  assert.equal((await request(`${projectPath}/people`, { cookie: member })).status, 403);
  const platformUpdate = { ...platformBoard.workspace, nextIssue: 2, issues: [{ ...board.issues[0], title: 'Platform issue' }] };
  assert.equal((await request(projectPath, { method: 'PUT', body: { workspace: platformUpdate, revision: 1 }, cookie: member })).status, 403);
  assert.equal((await request(projectPath, { method: 'PUT', body: { workspace: platformUpdate, revision: 1 }, cookie: admin })).status, 200);
  assert.equal((await (await request(projectPath, { cookie: admin })).json()).workspace.issues[0].title, 'Platform issue');
  assert.equal((await (await request('workspace', { cookie: admin })).json()).workspace.issues[0].title, 'First issue');
  const projectInvite = await (await post(`${projectPath}/people`, { email: 'platform@example.test', role: 'admin' }, admin)).json();
  const platformAdmin = cookieOf(await accept(projectInvite.token, 'Platform Admin'));
  const platformSession = await (await request('auth/me', { cookie: platformAdmin })).json();
  assert.deepEqual(platformSession.projects, [platform]);
  assert.equal(platformSession.canCreateProjects, false);
  assert.equal((await request('workspace', { cookie: platformAdmin })).status, 403);
  assert.equal((await post('projects', { name: 'Forbidden for project admin', key: 'FAIL' }, platformAdmin)).status, 403);
  assert.equal((await request('workspace', { cookie: viewer })).status, 200);
  assert.equal((await put(board, 1, viewer)).status, 403);
  assert.equal((await put({ ...board, name: 'Changed' }, 1, member)).status, 403);
  assert.equal((await put({ ...board, issues: [] }, 1, member)).status, 403);
  assert.equal((await put({ ...board, issues: [{ ...board.issues[0], assignee: new mongoose.Types.ObjectId().toString() }] }, 1, member)).status, 400);
  const moved = { ...board, issues: [{ ...board.issues[0], columnId: 'done', assignee: memberData.user.id }] };
  const results = await Promise.all([put(moved, 1, member), put(moved, 1, member)]);
  assert.deepEqual(results.map((response) => response.status).sort(), [200, 409]);
  await Promise.all(results.map((response) => response.json()));
  assert.equal((await put({ ...moved, columns: [] }, 2, admin)).status, 400);
  assert.equal((await put({ ...moved, columns: board.columns.toReversed() }, 2, admin)).status, 200);
  const snapshot = await (await request('workspace', { cookie: viewer })).json();
  assert.equal(snapshot.revision, 3);
  assert.equal(snapshot.workspace.columns[0].id, 'done');
  assert.equal(snapshot.workspace.issues[0].columnId, 'done');
  assert.equal((await request(`workspace/people/${me.user.id}`, { method: 'DELETE', cookie: admin })).status, 400);
  assert.equal((await request(`workspace/people/${memberData.user.id}`, { method: 'PATCH', body: { role: 'viewer' }, cookie: admin })).status, 204);
  assert.equal((await put(moved, 3, member)).status, 403);
  assert.equal((await request(`workspace/people/${memberData.user.id}`, { method: 'DELETE', cookie: admin })).status, 204);
  assert.equal((await request('workspace', { cookie: member })).status, 403);
  const afterRemoval = await (await request('workspace', { cookie: admin })).json();
  assert.equal(afterRemoval.workspace.issues[0].assignee, '');
  assert.equal((await createInvite(memberEmail, 'member')).status, 201);
  assert.equal((await request('workspace', { cookie: member })).status, 200);
  const staleInvite = await (await createInvite('pending@example.test', 'member')).json();
  assert.equal((await request('workspace/people/invite', { method: 'DELETE', body: { email: 'pending@example.test' }, cookie: admin })).status, 204);
  assert.equal((await accept(staleInvite.token, 'Revoked Invite')).status, 410);
  assert.equal((await request('auth/logout', { method: 'POST', cookie: admin })).status, 204);
  assert.equal((await request('auth/me', { cookie: admin })).status, 401);
  const account = await User.findOne({ email: adminEmail }).lean();
  assert.ok(await bcrypt.compare(password, account.password));
  assert.equal((await post('auth/login', { email: adminEmail, password: 'wrong password' })).status, 401);
  assert.ok(cookieOf(await post('auth/login', { email: adminEmail, password })));

  // Simulate an upgrade from a workspace that predated the separate creator permission.
  await Workspace.updateOne({ _id: 'studio' }, { $unset: { workspaceAdmins: '' } });
  await initializeWorkspaceAdmins();
  await request(`workspace/people/${memberData.user.id}`, { method: 'PATCH', body: { role: 'admin' }, cookie: cookieOf(await post('auth/login', { email: adminEmail, password })) });
  await initializeWorkspaceAdmins();
  const granted = await (await request('auth/me', { cookie: member })).json();
  assert.equal(granted.projects[0].role, 'admin');
  assert.equal(granted.canCreateProjects, false);
});
