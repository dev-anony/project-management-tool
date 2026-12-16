# Laneform API

Run `npm install` and `npm run dev` from this directory. Use [.env.example](.env.example) for local settings. For deployment, use [.env.production.example](.env.production.example) as a template for `.env` or set the variables on your host. Production serves the frontend build by default and requires an HTTPS origin via `WORKSPACE_URL` or Render's `RENDER_EXTERNAL_URL`. See the [deployment guide](../README.md#deploy-on-one-https-origin) and [first-admin setup](../README.md#set-up-access).

## Routes

| Route | Access |
| --- | --- |
| `POST /api/auth/login`, `POST /api/auth/logout` | Starts or ends a cookie session |
| `GET /api/auth/me` | Session user, accessible projects, and project creation permission |
| `POST /api/auth/accept-invite` | Redeem an unexpired setup link |
| `GET /api/projects` | List projects the signed-in user belongs to |
| `POST /api/projects` | Workspace admin; create a project with a unique key |
| `GET /api/projects/:projectId` | Project members |
| `PUT /api/projects/:projectId` | Admin or member; validates the snapshot and expected revision |
| `GET` or `POST /api/projects/:projectId/people` | Project admin; list people, add an account, or issue a setup link |
| `PATCH` or `DELETE /api/projects/:projectId/people/:id` | Project admin; change a role or remove access |
| `DELETE /api/projects/:projectId/people/invite` | Project admin; revoke a pending invitation by email |

Browser writes carry `X-Stride-Request: 1` and use the same origin as the frontend. Sessions are revocable and expire after 24 hours. Project membership is checked on the server; no legacy CRUD router is mounted.

`/api/workspace` remains a protected alias for the original `studio` project.

`npm test` runs schema tests. Set `WORKSPACE_TEST_MONGO_URI` to a local MongoDB URI to also run authentication, authorization, and persistence tests in an isolated database.
