# Review log: platform admin enter school

Roles: host/planner = Claude, reviewer = Codex (CLI 0.167.0, default model; rollout reported gpt-6.1-sol, effort medium, read-only). Mode: review only, not authorized to build. Max rounds 5.
Plan: docs/superpowers/plans/2026-11-30-platform-admin-enter-school.md
Raw runner artifacts: session scratchpad (claudex-r1..r4), not committed.

## Round 1: REVISE
- R1 high: reusing the demo token format/key lets an acting token replay as `ss_demo`. Accepted: separate schema, purpose-prefixed HMAC, derived key.
- R2 high: stale tab after switching schools writes to the wrong school. Accepted: per-entry sid + `x-act-session` header + 409 in middleware, BroadcastChannel reload.
- R3 medium: school admins can PATCH/demote/deactivate the support row. Accepted: `is_platform_support` marker, writers reject it.
- R4 medium: support-owned iCal subscriptions outlive access. Accepted: blocked creation; feed refuses them.

## Round 2: REVISE
- R5 high: a failed acting check fell back to the user's normal school identity. Accepted: acting-only resolution, no fallback.
- R6 medium: platform pages and logout would get 409 while acting. Accepted: banner in platform layout, platform + logout routes exempt, logout clears cookie.

## Round 3: REVISE
- R7 medium: the support email derived from school id can be pre-claimed. Accepted: email derived from the row's own uuid.

## Round 4: APPROVED
Plan SHA256 01584d7cdabd220ab0c4e1ed6c467bea2ff54da6d7cf658b416d1fbc14a15ffb. No findings. Limitations: design only, no code, no live checks.

## Build: Claude. Inspection 1 (Codex, fresh): REVISE
- PS-01 test cleanup too broad: fixed (scoped to test schools, transactional).
- PS-02 acting check ran after public bypass (personal feed POST): fixed.
- PS-03 change-password fell through on failed acting: fixed (refused while any acting cookie).
- PS-04 label audit lacked real actor: fixed.
- PS-05 logout/login exits unaudited: fixed (`endActingSession`, `/auth/exit-acting`).

## Inspection 2 (Codex, fresh): REVISE (budget exhausted after this round)
- PA-01 support insert outside withSchool: insert/select moved into withSchool; identity lookup kept outside like getStaffUserByAuthId (joins `schools`). Partially accepted.
- PA-02 copied cookie could forge exit audits: fixed (audit only when signed-in user matches; sid in payload).
- PA-03 AI quota / support-report audit rows lack real actor: rejected, they are usage counters; plan narrowed.
- PA-04 stuck acting cookie after failed resolution: fixed via signedOutPath → /auth/exit-acting.
The PA fixes were not re-inspected by Codex (inspection budget of 2 used).
