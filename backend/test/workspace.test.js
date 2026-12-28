import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import Workspace from '../src/models/Workspace.js';
import IssueAttachment from '../src/models/IssueAttachment.js';
import SavedView from '../src/models/SavedView.js';
import User from '../src/models/Users.js';
import Session from '../src/models/Session.js';
import authRouter from '../src/routes/authRouter.js';
import workspaceRouter from '../src/routes/workspaceRouter.js';
import projectsRouter from '../src/routes/projectsRouter.js';
import notificationsRouter from '../src/routes/notificationsRouter.js';
import { browserWrites, makeInvite } from '../src/utils/projectAuth.js';
import { recordIssueChanges } from '../src/utils/issueActivity.js';
import { describeProject, isCompletedColumn } from '../src/utils/projectDirectory.js';

const board = {
  name: 'Test project',
  nextIssue: 2,
  columns: [{ id: 'todo', name: 'To do', tone: 'neutral' }, { id: 'done', name: 'Done', tone: 'green' }],
  issues: [{ id: 'issue-1', number: 1, columnId: 'todo', title: 'First issue', type: 'Task', priority: 'Medium' }],
};
const sprint = { id: 'sprint-1', name: 'Sprint 1', startDate: '2026-07-01', endDate: '2026-07-14', state: 'planned' };

test('validates board structure and issue references', async () => {
  const validate = (workspace) => new Workspace({ _id: 'studio', revision: 1, workspace }).validate();
  await validate(board);
  for (const tone of ['teal', 'rose', 'coral', 'indigo']) {
    await validate({ ...board, columns: [{ ...board.columns[0], tone, completed: false }, { ...board.columns[1], completed: true }] });
  }
  await assert.rejects(validate({ ...board, columns: [{ ...board.columns[0], tone: 'neon' }, board.columns[1]] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...board, columns: [] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...board, background: '#000000' }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...board, columns: [...board.columns, { id: 'dupe', name: 'DONE', tone: 'blue' }] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...board, issues: [{ ...board.issues[0], columnId: 'missing' }] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...board, issues: [{ ...board.issues[0], dueDate: '2026-02-30' }] }), { name: 'ValidationError' });
  const parent = { ...board.issues[0], checklist: [{ id: 'step-1', text: 'Review', done: false }] };
  const child = { ...board.issues[0], id: 'issue-2', number: 2, parentId: parent.id, title: 'Child issue' };
  const withSubtask = { ...board, nextIssue: 3, issues: [parent, child] };
  await validate(withSubtask);
  await assert.rejects(validate({ ...withSubtask, issues: [parent, { ...child, parentId: 'missing' }] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...withSubtask, issues: [child] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...withSubtask, issues: [{ ...parent, parentId: child.id }, child] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...withSubtask, nextIssue: 4, issues: [parent, child, { ...child, id: 'issue-3', number: 3, parentId: child.id }] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...withSubtask, issues: [{ ...parent, checklist: [parent.checklist[0], parent.checklist[0]] }, child] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...withSubtask, issues: [{ ...parent, checklist: [{ id: 'step-1', text: '', done: false }] }, child] }), { name: 'ValidationError' });
  await validate({ ...board, sprints: [sprint], issues: [{ ...board.issues[0], sprintId: sprint.id }] });
  await assert.rejects(validate({ ...board, issues: [{ ...board.issues[0], sprintId: 'missing' }] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...board, sprints: [sprint, { ...sprint, id: 'sprint-2', name: 'SPRINT 1' }] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...board, sprints: [{ ...sprint, endDate: '2026-06-30' }] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...board, sprints: [{ ...sprint, startDate: '2026-02-30' }] }), { name: 'ValidationError' });
  await assert.rejects(validate({ ...board, sprints: [{ ...sprint, state: 'active' }, { ...sprint, id: 'sprint-2', name: 'Sprint 2', state: 'active' }] }), { name: 'ValidationError' });
  const changed = { ...withSubtask, issues: [{ ...parent, checklist: [{ ...parent.checklist[0], done: true }] }, child] };
  const activity = await recordIssueChanges(withSubtask, changed, 'Tester');
  assert.deepEqual(activity.map((entry) => entry.changes.map((change) => change.field)), [['Checklist']]);
});

test('column completion remains stable when its color changes', () => {
  assert.equal(isCompletedColumn({ tone: 'green' }), true);
  assert.equal(isCompletedColumn({ tone: 'green', completed: false }), false);
  assert.equal(isCompletedColumn({ tone: 'rose', completed: true }), true);
});

