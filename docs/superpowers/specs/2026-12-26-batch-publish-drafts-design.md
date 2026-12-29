# Review and publish several drafts on one screen

Status: approved by Ofek, 2026-12-26.

## Intent

A teacher's agent turns one message or table into many drafts. Today each one has to be opened and
published separately. The teacher should see them together and publish the chosen ones in one action.

## Approaches

| Approach | Trade-off |
|---|---|
| **A page, `/events/drafts` (chosen)** | An agent can link to it, and it has room on a phone |
| Extend "My events" on the dashboard | No new page, but it is collapsed at the bottom and mixes in published events |
| A dialog on the dashboard | Close to the calendar, cramped on a phone |

## Behavior

- The dashboard shows "drafts to review · N" only when there are drafts. "My events" is unchanged.
- The page lists the user's own drafts (admins too), newest first, with everything that would become
  public: title, date, time, grades, type, responsible and description.
- Nothing is selected at first; one checkbox selects every ready draft.
- A draft without a name, time or grades, or outside the user's current scopes, cannot be selected.
  The row says why, and its button opens the existing form, which returns to this page.
- Conflicts show on the row before anything is selected, against published events and the user's other
  drafts. They warn and do not block.
- Each draft publishes in its own transaction, so one failure does not hold back the rest. Published
  drafts leave the list; the others stay, with the reason.
- The request carries the version that was on screen. A draft changed since then is not published: the
  new version is shown with its changes marked, and must be selected again.
- `prepare_event` also returns `reviewAllUrl`, a fixed link to this page. There is no publish tool.

## Rules

- `POST /api/v1/events/publish-drafts` takes `{id, version}` pairs. Checks (own live draft, version,
  complete, scopes) and `publishInTx` run under one row lock.
- No migration. Revisions and scope rules are those of a single publish.
- Grades are saved in the same transaction as the version bump, so a version identifies its grades.

## Not included

Editing inside the list, recurring events, and deleting a draft from the list.

## Tests

- Unit: route guards and input, the review screen (selection, blocked rows, results, changed draft).
- Integration: partial failure, stale version, another teacher's and another school's draft, scopes,
  revisions, conflicts.
- Browser: desktop and phone width, RTL.
