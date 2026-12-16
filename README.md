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
- Invite-only sign-in with workspace and project roles
- Kanban board, issue list, summary, and For you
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

From `backend`, create the first admin setup link. Use your own email address:

```bash
npm run invite-admin -- you@example.com
```

Open the printed link and set your password. If you already have a verified account, the command grants access to that account instead. A setup link is a one-time credential; share it only with its intended recipient. Links expire after 48 hours and are not emailed automatically.

The existing MongoDB board is retained. The People tab adds an existing verified user by email or generates a setup link for a new user. Roles are project-scoped:

| Role | Access |
| --- | --- |
| Admin | Manage people and roles, manage columns and project settings, and create, edit, move, assign, or delete issues |
| Member | Create, edit, move, and assign issues; cannot delete issues or change project settings |
| Viewer | View the board, issue list, and summary |

Workspace admins can use **Projects > +** to create a project with a unique issue key. The creator becomes that project's admin. Existing admins of the original project keep the ability to create projects on upgrade; granting a project Admin role later does not grant that workspace permission. Each project has its own board and membership, and users only see projects they belong to.

The protected workspace API replaces the old unguarded CRUD and public signup routes; their database records are not deleted. There is no password-reset or automatic email delivery flow yet.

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
| `WORKSPACE_URL` | Public HTTPS origin, e.g. `https://laneform.example.com`. On Render, omit it to use the built-in `RENDER_EXTERNAL_URL`. Set it explicitly for a custom domain or when running `invite-admin` outside Render. |
| `HOST` / `PORT` | Defaults: `0.0.0.0` / `5000`; use the port your host provides |
| `SERVE_FRONTEND` | Defaults to `true` in production. Set `false` if a separate reverse proxy serves the build and forwards `/api` on the same public domain. |
| `FRONTEND_DIST` | Defaults to `../frontend/dist` relative to `backend/` |

Only the example files are tracked. Keep real env files and credentials out of Git, and never put secrets in `VITE_*` variables: those are included in browser builds. Restart the dev servers after changing env files.

Run `npm test` in `backend` for workspace validation tests. Set `WORKSPACE_TEST_MONGO_URI` to a local test MongoDB URI to also run the API persistence and conflict tests against a temporary database.

