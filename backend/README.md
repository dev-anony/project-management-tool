# Laneform API

Run `npm install` and `npm run dev` from this directory. Use [.env.example](.env.example) for local settings. For deployment, use [.env.production.example](.env.production.example) as a template for `.env` or set the variables on your host. Production serves the frontend build by default and requires an HTTPS origin via `WORKSPACE_URL` or Render's `RENDER_EXTERNAL_URL`. See the [deployment guide](../README.md#deploy-on-one-https-origin) and [Firebase signup setup](../README.md#enable-firebase-signup).

## Routes

| Route | Access |
| --- | --- |
| `POST /api/auth/login`, `POST /api/auth/logout` | Starts or ends a cookie session |
| `GET /api/auth/me` | Session user and accessible projects |
| `POST /api/auth/signup` | Register with Firebase and request email verification |
| `POST /api/auth/password-reset` | Request a Firebase password reset email without revealing account existence |
| `POST /api/auth/resend-verification` | Resend verification after checking the Firebase account password |
| `POST /api/auth/accept-invite` | Redeem a legacy or CLI-generated project setup link |
| `GET /api/projects` | List projects the signed-in user belongs to |
| `GET /api/projects/mine` | List issues assigned to the signed-in user across projects they can access |
| `GET /api/notifications` | List the signed-in user's recent notifications and unread count |
| `POST /api/notifications/:projectId/:notificationId/read`, `POST /api/notifications/read-all` | Mark your own notifications as read |
| `POST /api/projects` | Any signed-in user; create a project and become its admin |
| `PATCH /api/projects/:projectId/archive` | Project admin; archive or restore a project |
| `GET` or `POST /api/projects/:projectId/saved-views` | Project member; list or save private search and filter views |
| `DELETE /api/projects/:projectId/saved-views/:id` | Owner; delete a saved view |
| `GET /api/projects/:projectId` | Project members |
| `GET /api/projects/:projectId/events` | Project members; server-sent revision updates |
| `PUT /api/projects/:projectId` | Admin or member; validates the snapshot and expected revision |
| `GET /api/projects/:projectId/issues/:issueId/activity` | Project members, including viewers; comments and recent ticket changes |
| `GET` or `POST /api/projects/:projectId/issues/:issueId/attachments` | Project members list files; admins and members upload up to 20 files of 5 MB each |
| `GET /api/projects/:projectId/issues/:issueId/attachments/:attachmentId/file` | Project members download a private attachment |
| `DELETE /api/projects/:projectId/issues/:issueId/attachments/:attachmentId` | Project admins and members delete an attachment |
| `POST /api/projects/:projectId/issues/:issueId/comments` | Project admins and members; add a plain-text comment |
| `GET` or `POST /api/projects/:projectId/people` | Project admin; list people or add an existing account by email |
| `PATCH` or `DELETE /api/projects/:projectId/people/:id` | Project admin; change a role or remove access |
| `DELETE /api/projects/:projectId/people/invite` | Project admin; revoke a previously issued invitation by email |

Browser writes carry `X-Stride-Request: 1` and use the same origin as the frontend. Sessions are revocable and expire after 24 hours. Project membership is checked on the server; no legacy CRUD router is mounted.

`/api/workspace` remains a protected alias for the original `studio` project.

Live updates use same-origin Server-Sent Events. The stream sends revision numbers only; clients fetch the latest authorized snapshot after a change. Notifications are immediate within one server instance. If deployed across multiple instances, the heartbeat checks MongoDB for missed updates every 15 seconds. Configure any reverse proxy to stream this route without buffering.

Issue history starts with changes made after the feature ships. To keep project documents bounded, Laneform retains the newest 500 history entries per project and accepts up to 1,000 comments per project. Comment updates have a separate revision from board saves.

In-app notifications are created atomically with successful assignments to other project members and explicit comment mentions. Each project retains its newest 500 notifications; the inbox shows the latest 50 visible to the signed-in recipient. Notifications for deleted tickets or inaccessible projects are omitted.

`npm test` runs schema tests. Set `WORKSPACE_TEST_MONGO_URI` to a local MongoDB URI to also run authentication, authorization, and persistence tests in an isolated database.
