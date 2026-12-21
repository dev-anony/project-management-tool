import { existsSync } from 'node:fs';
import { join } from 'node:path';
import express from "express";
import cookieParser from 'cookie-parser';
import { readConfig } from './config/env.js';
import { configureFirebaseAuth } from './config/firebaseAuth.js';
import connectDB from "./config/db.js";
import workspaceRouter from './routes/workspaceRouter.js';
import projectsRouter from './routes/projectsRouter.js';
import notificationsRouter from './routes/notificationsRouter.js';
import Workspace from './models/Workspace.js';
import User from './models/Users.js';
import SavedView from './models/SavedView.js';
import { browserWrites } from './utils/projectAuth.js';

import authRoutes from "./routes/authRouter.js";

const app = express();
const { mongoUri, port, host, frontendDist, workspaceUrl } = readConfig();
app.locals.firebaseAuth = configureFirebaseAuth(workspaceUrl);
if (frontendDist && !existsSync(join(frontendDist, 'index.html'))) {
  throw new Error('Frontend build not found. Build frontend/ first, set FRONTEND_DIST, or use SERVE_FRONTEND=false for API-only hosting.');
}

await connectDB(mongoUri);
await Promise.all([Workspace.init(), User.init(), SavedView.init()]);

app.use('/api', cookieParser(), browserWrites);
app.use('/api/workspace', workspaceRouter);
app.use('/api/projects', projectsRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/auth', express.json({ limit: '16kb' }), authRoutes);
app.use('/api', (_req, res) => res.status(404).json({ message: 'API route not found.' }));
if (frontendDist) app.use(express.static(frontendDist));
app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status === 400 || error.status === 413 ? error.status : 503;
  return res.status(status).json({ message: status === 503 ? 'The service is unavailable. Try again.' : 'Invalid request.' });
});

app.listen(port, host, () => {
    console.log(`API listening on http://${host}:${port}`);
});
