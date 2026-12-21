# Laneform
An open-source trello/JIRA alternative for streamlining the product development and staging the process, built on MERN stack.

## Tech Stack
- ReactJS (FrontEnd)
- MongoDB (Database)
- NodeJS (RTE)
- ExpressJS (Backend)
- Tailwind (for styling)
- Postman (for testing)


## Tech Features
- Self-service account signup and project roles
- Reversible project archiving with read-only access and admin restore
- Kanban board, issue list, board insights, and cross-project My Work
- Sortable, responsive issue list with bulk status, priority, and assignee changes
- Backlog and sprint planning with a focused active-sprint board view
- Private saved searches and filters per user and project
- Live board updates after saved changes, without refreshing the page
- Ticket comments and recent activity history
- Shareable issue links that open the right project and issue after sign-in
- Issue checklists and linked subtasks with their own status and assignee
- Private file attachments stored in MongoDB GridFS
- Private in-app notifications for assignments and comment mentions
- Per-project backgrounds with light and dark palettes
- MongoDB persistence for issues, columns, and project membership

## Getting Started

### Prerequisites
- Node.js 22.12+ (or Node.js 20.19+)
- npm (comes with Node) or Yarn
- MongoDB running locally or a connection string for the backend

### Launching the Backend
1. Open a terminal and change to the `backend` folder:

```bash
cd backend
```

2. Install dependencies:

```bash
npm install
```

3. Use [backend/.env.example](backend/.env.example) as the template for `backend/.env`. Set `MONGO_URI` to your MongoDB database. Keep your current URI to keep using the same board data.

4. Start the backend (development):

```bash
npm run dev
```

### Launching the Frontend
1. Open a new terminal and change to the `frontend` folder:

```bash
cd frontend
```

2. Install dependencies:

```bash
npm install
```

3. Use [frontend/.env.example](frontend/.env.example) as the template for `frontend/.env`. Start the dev server:

```bash
npm run dev
```

Open the URL Vite prints (default `http://127.0.0.1:5174`). Vite reads `WORKSPACE_API_TARGET` from `frontend/.env` to forward `/api` to Express (default `http://127.0.0.1:5000`). If you change the frontend URL, also set `WORKSPACE_URL` in `backend/.env` so setup links point to it.

### Set Up Access

On the sign-in page, select **Create an account** and enter your name, email, and password. Open the verification link in your inbox, then return to Laneform and sign in. If the email does not arrive, enter your credentials on the sign-in page to get the **Resend verification email** option. A new account starts without access to any existing projects.

#### Enable Firebase Signup

1. In the [Firebase console](https://console.firebase.google.com/), create a project on the free Spark plan. Open **Authentication > Sign-in method** and enable **Email/Password**. Leave **Email link (passwordless sign-in)** off.
2. In **Project settings > General**, register a Web app and copy the `apiKey` from its configuration. You do not need Firebase Hosting or a service account key.
3. In **Authentication > Settings > Authorized domains**, add the hostname of your Laneform deployment (for example, `project-management-tool-1gb7.onrender.com`, without `https://`). For local testing, authorize the exact hostname you use (for example, `127.0.0.1`) in a separate Firebase project.
4. Set `FIREBASE_API_KEY` on the Render web service (or in `backend/.env` locally) and redeploy. Keep `MONGO_URI` unchanged. `WORKSPACE_URL` (or Render's `RENDER_EXTERNAL_URL`) determines where Firebase's verification page sends users back.

Firebase sends the message from its default domain. Keep the same Firebase project for this deployment: switching the key to another project would prevent Firebase users from signing in. Without the key, legacy password logins still work, but Firebase signup and login are unavailable.

Existing accounts and projects are retained. In **People**, project admins add an existing account by its email and choose a role. If the account does not exist or signup is not complete, ask that person to sign up first. Roles are project-scoped:

| Role | Access |
| --- | --- |
| Admin | Manage people and roles, manage columns, sprints, and project settings, and create, edit, move, assign, or delete issues |
| Member | Create, edit, move, and assign issues to sprints; cannot delete issues or change project settings |
| Viewer | View the board, issue list, and summary |

Anyone signed in can use **Projects > +** to create a project with a unique issue key. The creator becomes that project's admin, even if they are only a Member or Viewer in another project. Each project has its own board and membership, and users only see projects they belong to.

Previously emailed account setup links no longer work; start a new signup if yours was incomplete. `npm run invite-admin -- you@example.com` from `backend` remains available to bootstrap the original Product Studio project, not to create an ordinary account. Firebase-backed accounts can use **Forgot password?** on the sign-in page; Firebase sends the reset email and hosts its reset form. Older password-only accounts need administrator-assisted recovery.

### Deploy on One HTTPS Origin

1. From the repo root, install dependencies and build the frontend:

   ```bash
   npm ci --prefix frontend --include=dev
   npm run build --prefix frontend
   npm ci --prefix backend --omit=dev
   ```

2. Set the backend runtime variables using [backend/.env.production.example](backend/.env.production.example). On a hosting platform, configure them in its environment settings; on a VM, use `backend/.env`. The server reads that file even when launched from the repo root, and platform variables take precedence over it.
3. Start with `npm start --prefix backend`. Retain `frontend/dist` in the deployed files, or set `FRONTEND_DIST` to the location of the built assets. Route public HTTPS traffic to Express through your host's HTTPS proxy. Express serves the UI and `/api` together; don't run the Vite dev server in production.

| Backend variable | Production setting |
| --- | --- |
| `NODE_ENV` | `production` for secure session cookies |
| `MONGO_URI` | Private connection string for the deployment database |
| `WORKSPACE_URL` | Public HTTPS origin for setup links, e.g. `https://laneform.example.com`. On Render, omit it to use the built-in `RENDER_EXTERNAL_URL`. |
| `FIREBASE_API_KEY` | Firebase Web API key, required for public signup and Firebase account sign-in |
| `HOST` / `PORT` | Defaults: `0.0.0.0` / `5000`; use the port your host provides |
| `SERVE_FRONTEND` | Defaults to `true` in production. Set `false` if a separate reverse proxy serves the build and forwards `/api` on the same public domain. |
| `FRONTEND_DIST` | Defaults to `../frontend/dist` relative to `backend/` |

Only the example files are tracked. Keep real env files and credentials out of Git, and never put secrets in `VITE_*` variables: those are included in browser builds. Restart the dev servers after changing env files.

Run `npm test` in `backend` for workspace validation tests. Set `WORKSPACE_TEST_MONGO_URI` to a local test MongoDB URI to also run the API persistence and conflict tests against a temporary database.

