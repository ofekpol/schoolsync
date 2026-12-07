# Recurring events and room bookings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Weekly repeating events and room bookings, with "this occurrence / whole series" cancel and edit.

**Architecture:** A series table holds the rule; every occurrence is an ordinary `events` / `room_bookings` row carrying `series_id`. One pure `expandWeekly` turns a rule into dates. Series operations act on occurrences dated today (Asia/Jerusalem) or later.

**Tech Stack:** Next.js 15 route handlers, Drizzle + Postgres RLS (`withSchool`), Zod, next-intl, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-07-recurring-series-design.md`

## Global Constraints

- Every school-data query inside `withSchool(schoolId, fn)`; new tables get `school_isolation` RLS + FORCE RLS.
- Never edit existing migrations; add `db/migrations/0032_recurring_series.sql` and mirror it in `lib/db/schema.ts` / `lib/db/schema-rooms.ts`.
- Zod at every API boundary; strings in `messages/he.json` first, mirrored in `en.json`; logical CSS (`start`/`end`) only.
- Event status changes only through existing helpers' patterns (revision row per change, `version + 1`).
- Functions < 50 lines, files < 400 lines; no `any`.
- Recurrence: days ⊆ 0–6 (Sunday = 0), at least one; `intervalWeeks` 1–4; `until` ≤ active academic year end; the start date's weekday must be among `days`.
- Single-occurrence behaviour (create, PATCH, DELETE without `scope`) must not change.

## Review Focus

- A rule that yields zero dates (e.g. `until` before the next matching day) → 400 `no_occurrences`, nothing written. Test in Task 1 and Task 3.
- Room series where every date is taken → 409 `nothing_free`, no series row. Test in Task 5.
- Room series date that falls on a day missing from the school week (e.g. Friday) → skipped with reason `not_in_week`, not an error. Test in Task 5.
- Edit/cancel series by an editor who is not the creator (and not admin) → 404, nothing changed. Test in Task 3.
- Series cancel must change the public signature (count drops) so viewers refresh within 5 s. Test in Task 3.

---

### Task 1: Recurrence rule, expansion and validation

**Files:**
- Create: `lib/recurrence.ts` (client-safe, no `server-only`)
- Create: `lib/validations/recurrence.ts`
- Test: `test/unit/recurrence.test.ts`

**Interfaces:**
- Produces: `interface WeeklyRule { days: number[]; intervalWeeks: number; until: string }`; `expandWeekly(startDate: string, rule: WeeklyRule): string[]` (sorted YYYY-MM-DD, includes `startDate` when its weekday is in `days`); `RecurrenceSchema` (Zod for `WeeklyRule`, `days` deduped and sorted, `until` matches `YYYY-MM-DD`); `MAX_INTERVAL_WEEKS = 4`.

- [ ] **Step 1: Failing tests**

```ts
expect(expandWeekly("2026-12-06", { days: [0, 3], intervalWeeks: 1, until: "2026-12-20" }))
  .toEqual(["2026-12-06", "2026-12-09", "2026-12-13", "2026-12-16", "2026-12-20"]);
// every second Tuesday, anchored on the start's (Sunday-based) week
expect(expandWeekly("2026-12-08", { days: [2], intervalWeeks: 2, until: "2027-01-05" }))
  .toEqual(["2026-12-08", "2026-12-22", "2027-01-05"]);
// start mid-week: earlier days of the first week are dropped
expect(expandWeekly("2026-12-09", { days: [0, 3], intervalWeeks: 1, until: "2026-12-13" }))
  .toEqual(["2026-12-09", "2026-12-13"]);
expect(expandWeekly("2026-12-09", { days: [3], intervalWeeks: 1, until: "2026-12-08" })).toEqual([]);
expect(RecurrenceSchema.safeParse({ days: [], intervalWeeks: 1, until: "2026-12-20" }).success).toBe(false);
expect(RecurrenceSchema.safeParse({ days: [7], intervalWeeks: 1, until: "2026-12-20" }).success).toBe(false);
expect(RecurrenceSchema.safeParse({ days: [1], intervalWeeks: 5, until: "2026-12-20" }).success).toBe(false);
```

- [ ] **Step 2:** `pnpm vitest run test/unit/recurrence.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement.** Walk day by day from `startDate` to `until` with `addCalendarDays` (`lib/datetime.ts`); weekday via `new Date(date + "T00:00:00Z").getUTCDay()`; include when weekday ∈ days and `floor(daysSinceAnchorSunday / 7) % intervalWeeks === 0`, anchor = the Sunday on or before `startDate`.
- [ ] **Step 4:** Tests PASS.
- [ ] **Step 5:** Commit `feat: weekly recurrence rule and expansion`.

