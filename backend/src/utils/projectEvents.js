import Workspace from '../models/Workspace.js';
import { sessionUser } from './projectAuth.js';

const subscribers = new Map();
const heartbeatMs = 15000;

function projectRevision(projectId, userId) {
  return Workspace.findOne({ _id: projectId, 'members.userId': userId }).select('revision').lean();
}

export function publishProjectRevision(projectId, revision) {
  for (const client of subscribers.get(projectId) ?? []) client.update(revision);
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
  let lastRevision = 0;
  let timer;
  const write = (frame) => {
    if (!res.destroyed && !res.writableEnded && !res.write(frame)) res.destroy();
  };
  const client = {
    userId,
    update(revision) {
      if (revision <= lastRevision) return;
      lastRevision = revision;
      write(`event: workspace\ndata: ${revision}\n\n`);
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
      client.update(current.revision);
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
  client.update(initial.revision);
  scheduleHeartbeat();
}
