# Rooms + profile permissions: QA round 3 (staging `c02830c`)

**Target:** https://schoolsync-git-staging-edu-solutions.vercel.app, Demo School only.

**Accounts:** `admin@demo-school.test`, `grade10@demo-school.test`. The viewer was not used this round.

**When:** started Sunday 2026-11-29 ~21:30, resumed Monday 2026-11-30 ~01:00 Asia/Jerusalem, after a rate-limit cut-off.

> **Blocked: the UI could not be re-tested this round.** After the resume, the built-in browser pane was hidden. Pages loaded and rendered on the server, but React never hydrated. After more than 15 s on `/rooms/manage`:
> - no element had React props (`__react*` keys);
> - `aria-busy` stayed `"true"`;
> - `innerWidth` read 0 without emulation;
> - clicks did nothing.
>
> Every client-side behaviour (focus, confirms, dialogs, auto-submit, the editors) therefore needs a visible pane. I verified what I could through the API, the server-rendered pages and code review, and I mark which is which below. **To finish the round:** bring the browser pane back (Ctrl+Shift+B in the Claude desktop app), then re-run section 5's list.

## Round 2 items

| Item | Status | How verified |
|---|---|---|
| N1 admin locked into `/profile` | **Fixed in code.** `needsProfile` returns false for `role === "admin"`. The confirm now gives the count and says staff who haven't filled their profile "יתבקשו לבחור בה בכניסה הבאה". | Code (`lib/profile/gate.ts`) and copy. Not clicked. |
| N2 rename focus | Fixed in code: `closeRename` finds `[data-rename="{roomId}"]` after re-render. | Code only |
| N3 `/rooms/manage` sideways scroll at 375 px | **Fixed:** `scrollWidth` 375 = viewport, `scrollX` 0 (round 2: 511 / −136). The grid now uses `grid-cols-[minmax(0,1fr)]`. | Measured (server-rendered layout at 375 px); the opened slot editor not measured |
| N4 reversed period ranges | **Fixed:** ranges are wrapped in isolates (U+2066…U+2069). The server-rendered "my bookings" reads "שיעורים ⁦5–6⁩ (11:00–12:30)". | Server HTML |
| N5 revoking leaves bookings | **Fixed at the API:**<br>• `grade10` holding "מורה" booked ספרייה 1/12 p5–6.<br>• Admin `PUT …/labels {optionIds: []}` → 409 `{"error":"future_bookings","count":1}`; the booking and label stay.<br>• The same request with `cancelFutureBookings: true` → 204; the booking is cancelled.<br>• `grade10` then gets 403 on `/api/v1/rooms` and `?mine=1`.<br>The dialog wording and focus are untested. | API |
| N6 categories confirm focus / "לא" | In code: `autoFocus` on "כן, לשמור", and the second button is "לא". | Code only |
| `room_in_use` details | **Grouped and named:** `{"date":"2026-12-02","first":3,"last":4,"name":"Demo Admin"}`. | API |
| `period_in_use` details | `{"blockers":[{"day":4,"period":5,"room":"חדר אמנות","label":"ח1 אמנות"}]}`; the week stays unchanged. | API |
| UX 2 named cancel in my bookings | **Fixed:** `aria-label="ביטול ההזמנה בספרייה, יום שלישי, 1 בדצמבר, שיעורים ⁦5–6⁩"`. | Server HTML |
| UX 1 next school day | In code (`firstOpenSchoolDate`, `movedAhead` note). It wasn't exercised: at 01:00 today's periods hadn't ended yet. | Code |
| UX 3–18 (focus restore, empty params, date settle, status focus, feedback clear, neutral icons, nowrap summary, `beforeunload`, named week error plus `aria-describedby`, rename `aria-invalid`, slot-removed message, option rights in the row, affected count, `dir="auto"`, 12 px) | Present in the code diff. | Code only |

## 1. Bugs