### Task 2: Migration and schema

**Files:**
- Create: `db/migrations/0032_recurring_series.sql`
- Modify: `lib/db/schema.ts` (new `eventSeries`, `events.seriesId`), `lib/db/schema-rooms.ts` (new `roomBookingSeries`, `roomBookings.seriesId`)
- Modify: `CLAUDE.md` data-model block + migration range line
- Test: extend `test/integration/rooms-rls.test.ts` and `test/integration/rls.test.ts`

**Interfaces:**
- Produces tables per spec "Data": `event_series(id, school_id, days smallint[], interval_weeks smallint, start_date date, until date, created_by uuid → staff_users, created_at)`; `room_booking_series(id, school_id, room_id → rooms cascade, staff_user_id → staff_users cascade, days, interval_weeks, start_date, until, periods smallint[], note, created_at, canceled_at)`; nullable `series_id` FKs (`ON DELETE SET NULL`) with an index each. CHECKs: `interval_weeks BETWEEN 1 AND 4`, `cardinality(days) >= 1`, `until >= start_date`.

- [ ] **Step 1:** Add RLS tests: each new table — own school's row visible, other school's hidden, insert with other school_id refused (same pattern as the existing rooms tables).
- [ ] **Step 2:** `pnpm test test/integration/rooms-rls.test.ts test/integration/rls.test.ts` → FAIL.
- [ ] **Step 3:** Write the migration in the style of `0030_rooms.sql` (`--> statement-breakpoint` separators, ENABLE + FORCE RLS, `school_isolation` policy) and the Drizzle mirrors.
- [ ] **Step 4:** `pnpm tsx scripts/migrate.ts` against the local/test DB, then the tests PASS; `pnpm tsc` clean.
- [ ] **Step 5:** Commit `feat(db): series tables for recurring events and bookings`.

### Task 3: Event series service + API

**Files:**
- Create: `lib/events/series.ts`
- Modify: `lib/validations/events.ts` (optional `recurrence: RecurrenceSchema` on the publish body), `app/api/v1/events/route.ts`, `app/api/v1/events/[id]/submit/route.ts`, `app/api/v1/events/[id]/route.ts`, `lib/events/crud.ts` (`insertPublishedEvent` accepts optional `seriesId`; export it), `lib/views/agenda.ts` (select `seriesId` into agenda items)
- Test: `test/integration/event-series.test.ts`

**Interfaces:**
- Consumes: `expandWeekly`, `RecurrenceSchema`, `WeeklyRule` (Task 1); `eventSeries`, `events.seriesId` (Task 2).
- Produces:
  - `createEventSeries(schoolId: string, userId: string, firstEventId: string, rule: WeeklyRule): Promise<{ seriesId: string; count: number }>` — reads the published first event, rejects with `SeriesError("no_occurrences" | "start_not_in_days" | "out_of_range")`, inserts the series row, sets `series_id` on the first event, inserts the remaining dates via `insertPublishedEvent` copying title/type/grades/description/location/allDay and the first event's Jerusalem wall-clock start/end times on each date (`jerusalemWallClockToIso`).
  - `cancelEventSeries(schoolId, eventId, userId, isAdmin): Promise<"canceled" | "not_found">` — soft-deletes (`deleted_at = now`, `version + 1`) every non-deleted occurrence with `start_at >=` start of today (Jerusalem), one `canceled` revision each. Not found when the event has no series, or caller is neither admin nor the series' `created_by`.
  - `updateEventSeries(schoolId, eventId, userId, isAdmin, fields: EventQuickPublishInput): Promise<"ok" | "not_found">` — for each approved, non-deleted occurrence from today on: set fields, start/end = its own date + the wall-clock times of `fields.startAt/endAt`, `version + 1`, `updated_at`, `edited` revision.
  - Routes: publish body `recurrence` → after `publishEvent`, call `createEventSeries`; `SeriesError` → 400 `{ error: code }`. `DELETE /api/v1/events/[id]?scope=series` and `PATCH ...?scope=series` (body `EventQuickPublishSchema`, same grade/type scope checks as PATCH). Any other `scope` value → 400. All call `invalidatePublicViewerCache`.
  - Agenda item and dashboard `SerializedEvent` gain `seriesId: string | null`.

