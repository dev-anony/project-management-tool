import { createHash, randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import Session from '../models/Session.js';
import User from '../models/Users.js';

const cookie = 'stride_session';
const duration = 24 * 60 * 60 * 1000;
const cookieOptions = () => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api' });
export const digest = (value) => createHash('sha256').update(value).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');
export const validToken = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
export const normalizeEmail = (value) => typeof value === 'string' ? value.trim().toLowerCase() : '';
export const validEmail = (value) => value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export function makeInvite(email, role) {
  const token = newToken();
  const invite = { email, role, userId: new Types.ObjectId(), digest: digest(token), expiresAt: new Date(Date.now() + 2 * duration) };
  return { token, invite };
}

export async function sessionUser(req) {
  const token = req.cookies?.[cookie];
  const session = validToken(token) && await Session.findOne({ _id: digest(token), expiresAt: { $gt: new Date() } }).lean();
  return session && User.findOne({ _id: session.userId, isVerified: true }).select('name email').lean();
}

export async function requireSession(req, res, next) {
  const user = await sessionUser(req);
  if (!user) return res.status(401).json({ message: 'Sign in to continue.' });
  req.user = user;
  return next();
}

export async function endSession(req, res) {
  const token = req.cookies?.[cookie];
  if (validToken(token)) await Session.deleteOne({ _id: digest(token) });
  res.clearCookie(cookie, cookieOptions());
}

export async function startSession(req, res, userId) {
  await endSession(req, res);
  const token = newToken();
  await Session.create({ _id: digest(token), userId, expiresAt: new Date(Date.now() + duration) });
  res.cookie(cookie, token, { ...cookieOptions(), maxAge: duration });
}

export function browserWrites(req, res, next) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-Stride-Request') !== '1') {
    return res.status(403).json({ message: 'Use the same-origin Laneform client to make changes.' });
  }
  return next();
}

export function authThrottle() {
  const attempts = new Map();
  const interval = 15 * 60 * 1000;
  let resetAt = Date.now() + interval;
  return (req, res, next) => {
    if (Date.now() >= resetAt) { attempts.clear(); resetAt = Date.now() + interval; }
    const count = attempts.get(req.ip) ?? 0;
    if (count >= 25 || (!count && attempts.size >= 10000)) {
      return res.set('Retry-After', String(Math.ceil((resetAt - Date.now()) / 1000))).status(429).json({ message: 'Too many attempts. Try again later.' });
    }
    attempts.set(req.ip, count + 1);
    return next();
  };
}
