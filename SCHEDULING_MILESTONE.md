# Scheduling robustness milestone

## Baseline audit (2026-12-12)
- Scope: /home/source/limitless-ai-demo, main, starting HEAD 7c1a859786dfa4847e139e9e58999e910e17bd43. Whole worktree and task scope clean at start. Separate limitlessDemo website excluded.
- Node/TypeScript, React, SQLite; API and Pages share the scheduling store. Fictional names, recurring template rows, dated sessions, employee accounts, approved/pending time-off and recurring restrictions are stored separately. The template has roughly 52 clients and 38 RBTs; accounts lack contracted hours and qualification profiles. Clients lack explicit authorization, eligibility and preference profiles.
- Weeks are lazily generated, not pre-populated for 30 days; recurrence and alternating Saturdays have existing tests. Schedule saves check RBT overlap, leave and restrictions but not client overlap, qualification or weekly-hour limits. A five-week in-memory sample (2026-12-07 to 2027-01-09) had 2,065 sessions, 52 clients, 38 assigned RBTs, 30 unassigned sessions and zero employee or client overlaps. Coverage suggestions only filter availability, restrictions, leave and conflicts; they do not rank or explain. Pages uses the same store but duplicates endpoint routing and persists in browser storage.
- Baseline: npm test 23/23; npm run build passed. Runtime identity and browser parity not yet verified.

## Prioritized acceptance checklist
- [x] Audit data, recurrence, conflicts and Pages with reproducible statistics.
- [x] Add standalone deterministic candidate scoring and client-overlap enforcement; integration remains outstanding.
- [ ] Model varied fictional staff/client constraints and >=30 consecutive days with >=4 operational weeks, consistent recurring assignments and deliberate isolated scenarios.
- [ ] Implement deterministic, configurable eligibility and explanations; enforce the same constraints on writes.
- [ ] Build coverage workflow supporting appointment/day/multiday changes, splits, swaps, cancellations, intake and administrative alternatives.
- [ ] Preview affected assignments, hours, warnings, recurrence and gaps; atomic approval, history, rollback and reset.
- [ ] Implement all 15 reproducible scenarios with in-app instructions and resolution.
- [ ] Add filtered operational metrics and integrate calendar/profiles.
- [ ] Validate unit, integration, permissions, desktop/mobile and Pages; run existing tests, typecheck and builds.
- [ ] Document results, limitations and scenario demonstrations; explicit scoped status and local commits.
