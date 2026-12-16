import assert from 'node:assert/strict';
import { isAbsolute, join } from 'node:path';
import test from 'node:test';
import { readConfig } from '../src/config/env.js';

const mongo = { MONGO_URI: 'mongodb://127.0.0.1:27017/env_test' };

test('local defaults keep the API on loopback with the Vite origin', () => {
  const config = readConfig(mongo);
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.port, 5000);
  assert.equal(config.workspaceUrl, 'http://127.0.0.1:5174/');
  assert.equal(config.frontendDist, null);
});

test('production supports a public HTTPS origin and configurable hosting', () => {
  const env = { ...mongo, NODE_ENV: 'production', WORKSPACE_URL: 'https://stride.example.com', PORT: '8080' };
  const config = readConfig(env);
  assert.equal(config.host, '0.0.0.0');
  assert.equal(config.port, 8080);
  assert.equal(config.workspaceUrl, 'https://stride.example.com/');
  assert.ok(isAbsolute(config.frontendDist));
  assert.ok(config.frontendDist.endsWith(join('frontend', 'dist')));
  assert.equal(readConfig({ ...env, SERVE_FRONTEND: 'false' }).frontendDist, null);
});

test('Render supplies the default production origin unless WORKSPACE_URL overrides it', () => {
  const env = { ...mongo, NODE_ENV: 'production', RENDER_EXTERNAL_URL: 'https://laneform.onrender.com' };
  assert.equal(readConfig(env).workspaceUrl, 'https://laneform.onrender.com/');
  assert.equal(readConfig({ ...env, WORKSPACE_URL: '  ' }).workspaceUrl, 'https://laneform.onrender.com/');
  assert.equal(readConfig({ ...env, WORKSPACE_URL: 'https://laneform.example.com' }).workspaceUrl, 'https://laneform.example.com/');
  assert.throws(() => readConfig({ ...env, WORKSPACE_URL: 'http://laneform.example.com' }), /public HTTPS origin/);
  assert.throws(() => readConfig({ ...env, RENDER_EXTERNAL_URL: 'http://laneform.onrender.com' }), /public HTTPS origin/);
});

test('invalid configuration is rejected without displaying secret values', () => {
  assert.throws(() => readConfig({ MONGO_URI: 'secret-placeholder' }), /^Error: Set MONGO_URI/);
  assert.throws(() => readConfig({ ...mongo, PORT: '65536' }), /PORT/);
  assert.throws(() => readConfig({ ...mongo, SERVE_FRONTEND: 'yes' }), /SERVE_FRONTEND/);
  assert.throws(() => readConfig({ ...mongo, NODE_ENV: 'production' }), /public HTTPS origin/);
  assert.throws(() => readConfig({ ...mongo, NODE_ENV: 'production', WORKSPACE_URL: 'http://stride.example.com' }), /public HTTPS origin/);
  assert.throws(() => readConfig({ ...mongo, WORKSPACE_URL: 'https://stride.example.com/path' }), /without a path/);
});
