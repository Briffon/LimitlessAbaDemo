# Phase 1 — Scheduling dashboard

- [x] Continue in the existing standalone repository and preserve the original sample database table.
- [x] Remove unused Excel, Teams, and Playground dependencies; verify dependency audit.
- [x] Date-aware Monday–Saturday spreadsheet, multiple sessions, navigation and recurring master with alternating Saturdays.
- [x] RBT, BCBA, client, location, day and assignment filters; individual weekly hours.
- [x] Create, edit, assign, cancel, mark coverage and remove dated sessions with SQLite persistence and overlap checks.
- [x] Responsive layout, light/dark themes and keyboard-accessible controls.
- [x] API tests, browser interaction tests, build and audit.
- [x] Connect the private GitHub repository and push local commits.

Teams, AI, Excel, production authentication and deployment remain outside this milestone. Blackout and exemption requests were added as a subsequent demo feature.

## Follow-up: demo roles and week selection

- [x] Demo admin and employee sign-in with server-side role checks.
- [x] Employee-specific schedules; date picker and week navigation.
- [x] Hide the master schedule view while retaining fictional recurring samples.


## Follow-up: blackout dates

- [x] Employee full-day and time-specific requests with manager review.
- [x] Block overlapping RBT and BCBA assignments; require existing conflicts to be resolved before approval.
- [x] Employee-approved or employee-granted exceptions and recorded availability suggestions.
- [x] SQLite persistence, permission, scheduling, and browser workflow tests.


## Follow-up: blackout examples and visibility

- [x] Add conflict-checked fictional example periods without changing existing sessions or submitted requests.
- [x] Show the selected RBT's approved blackouts for the displayed week and list all approved periods for admins.


## Follow-up: recurring availability

- [x] Recurring weekday and time restrictions, effective dates, optional end dates, and manager review.
- [x] Enforce restrictions in session edits, coverage suggestions, and future recurring schedule generation.
- [x] Date-specific employee-approved exceptions and fictional recurring examples.

- [x] Provide varied recurring availability examples for about one quarter of fictional employees without changing existing sessions.

- [x] Move recurring unavailability management to its own responsive page.


## Follow-up: separate time off

- [x] Separate recurring unavailability from specific-date time-off requests.
- [x] Employee submission, admin pending count and review, request history and SQLite persistence.
- [x] Conflict checks before approval and enforcement in session edits, suggestions and future recurring weeks.


## Follow-up: GitHub Pages

- [x] Browser-only fictional SQLite demo with simulated sign-in and per-browser persistence.
- [x] Test scheduling and request flows without a backend service.
- [x] Publish the static-only demo on GitHub Pages while keeping the source repository private.
