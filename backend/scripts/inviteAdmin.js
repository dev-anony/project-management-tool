import mongoose from 'mongoose';
import { readConfig } from '../src/config/env.js';
import Workspace, { primaryProjectId } from '../src/models/Workspace.js';
import User from '../src/models/Users.js';
import { makeInvite, normalizeEmail, validEmail } from '../src/utils/projectAuth.js';
import { defaultColumns } from '../src/utils/projectDirectory.js';

const email = normalizeEmail(process.argv[2]);
if (!validEmail(email)) {
  console.error('Usage: npm run invite-admin -- you@example.com');
  process.exit(1);
}

try {
  const { workspaceUrl, mongoUri } = readConfig();
  const url = new URL(workspaceUrl);
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
  await Workspace.updateOne({ _id: primaryProjectId }, { $setOnInsert: {
    revision: 1,
    workspace: { name: 'Product Studio', nextIssue: 1, issues: [], columns: defaultColumns },
  } }, { upsert: true, timestamps: false });
  const guard = { _id: primaryProjectId, 'members.0': { $exists: false }, workspaceAdmins: { $exists: false } };
  const account = await User.findOne({ email }).select('isVerified').lean();
  if (account && !account.isVerified) throw new Error('Use a new email or an existing verified account.');
  const { token, invite } = makeInvite(email, 'admin');
  const result = await Workspace.updateOne(guard, { $set: {
    invites: account ? [] : [invite],
    ...(account ? { members: [{ userId: account._id, role: 'admin' }], workspaceAdmins: [account._id] } : {}),
  } });
  if (!result.matchedCount) throw new Error('This project already has an admin. Use the People tab to grant access.');
  url.hash = account ? '' : `invite=${token}`;
  console.log(account ? `Admin access granted. Sign in at ${url}` : `One-time admin setup link (expires in 48 hours):\n${url}`);
} catch (error) {
  console.error(error instanceof mongoose.Error ? 'Could not create the admin setup link. Check your database configuration.' : error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
