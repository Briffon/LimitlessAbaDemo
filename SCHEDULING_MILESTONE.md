# Scheduling robustness milestone

## Baseline audit (2026-12-12)
- Scope: /home/source/limitless-ai-demo, main, starting HEAD 7c1a859786dfa4847e139e9e58999e910e17bd43. Whole worktree and task scope clean at start. Separate limitlessDemo website excluded.
- Node/TypeScript, React, SQLite; API and Pages share the scheduling store. Fictional names, recurring template rows, dated sessions, employee accounts, approved/pending time-off and recurring restrictions are stored separately. The template has roughly 52 clients and 38 RBTs; accounts lack contracted hours and qualification profiles. Clients lack explicit authorization, eligibility and preference profiles.
- Weeks are lazily generated, not pre-populated for 30 days; recurrence and alternating Saturdays have existing tests. Schedule saves check RBT overlap, leave and restrictions but not client overlap, qualification or weekly-hour limits. A five-week in-memory sample (2026-12-07 to 2027-01-09) had 2,065 sessions, 52 clients, 38 assigned RBTs, 30 unassigned sessions and zero employee or client overlaps. Coverage suggestions only filter availability, restrictions, leave and conflicts; they do not rank or explain. Pages uses the same store but duplicates endpoint routing and persists in browser storage.
- Baseline: npm test 23/23; npm run build passed. Runtime identity and browser parity not yet verified.

## Prioritized acceptance checklist
- [x] Audit data, recurrence, conflicts and Pages with reproducible statistics.
- [x] Add deterministic candidate scoring, client-overlap enforcement and initial single-appointment Coverage Center in both demo modes.
- [x] Add atomic batch service with preview validation, stale-change detection, history and undo; UI supports creation, removal, replacement, cancellation and date/time changes, partial-session splits, multi-day callout drafts and two-appointment swaps. Previews show per-week hours and overtime risk.
- [x] Define fictional staff/client profiles and enforce their qualifications, restrictions, availability, leave, maximum hours and break policy in recommendation and save paths. The demo uses a configurable fictional six-hour/30-minute break rule, a 40-hour overtime threshold and per-employee weekly maxima; it does not model jurisdiction-specific payroll rules.
- [x] Model varied fictional staff/client constraints and >=30 consecutive days with >=4 operational weeks, consistent recurring assignments and deliberate isolated scenarios. Reset initializes 35 calendar days over five weeks.
- [x] Reset owned demo tables to a reproducible five-week baseline, preserving unrelated tables, in both API and Pages; reset clears demo edits and requests after explicit confirmation.
- [x] Provide deterministic eligibility and explanations across coverage workflows. Ranking weights are manager-configurable and persisted; the regular editor and Coverage Center share eligibility, weekly limits, break, leave, availability and client-conflict checks. Profiles and policies remain fictional demo configuration rather than editable clinical records.
- [x] Build coverage workflow supporting appointment/day/multiday changes, splits, swaps, cancellations, intake and administrative alternatives.
- [x] Preview affected assignments, hours, warnings, recurrence and gaps; atomic approval, history, rollback and reset.
- [x] Implement all 15 reproducible scenario themes with in-app instructions and a documented resolution or safe escalation when no eligible employee exists. Pages browser tests exercise the scenario flows, including three-employee changes, PTO review, overtime and future series moves.
- [x] Add filtered operational metrics and integrate calendar/profile information. Coverage Center displays staff qualifications, availability, preferences and hours, plus client qualifications, therapist restrictions, continuity and utilization.
- [x] Validate unit, integration, permissions, desktop/mobile and Pages; run existing tests, typecheck and builds. On 20fc221: 81 API tests, 3 browser tests, Pages scenario flow at the deployed path, type checking and builds passed.
- [x] Document baseline, results, limitations and scenario demonstrations; maintain scoped status and local commits.

## Increment validation
- 60 API tests passed; production and Pages builds passed. Browser suite 3/3 and static Pages browser flow passed, including coverage preview, approval and undo. Mobile navigation overflow introduced by the new tab was fixed. A five-week deterministic overlap check and coverage HTTP permission checks pass. Weekly assigned hours, uncovered appointments, canceled hours, overtime counts, employee target deficits, client assigned hours and pending-request metrics are shown; client authorization utilization uses fictional template-derived targets; staff activity totals now include fictional administration, breaks and supervision planning.
- The five-week baseline is initialized on first launch and resettable; additional weeks are generated on demand. Scenario flows have browser coverage; future template assignments and richer activity workflows remain limited as described below.

- Callout drafts cover up to two employees and 31 days. They do not create a leave request; aggregate constraints are rechecked during preview, and individual draft replacements can be adjusted before approval. Pages browser test covers draft, preview and approval.

- Managers can preview either up to five dated changes or an ongoing series move. The ongoing move updates matching generated visits and the future weekly pattern while preserving canceled or differently timed occurrences; therapist assignments use a separate effective-date series workflow.

- Fresh local and Pages databases now initialize the five-week baseline; existing databases are preserved. Browser request-workflow tests use isolated schedules so seeded examples do not interfere.

- Staff activities are visible in the schedule and Coverage Center; paid activities count toward weekly hours, all activities block overlapping coverage, and administrative time can be removed after preview and restored with undo. The demo seeds supervision planning and client-linked supervision appointments. Incompatible edits to a linked visit are blocked until the supervision record is resolved; managers can preview its removal and restore it when safe.

- Employees with alternating-Saturday templates now have matching availability rules in both recommendation and save paths. Existing appointment suggestions use the same RBT eligibility engine. Managers can adjust individual batch replacements and persisted ranking weights.

