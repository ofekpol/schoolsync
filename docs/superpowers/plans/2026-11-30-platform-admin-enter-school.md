# Platform admins: enter any school as admin

Status: draft for review (not approved, not built).

## Goal

Ofek and Maor (rows in `platform_admins`) can open any school from `/platform/schools` and work in it with full admin rights, then leave, without the one-account-one-school limit getting in the way.

## Constraint (why this is needed)

- `staff_users.id` is the Supabase auth user id (PK, no default, `lib/db/schema.ts:95`), `email` is globally unique. One auth account = at most one staff row = one school.
- `getStaffUser()` (`lib/auth/session.ts`) resolves: demo cookie first (`ss_demo`, HMAC-signed, `lib/auth/demo-session.ts`), else Supabase `getUser()` → `getStaffUserByAuthId`.
- `staff_users.id` has no FK to `auth.users` (demo-sandbox staff already have no auth user).
- `requirePlatformAdmin()` (`lib/auth/platform-admin.ts`) checks the Supabase auth user against `platform_admins`.

## Approach

1. **Support row per school, with a server-controlled marker.** New migration adds `staff_users.is_platform_support boolean not null default false` (+ partial unique index on `school_id where is_platform_support`). "Enter as admin" on `/platform/schools` (POST `/api/v1/platform/schools/[id]/enter`, guarded by `requirePlatformAdmin`) lazily creates the school's support row: random uuid id, `role='admin'`, `status='active'`, `full_name='EduSolutions support'`, email `support+<new-row-uuid>@edusolutions.invalid` (derived from the row's own random id, so no school admin can pre-claim it; the `.invalid` TLD cannot receive mail), `is_platform_support=true`, no auth user. Identity and idempotency come from the marker + partial unique index, never from the email; a concurrent enter that loses the index race re-reads the winner's row. Refused for public demo schools (`demo_expires_at` set).
2. **Separate signed cookie (no reuse of the demo token).** `ss_platform_act` = HMAC-SHA256 over `"platform-act.v1." + payload`, key derived from `DEMO_SESSION_SECRET` with a distinct purpose label (HKDF / HMAC(secret, "platform-act")), so a demo token never verifies as an acting token and vice versa. Own Zod schema `{ sid (random uuid per entry), authUserId, schoolId, staffId, exp }` (8 h). `HttpOnly; Secure; SameSite=Lax`. Only the generic HMAC/base64url primitives are shared with `demo-session.ts`.
3. **Resolution.** In `resolveStaffUser()`: demo cookie branch first (unchanged). Then, if `ss_platform_act` is present: verify it, validate the Supabase auth user (`getUser()`), require `authUser.id === cookie.authUserId` and `isPlatformAdmin(authUser.id)` (every request), and load the row by `cookie.staffId` requiring `school_id = cookie.schoolId`, `is_platform_support`, `status='active'`, `role='admin'`. **No fallthrough:** when an act cookie is present, resolution is acting-only. Any check failing → `getStaffUser()` returns null (pages → `/auth/exit-acting`, which clears the cookie with an audited exit when verified and continues to login; APIs → 401 until the next page load clears it); middleware clears a forged or expired cookie; the request never runs under the user's normal school identity. The user's normal identity returns only after the cookie is gone.
4. **Tenancy unchanged.** All school data still goes through `withSchool(staffUser.schoolId, ...)`. Writes are attributed to the support row (FKs satisfied).
5. **Stale-tab protection (server-enforced).** The app has no server actions; all mutations are `/api/v1` non-GET fetches. While acting, the banner client component (mounted only in acting mode) wraps `window.fetch` to add `x-act-session: <sid>` to same-origin `/api/v1` requests, and posts on a `BroadcastChannel` so other tabs reload when the acting session starts, changes or ends. The banner (with the fetch wrapper and Exit) is mounted in both the staff shell and the platform layout. Exempt from the header rule: `/api/v1/platform/**` (guarded by `requirePlatformAdmin` on the auth user, never by staff identity, so no school can be mixed up) and `/api/v1/auth/logout`, which also clears `ss_platform_act`; `LogoutButton` checks the response before navigating. Middleware rejects every other non-GET `/api/v1` request with 409 `acting_context_changed` when an act cookie is present and the header is missing or different, or when the header is present but no act cookie exists (tab rendered while acting, user has since exited). Entering a different school requires exiting first.
6. **Support row cannot be managed by schools.** Staff-management writers (`PATCH /api/v1/admin/staff/[id]`, labels PUT, deactivation, `updateStaffUser`) reject targets with `is_platform_support` (404). Support rows are excluded from `/admin/staff` lists, staff pickers (e.g. room weekly-slot owner), counts and exports; authored items show "EduSolutions support".
7. **No lasting credentials from the support identity.** Support identities get 403 on personal iCal subscription creation (`/api/v1/ical-subscriptions`, `/personal`), change-password and other account routes (same list the demo guard uses). The iCal feed additionally refuses subscriptions owned by a support row, covering any created before this rule.
8. **UX.** Banner on every staff/admin page while acting ("You are in <school> as EduSolutions support" + Exit). Exit = DELETE on the enter endpoint, clears cookie, back to `/platform/schools`.
9. **Audit.** `audit_log` row (school-scoped, actor = support row, payload includes the real auth user id) on every enter and exit. Every explicit exit path (Exit, logout, sign-in, opening `/auth/login`, which middleware routes through `/auth/exit-acting`) goes through one audited `endActingSession()`. An 8 h expiry is not an exit and is not audited. Change-history audit rows written while acting (`staff.labels_set`) carry the real auth user id; usage counters (AI quota, support-report rate limit) do not. Exits are attributed only when the signed-in user is the one who entered (a copied cookie is just cleared); payloads include the session `sid`.