test('describes archived projects without losing their membership role', () => {
  const project = { _id: 'studio', key: 'PS', workspace: { name: 'Test project' }, archivedAt: new Date() };
  assert.deepEqual(describeProject(project, 'member'), { id: 'studio', key: 'PS', name: 'Test project', role: 'member', archived: true });
  assert.equal(describeProject({ ...project, archivedAt: null }, 'viewer').archived, false);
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
  const firebaseAccounts = new Map();
  const verificationEmails = [];
  app.use('/api', cookieParser(), browserWrites);
  app.use('/api/workspace', workspaceRouter);
  app.use('/api/projects', projectsRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/auth', express.json(), authRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const controllers = new Set();
  t.after(() => {
    for (const controller of controllers) controller.abort();
    return new Promise((resolve) => server.close(resolve));
  });
  const url = `http://127.0.0.1:${server.address().port}/api`;
  const request = (path, { method = 'GET', body, cookie, guard = true, signal } = {}) => fetch(`${url}/${path}`, {
    method, signal, headers: { ...(guard ? { 'X-Stride-Request': '1' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const openEvents = async (path, cookie) => {
    const controller = new AbortController();
    controllers.add(controller);
    const response = await request(path, { cookie, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]) });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/event-stream\b/);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    return {
      close() { controller.abort(); controllers.delete(controller); },
      async next() {
        for (;;) {
          const boundary = buffer.indexOf('\n\n');
          if (boundary >= 0) {
            const frame = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            if (frame.startsWith('event: ')) return frame;
          } else {
            const { value, done } = await reader.read();
            if (done) return null;
            buffer += value;
          }
        }
      },
    };
  };
  const post = (path, body, cookie) => request(path, { method: 'POST', body, cookie });
  const put = (workspace, revision, cookie) => request('workspace', { method: 'PUT', body: { workspace, revision }, cookie });
  const cookieOf = (response) => response.headers.getSetCookie().find((value) => value.startsWith('stride_session=') && !value.startsWith('stride_session=;'))?.split(';')[0];
  const password = 'a long test password';
  const adminEmail = 'admin@example.test';
  const memberEmail = 'member@example.test';
  const viewerEmail = 'viewer@example.test';
  await Promise.all([Workspace.init(), User.init(), Session.init(), SavedView.init()]);
  const { token, invite } = makeInvite(adminEmail, 'admin');
  const oldInvite = makeInvite('pending@example.test', 'member');
  await Workspace.create({ _id: 'studio', revision: 1, workspace: board, invites: [invite, oldInvite.invite] });
  assert.equal((await request('workspace')).status, 401);
  assert.equal((await request('projects/studio/events')).status, 401);
  assert.equal((await request('projects/mine')).status, 401);
  assert.equal((await request('notifications')).status, 401);
  const activityPath = 'projects/studio/issues/issue-1/activity';
  const commentPath = 'projects/studio/issues/issue-1/comments';
  assert.equal((await request(activityPath)).status, 401);
  assert.equal((await request('auth/me')).status, 401);
  const accept = (setupToken, name) => post('auth/accept-invite', { token: setupToken, password, name, role: 'admin' });
  const owner = await accept(token, 'Project Admin');
  assert.equal(owner.status, 201);
  const admin = cookieOf(owner);
  assert.ok(admin);
  assert.match(owner.headers.getSetCookie().at(-1), /HttpOnly; SameSite=Strict/i);
  assert.equal((await accept(token, 'Replay')).status, 410);
  const me = await (await request('auth/me', { cookie: admin })).json();
  assert.deepEqual(me.projects, [{ id: 'studio', key: 'PS', name: 'Test project', role: 'admin', archived: false }]);
  assert.equal(me.canCreateProjects, true);
  assert.equal((await request('auth/logout', { method: 'POST', cookie: admin, guard: false })).status, 403);
  assert.equal((await post('auth/signup', { email: memberEmail, name: 'New Account', password })).status, 503);
  app.locals.firebaseAuth = {
    register({ email, name, password: secret }) {
      if (firebaseAccounts.has(email)) return { outcome: 'duplicate' };
      const uid = randomUUID();
      const idToken = randomUUID();
      firebaseAccounts.set(email, { uid, idToken, email, name, secret, verified: false });
      return { idToken };
    },
    authenticate(email, secret) {
      const account = firebaseAccounts.get(email);
      return account?.secret === secret ? account : { outcome: 'invalid' };
    },
    sendVerification(idToken) {
      const account = [...firebaseAccounts.values()].find((entry) => entry.idToken === idToken);
      assert.ok(account);
      verificationEmails.push(account.email);
      return {};
    },
  };
  const signup = async (email, name) => {
    const normalized = email.trim().toLowerCase();
    const requestLink = await post('auth/signup', { email, name, password, role: 'admin' });
    assert.equal(requestLink.status, 202);
    assert.deepEqual(await requestLink.json(), { accepted: true });
    assert.equal(cookieOf(requestLink), undefined);
    assert.equal(verificationEmails.at(-1), normalized);
    const unverified = await post('auth/login', { email, password });
    assert.equal(unverified.status, 403);
    assert.equal((await unverified.json()).code, 'EMAIL_NOT_VERIFIED');
    assert.equal(cookieOf(unverified), undefined);
    assert.equal(await User.exists({ email: normalized }), null);
    assert.equal((await post('workspace/people', { email: normalized, role: 'member' }, admin)).status, 404);
    const account = firebaseAccounts.get(normalized);
    account.verified = true;
    const created = await post('auth/login', { email, password, role: 'admin' });
    assert.equal(created.status, 200);
    const { user } = await created.json();
    assert.deepEqual(Object.keys(user).sort(), ['email', 'id', 'name']);
    assert.equal(user.name, name);
    assert.equal(user.email, normalized);
    const stored = await User.findOne({ email: normalized }).lean();
    assert.equal(stored.firebaseUid, account.uid);
    assert.equal(stored.password, undefined);
    return cookieOf(created);
  };
  const addPerson = (email, role, cookie = admin) => post('workspace/people', { email, role }, cookie);
  const missing = await addPerson(memberEmail, 'member');
  assert.equal(missing.status, 404);
  assert.match((await missing.json()).message, /Account doesn't exist/);
  assert.equal(await Workspace.exists({ 'invites.email': memberEmail }), null);
  const resendEmail = 'resend@example.test';
  await post('auth/signup', { email: resendEmail, name: 'Resend Example', password });
  assert.equal((await post('auth/resend-verification', { email: resendEmail, password: 'wrong password' })).status, 401);
  const resent = await post('auth/resend-verification', { email: resendEmail, password });
  assert.equal(resent.status, 202);
  assert.equal(cookieOf(resent), undefined);
  assert.equal(verificationEmails.filter((email) => email === resendEmail).length, 2);
  const member = await signup(' MEMBER@EXAMPLE.TEST ', 'Project Member');
  const memberRegistration = { email: memberEmail, name: 'Duplicate', password: 'another long password' };
  assert.equal((await post('auth/signup', memberRegistration)).status, 202);
  assert.equal(verificationEmails.filter((email) => email === memberEmail).length, 1);
  assert.equal((await post('auth/resend-verification', { email: memberEmail, password })).status, 409);
  assert.equal((await post('auth/login', memberRegistration)).status, 401);
  const originalMemberUid = firebaseAccounts.get(memberEmail).uid;
  firebaseAccounts.get(memberEmail).uid = randomUUID();
  assert.equal((await post('auth/login', { email: memberEmail, password })).status, 401);
  firebaseAccounts.get(memberEmail).uid = originalMemberUid;
  const newcomer = await (await request('auth/me', { cookie: member })).json();
  assert.equal(newcomer.user.email, memberEmail);
  assert.deepEqual(newcomer.projects, []);
  assert.deepEqual(await (await request('projects/mine', { cookie: member })).json(), { items: [] });
  assert.equal(newcomer.canCreateProjects, true);
  assert.equal((await request('workspace', { cookie: member })).status, 403);
  assert.equal((await request('projects/studio/events', { cookie: member })).status, 403);
  assert.equal((await post('projects', { name: 'Personal Board', key: 'ME' })).status, 401);
  const personal = await post('projects', { name: 'Personal Board', key: 'ME' }, member);
  assert.equal(personal.status, 201);
  const { project: personalProject } = await personal.json();
  assert.equal(personalProject.role, 'admin');
  assert.equal((await request(`projects/${personalProject.id}`, { cookie: admin })).status, 403);
  assert.equal((await addPerson(memberEmail, 'member')).status, 201);
  assert.equal((await addPerson(memberEmail, 'admin')).status, 409);
  const memberData = await (await request('auth/me', { cookie: member })).json();
  assert.equal(memberData.projects.find(({ id }) => id === 'studio').role, 'member');
  const memberSnapshot = await (await request('workspace', { cookie: member })).json();
  const memberRecolor = { ...memberSnapshot.workspace, columns: memberSnapshot.workspace.columns.map((column) => ({
    ...column, tone: 'coral', completed: false,
  })) };
  assert.equal((await put(memberRecolor, memberSnapshot.revision, member)).status, 403);
  assert.equal((await addPerson('other@example.test', 'admin', member)).status, 403);
  const viewer = await signup(viewerEmail, 'Project Viewer');
  assert.equal((await addPerson(viewerEmail, 'viewer')).status, 201);
  assert.equal((await post('projects', { name: 'Viewer Project', key: 'VP' }, viewer)).status, 201);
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
  assert.deepEqual(memberDirectory.projects, [
    { id: 'studio', key: 'PS', name: 'Test project', role: 'member', archived: false },
    personalProject,
  ]);
  assert.equal((await request(projectPath, { cookie: member })).status, 403);
  assert.equal((await request(`${projectPath}/people`, { cookie: member })).status, 403);
  const platformUpdate = { ...platformBoard.workspace, nextIssue: 2, issues: [{ ...board.issues[0], title: 'Platform issue' }] };
  assert.equal((await request(projectPath, { method: 'PUT', body: { workspace: platformUpdate, revision: 1 }, cookie: member })).status, 403);
  assert.equal((await request(projectPath, { method: 'PUT', body: { workspace: platformUpdate, revision: 1 }, cookie: admin })).status, 200);
  assert.equal((await (await request(projectPath, { cookie: admin })).json()).workspace.issues[0].title, 'Platform issue');
  assert.equal((await (await request('workspace', { cookie: admin })).json()).workspace.issues[0].title, 'First issue');
  const platformEmail = 'platform@example.test';
  const platformAdmin = await signup(platformEmail, 'Platform Admin');
  assert.equal((await post(`${projectPath}/people`, { email: platformEmail, role: 'admin' }, admin)).status, 201);
  const platformSession = await (await request('auth/me', { cookie: platformAdmin })).json();
  assert.deepEqual(platformSession.projects, [platform]);
  assert.equal(platformSession.canCreateProjects, true);
  assert.equal((await request('workspace', { cookie: platformAdmin })).status, 403);
  assert.equal((await request('workspace', { cookie: viewer })).status, 200);
  assert.equal((await put(board, 1, viewer)).status, 403);
  assert.equal((await put({ ...board, background: 'mint' }, 1, member)).status, 403);
  assert.equal((await put({ ...board, background: 'invalid' }, 1, admin)).status, 400);
  assert.equal((await put({ ...board, name: 'Changed' }, 1, member)).status, 403);
  assert.equal((await put({ ...board, sprints: [sprint] }, 1, member)).status, 403);
  assert.equal((await put({ ...board, issues: [] }, 1, member)).status, 403);
  assert.equal((await put({ ...board, issues: [{ ...board.issues[0], assignee: new mongoose.Types.ObjectId().toString() }] }, 1, member)).status, 400);
  const moved = { ...board, issues: [{ ...board.issues[0], columnId: 'done', assignee: memberData.user.id }] };
  const memberEvents = await openEvents('projects/studio/events', member);
  const viewerEvents = await openEvents('projects/studio/events', viewer);
  const personalEvents = await openEvents(`projects/${personalProject.id}/events`, member);
  const assertRevision = async (stream, revision) => assert.equal(await stream.next(), `event: workspace\ndata: ${revision}`);
  await assertRevision(memberEvents, 1);
  await assertRevision(viewerEvents, 1);
  await assertRevision(personalEvents, 1);
  assert.equal((await request(activityPath, { cookie: platformAdmin })).status, 403);
  assert.equal((await post(commentPath, { body: 'Not allowed' }, viewer)).status, 403);
  assert.equal((await post(commentPath, { body: ' ' }, member)).status, 400);
  assert.equal((await post(commentPath, { body: 'x'.repeat(2001) }, member)).status, 400);
  assert.equal((await request('projects/studio/issues/missing/activity', { cookie: member })).status, 404);
  assert.equal((await post('projects/studio/issues/missing/comments', { body: 'Missing' }, member)).status, 404);
  const targetId = String((await User.findOne({ email: viewerEmail }).select('_id').lean())._id);
  const outsiderId = String((await User.findOne({ email: platformEmail }).select('_id').lean())._id);
  assert.equal((await post(commentPath, { body: 'Outside project', mentions: [outsiderId] }, member)).status, 400);
  assert.equal((await post(commentPath, { body: 'Invalid', mentions: 'not-an-array' }, member)).status, 400);
  const posted = await post(commentPath, { body: '  Ready for review.  ', authorName: 'Fake author', mentions: [targetId, targetId, memberData.user.id] }, member);
  assert.equal(posted.status, 201);
  const { entry: comment } = await posted.json();
  assert.equal(comment.body, 'Ready for review.');
  assert.equal(comment.authorName, 'Project Member');
  assert.deepEqual(comment.mentions, ['Project Viewer']);
  const inbox = async (cookie) => {
    const response = await request('notifications', { cookie });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return response.json();
  };
  const mentionInbox = await inbox(viewer);
  assert.equal(mentionInbox.unread, 1);
  assert.equal(mentionInbox.items.length, 1);
  const [mention] = mentionInbox.items;
  assert.equal(mention.kind, 'mention');
  assert.equal(mention.authorName, 'Project Member');
  assert.equal(mention.issue.id, 'issue-1');
  assert.equal(mention.project.id, 'studio');
  assert.deepEqual(await inbox(member), { items: [], unread: 0 });
  const readPath = `notifications/studio/${mention.id}/read`;
  assert.equal((await post(readPath, {}, admin)).status, 404);
  assert.equal((await post('notifications/read-all', {}, admin)).status, 204);
  assert.equal((await inbox(viewer)).unread, 1);
  assert.equal((await post(readPath, {}, viewer)).status, 204);
  assert.equal((await post(readPath, {}, viewer)).status, 204);
  assert.equal((await inbox(viewer)).items[0].read, true);
  assert.equal(await memberEvents.next(), 'event: comments\ndata: 1');
  assert.equal(await viewerEvents.next(), 'event: comments\ndata: 1');
  assert.equal((await (await request('workspace', { cookie: member })).json()).revision, 1);
  const personalPath = `projects/${personalProject.id}`;
  const personalBoard = await (await request(personalPath, { cookie: member })).json();
  const savedPersonal = await request(personalPath, {
    method: 'PUT', body: { workspace: {
      ...personalBoard.workspace, name: 'Updated Personal Board', nextIssue: 3,
      issues: [
        { ...board.issues[0], title: 'Personal deadline', dueDate: '2027-01-15', columnId: 'todo', assignee: memberData.user.id },
        { ...board.issues[0], id: 'issue-2', number: 2, title: 'Not assigned to me', columnId: 'todo' },
      ],
    }, revision: 1 }, cookie: member,
  });
  assert.equal(savedPersonal.status, 200);
  await assertRevision(personalEvents, 2);
  const competing = { ...moved, issues: [{ ...moved.issues[0], description: 'Updated by the project admin' }] };
  const results = await Promise.all([put(moved, 1, member), put(competing, 1, admin)]);
  assert.deepEqual(results.map((response) => response.status).sort(), [200, 409]);
  const [memberWrite, adminWrite] = await Promise.all(results.map((response) => response.json()));
  assert.match((results[0].status === 409 ? memberWrite : adminWrite).message, /reload/i);
  await assertRevision(memberEvents, 2);
  await assertRevision(viewerEvents, 2);
  const winningBoard = results[0].status === 200 ? moved : competing;
  assert.equal((await (await request('workspace', { cookie: member })).json()).workspace.issues[0].description ?? '', winningBoard.issues[0].description ?? '');
  const myWork = await request('projects/mine', { cookie: member });
  assert.equal(myWork.status, 200);
  assert.equal(myWork.headers.get('cache-control'), 'no-store');
  const assigned = (await myWork.json()).items.sort((a, b) => a.project.key.localeCompare(b.project.key));
  assert.deepEqual(assigned, [
    { id: 'issue-1', number: 1, title: 'Personal deadline', priority: 'Medium', dueDate: '2027-01-15', status: 'To do', completed: false, project: { id: personalProject.id, name: 'Updated Personal Board', key: 'ME' } },
    { id: 'issue-1', number: 1, title: 'First issue', priority: 'Medium', dueDate: '', status: 'Done', completed: true, project: { id: 'studio', name: 'Test project', key: 'PS' } },
  ]);
  assert.deepEqual(await (await request('projects/mine', { cookie: viewer })).json(), { items: [] });
  viewerEvents.close();
  assert.equal((await put({ ...moved, columns: [] }, 2, admin)).status, 400);
  assert.equal((await put({ ...moved, background: 'mint', columns: board.columns.toReversed() }, 2, admin)).status, 200);
  await assertRevision(memberEvents, 3);
  assert.equal((await request(personalPath, { method: 'PUT', body: { workspace: personalBoard.workspace, revision: 2 }, cookie: member })).status, 200);
  await assertRevision(personalEvents, 3);
  personalEvents.close();
  const reconnected = await openEvents('projects/studio/events', viewer);
  await assertRevision(reconnected, 3);
  assert.equal(await reconnected.next(), 'event: comments\ndata: 1');
  const snapshot = await (await request('workspace', { cookie: viewer })).json();
  assert.equal(snapshot.revision, 3);
  assert.equal(snapshot.workspace.columns[0].id, 'done');
  assert.equal(snapshot.workspace.issues[0].columnId, 'done');
  assert.equal(snapshot.workspace.background, 'mint');
  assert.equal((await (await request(personalPath, { cookie: member })).json()).workspace.background, 'auto');
  assert.equal(snapshot.workspace.issues[0].comments, undefined);
  const activity = await (await request(activityPath, { cookie: viewer })).json();
  assert.equal(activity.hasMore, false);
  assert.deepEqual(activity.entries.find((entry) => entry.id === comment.id), comment);
  const history = activity.entries.filter((entry) => entry.changes);
  assert.equal(history.length, 1);
  assert.equal(history[0].authorName, 'Project Member');
  assert.deepEqual(history[0].changes, [
    { field: 'Status', from: 'To do', to: 'Done' },
    { field: 'Assignee', from: 'Unassigned', to: 'Project Member' },
  ]);
  const platformActivity = await (await request(`${projectPath}/issues/issue-1/activity`, { cookie: admin })).json();
  assert.equal(platformActivity.entries.length, 1);
  assert.deepEqual(platformActivity.entries[0].changes, [{ field: 'Created issue' }]);
  assert.equal((await request(`workspace/people/${me.user.id}`, { method: 'DELETE', cookie: admin })).status, 400);
  assert.equal((await request(`workspace/people/${memberData.user.id}`, { method: 'PATCH', body: { role: 'viewer' }, cookie: admin })).status, 204);
  const updatedDirectory = await (await request('projects', { cookie: member })).json();
  assert.deepEqual(updatedDirectory.projects, [
    { id: 'studio', key: 'PS', name: 'Test project', role: 'viewer', archived: false },
    personalProject,
  ]);
  assert.equal((await put(moved, 3, member)).status, 403);
  assert.equal((await request(`workspace/people/${memberData.user.id}`, { method: 'DELETE', cookie: admin })).status, 204);
  assert.equal(await memberEvents.next(), 'event: access-changed\ndata: {}');
  assert.equal(await memberEvents.next(), null);
  memberEvents.close();
  await assertRevision(reconnected, 4);
  reconnected.close();
  assert.equal((await request('workspace', { cookie: member })).status, 403);
  const afterRemoval = await (await request('workspace', { cookie: admin })).json();
  assert.deepEqual(await (await request('projects/mine', { cookie: member })).json(), { items: [] });
  assert.equal(afterRemoval.workspace.issues[0].assignee, '');
  assert.equal((await addPerson(memberEmail, 'member')).status, 201);
  assert.equal((await request('workspace', { cookie: member })).status, 200);
  const { background, ...olderSnapshot } = afterRemoval.workspace;
  const reassigned = { ...olderSnapshot, issues: olderSnapshot.issues.map((issue) => ({ ...issue, assignee: memberData.user.id })) };
  assert.equal((await put(reassigned, 3, admin)).status, 409);
  assert.deepEqual(await inbox(member), { items: [], unread: 0 });
  assert.equal((await put(reassigned, 4, admin)).status, 200);
  const olderSave = await put(reassigned, 5, member);
  assert.equal(olderSave.status, 200);
  assert.equal((await olderSave.json()).workspace.background, background);
  const assignmentInbox = await inbox(member);
  assert.equal(assignmentInbox.unread, 1);
  assert.equal(assignmentInbox.items.length, 1);
  assert.equal(assignmentInbox.items[0].kind, 'assignment');
  assert.equal(assignmentInbox.items[0].authorName, 'Project Admin');
  assert.equal((await post('notifications/read-all', {}, member)).status, 204);
  assert.equal((await inbox(member)).unread, 0);
  assert.equal((await request(`workspace/people/${memberData.user.id}`, { method: 'DELETE', cookie: admin })).status, 204);
  assert.deepEqual(await inbox(member), { items: [], unread: 0 });
  assert.equal((await put({ ...reassigned, issues: [] }, 7, admin)).status, 200);
  assert.deepEqual(await inbox(viewer), { items: [], unread: 0 });
  assert.equal((await request('workspace/people/invite', { method: 'DELETE', body: { email: 'pending@example.test' }, cookie: admin })).status, 204);
  assert.equal((await accept(oldInvite.token, 'Revoked Invite')).status, 410);
  assert.equal((await request('auth/logout', { method: 'POST', cookie: admin })).status, 204);
  assert.equal((await request('auth/me', { cookie: admin })).status, 401);
  const account = await User.findOne({ email: adminEmail }).lean();
  assert.ok(await bcrypt.compare(password, account.password));
  const unrelatedPassword = 'a different password';
  assert.equal((await post('auth/signup', { email: adminEmail, name: 'Duplicate Admin', password: unrelatedPassword })).status, 202);
  assert.equal(firebaseAccounts.has(adminEmail), false);
  const alternate = app.locals.firebaseAuth.register({ email: adminEmail, name: 'Duplicate Admin', password: unrelatedPassword });
  assert.ok(alternate.idToken);
  firebaseAccounts.get(adminEmail).verified = true;
  assert.equal((await post('auth/login', { email: adminEmail, password: unrelatedPassword })).status, 401);
  assert.equal((await post('auth/login', { email: adminEmail, password: 'wrong password' })).status, 401);
  assert.ok(cookieOf(await post('auth/login', { email: adminEmail, password })));

  const personalBeforeArchive = await (await request(personalPath, { cookie: member })).json();
  const issueNumber = personalBeforeArchive.workspace.nextIssue;
  const assignedBoard = { ...personalBeforeArchive.workspace, nextIssue: issueNumber + 1,
    issues: [...personalBeforeArchive.workspace.issues, { ...board.issues[0], id: `issue-${issueNumber}`, number: issueNumber, assignee: memberData.user.id }] };
  const seeded = await request(personalPath, { method: 'PUT', body: { workspace: assignedBoard, revision: personalBeforeArchive.revision }, cookie: member });
  assert.equal(seeded.status, 200);
  const seededRevision = (await seeded.json()).revision;
  const archiveEvents = await openEvents(`${personalPath}/events`, member);
  await assertRevision(archiveEvents, seededRevision);
  const archivePath = `${personalPath}/archive`;
  assert.equal((await request('projects/studio/archive', { method: 'PATCH', body: { archived: true }, cookie: viewer })).status, 403);
  const archived = await request(archivePath, { method: 'PATCH', body: { archived: true }, cookie: member });
  assert.equal(archived.status, 200);
  assert.deepEqual(await archived.json(), { archived: true });
  await assertRevision(archiveEvents, seededRevision + 1);
  assert.equal((await (await request(personalPath, { cookie: member })).json()).archived, true);
  assert.equal((await (await request('projects', { cookie: member })).json()).projects.find((entry) => entry.id === personalProject.id).archived, true);
  assert.equal((await request(personalPath, { method: 'PUT', body: { workspace: assignedBoard, revision: seededRevision + 1 }, cookie: member })).status, 423);
  assert.equal((await post(`${personalPath}/people`, { email: viewerEmail, role: 'member' }, member)).status, 423);
  assert.deepEqual(await (await request('projects/mine', { cookie: member })).json(), { items: [] });
  const restored = await request(archivePath, { method: 'PATCH', body: { archived: false }, cookie: member });
  assert.equal(restored.status, 200);
  assert.deepEqual(await restored.json(), { archived: false });
  await assertRevision(archiveEvents, seededRevision + 2);
  archiveEvents.close();
  assert.equal((await (await request(personalPath, { cookie: member })).json()).archived, false);
  assert.equal((await (await request('projects/mine', { cookie: member })).json()).items.length, 1);

  const filesPath = `${personalPath}/issues/issue-1/attachments`;
  const bytes = Buffer.from('A private attachment for the project.');
  const uploadFile = (cookie, name, content = bytes) => fetch(`${url}/${filesPath}?name=${encodeURIComponent(name)}`, {
    method: 'POST', headers: { 'X-Stride-Request': '1', 'Content-Type': 'application/octet-stream', ...(cookie ? { Cookie: cookie } : {}) }, body: content,
  });
  assert.equal((await uploadFile(null, 'plan.txt')).status, 401);
  assert.equal((await uploadFile(viewer, 'plan.txt')).status, 403);
  assert.equal((await uploadFile(member, 'bad/name.txt')).status, 400);
  const uploaded = await uploadFile(member, 'plan.txt');
  assert.equal(uploaded.status, 201);
  const { item: file } = await uploaded.json();
  assert.equal(file.name, 'plan.txt');
  assert.equal(file.size, bytes.length);
  assert.equal((await (await request(filesPath, { cookie: member })).json()).items.length, 1);
  assert.equal((await request(`${filesPath}/${file.id}/file`, { cookie: platformAdmin })).status, 403);
  assert.equal((await post(`${personalPath}/people`, { email: viewerEmail, role: 'viewer' }, member)).status, 201);
  const downloaded = await request(`${filesPath}/${file.id}/file`, { cookie: viewer });
  assert.equal(downloaded.status, 200);
  assert.match(downloaded.headers.get('content-disposition'), /attachment;/);
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), bytes);
  assert.equal((await request(`${filesPath}/${file.id}`, { method: 'DELETE', cookie: viewer })).status, 403);
  assert.equal((await request(`${filesPath}/${file.id}`, { method: 'DELETE', cookie: member })).status, 204);
  assert.equal((await (await request(filesPath, { cookie: member })).json()).items.length, 0);
  const secondUpload = await uploadFile(member, 'keep.txt');
  assert.equal(secondUpload.status, 201);
  const currentPersonal = await (await request(personalPath, { cookie: member })).json();
  assert.equal((await request(personalPath, { method: 'PUT', body: { revision: currentPersonal.revision, workspace: { ...currentPersonal.workspace, issues: currentPersonal.workspace.issues.filter((issue) => issue.id !== 'issue-1') } }, cookie: member })).status, 200);
  assert.equal(await IssueAttachment.countDocuments({ projectId: personalProject.id, issueId: 'issue-1' }), 0);
  const planningSnapshot = await (await request(personalPath, { cookie: member })).json();
  const planningBoard = { ...planningSnapshot.workspace, sprints: [sprint], issues: [{ ...board.issues[0], id: 'issue-2', number: 2, sprintId: sprint.id }], nextIssue: 3 };
  const planned = await request(personalPath, { method: 'PUT', body: { workspace: planningBoard, revision: planningSnapshot.revision }, cookie: member });
  assert.equal(planned.status, 200);
  const plannedRevision = (await planned.json()).revision;
  assert.equal((await request(personalPath, { method: 'PUT', body: { workspace: { ...planningBoard, sprints: [{ ...sprint, state: 'active' }] }, revision: plannedRevision }, cookie: viewer })).status, 403);
  const activeBoard = { ...planningBoard, sprints: [{ ...sprint, state: 'active' }] };
  assert.equal((await request(personalPath, { method: 'PUT', body: { workspace: activeBoard, revision: plannedRevision }, cookie: member })).status, 200);
  const completedBoard = { ...activeBoard, sprints: [{ ...sprint, state: 'completed' }] };
  assert.equal((await request(personalPath, { method: 'PUT', body: { workspace: completedBoard, revision: plannedRevision + 1 }, cookie: member })).status, 200);
  const lateIssue = { ...board.issues[0], id: 'issue-3', number: 3, sprintId: sprint.id };
  assert.equal((await request(personalPath, { method: 'PUT', body: { workspace: { ...completedBoard, issues: [...completedBoard.issues, lateIssue], nextIssue: 4 }, revision: plannedRevision + 2 }, cookie: member })).status, 400);
  const viewsPath = `${personalPath}/saved-views`;
  const viewBody = { name: 'High priority', query: 'issue', filters: { type: '', priority: 'High', assignee: '' }, view: 'Board', boardScope: 'all' };
  assert.equal((await post(viewsPath, { ...viewBody, filters: { ...viewBody.filters, priority: 'Invalid' } }, member)).status, 400);
  assert.equal((await post(viewsPath, viewBody, platformAdmin)).status, 403);
  const savedView = await post(viewsPath, viewBody, member);
  assert.equal(savedView.status, 201);
  const { item: ownView } = await savedView.json();
  assert.equal((await post(viewsPath, { ...viewBody, name: 'HIGH PRIORITY' }, member)).status, 409);
  assert.deepEqual((await (await request(viewsPath, { cookie: member })).json()).items.map(({ name }) => name), ['High priority']);
  assert.deepEqual(await (await request(viewsPath, { cookie: viewer })).json(), { items: [] });
  assert.equal((await post(viewsPath, { ...viewBody, name: 'My view' }, viewer)).status, 201);
  assert.equal((await request(`${viewsPath}/${ownView.id}`, { method: 'DELETE', cookie: viewer })).status, 404);
  assert.equal((await request(`${viewsPath}/${ownView.id}`, { method: 'DELETE', cookie: member })).status, 204);
  assert.deepEqual(await (await request(viewsPath, { cookie: member })).json(), { items: [] });

  const beforeRecolor = await (await request(personalPath, { cookie: member })).json();
  const recoloredBoard = { ...beforeRecolor.workspace, columns: beforeRecolor.workspace.columns.map((column) => ({
    ...column, tone: column.id === 'done' ? 'rose' : 'teal', completed: column.id === 'done',
  })) };
  const recolorBody = { revision: beforeRecolor.revision, workspace: recoloredBoard };
  assert.equal((await request(personalPath, { method: 'PUT', body: recolorBody, cookie: viewer })).status, 403);
  assert.equal((await request(personalPath, { method: 'PUT', body: recolorBody, cookie: member })).status, 200);
  const afterRecolor = await (await request(personalPath, { cookie: member })).json();
  assert.deepEqual(afterRecolor.workspace.columns.map(({ tone, completed }) => [tone, completed]), [
    ['teal', false], ['teal', false], ['teal', false], ['rose', true],
  ]);

});
