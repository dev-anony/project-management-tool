import Workspace from '../models/Workspace.js';
import { sessionUser } from './projectAuth.js';

const subscribers = new Map();
const heartbeatMs = 15000;

function projectRevision(projectId, userId) {
  return Workspace.findOne({ _id: projectId, 'members.userId': userId }).select('revision commentRevision').lean();
}

export function publishProjectRevision(projectId, revision) {
  for (const client of subscribers.get(projectId) ?? []) client.update('workspace', revision);
}

export function publishProjectCommentRevision(projectId, revision) {
  for (const client of subscribers.get(projectId) ?? []) client.update('comments', revision);
}

export function disconnectProjectMember(projectId, userId) {
  for (const client of subscribers.get(projectId) ?? []) {
    if (client.userId === userId) client.revoke();
  }
}

export async function streamProject(req, res) {
  if (req.method !== 'GET') return res.status(405).end();
  const { projectId } = req;
  const userId = String(req.user._id);
  const initial = await projectRevision(projectId, userId);
  if (!initial) return res.status(403).json({ message: 'You do not have access to this project.' });
  if (res.destroyed) return;

  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no',
  });

  const clients = subscribers.get(projectId) ?? new Set();
  const lastRevision = { workspace: 0, comments: -1 };
  let timer;
  const write = (frame) => {
    if (!res.destroyed && !res.writableEnded && !res.write(frame)) res.destroy();
  };
  const client = {
    userId,
    update(event, revision) {
      if (revision <= lastRevision[event]) return;
      lastRevision[event] = revision;
      write(`event: ${event}\ndata: ${revision}\n\n`);
    },
    sync(project) {
      client.update('workspace', project.revision);
      if (project.commentRevision > 0) client.update('comments', project.commentRevision);
    },
    revoke() {
      res.end('event: access-changed\ndata: {}\n\n');
    },
  };
  res.once('close', () => {
    clearTimeout(timer);
    clients.delete(client);
    if (!clients.size) subscribers.delete(projectId);
  });
  function scheduleHeartbeat() {
    if (!res.destroyed && !res.writableEnded) timer = setTimeout(heartbeat, heartbeatMs).unref();
  }
  async function heartbeat() {
    try {
      const user = await sessionUser(req);
      const current = user && await projectRevision(projectId, userId);
      if (res.destroyed || res.writableEnded) return;
      if (!current) return client.revoke();
      // Also catches saves made on another server instance.
      client.sync(current);
      write(': keep-alive\n\n');
      scheduleHeartbeat();
    } catch {
      res.end();
    }
  }

  clients.add(client);
  subscribers.set(projectId, clients);
  res.flushHeaders();
  write('retry: 3000\n\n');
  client.sync(initial);
  scheduleHeartbeat();
}
