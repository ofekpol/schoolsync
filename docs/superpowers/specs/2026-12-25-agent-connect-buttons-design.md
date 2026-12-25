# Connect buttons for AI agents: short design

**Date:** 2026-12-25. **Status:** approved by Ofek.
Follows `2026-12-25-mcp-event-drafts-design.md`.

## Why

A teacher who wants to connect an AI agent must find the agent's connector settings and paste an
address there. That is not intuitive. The sign-in and approval pages already work; only the step before
them is hard.

## Goal

From "סוכן AI" (`/profile/agents`), a teacher picks their agent and reaches our sign-in page without
looking for settings.

## What the teacher sees

The address card on `/profile/agents` becomes one card titled "איזה סוכן יש לך?" with three equal buttons,
stacked on a phone:

| Button | Icon | What it does |
|---|---|---|
| Claude | opens a new tab | Opens Claude's "Add custom connector" window with the name and address filled in |
| Muse | copy | Copies a ready message; below, "הועתק. מדביקים בשיחה עם Muse" and the message itself |
| סוכן אחר | arrow | Opens the address field and copy button that exist today |

- Only one of the Muse and "other" panels is open at a time. Neither is open at first.
- If the browser blocks copying, the message is selected and the existing `copyFailed` text appears.
- The list of connected agents, with disconnect, stays below, unchanged.

**Claude link** (documented by Anthropic):
`https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=SchoolSync&connectorUrl=<encoded address>`

**Muse message:** "תוסיף חיבור מותאם אישית (MCP) בשם SchoolSync, עם התחברות OAuth, ותפתח לי את דף
ההתחברות. הכתובת:", then the address alone on the last line, so no punctuation sticks to it.

## Approaches

1. **Buttons on our page (chosen by Ofek).** Small change, works for any listed agent, no outside approval.
2. A message to paste, for every agent. One path, but Claude has a better, documented one.
3. Listing in Claude's directory, so Claude can suggest SchoolSync itself. Closest to a window that opens by
   itself, but Claude only, and it needs a submission. Not now; consider it once this works in production.

## Limits

- Our site cannot open a window inside an agent. The teacher still confirms in Claude, once per agent.
- Anthropic's pages do not say whether the Claude link works in its phone app.
- A Free Claude account can hold one custom connector. In Team and Enterprise an owner adds it first.
- The Muse message rests on third-party guides. It is unproven until someone with Muse tries it, and we found
  no confirmation that Muse is available in Israel. If it fails, remove the button; "סוכן אחר" still works.

## Not included

Directory listing, a ChatGPT button, changes to the server, sign-in, approval page or database.

## Build and checks

- `components/agents/ConnectAgent.tsx`: the three buttons. `AgentAddress.tsx` stays as the "other" panel, with
  its copying logic shared with the Muse panel.
- Texts in `messages/he.json` and `en.json`.
- Unit tests: the Claude link holds the exact encoded address of the current site; Muse copies the message with
  that address; blocked copying selects the text; "other" shows the address. Keyboard use and expanded state are
  announced to screen readers.
- By hand on staging: Claude from the button to a published event; the Muse message if an account is available.