## Open questions

- Hide support row from school's own staff list? (recommended: hide, but show "EduSolutions support" as the author on events it created)
- Enable on production too, or staging only? Prod has one real school (Kfar Galim).

## Non-goals

- Multi-school membership for regular staff.
- Impersonating a specific real staff member.

## Acceptance criteria

- A platform admin can enter the staging demo school and any other school, see admin pages, create/edit events, manage staff, then exit.
- A non-platform-admin with a forged/copied cookie gets their normal (or no) staff identity.
- Removing a user from `platform_admins` ends their access on the next request.
- Cross-school isolation: acting in school A never returns school B data.
- Every enter/exit is in `audit_log`.
- A demo token never verifies as an acting token and an acting token never verifies as a demo token.
- A form rendered in school A and submitted after switching or exiting is rejected (409), not written to another school.
- School admins cannot rename, demote, deactivate or relabel the support row.
- No iCal subscription owned by a support row serves events.
- With an act cookie present and acting resolution failing (membership removed, auth-user mismatch), no request runs under the user's normal school identity, even with a matching `x-act-session` header.
- While acting, platform-page mutations and logout work; logout ends the Supabase session and the acting cookie.

## Verification

- Unit: acting-cookie sign/verify, cross-purpose replay in both directions, resolution order (demo cookie, act cookie, normal), auth-user mismatch rejected, middleware 409 rules.
- Integration (real Postgres): support row creation idempotent (incl. two concurrent enters) and unaffected by an ordinary staff row with a `support+...@edusolutions.invalid` email; RLS cross-school denial while acting; non-admin cookie rejected; support row PATCH/labels/deactivate rejected; iCal feed refuses support-owned subscriptions; audit rows written.
- Integration: membership removed / auth-user mismatch with valid sid and an existing normal staff row → 401, no write in either school.
- E2E: two-tab scenario (stale form after switch/exit gets 409); platform-page mutation and logout while acting.
- `pnpm lint && pnpm tsc && pnpm test`; e2e on staging with the demo school.