- [ ] **Step 1: Failing integration tests** (fake timers at Sunday 2026-12-06 08:00 Jerusalem, editor fixture as in `events-api.test.ts`):
  - publish with `recurrence {days:[0,3], intervalWeeks:1, until:"2026-12-20"}` → 201; 5 approved events share one `series_id`, each 10:00–11:00 Jerusalem on its own date.
  - `until: "2026-12-05"` → 400 `no_occurrences` and no event row written (the route validates the rule against the event's date with `expandWeekly` before creating or publishing anything).
  - `days:[1]` with a Sunday event date → 400 `start_not_in_days`.
  - DELETE one occurrence (no scope) → that one `canceled`, the other 4 untouched.
  - DELETE `?scope=series` → all occurrences from today have `deleted_at`; `getAgendaSignatureForSchool` value differs from before.
  - PATCH `?scope=series` with title "B" and 12:00–13:00 → every upcoming occurrence has title "B", 12:00–13:00 on its own date, `version` bumped; a canceled occurrence stays canceled.
  - Another editor (not creator, not admin) DELETE/PATCH `?scope=series` → 404, nothing changed.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement per Interfaces. Each service function in one `withSchool` transaction.
- [ ] **Step 4:** `pnpm test test/integration/event-series.test.ts test/integration/events-api.test.ts test/integration/wizard.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat(events): recurring event series API`.

### Task 4: Event form and dashboard drawer UI

**Files:**
- Create: `components/recurrence/RecurrenceFields.tsx` (shared with Task 6)
- Create: `components/recurrence/ScopeChoice.tsx` (radio: this occurrence / whole series; default `"one"`)
- Modify: `components/wizard/WizardShell.tsx`, `components/Gantt/EventDrawer.tsx`, `components/dashboard/DashboardCalendar.tsx`, `app/(staff)/dashboard/page.tsx`, `app/(staff)/events/new/page.tsx` (pass academic year end), `messages/he.json`, `messages/en.json`
- Test: `test/unit/recurrence/recurrence-fields.test.tsx`

**Interfaces:**
- Consumes: `WeeklyRule`, `expandWeekly`, `MAX_INTERVAL_WEEKS` (Task 1); API from Task 3.
- Produces: `RecurrenceFields({ startDate: string; maxUntil: string; value: WeeklyRule | null; onChange(rule: WeeklyRule | null): void })` — switch "חוזר כל שבוע"; when on: weekday chips Sun–Fri (the start date's weekday checked and disabled), select every 1–4 weeks, `until` date input (default and max `maxUntil`, min `startDate`), one-line summary with occurrence count. `ScopeChoice({ value: "one" | "series"; onChange })`.

- [ ] **Step 1:** Unit tests: switching on with start Wednesday 2026-12-09 emits `{days:[3], intervalWeeks:1, until: maxUntil}`; ticking Sunday emits `days:[0,3]`; the Wednesday chip is disabled; switching off emits `null`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement components and wire:
  - Wizard: show `RecurrenceFields` when not multi-day; include `recurrence` in the publish/submit body; on 400 show `t("recurrence.errors.<code>")`.
  - Drawer: when `event.seriesId`, show Repeat icon + "אירוע חוזר" and a `ScopeChoice` above Save and Delete; DashboardCalendar appends `?scope=series` when chosen and on series delete removes every occurrence with that `seriesId` from local state, then `refreshInBackground()`.
- [ ] **Step 4:** `pnpm test:unit`, `pnpm lint`, `pnpm tsc` → clean.
- [ ] **Step 5:** Commit `feat(events): repeat option in the event form and series choice in the drawer`.

### Task 5: Room booking series service + API

**Files:**
- Create: `lib/rooms/series.ts`
- Modify: `lib/rooms/bookings.ts` (export the shared checks; `cancelBooking` gains `scope`), `lib/rooms/errors.ts` (`nothing_free`, `no_occurrences`, `start_not_in_days`), `lib/validations/rooms.ts` (`BookingInputSchema` optional `recurrence`; `SeriesUpdateSchema`; `BookSeriesResponseSchema`), `app/api/v1/rooms/bookings/route.ts`, `app/api/v1/rooms/bookings/[groupId]/route.ts`, `lib/rooms/day.ts` + `DayViewSchema` (booked cell gains `seriesId: string | null`), `listMyBookings` + `MyBookingSchema` (gain `seriesId`)
- Create: `app/api/v1/rooms/series/[seriesId]/route.ts` (GET rule, PUT edit)
- Test: `test/integration/rooms-series.test.ts`

**Interfaces:**
- Consumes: Task 1, Task 2.
- Produces:
  - `type SkipReason = "slot_taken" | "booked" | "not_in_week" | "period_over"`
  - `bookSeries(user: SchoolUser, input: BookingInput & { recurrence: WeeklyRule }): Promise<{ seriesId: string; booked: string[]; skipped: { date: string; reason: SkipReason }[] } | null>` (null = unknown room). Under `lockRoom`: validate range like `bookRoom`, expand dates, load once the room's active bookings and weekly slots/releases in the date range, classify each date, insert free dates (one `group_id` per date, `series_id`). Zero booked → `RoomsError("nothing_free")`, nothing written.
  - `cancelSeries(user, groupId, canManage): Promise<boolean>` — series of that group; owner or manager (else `not_yours`); cancel its bookings dated today or later; set series `canceled_at`.
  - `updateSeries(user, seriesId, input: { date; periods; note; recurrence }, canManage): Promise<BookSeriesResult | null>` — same transaction: cancel upcoming bookings of the series, book again by the new rule (shared inner function with `bookSeries`), update the series row.
  - `getSeries(user, seriesId): Promise<{ id; roomId; startDate; periods; note; days; intervalWeeks; until } | null>`.
  - Routes: POST with `recurrence` → 201 `BookSeriesResponseSchema`; DELETE `?scope=series`; GET/PUT `/api/v1/rooms/series/[seriesId]` behind `requireRoomsPermission("rooms.book", …)`.

- [ ] **Step 1: Failing integration tests** (reuse `RoomsFixture`, NOW Tuesday 2026-12-01 09:00):
  - book every Tuesday period 2 until 2026-12-22 with someone else's booking on 12-15 → `booked: ["2026-12-01","2026-12-08","2026-12-22"]`, `skipped: [{date:"2026-12-15", reason:"booked"}]`.
  - a weekly slot on Tuesday period 2 released on 12-08 only → only 12-08 booked; others `slot_taken`.
  - a series day missing from the school week → skipped `not_in_week`.
  - period 1 today (over) → today skipped `period_over`.
  - every date taken → 409 `nothing_free`, no `room_booking_series` row.
  - DELETE one group (no scope) → only that date canceled.
  - DELETE `?scope=series` by another teacher → 403 `not_yours`; by a manager → 204, all upcoming canceled, past untouched.
  - PUT with periods [3] → old upcoming bookings canceled, new ones on period 3, skip report returned.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `pnpm test test/integration/rooms-*.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat(rooms): recurring room bookings API`.

### Task 6: Room booking UI

**Files:**
- Modify: `components/rooms/RoomDayBooking.tsx` (split out a `BookingForm.tsx` if it passes 400 lines), `components/rooms/MyBookings.tsx`, `components/rooms/error-text.ts`, `app/(staff)/rooms/[id]/page.tsx` and the board caller (pass academic year end), `messages/he.json`, `messages/en.json`
- Create: `components/rooms/SeriesResult.tsx` (list of skipped dates with translated reasons)
- Test: `test/unit/rooms/series-result.test.tsx`

**Interfaces:**
- Consumes: `RecurrenceFields`, `ScopeChoice` (Task 4); APIs from Task 5.

- [ ] **Step 1:** Unit test: `SeriesResult` with 3 booked and one `{date:"2026-12-15", reason:"booked"}` renders the booked count and "15.12 — already booked".
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement and wire:
  - Booking form: `RecurrenceFields` under the period picker; POST with `recurrence`; show `SeriesResult` on success.
  - A booked cell with `seriesId` the user may cancel: `ScopeChoice` before Cancel (default this occurrence); "Edit series" loads `GET /rooms/series/[id]`, pre-fills the form, submits PUT, shows `SeriesResult`.
  - My bookings: Repeat icon on rows with `seriesId`.
- [ ] **Step 4:** `pnpm test:unit`, `pnpm lint`, `pnpm tsc` → clean.
- [ ] **Step 5:** Commit `feat(rooms): repeat booking, series cancel and edit in the UI`.

### Task 7: E2E, full checks, staging, production

**Files:**
- Create: `test/e2e/recurring.spec.ts`

- [ ] **Step 1:** E2E: editor creates "every Sunday and Wednesday for 2 weeks" in the event form → 4 chips on the dashboard; opens one, deletes with "this occurrence" → 3 active + 1 canceled; deletes another with "whole series" → upcoming gone.
- [ ] **Step 2:** `pnpm lint && pnpm tsc && pnpm test && pnpm build` → all pass; `pnpm playwright test/e2e/recurring.spec.ts test/e2e/rooms.spec.ts test/e2e/prd14-wizard.spec.ts` → pass.
- [ ] **Step 3:** Push branch, PR into `staging`; wait for all checks green; merge with a merge commit.
- [ ] **Step 4:** Verify on the staging deployment with the demo school: recurring event + both cancel scopes; recurring room booking with a skip; series edit.
- [ ] **Step 5:** PR `staging` → `main`; all checks green; merge; confirm a production deployment exists for the merge commit and migration 0032 applied; smoke-check production without touching the real school's data.
