# Limitless AI — Scheduling Dashboard

A local, fictional ABA scheduling demonstration. It is a prototype, not production software, and makes no claim of HIPAA compliance. Do not enter real client or employee information.

## Start the demo on the Dell

Node 24 is installed as a project-local dependency. From a terminal:

```sh
ssh spirit
cd /home/source/limitless-ai-demo
npm install --legacy-peer-deps
export PATH="$PWD/node_modules/node/bin:$PATH"
npm run dev
```

Open http://127.0.0.1:5173 in a browser on the Dell. The frontend and API listen only on loopback. To view it from Windows while the demo is running, open another Windows terminal and keep this tunnel running:

```powershell
ssh -N -L 15173:127.0.0.1:5173 spirit
```

Then visit http://127.0.0.1:15173 on Windows. Press Ctrl+C in each terminal to stop its process.

## Using the dashboard

- Move between weeks with the arrows, or use **Today**. The spreadsheet displays Monday through Saturday and supports multiple sessions per client and day.
- The master tab shows the read-only recurring template, including Saturday A and B. The first visit to a week creates dated sessions from that template; A and B alternate based on a fixed reference week. Changes made in a week affect only that dated occurrence, not the master or other weeks.
- Use the filters to narrow the display; they never change saved sessions. Choose an RBT to see their hours for the entire selected week, independent of other filters. Canceled sessions do not count toward hours.
- Use **Add session**, the plus in a client/day cell, or select a session to edit it. Save times, assignments, status and other details, or remove the occurrence. Conflicting non-canceled sessions for the same RBT are rejected. Unassigned and coverage-needed sessions are highlighted.
- The local demo database is `demo.sqlite` in the project root and is ignored by Git. Existing legacy sample data is preserved in its original table; the date-aware schedule uses separate tables. No real data should be imported.

## Verification

```sh
export PATH="$PWD/node_modules/node/bin:$PATH"
npm test
npx playwright install chromium --only-shell  # once, for browser tests
npm run test:ui
npm run build
npm audit
```

Browser tests use an isolated in-memory database. See [PROGRESS.md](PROGRESS.md) for the milestone checklist.

## Safety and scope

This demo has no login or role enforcement. The management editor is available to anyone who can access the local app; keep it on localhost. Do not expose it publicly or connect a real tenant. Microsoft Teams, AI, Excel, request approvals, and production authentication are outside this milestone. The scheduling logic is separated from the HTTP server for future integration. No Excel import is enabled.
