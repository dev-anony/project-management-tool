import { MailtrapClient } from 'mailtrap';
import { validEmail } from '../utils/projectAuth.js';

export function configureSignupEmail(workspaceUrl, env = process.env) {
  const token = env.MAILTRAP_TOKEN?.trim();
  const from = env.SIGNUP_FROM_EMAIL?.trim();
  if (!token || !from) return null;
  if (!validEmail(from)) throw new Error('SIGNUP_FROM_EMAIL must be a valid email address.');

  const client = new MailtrapClient({ token });
  return async (email, code) => {
    const url = new URL(workspaceUrl);
    url.hash = `signup=${code}`;
    await client.send({
      from: { email: from, name: 'Laneform' },
      to: [{ email }],
      subject: 'Create your Laneform account',
      text: `Open this link to set up your Laneform account: ${url.href}\n\nThis link expires in 30 minutes. If you did not request it, you can ignore this email.`,
    });
  };
}
