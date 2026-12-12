# Limitless AI — Scheduling Dashboard

A local, fictional ABA scheduling demonstration. It is a prototype, not production software, and makes no claim of HIPAA compliance. Do not enter real client or employee information.

## Start the demo on the Dell

Node 24 is installed as a project-local dependency. From a terminal:

```sh
ssh spirit
cd /home/source/limitless-ai-demo
npm install --legacy-peer-deps
# On the configured Dell, stop the managed API before starting both dev servers.
systemctl --user stop limitless-ai-demo-api.service
export PATH="$PWD/node_modules/node/bin:$PATH"
npm run dev
```

Open http://127.0.0.1:5173 in a browser on the Dell. The frontend and API listen only on loopback. To view it from Windows while the demo is running, open another Windows terminal and keep this tunnel running:

```powershell
ssh -N -L 15173:127.0.0.1:5173 spirit
```

Then visit http://127.0.0.1:15173 on Windows. Press Ctrl+C in each terminal to stop its process. On the configured Dell, restart the managed API afterward with `systemctl --user start limitless-ai-demo-api.service`. The configured Dell also runs `limitless-ai-demo-web.service` for the private Tailscale preview. Both user services restart failed processes while the user service manager is running; they are not guaranteed to start after a reboot without user linger or a login. Check them with `systemctl --user status limitless-ai-demo-api.service limitless-ai-demo-web.service`.

## Using the dashboard

- Sign in as admin or an employee using the demo accounts below. Move between weeks with the arrows, use **Today**, or pick a date. Admins start on the current week and employees start on today. Use the Day/Week switch to choose a view; the weekly grid lists clients and BCBAs on the left, with days across the top. Swipe across the weekly grid on smaller screens. Tap the week between the arrows to open the calendar and choose a date; use the Filters button to open the filter panel. Multiple sessions per client and day are supported.
- The first visit to a week creates fictional dated sessions from a recurring sample, including alternating Saturdays. The template is not shown in navigation. Changes in a week affect only that dated occurrence.
- Use the filters to narrow the display; they never change saved sessions. Choose an RBT to see their hours for the entire selected week, independent of other filters. Canceled sessions do not count toward hours.
- Use **Add session**, the plus in a client/day cell, or select a session to edit it. Save times, assignments, status and other details, or remove the occurrence. Conflicting non-canceled sessions for the same RBT are rejected. Unassigned and coverage-needed sessions are highlighted.
- The fictional seed is scaled to about 52 clients and 38 RBTs. Most fictional weekday client visits contain two or three RBT shifts, with some afternoon-only visits. Extra demo sessions are added once without replacing existing edits. The local demo database is `demo.sqlite` in the project root and is ignored by Git. Existing legacy sample data is preserved in its original table; the date-aware schedule uses separate tables. No real data should be imported.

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

## Demo sign-in

Use the sign-in screen’s account selector to choose any fictional RBT or BCBA. Every listed account uses password `demo123`; `admin`, `maya`, `jordan`, `avery`, `elena`, and `sam` remain available, and new accounts use the usernames shown in the selector (for example, `arden.vale`). Admin can manage sessions; employees see only their assigned RBT or BCBA sessions. Access checks run on the server. Sessions are held in server memory and expire on server restart. These shared demo credentials are public and do not provide production security.

## Safety and scope

This demo uses deliberately public demo credentials and is not suitable for real information; keep it on localhost. Do not expose it publicly or connect a real tenant. Microsoft Teams, AI, Excel, request approvals, and production authentication are outside this milestone. The scheduling logic is separated from the HTTP server for future integration. No Excel import is enabled.


### Blackout dates and exemptions

Choose **Blackouts** in the header. Employees can request a full day or a time period and see their request history. An administrator reviews each request; approval is blocked if an existing RBT or BCBA assignment overlaps, so the manager must first resolve that session. The demo generates the relevant recurring week before checking.

Approved blackouts prevent administrators from creating or changing overlapping assignments. In the session editor, the manager can request an exemption and see alternative employees who have neither a recorded overlapping session nor an approved blackout for the period. The affected employee must explicitly approve or deny the exemption in **Blackouts**; an employee can also voluntarily allow work for an entire approved blackout period; approval permits scheduling only for that period and does not create a session. Suggestions use only recorded demo schedules and blackouts, not qualifications, location, preferences or actual availability. This is fictional demo functionality, not production authentication or a real leave system.


The admin's **Blackouts** panel lists approved periods separately from pending and denied requests. Select an RBT in **Filters** to see that employee's approved blackout periods for the selected week; approved exceptions may permit work for some or all of a period.

To add a small set of pre-existing fictional blackout examples to a demo database once, run:

    DEMO_MODE=true ./node_modules/node/bin/node --experimental-strip-types apps/api/src/seed-blackouts.ts

The example seed checks for existing sessions and requests, leaves them intact, and records a receipt so it is not applied twice. It creates pre-existing sample records; it does not approve submitted requests. Dates are relative to the day the command runs.
