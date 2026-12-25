# MCP server: a teacher's AI agent prepares events

Status: approved by Ofek, 2026-12-25.

## Intent

Teachers with an AI agent (Claude, Claude Duet, Muse and others) describe an event in Hebrew or
English. The agent asks for whatever is missing and prepares it. The teacher checks it on our page and
publishes with one click. The purpose (our reading, not yet confirmed by Ofek) is to save filling in
the form without losing accuracy.

## Goals

1. One remote MCP server that any compatible agent can connect to with the teacher's existing account.
2. No guesses: missing details come back as questions, and nothing is public before the teacher's click.
3. The same roles, grade scopes and event-type scopes as the site.

## Non-goals (first version)

Publishing, editing published events, canceling, recurring events, room booking, bulk import, reading
the calendar through the agent, demo schools, and listing in agent directories.

## Anti-goals

- An agent must never be able to change or publish anything on the public calendar.
- The server must not claim to detect a guessed value. It cannot. The teacher's review is the guarantee.

## Approaches

| Approach | Trade-off |
|---|---|
| **MCP server, draft + approval link (chosen by Ofek)** | One build for all agents; the teacher makes one click on our site |
| MCP server that publishes after a "yes" in chat | Faster, but relies on each agent really asking |
| A separate integration per agent | Best fit per agent, duplicated work |
| Improve the in-site AI only | Does not work from the teacher's own agent |

## How it works

1. The teacher adds our server address to the agent, signs in to SchoolSync and approves the connection.
2. The agent calls `get_event_options`: today's date (Asia/Jerusalem), and the event types and grades
   this teacher may use.
3. The agent calls `prepare_event` with what the teacher said. Every field is optional in the tool's
   input, so a gap gets a useful answer and not a schema error.
4. If something is missing or invalid, nothing is saved. The reply lists the fields, tells the agent to
   ask the teacher and not to fill them in.
5. Once complete, the server saves a draft and returns a summary (including the weekday), any duplicate
   or overlap warnings, and the link `/events/new?resumeId=<id>`.
6. The teacher opens the link: the existing event form, already filled in. "Publish" makes it public.

Required: title, start date with year, all-day or start and end times, event type, at least one grade.
Optional: end date, description, responsible person. The form stores "responsible" in the `location`
column, so the tool calls that field `responsible`; a place goes in the description.

A correction in chat passes `draftId`, so it updates the same draft instead of leaving a second one.

## What is reused

- Drafts and publishing: `lib/events/crud.ts`, the event form, `/api/v1/events/[id]/submit`. The form
  already opens a draft by `resumeId`, so no new approval page is needed.
- Missing-field, duplicate and overlap checks: `lib/ai/adder/complete.ts`, `conflicts.ts`.
- Permissions: `canEditEvents`, `findDisallowedGrades`, `isEventTypeAllowed`, and the `gantt` service check.

## What is new

- `/api/mcp` with the two tools, plus the OAuth discovery document. No AI model runs on our side.
- A consent page for Supabase's OAuth server, naming the agent and what it may do.
- A way for the teacher to see and disconnect connected agents.
- Login must return to the full requested address. Today the middleware drops the query string and
  email sign-in ignores `next`, so both the approval link and the consent page would lose their place.

## Security rules

- `/api/mcp` verifies the OAuth token, resolves the staff row by auth id, and requires an active editor
  or admin. The school always comes from that row, never from tool input.
- A `draftId` must belong to this teacher and still be a draft, checked in the same transaction as the
  update. `updateDraft` also edits approved events today, so it cannot be called without that guard.
- Tokens issued to an agent (they carry `client_id`) are rejected by the ordinary site session, so an
  agent cannot use one to publish through the site's own routes.
- Per-teacher daily limit on prepared drafts; tool calls that save are written to the audit log.
- Event titles returned in warnings are data written by others, and are labeled so for the agent.

## Costs (checked 2026-12-25)

- No Claude Business plan, API key or per-message fee for us: the conversation runs on the teacher's plan.
- Supabase's OAuth server has no separate charge, on Free too. It is in beta.
- Requests run on the existing Vercel project and count toward its usage limits.
- Listing in Claude's directory needs any paid Claude plan (Pro is enough). A direct address needs no listing.
- Unrelated to this feature, `docs/COST_PLAN.md` already calls for Vercel Pro ($20) once a school pays,
  and Supabase Pro ($25) for backups.

## Prove first, on staging

Before the full build, connect a minimal server and confirm:

1. Claude completes sign-in through Supabase's OAuth server.
2. Claude Duet can use a custom connector (Anthropic's pages do not say).
3. What an agent's token can do directly against Supabase Auth, such as changing account details. If it
   can do more than we accept, stop and revisit sign-in.

Results (2026-12-25, staging, a disposable user connected from claude.ai):

- Sign-in works: Claude registered itself, the user approved, and the tool returned the user's id.
- Changing the password or metadata was refused with 403, "OAuth client access tokens are not allowed to
  access this endpoint" (Supabase Auth log). Changing the email uses the same endpoint; it was not tried.
- Listing the user's connected agents was refused the same way.
- Reading `events` and `staff_users` directly returned no rows, while staging holds 1,642 and 170. Every
  readable table is limited by `app.school_id`, which only our server sets.
- Not tested yet: Claude Duet, signing the user out with the token, and whether disconnecting an agent
  stops its token at once.

Muse is not a launch requirement: third parties report US and Canada only, and Meta's readable pages do
not confirm custom MCP servers.

## Tests

- Unit: each missing field, invalid dates and times, and the reply text.
- Integration: scope denial, cross-school denial, viewer and deactivated staff, another teacher's draft,
  a published event passed as `draftId`, an agent token on a site route, disconnecting an agent.
- E2E: a prepared draft opens from the link after login and publishes with one click.

## Left to the builder

MCP library, tool wording, the daily limit's value, and the layout of the consent and disconnect screens.
