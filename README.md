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
- A fresh demo initializes five fictional weeks, including alternating Saturdays, intake opportunities and a pending PTO example. Later weeks are generated from recurring templates when visited. The template is not shown in navigation. Ordinary edits affect only the dated occurrence; Coverage Center can also assign an ongoing therapist to a recurring series.
- Use the filters to narrow the display; they never change saved sessions. Choose an RBT to see their hours for the entire selected week, independent of other filters. Canceled sessions do not count toward hours.
- Use **Add session**, the plus in a client/day cell, or select a session to edit it. Save times, assignments, status and other details, or remove the occurrence. Conflicting non-canceled sessions for the same RBT are rejected. Unassigned and coverage-needed sessions are highlighted.
- The fictional seed is scaled to about 52 clients and 38 RBTs. Most fictional weekday client visits contain two or three RBT shifts, with some afternoon-only visits. Extra demo sessions are added once without replacing existing edits. The local demo database is `demo.sqlite` in the project root and is ignored by Git. Existing legacy sample data is preserved in its original table; the date-aware schedule uses separate tables. No real data should be imported.

## Verification

```sh
export PATH="$PWD/node_modules/node/bin:$PATH"
npm test
npx playwright install chromium --only-shell  # once, for browser tests
npm run test:ui
PAGES_BASE=/LimitlessAbaDemo/ npm run test:pages
npm run build
npm audit
```

Browser tests use an isolated in-memory database. See [SCHEDULING_MILESTONE.md](SCHEDULING_MILESTONE.md) for the milestone checklist.

## Demo sign-in

Use the sign-in screen’s account selector to choose any fictional RBT or BCBA. Every listed account uses password `demo123`; `admin`, `maya`, `jordan`, `avery`, `elena`, and `sam` remain available, and new accounts use the usernames shown in the selector (for example, `arden.vale`). Admin can manage sessions; employees see only their assigned RBT or BCBA sessions. Access checks run on the server. Sessions are held in server memory and expire on server restart. These shared demo credentials are public and do not provide production security.

## Safety and scope

This demo uses deliberately public demo credentials and is not suitable for real information. The backend services are intended for localhost; the separate browser-only Pages demo is public. Do not connect a real tenant. Live Microsoft Teams, external AI services, Excel integrations, and production authentication are outside this milestone. The scheduling logic is separated from the HTTP server for future integration. No Excel import is enabled.


### Recurring availability restrictions

Choose **Unavailability** in the header to open its page. Employees request recurring unavailable times by choosing weekdays, hours, an effective date, and an optional end date. Administrators review the requests; approval is blocked if already-generated RBT or BCBA sessions overlap, so those assignments must first be resolved. This feature represents an ongoing work restriction, not a time-off request.

Approved restrictions block overlapping assignments in the API. Newly generated recurring sessions that conflict are marked as needing coverage and leave the restricted RBT or BCBA unassigned. Managers can request an exception for a specific session; the employee can approve it or grant a date-specific exception directly. Exceptions never approve future dates automatically. The editor uses the shared fictional coverage eligibility and ranking rules; they are not a substitute for complete real-world availability or clinical review.

The Unavailability page lists recurring restrictions and their status. An admin filtering by RBT sees that person's approved unavailability days and hours alongside the weekly hours total for the selected week. Earlier one-time demo records are retained under “Earlier dated restrictions” and still affect scheduling.

To add pre-existing fictional recurring restrictions for approximately one quarter of demo employees once, run:

    DEMO_MODE=true ./node_modules/node/bin/node --experimental-strip-types apps/api/src/seed-restrictions.ts

The seed checks existing generated schedules, does not approve submitted requests, and records a receipt to avoid duplicates. Some examples start in a later week to preserve existing assignments. Dates depend on when the seed is run.


### Time-off requests

Choose **Time off** for specific dates, separate from recurring **Unavailability**. Employees can submit an inclusive date range, choose PTO or UTO, and add an optional fictional note. Admins see pending requests in the app, approve or deny them, and can review history. This local demo stores requests in SQLite; it does not send email or Teams notifications.

An administrator must resolve existing scheduled RBT or BCBA sessions before approving a conflicting request. Approved time off blocks new assignments on those dates and causes conflicting future template assignments to be left unassigned and marked for coverage. Pending and denied requests do not change the schedule. Availability suggestions also use fictional employee qualifications, availability, client restrictions, hours and break policies.


### Public static demo

The public demo is at https://briffon.github.io/LimitlessAbaDemo/. The GitHub Pages build runs a fictional SQLite database entirely inside each browser. Sign-in and roles are simulated, and edits, requests and approvals are stored only on that device; they are not shared with other users or the private server. Never use real employee, client or health information. The site is public and has no production access control.

Run npm run test:pages to build and test the static variant. npm run build:pages emits static files in apps/web/dist. Set PAGES_BASE to the repository path (for example, /LimitlessAbaDemo/) when deploying under another repository name. This mode does not connect to the local API or its database.


The repository deploys to GitHub Pages with `.github/workflows/pages.yml` when `main` is pushed. The workflow builds only the browser-only demo and does not upload the local SQLite database. The earlier `scripts/publish-pages.sh` targets a different legacy repository and is not used by this deployment.

## Coverage Center (milestone in progress)

Managers can preview and approve replacements, cancellations, date/time changes, partial-session splits, multi-day callouts, supervisor reassignment, swaps up to five matching dated weekly occurrences, and ongoing therapist assignments for a recurring pattern. Supervisors must be listed fictional BCBAs. History supports undo when the affected appointments have not subsequently changed. Approval rechecks a revision of the proposed change, affected weeks and relevant policies; if they changed after preview, a fresh preview is required. Scenarios start from a reset fictional baseline; reset removes demo schedule edits, requests and coverage history after confirmation. Existing unrelated database tables are preserved. Pages data stays in the browser.

Recommendations use fictional qualifications, leave, restrictions, conflicts and maximum weekly hours plus transparent preference points. They are not clinical advice. See [SCHEDULING_MILESTONE.md](SCHEDULING_MILESTONE.md) for validation and demo limitations. Step-by-step walkthroughs are in [SCENARIO_GUIDE.md](SCENARIO_GUIDE.md). Dated occurrence moves affect selected visits; an ongoing series move changes matching generated visits and the future weekly pattern while preserving canceled or differently timed occurrences. An ongoing assignment applies from its effective date to future generated occurrences, subject to eligibility checks; undo is blocked if affected records or the generated occurrence set have since changed.

The demo also includes fictional administrative, lunch and supervision-planning blocks. They appear under **Staff activities in this view** on the schedule and in Coverage Center metrics. A manager can preview removal of an administrative block and undo it when restoring it remains conflict-free. The demo includes both supervision planning and time-bound supervision linked to a fictional client visit. The BCBA field on a direct visit identifies its supervising clinician; it does not by itself represent a separately booked supervision appointment. Use **Find supervision coverage** in Coverage Center to reassign a linked supervision event and its visit together, or remove the linked event before an incompatible visit change.

In Coverage Center, **Ranking preferences** controls the relative weighting of familiarity, continuity, weekly-hour deficits, preferences, schedule adjacency, overtime, series consistency and disruption. These are fictional demo settings; they do not override eligibility rules. Reset restores the default weights.
