# project-management-tool
An open-source trello/JIRA alternative for streamlining the product development and staging the process, built on MERN stack.

## Tech Stack
- ReactJS (FrontEnd)
- MongoDB (Database)
- NodeJS (RTE)
- ExpressJS (Backend)
- Tailwind (for styling)
- Deployment (AWS)
- Docker (for containerization)
- Postman (for testing)


## Tech Features
- JWT Auth
- Dashboard (for you section, workspaces, draw.io)
- Board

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

3. Configure environment (create `.env` in `backend` if needed) — typical values:

```
MONGO_URI=<your-mongo-connection-string>
PORT=5000
JWT_SECRET=<your-jwt-secret>
```

4. Start the backend (development):

```bash
npm run dev
```

Or start production build:

```bash
npm start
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

3. Start the dev server:

```bash
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`). Vite proxies `/api` to `http://127.0.0.1:5000`. If the backend uses a different port, set `WORKSPACE_API_TARGET` in the shell before starting Vite. MongoDB stores the board, including issue edits and the order of cards and columns.

The workspace API is a single-board local development API without authentication. Keep it bound to loopback; add authorization before exposing it to a network.

Run `npm test` in `backend` for workspace validation tests. Set `WORKSPACE_TEST_MONGO_URI` to a local test MongoDB URI to also run the API persistence and conflict tests against a temporary database.

