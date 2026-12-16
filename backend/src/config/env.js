import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const backendDir = fileURLToPath(new URL('../../', import.meta.url));
dotenv.config({ path: resolve(backendDir, '.env'), quiet: true });

export function readConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const mongoUri = env.MONGO_URI?.trim();
  if (!mongoUri || !/^mongodb(?:\+srv)?:\/\//.test(mongoUri)) {
    throw new Error('Set MONGO_URI to a MongoDB connection string in backend/.env or the process environment.');
  }

  const rawPort = env.PORT || '5000';
  const port = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || port < 1 || port > 65535) throw new Error('PORT must be an integer between 1 and 65535.');

  const serveFrontend = env.SERVE_FRONTEND || String(production);
  if (!['true', 'false'].includes(serveFrontend)) throw new Error('SERVE_FRONTEND must be true or false.');

  const workspaceUrl = URL.parse(env.WORKSPACE_URL || (production ? '' : 'http://127.0.0.1:5174/'));
  if (!workspaceUrl || !['http:', 'https:'].includes(workspaceUrl.protocol) || (production && workspaceUrl.protocol !== 'https:')
    || workspaceUrl.pathname !== '/' || workspaceUrl.username || workspaceUrl.password || workspaceUrl.search || workspaceUrl.hash) {
    throw new Error(`WORKSPACE_URL must be the public ${production ? 'HTTPS' : 'HTTP(S)'} origin, without a path or credentials.`);
  }

  return {
    mongoUri,
    workspaceUrl: workspaceUrl.href,
    port,
    host: env.HOST || (production ? '0.0.0.0' : '127.0.0.1'),
    frontendDist: serveFrontend === 'true' ? resolve(backendDir, env.FRONTEND_DIST || '../frontend/dist') : null,
  };
}