### R1 (minor, copy): the future-bookings warning uses plural forms for a single booking, and is masculine-only
- **Text with count 1:** "לאיש הצוות יש הזמנת חדר עתידית אחת. בלי התיוג הזה לא יוכל לראות או לבטל **אותן**, ולכן **הן** יבוטלו." The button reads "להסיר את התיוג ולבטל את **ההזמנות**".
- **Fix:** move the whole sentence and the button text into the plural:
  - one: "…לא יהיה אפשר לראות או לבטל אותה, ולכן היא תבוטל." / "להסיר את התיוג ולבטל את ההזמנה"
  - other: the current text.
- Avoid "לא יוכל" (masculine), e.g. "בלי התיוג לא תהיה לו/לה גישה אליהן" or a name-based phrasing.

### R2 (minor, risk to verify): the empty-field trick may leave the search box disabled after browser Back
- `AutoSubmitForm.onSubmit` sets `disabled = true` on empty inputs so they stay out of the URL.
- If `/rooms` is restored from the back/forward cache, the restored page keeps those inputs disabled: an empty "חיפוש חדר" box can't be typed into until reload.
- Not reproduced (needs a visible pane).
- **Fix:** strip the empty params from `FormData` in `onSubmit` and navigate yourself, or re-enable the inputs on `pageshow`.

### R3 (minor, copy accuracy): "בכניסה הבאה" understates when the profile step happens
- The gate (`StaffShell` → `needsProfile`) runs on every staff page load, so non-admin staff who never saved a profile are sent to `/profile` on their next page view, not at their next sign-in.
- **Fix:** either change the text to "…יתבקשו לבחור בה כשייכנסו לדף הבא", or gate only once per session.

No other new bugs were found. Everything above is from the API, the server-rendered pages and code; client behaviour is unverified.

## 2. UX discomforts (from code and copy; not seen this round)

1. The `movedAhead` note "היום כבר אין שיעורים, אז מוצג יום הלימודים הבא." is colloquial ("אז"). The same note shows on a day off, where "כבר" is odd. → Today ended: "השיעורים של היום הסתיימו, לכן מוצג יום הלימודים הבא." Day off: "היום אין לימודים; מוצג יום הלימודים הבא."
2. The future-bookings warning doesn't name the bookings. → One line each: "ספרייה, 1 בדצמבר, שיעורים 5–6".
3. The labels-dialog warning count is of booking groups, not periods. This is correct, but say "הזמנה אחת (2 שיעורים)" so the admin isn't surprised.

## 3. Ratings

**Ratings are provisional.** I could not see or operate the client UI this round (pane hidden, no hydration). The table below is round 2's scores adjusted only for fixes I verified (API or server HTML) or that are unambiguous in code. Re-rate after the steps in section 5.

| Screen | UI | UX | Basis | To reach 9 (or confirm 9) |
|---|---|---|---|---|
| `/rooms` | 9* | 8* | N4 and named cancels verified in server HTML; filter focus and next-day are in code only. | **UX:** see the filter focus restore and the next-day note work, and rule out R2. |
| `/rooms/[id]` | 9* | 9* | N4 isolates; status takes focus after cancel (code). | Confirm by hand: focus lands on "ההזמנה בוטלה.". |
| Manage: period times | 9* | 8* | Named error, `aria-describedby`, `beforeunload`, nowrap summary (code). | See the unsaved-changes prompt fire, and the named error read out. |
| Manage: rooms | 9* | 9* | Grouped, named blockers verified (API); rename focus and neutral icons in code. | Confirm the rename focus by hand (N2 regressed once before). |
| Manage: fixed weekly use | 9 | 8* | N3 fixed (measured); "השימוש הקבוע הוסר." in code. | Measure the opened editor at 375 px, and see the removal message. |
| Admin-assigned categories | 8* | 8* | N1 gate fix and the count in code; the confirm copy reviewed. | Run the throwaway-category flip by hand (admin stays put, focus on "כן, לשמור"), and fix R3. |
| Label assignment dialog | 9* | 8 | N5 verified at the API. | Fix the R1 copy; see the warning's focus and "לא, להשאיר" by hand. |
| `/profile` read-only labels | 9 | 9 | Unchanged since round 2. | — |

