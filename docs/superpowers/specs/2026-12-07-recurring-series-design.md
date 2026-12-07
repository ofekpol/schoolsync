# Recurring events and room bookings: design

Status: agreed in conversation with Ofek, 2026-12-07.

## Intent

Staff repeat the same thing every week: a team meeting every Sunday and Wednesday, a lab room every
other Tuesday. Today each date has to be created by hand. This adds a weekly repeat to the event form
and to room booking, and lets the user cancel or edit either one occurrence or the whole series.
The default is always the single occurrence: the common case is "this Wednesday is off".

## Goals

1. Event form (`components/wizard/WizardShell.tsx`): a "repeats" option with weekdays, every N weeks
   and an end date.
2. Room booking (`components/rooms/RoomDayBooking.tsx`): the same repeat option, for anyone with
   `rooms.book`, booking for themselves.
3. Cancel: "this occurrence" (default) or "the whole series".
4. Edit: "this occurrence" (default) or "the whole series".
5. Room series book every free date and report the taken ones; nothing fails because one date is taken.

## Non-goals

- Daily, monthly or yearly patterns; "N occurrences" as an end.
- Series that cross into the next academic year.
- Recurring multi-day events.
- Recurrence in the dashboard quick-create dialog or the AI adder (they keep creating single events).
- RRULE in iCal: each occurrence stays its own VEVENT.

## Anti-goals

- A cancelled event series must not fill the public Gantt with dozens of "cancelled" chips.
- A taken date must never be double-booked, and must never silently drop the whole series.
- Existing single events and bookings must behave exactly as today.

## Decisions (Ofek)

- Pattern: weekly, one or more weekdays, every N weeks.
- End: an end date, defaulting to the end of the active academic year.
- Room conflicts: book the free dates; show the user the dates that were skipped and why.
- Cancel and edit both offer "this occurrence" / "whole series"; single occurrence is the default.
- Cancelling a whole **event** series hides its upcoming occurrences from every view
  (soft delete, like drafts today). Cancelling one occurrence keeps today's behaviour
  (stays visible as cancelled).
- Anyone with `rooms.book` may book a room on repeat. A room manager may cancel anyone's series.

## Approaches

- **A. A row per occurrence + a series id (chosen).** A series table holds the rule; every occurrence
  is an ordinary `events` / `room_bookings` row with `series_id`. Every view, iCal, the room board,
  the double-booking unique index and single-occurrence cancel work unchanged. Cost: up to ~80 rows
  per series (two days a week, a whole year).
- B. Store only the rule and expand it when reading. Rejected: every view and the iCal feed would
  need expansion plus an exceptions table, and the room unique index only works on real rows.
- C. Rule + rows created lazily. Rejected: a series never outlives the school year, so it buys nothing.

## Design

### Data (migration `0032_recurring_series.sql`)

```text
event_series          id, school_id, days smallint[] (0–6, Sunday=0), interval_weeks smallint (1–4),
                      start_date date, until date, created_by, created_at
events.series_id      uuid null → event_series(id)
room_booking_series   id, school_id, room_id, staff_user_id, days smallint[], interval_weeks,
                      start_date, until, periods smallint[], note, created_at, canceled_at
room_bookings.series_id  uuid null → room_booking_series(id)
```

Both new tables: RLS `school_isolation` like every school table, plus integration tests
(positive access + cross-school denial). Index on each `series_id`.

### Expanding a rule

One pure, client-safe function `expandWeekly({ startDate, days, intervalWeeks, until }) → string[]`
(YYYY-MM-DD). Weeks are Sunday-based and anchored on the week of `startDate`; a week counts when
`weeksSince(anchor) % intervalWeeks === 0`. Dates before `startDate` are dropped. Unit tested
(two days a week, every second week, `until` on a matching day, start mid-week).

Validation (Zod at the API): ≥ 1 day, `intervalWeeks` 1–4, `startDate ≤ until ≤ academic year end`,
at least one occurrence.

### Events

- **Create:** the publish body (`POST /api/v1/events` with `publish: true`, and `/submit`) accepts an
  optional `recurrence { days, intervalWeeks, until }`. The server expands it from the event's date and
  inserts a series row plus one published event per date in one transaction (reuse
  `insertPublishedEvent`), each with its own start/end built from the form's times. Scope checks
  (grades, event type) run once. When submitting an existing draft, that draft becomes the first
  occurrence.
- **Cancel one:** unchanged `DELETE /api/v1/events/[id]`.
- **Cancel series:** `DELETE /api/v1/events/[id]?scope=series` soft-deletes (`deleted_at`) every
  occurrence of the series starting from today, writing a `canceled` revision for each, and bumps
  what the public signature watches so viewers refresh.
- **Edit one:** unchanged `PATCH`. **Edit series:** `PATCH /api/v1/events/[id]?scope=series` applies
  title, type, grades, responsible/requirements text, all-day and time-of-day to every non-cancelled
  occurrence from today on, each keeping its own date; each gets `version + 1` and an `edited`
  revision. The rule (days/interval/end) is not editable: to change it, cancel the series and create
  a new one. Editing the series overwrites earlier single-occurrence edits; cancelled occurrences stay
  cancelled.

### Rooms

- **Create:** `POST /api/v1/rooms/bookings` accepts optional `recurrence`. Under the room lock, the
  server expands the dates, checks each one with the existing checks (in week, period not over,
  weekly slot, existing booking) and inserts the free ones with one `group_id` per date and the
  `series_id`. Response: `{ seriesId, booked: string[], skipped: { date, reason }[] }`. Zero booked
  dates → error `nothing_free`, no series row.
- **Cancel one:** unchanged `DELETE /api/v1/rooms/bookings/[groupId]`.
- **Cancel series:** `DELETE /api/v1/rooms/bookings/[groupId]?scope=series` cancels every booking of
  that series dated today or later and marks the series cancelled. Owner or `rooms.manage`, as today.
- **Edit series:** `PUT /api/v1/rooms/series/[seriesId]` with periods, note, days, interval, until:
  cancels the upcoming bookings of the series and books again by the new rule, same skip report.
  Single occurrences have no edit today (cancel + book), and that stays.

### UI

- Event form: a "repeats weekly" switch (hidden when multi-day). On: weekday chips (Sun–Fri), an
  "every" select (week / 2 / 3 / 4 weeks), an end date defaulting to the academic year end, and a
  one-line summary ("Every Sunday and Wednesday, every week, until 20.6").
- Dashboard event dialog: occurrences of a series show a repeat icon and "recurring event". Delete and
  save each ask "this occurrence / all upcoming occurrences", first option preselected.
- Room booking: the same repeat controls under the period picker. After booking, a list of the
  skipped dates with reasons. Cancelling a series booking asks the same two-way choice; "edit series"
  opens the booking form pre-filled with the series rule.
- My bookings: one row per occurrence (as today) with a repeat icon.
- All strings in `messages/he.json` first, then `en.json`; logical CSS properties only.

## Left to the builder

- Exact component split for the shared repeat controls (one `RecurrenceFields` for both forms).
- How the dashboard loads the series rule for the summary (join on read, or a small fetch).
- What the public signature reads, so a series cancel is noticed within 5 s.