- The cancellation scenario now creates two fictional open opportunities and previews restoring Avery’s six hours as one batch. Fresh baselines contain a pending PTO request and a pre-existing approved fictional UTO entry; no request is automatically approved.

- Reference baseline anchored 2026-12-07: 35 days, 2,077 direct-session occurrences, 55 fictional clients, 44 modeled staff (38 RBTs, five BCBAs and one coordinator), 206 uncovered and two canceled visits, 11 administrative blocks, five breaks, 10 supervision/planning blocks (five linked to visits), one planned client absence, one approved UTO, one pending PTO and 11 recurring restrictions. The sample has no overlapping RBT or incompatible client visits; compatible BCBA supervision may overlap its linked direct visit.
- All 15 scenario themes have scripted Pages flows, with the no-valid-therapist case verified as an uncovered request. The late-change scenario is a distinct three-employee reassignment.

- PTO and UTO are separate, validated request types, including migration of existing records. Multi-appointment drafts display both original and proposed dates/times, staff and clients before approval.

- Coverage approvals require a matching preview revision covering the proposal, affected weekly schedules, staff activities and scheduling policies. Preview shows gaps within the change and across affected weeks. A stale or altered proposal is rejected and must be previewed again.

- New-intake opportunities come from weekly templates and continue into later generated weeks. The ongoing assignment workflow sets a preferred therapist for a series; the dated batch changes only selected occurrences, while the ongoing move updates the future day/time pattern.

- Fictional RBT availability now has varied daytime windows as well as alternating Saturdays and approved restrictions. Supervisor association changes can be previewed individually or across a date range; the selected supervisor must hold the demo BCBA qualification.

- Recommendations now exclude all candidates when the requested visit lacks an eligible supervising BCBA or the supervisor has approved leave or a restriction. A supervisor association can be repaired in Coverage Center before choosing RBT coverage.

- A five-week reset-baseline integrity test now verifies qualifications, availability, leave, client absences, incompatible overlaps, breaks and maximum hours. Browser harnesses record and verify the test process CWD, branch and HEAD. Overtime indicators include staff approaching the fictional threshold.

- Client-linked supervision can now be reassigned to an eligible BCBA along with its visit in one atomic, previewed, undoable change. The BCBA recommendation list explains eligibility and score components.

- Recurring generation applies the same availability, qualification, leave, overlap, maximum-hour and break rules as manual edits. A template assignment that cannot satisfy those rules becomes an open coverage occurrence; the higher open-visit count in the reference baseline is intentional. Client-overlap template errors are not inserted as active conflicts.

## Validation and deployment follow-up (2026-12-15)
- Published snapshot 585fae2 is deployed to GitHub Pages by Actions at https://briffon.github.io/LimitlessAbaDemo/. The demo is public, fictional, browser-local and not suitable for real records.
- The full API suite revealed two stale assertions after break and status validation changes; they now check a valid unassigned coverage status and the configured overtime risk range.
- The Pages harness now serves the configured `PAGES_BASE`, allowing the same repository path used by GitHub Pages to be exercised in browser tests.
- Ongoing therapist assignments now use a dated series override, with preview, manager approval, atomic updates to generated occurrences, and future eligibility checks. Undo is conservative: it is blocked if additional series occurrences were generated or affected records changed after approval. Each weekly intake pattern is assigned separately. A separate ongoing move workflow updates the future day/time pattern and preserves canceled or differently timed occurrences; it is limited to a new day in the same operational week.
- Full validation at 585fae2 with the test corrections: 77/77 API tests, 3/3 desktop/mobile browser tests, Pages scenario flow at `/LimitlessAbaDemo/`, TypeScript checks and production builds passed. Tests verified the runtime checkout and branch.
- Ongoing-series increment: 80 API tests and 3 desktop/mobile tests passed in the full run, plus the added conflict-specific test; Pages browser coverage passed at the deployed prefix and verified a newly generated sixth-week assignment. Production and Pages builds passed.
- Fictional staff and client profile details are visible within Coverage Center summaries and feed eligibility/ranking. They are code-defined demo fixtures rather than editable production records; there are no separate profile-management screens.
- Profile and date-filter increment: focused service tests, the full Pages scenario flow including mobile widths, TypeScript and production builds passed. Pending time-off counts now respect the selected range and deduplicate requests spanning weeks.

- Ongoing series moves now preview and atomically update matching generated appointments, preserve individually edited occurrences, and persist a dated weekly pattern for later generation. Moves are limited to Monday–Saturday within the selected occurrence’s operational week. Future eligibility checks still apply; undo is blocked after affected records or the generated occurrence set change.

## Acceptance verification (2026-12-15)
- At code commit 938ed5d: 87 API tests, 3 desktop/mobile browser tests, and the Pages browser scenario flow at the repository deployment path passed; production and Pages builds include TypeScript checks. Browser harnesses verified the checkout, branch and HEAD.
- Reset anchored 2026-12-14 produces 35 days, 2,077 visits, 55 clients, 38 assigned RBTs, 206 coverage-needed visits, two canceled visits, 11 admin blocks, five breaks and ten supervision/planning blocks. Five-week integrity tests check hard constraints and overlaps.
- Constraints and limits: fictional, code-defined profiles and policies; no production authentication or integrations; browser-only Pages data is per device; callout drafts support at most two employees over 31 days, batch changes at most 500 visits, and ongoing moves stay within the same operational week. Undo is blocked when later changes make restoration unsafe. Future client conflicts can cause a generated occurrence to be canceled rather than double-booked.
