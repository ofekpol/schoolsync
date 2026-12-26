# SchoolSync feature map

Built 2026-12-19 for the cleanup (`docs/superpowers/plans/2026-12-19-cleanup.md`).
Status: **prod** = on `main`; **PR** = waiting in a PR; **off** = built but switched off in prod; **parked** = on a side branch only.
Tests: U = unit, I = integration (real Postgres), E = Playwright e2e.

| # | Feature | Where | Migrations | Env | Tests | Status |
|---|---------|-------|-----------|-----|-------|--------|
| 1 | Multi-tenancy (RLS, `withSchool`, revoked tables) | `lib/db/client.ts`, `lib/db/schools.ts` | 0000–0002, 0009–0011 | `DATABASE_URL` | I: rls, cross-school | prod |
| 2 | Auth: email/password, Google OAuth, lockout, forgot/change password, forced password change | `app/auth/*`, `app/api/v1/auth/*`, `lib/auth/session.ts`, `password.ts` | 0003, 0004 | Supabase keys | I: auth · E: email-signup | prod |
| 3 | Staff onboarding: multi-use invites, school-link sign-up → pending → admin activation, direct creation, deactivation (ban) | `app/invite/[token]`, `app/api/v1/admin/staff/*`, `lib/db/invites.ts`, `pending.ts`, `staff.ts`, `ban-deactivated.ts` | 0012, 0015, 0016 | — | I: pending, staff-direct-creation, invite-grade-scope · E: admin-staff | prod |
| 4 | Editor scopes (grades, event types) | `lib/events/scope.ts`, `lib/events/queries.ts`, event routes | 0000 | — | I: event-type-scope, invite-grade-scope | prod |
| 5 | Events: form, publish, edit, cancel/delete, revisions, dismiss canceled, Jerusalem time | `app/(staff)/events/new`, `components/wizard`, `app/api/v1/events/*`, `lib/events/*` | 0006, 0008, 0013 | — | I: approval, events-api, wizard · E: prd14-wizard, prd14-approval | prod |
| 6 | Recurring event series | `lib/events/series.ts`, `lib/recurrence.ts`, `components/recurrence` | 0032 | — | I: event-series, series-rls · E: recurring | prod |
| 7 | Staff dashboard (monthly/weekly, day view popup), printable calendar | `app/(staff)/dashboard`, `components/dashboard`, `CalendarPrintDialogs.tsx`, `YearCalendarGrid.tsx`, `DayViewDialog.tsx` | — | — | U · E: smoke, a11y | prod |
| 8 | Guest views via school link: `/<token>`, `/schedule?school=`, polling every 5 s | `components/public/PublicSchoolPage.tsx`, `app/api/v1/public/*`, `lib/views/public-viewer*` | 0007, 0017 | — | I: public-routes, school-link · E: read-only-schedule, prd14-filters, multi-school, perf | staging (replaces the public Gantt/agenda viewer) |
| 9 | Calendar sync: per-user iCal feeds, guest `.ics` export, Google Calendar quick-add | `app/ical/[token]`, `app/api/v1/ical-subscriptions/*`, `app/api/v1/export/ics`, `lib/ical/*`, `lib/google-calendar-url.ts` | 0000 | — | U: serializer · I: ical-subscriptions, export-ics · E: prd14-ical | prod |
| 10 | Admin: event types (+ order), grade colors, CSV calendar import | `app/(admin)/admin/event-types`, `app/api/v1/admin/{event-types,grade-colors,import}`, `lib/import/*` | 0014 | — | I: admin, grade-colors | prod |
| 11 | Profile labels + profile gate + `/profile`, profile permissions (`rooms.book`, `rooms.manage`) | `app/(admin)/admin/categories`, `app/profile`, `lib/profile/*`, `lib/permissions/*` | 0022, 0029 | — | I: profile-*, permissions · E: profile-categories, profile-permissions | prod |
| 12 | Rooms: week setup, rooms, weekly slots, releases, bookings, repeat bookings, bulk cancel | `app/(staff)/rooms/*`, `app/api/v1/rooms/*`, `lib/rooms/*` | 0030 | — | I: rooms-* (9 suites) · E: rooms | prod |
| 13 | Per-school services (`gantt` = events calendar, `rooms`) | `lib/services.ts`, `lib/auth/service-guard.ts` | 0021 | — | I: school-services | prod |
| 14 | Platform admin: provision schools, list links, enter a school as support admin | `app/(platform)/platform/schools`, `app/api/v1/platform/*`, `lib/auth/act-session.ts`, `lib/db/platform-support.ts` | 0018, 0031 | `DEMO_SESSION_SECRET` (act key derives from it) | I: platform-admins, platform-support | prod |
| 15 | Public demo sandbox + daily cleanup cron | `app/demo`, `app/api/v1/demo`, `app/api/cron/demo-cleanup`, `lib/auth/demo-*`, `lib/db/demo*.ts` | 0019, 0020 | `DEMO_SESSION_SECRET`, `CRON_SECRET` | I: demo · E: demo | prod |
| 16 | AI: staff chat, smart adder, conflict check, quota | `app/api/v1/ai/*`, `lib/ai/*`, `components/ai` | — | `GROQ_API_KEY`, `AI_MODEL` | I: ai-chat-tools, ai-conflicts, ai-quota · E: ai-smart-adder | **off** in prod (no `GROQ_API_KEY`) |
| 17 | Help / bug reports → GitHub issues, server-error issues | `app/(staff)/support`, `app/api/v1/support`, `lib/support/*`, `instrumentation.ts` | — | `GITHUB_SUPPORT_REPO`, `GITHUB_SUPPORT_TOKEN` | U | prod |
| 18 | Health probe + uptime workflow | `app/api/health`, `.github/workflows/uptime.yml` | — | — | — | prod |
| 19 | Legal pages: privacy, accessibility statement | `app/(public)/privacy`, `app/(public)/accessibility`, `lib/legal.ts` | — | — | — | prod |
| 20 | Hebrew/English UI | `messages/*.json`, `lib/i18n` | — | — | — | prod |
| 21 | AI agents (MCP): a teacher's own agent prepares event drafts, the teacher publishes from a link; connect and disconnect | `app/api/mcp`, `app/.well-known/oauth-protected-resource`, `app/oauth/consent`, `app/profile/agents`, `lib/mcp/*`, `lib/events/agent-draft.ts`, `components/agents` | — | Supabase OAuth server (OPERATIONS.md §2) | U: mcp, agents · I: mcp-prepare-event · E: agent-draft | PR |
| 22 | Review drafts: a teacher checks all of their own drafts on one page and publishes the chosen ones together | `app/(staff)/events/drafts`, `app/api/v1/events/publish-drafts`, `components/drafts`, `lib/events/draft-review.ts` | — | — | U: drafts, events/publish-drafts-route · I: publish-drafts | Branch |
| — | Timetable (מערכת שעות) | branch `feature/timetable` | 0023–0028 | — | — | parked |

## Found while mapping (input for phases 3–5)

- **knip (with PR #150 applied):** no unused files. 36 unused exports and 18 unused exported types (mostly constants/schemas that only need `export` dropped). Unused packages flagged: `shadcn`, `axe-core`, `eslint`, `eslint-config-next`; the last three are probably false positives (used by `next lint` and the a11y spec), so check each before removing.
- **Old Gantt code:** done in PR #157 (`AgendaList`, `GanttCanvas`, `lib/views/gantt.ts` removed; the weekly Gantt in `components/Gantt/` is the live staff weekly view).
- **Naming leftover:** the `gantt` service key now means "events calendar"; renaming touches stored data, so leave it unless you want it.
- **CLAUDE.md:** updated in the cleanup's phase 5.
- **Untested surfaces:** health probe, legal pages, CSV import has no e2e, support has unit tests only.
