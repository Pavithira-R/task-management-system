# Testing Guide

This project has automated tests for both the backend and the frontend. They run on your computer with one command, and on GitHub for every pull request and every push to `main`.

Manual API test results from Postman are kept separately in [test-results.md](test-results.md).

---

## Quick start

```bash
# Backend
cd backend
npm install
npm test

# Frontend
cd frontend
npm install
npm test
```

No database, `.env` file or running server is needed. The tests use a fake database client and fixed test settings.

### Commands

| Command | Where | What it does |
|---|---|---|
| `npm test` | backend, frontend | Runs all tests once |
| `npm run test:watch` | backend, frontend | Re-runs tests when files change |
| `npm run test:coverage` | backend | Runs tests and shows which lines of `src/` were tested; also writes an HTML report to `backend/coverage/` |

To run a single file or the tests whose name matches some text:

```bash
npx vitest run tests/unit/services/label.service.test.ts
npx vitest run -t "blocks a collaborator"
```

---

## Tools

| Tool | Used for |
|---|---|
| [Vitest](https://vitest.dev) | Test runner for both backend and frontend |
| [Supertest](https://github.com/ladjs/supertest) | Sending HTTP requests to the Express app in backend API tests |
| [React Testing Library](https://testing-library.com/docs/react-testing-library/intro) | Rendering React components and interacting with them like a user |
| [jsdom](https://github.com/jsdom/jsdom) | A browser environment for frontend tests |

---

## Folder structure

```text
backend/
├── vitest.config.ts            # Test settings and test environment variables
└── tests/
    ├── setup.ts                # Replaces the database client with the fake one
    ├── helpers/
    │   ├── prisma-mock.ts      # Fake Prisma client
    │   └── http.ts             # Fake Express request/response objects
    ├── unit/
    │   ├── controllers/        # Controllers called directly
    │   ├── middlewares/        # Login (JWT), role and error handling
    │   ├── prisma/             # Database seed (starting user accounts)
    │   ├── services/           # Business rules and permissions
    │   ├── templates/          # Email templates
    │   ├── utils/              # JWT helpers, AppError, HTML escaping
    │   └── validators/         # Zod input schemas
    └── integration/            # Full HTTP requests through the Express app
        ├── api.test.ts         # Health check, 404s, login and role checks on routes
        ├── auth.test.ts        # Password reset replies
        └── rate-limit.test.ts  # Limits on login, reset-code and sign-up attempts

frontend/
├── vite.config.js              # The "test" section holds the test settings
└── tests/
    ├── setup.js                # Adds DOM matchers such as toBeInTheDocument()
    ├── components/             # React component tests
    ├── pages/                  # Page tests (with the layout and API mocked)
    └── utils/                  # Helper function tests
```

Test files mirror the source folders and end in `.test.ts` (backend) or `.test.js` / `.test.jsx` (frontend).

---

## What is covered

### Backend

| Area | What the tests check |
|---|---|
| Authentication | Missing, malformed, forged, expired and refresh tokens are rejected; refresh and access tokens cannot be swapped, even with the same secret; deleted and deactivated users are blocked |
| Login and passwords | Login with correct and wrong details; password rules; change password; reset code storage, expiry and one-time use; first-login password change; session refresh |
| Password reset safety | The reset code is only sent by email, never in the reply or the log; the reply is the same for unknown emails; codes and temporary passwords come from a secure random generator |
| Rate limits | Login, reset-code guesses (per address and per email), reset-code requests and sign-ups are limited; successful logins are not counted |
| Emails | Names and emails typed by users are shown as text, not HTML, in every email |
| Seed | Demo accounts only outside production; a production admin from settings; existing accounts are never changed |
| Access requests | Approving creates a user who must change a temporary password that meets the password rules; role mapping; requests can only be handled once; duplicate emails; rejection email |
| Roles | Each role can only reach the routes and actions it is allowed to |
| Projects | Creating, updating, soft-deleting; admins see every project, everyone else only the projects they own or belong to; only the owner can manage the project and its members; the owner cannot be removed; task counts, overdue tasks and completion percentage |
| Tasks | Title, priority and due date checks; assignees outside the project are added to it; who can view, edit, delete and change priority; filters; attachment files are removed when a task is deleted; who gets notified; tasks of deleted projects are left out of lists and cannot be opened or changed |
| Deleted projects | Comments, checklists, labels and attachments cannot be read or added for tasks of a deleted project, or for the deleted project itself |
| Comments | Only authors and project owners can delete comments |
| Task status | Admins are read-only; only assigned collaborators can change task status; the right people are notified of status changes |
| Checklists (subtasks) | Who can view and edit; title validation; ordering; completion time; activity log entries |
| Labels | Who can manage labels; name and color validation; duplicate names (409); labels from another project are rejected |
| Attachments | Only admins and project members can download files |
| Notifications | Users can only read or delete their own notifications |
| Validation | User and attachment input schemas |
| API | Health check, JSON 404 responses, status codes for protected routes |

### Frontend

| Area | What the tests check |
|---|---|
| Admin Users page | Access Requests tab: pending count, approve with a role, reject after confirmation; user search runs on submit only |
| Register page | Name and email checks before sending; trimmed values sent; confirmation and server error messages; link back to sign in |
| Settings page | Text fields keep focus while typing; the show-password toggle stays on while typing |
| `ToastProvider` | Shows toasts; gives components the same toast object every time; clear error outside the provider |
| `SubtaskChecklist` | Adding, ticking, deleting items; undoing a tick when saving fails; read-only mode for users who cannot edit |
| `SubtaskProgress` | Counts, percentage bar and the "complete" color |
| `LabelChips` | Showing up to N labels with a "+N" counter; removing a label |
| `PasswordPolicy` | Each password rule and the "strong password" message |
| `helpers.js`, `labels.js` | Date formatting, relative times, text truncation, label lists and colors |

---

## How the fake database works

Backend code imports the database client from `src/config/database.ts`. During tests, [tests/setup.ts](../backend/tests/setup.ts) replaces that module with the fake client from [tests/helpers/prisma-mock.ts](../backend/tests/helpers/prisma-mock.ts).

Each model method (`findUnique`, `create`, `update`, ...) is a Vitest mock function. It returns `undefined` until a test gives it a value, and it is reset before every test.

```ts
import { prismaMock } from '../../helpers/prisma-mock';

it('returns 404 when the task does not exist', async () => {
  prismaMock.task.findUnique.mockResolvedValue(null);

  await expect(SubtaskService.getSubtasks(99, 2, Role.PROJECT_MANAGER))
    .rejects.toMatchObject({ statusCode: 404 });
});
```

To check what the code sent to the database, inspect the mock:

```ts
expect(prismaMock.subtask.delete).toHaveBeenCalledWith({ where: { id: 20 } });
```

`prisma.$transaction` works with both a list of operations and a callback.

---

## Writing a new test

1. Create the file next to similar tests, for example `backend/tests/unit/services/project.service.test.ts`.
2. Describe the behaviour in plain words: `it('blocks a collaborator who is not assigned to the task', ...)`.
3. Set up only the database results that the code needs, call the code, then check the result.
4. Test both the allowed case and the blocked case for each permission rule.
5. Run `npm test` before opening a pull request.

For API tests, use the `loginAs` helper in [api.test.ts](../backend/tests/integration/api.test.ts) to send a request as a user with a given role.

For frontend components that use the API, login or toast messages, mock those modules with `vi.mock(...)`, as in [SubtaskChecklist.test.jsx](../frontend/tests/components/SubtaskChecklist.test.jsx). For pages, also mock `DashboardLayout` so only the page content renders, as in [AdminUsers.test.jsx](../frontend/tests/pages/AdminUsers.test.jsx).

---

## Continuous integration

The **Build and Test** workflow ([.github/workflows/ci.yml](../.github/workflows/ci.yml)) runs on every pull request and every push to `main`. For both the backend and the frontend it:

1. installs dependencies with `npm ci`
2. checks the code style with ESLint (`npm run lint`, frontend only)
3. builds the app
4. runs `npm test`

Run `npm run lint` in `frontend/` before pushing; the check fails on any lint error.

A pull request should only be merged when both jobs pass.