\* Provisional: not seen in the browser this round.

## 4. Hebrew copy

| Where | Current | Suggested |
|---|---|---|
| Labels dialog, 1 booking | "…הזמנת חדר עתידית אחת. בלי התיוג הזה לא יוכל לראות או לבטל אותן, ולכן הן יבוטלו." | "…הזמנת חדר עתידית אחת. בלי התיוג לא תהיה אליה גישה, ולכן היא תבוטל." |
| Labels dialog button, 1 booking | "להסיר את התיוג ולבטל את ההזמנות" | "להסיר את התיוג ולבטל את ההזמנה" (ICU plural) |
| `/rooms` moved-ahead note | "היום כבר אין שיעורים, אז מוצג יום הלימודים הבא." | "השיעורים של היום הסתיימו, לכן מוצג יום הלימודים הבא." |
| Categories flip-off confirm | "…יתבקשו לבחור בה בכניסה הבאה." | "…יתבקשו לבחור בה בפעם הבאה שייכנסו למערכת" (or match the actual gate, R3) |
| Freed tag | "פונה חד־פעמית" | good |
| Categories flip, second button | "לא" | good |

## 5. What I could not test, and how to finish

All client-side behaviour, because the browser pane was hidden and the app did not hydrate. With the pane visible, check:

1. **`/rooms`:**
   - after today's last period, opening with no date lands on the next day with the note;
   - toggling a chip returns focus to that chip, and the URL has no `q=`;
   - type a date and see it apply once, not per segment;
   - Back from a filtered view leaves the search box usable (R2).
2. **`/rooms/[id]`:** book and cancel, and check focus lands on the status message.
3. **Manage, week:**
   - edit a time, then try to leave: the browser warning appears;
   - an overlap error names the day and period.
4. **Manage, rooms:**
   - rename with Enter and with Escape: focus returns to that room's pencil;
   - the archive icon is neutral until hover or focus;
   - the feedback clears on the next action.
5. **Manage, fixed use:**
   - remove a slot: "השימוש הקבוע הוסר." shows and the editor stays open;
   - the opened editor fits at 375 px.
6. **Categories (throwaway category only):**
   - flip off: the admin stays on `/admin/staff`, the confirm has focus and shows the count, and the second button reads "לא";
   - the option rights show in the collapsed row.
7. **Labels dialog:**
   - with a `grade10` booking, removing "מורה" shows the warning with focus on the confirm;
   - "לא, להשאיר" keeps the label and the booking;
   - confirming cancels the booking.
8. **Phones:** cell text is 12 px, and the chip row has no scrollbar.

Also untested: a deactivated staff member holding a label, the `/demo` sandbox, and a real screen reader.

## 6. Data left behind

Everything I created was removed or reverted. The final API check matched the baseline:

- **Labels:** `grade10` got "מורה" (through the staff dialog, before the cut-off) and it was removed through the labels API, with `cancelFutureBookings: true`. `grade10` has no labels and gets 403 on rooms.
- **Bookings:** `grade10` ספרייה 1/12 p5–6 (cancelled by the label removal) and admin "חדר QA סבב 3" 2/12 p3–4 (cancelled). No bookings remain on 30/11, 1/12 or 2/12.
- **Room:** "חדר QA סבב 3" was created and archived through the API.
- **Week:** unchanged; one refused PUT (409).
- **Slots:** unchanged. The 29/11 science-lab release is no longer listed (it's in the past).
- **Categories:** unchanged (only "תפקיד": מורה [rooms.book], אחראי/ת חדרים [rooms.manage]). I did not create a throwaway category this round.
- **Session:** I switched accounts through the app's own `/api/v1/auth/logout` and `/api/v1/auth/signin` with the seed test credentials. The browser is left signed in as `admin@demo-school.test`, with a second tab (`tab-1`) open on `/rooms/manage`.
- **Admin profile flag:** `admin@demo-school.test` still has `profile_completed_at` set from round 2, as instructed.
