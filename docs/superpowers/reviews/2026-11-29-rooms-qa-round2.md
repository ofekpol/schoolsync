# Rooms + profile permissions: QA round 2 (staging `8d9ce67`, 2026-11-29)

**Target:** https://schoolsync-git-staging-edu-solutions.vercel.app, Demo School only.

**Accounts:** `admin@demo-school.test`, `viewer@demo-school.test` ("מורה"), `grade10@demo-school.test`.

**When:** Sunday 2026-11-29, 21:00–21:45 Asia/Jerusalem. Every period today had ended, which exercised the new "הסתיים" state.

**Widths:** 721 px (native pane, below `md`), 375 px (mobile preset), and code reading for `xl`. Most checks were confirmed by reading the DOM; screenshots were used for visuals.

## Round 1 items verified fixed

| Round 1 | Result |
|---|---|
| B1 multi-period cancel | One cancel per booking, naming the range: "ביטול ההזמנה שלי (שיעורים 1–2)". In-place confirm: "לבטל את ההזמנה שלך בחדר …, שיעורים 1–2?". The manager version works too: "לבטל את ההזמנה של Demo Viewer, שיעורים 3–4?". Focus goes to "כן, לבטל", and Escape returns focus to the trigger. |
| B2 ended periods | Today's ended cells and past dates show "הסתיים" as plain text (no link, no checkbox). The API still answers 422 `period_over`. |
| B3 impossible dates | `GET /api/v1/rooms?date=2026-02-30` and `POST …/bookings` with `2027-02-30` → 400. `/rooms?date=2026-02-31` falls back to today. |
| B4 phone cards | 48 cells at 375 px, 0 overlaps. Number and times sit inside each cell. |
| B5 release on the wrong weekday | "התאריך שנבחר אינו יום שני." Quick picks for the next 4 Mondays work (one click releases). |
| B6 focus | Move up/down keeps focus on the same button, with the status "חדר … הוזז.". The labels dialog returns focus to "עריכת התיוגים של …" after save. **Rename is still broken, see N2.** |
| B7 stale slots | After switching rooms, the grid showed the new room's data at 0, 50, 150, 400 and 1500 ms. |
| B8 loading screen | `RoomsLoading` exists. On a cold load the global "מכינים את סביבת העבודה שלך" auth screen (calendar icon) still appears first; that screen is app-wide, not part of rooms. |
| B9 week editor | Untick then re-tick Friday brings back all 5 periods. "ביטול השינויים" restored Thursday's 8 periods. "יש שינויים שלא נשמרו" appears, and Save is disabled when nothing changed. |
| `period_in_use` / `room_in_use` | Both now list the blockers. Week: "…יום חמישי, שיעור 5: חדר אמנות (ח1 אמנות). בטלו או העבירו אותם קודם." Room: "…שימוש קבוע ביום שני, שיעור 2 (QA2 קבוע); הזמנה ב־8 בדצמבר, שיעור 1; הזמנה ב־8 בדצמבר, שיעור 2. הסירו אותם קודם." |
| Archive through the UI | In-place confirm "להעביר את … לארכיון?" → "העברה לארכיון". Refused with blockers while in use; succeeded once clear ("… הועבר לארכיון."). |
| Labels end to end | Admin gave `grade10` "מורה":<br>• the staff row shows "חדרים: הזמנה";<br>• `grade10` gets the nav link, `/rooms` and `GET /api/v1/rooms` 200, and could book;<br>• `PUT /api/v1/rooms/week` still 403.<br>Admin then removed the label: `/rooms` shows "הדף לא נמצא", and the API and `?mine=1` return 403. |
| "Admin only" flip | On a throwaway category, saving with the toggle off shows: "הקטגוריה תהפוך לבחירה חופשית. ההרשאות של כל האפשרויות בה יוסרו…" plus "כן, לשמור". **What happens after confirming is N1.** |
| Other fixes confirmed | Live summary ("ספרייה · יום שני, 30 בנובמבר · שיעורים 3–4 (09:30–11:00)"), with Book disabled for non-consecutive picks. Filters apply on change. Stem search ("מעבדה" → both labs, "ספריה" → ספרייה). "פונה להיום" tag. Day arrows plus "היום" on the room page. My bookings with times and a confirmed cancel. The overlap check marks both fields `aria-invalid`. Manage implies book: "הזמנת חדרים (כלול בניהול)", ticked and disabled. Staff emails in the picker. Read-only `/profile` card "התיוגים שלי" with "מורה · הזמנת חדרים" and a lock badge. |

---

## 1. Bugs (new or remaining)

### N1 (major): Turning a category into a free one throws the admin (and every staff member who never completed a profile) into the `/profile` gate
- **Account:** admin. The same applies to anyone whose `profile_completed_at` is null, which is everyone who has never seen a free category.
- **Steps:**
  1. `/admin/staff?tab=categories` → "הוספת קטגוריה". Create "QA קטגוריה" with "שיוך על ידי מנהל/ת בלבד" ticked and one option.
  2. Edit it, untick "שיוך על ידי מנהל/ת בלבד", click "שמירה", then "כן, לשמור".
- **Expected:** the admin stays in the category editor, and staff are asked to fill the new category at a sensible moment.
- **Actual:**
  - The admin is redirected to `/profile` ("רגע לפני שמתחילים … שמירה והמשך").
  - Going back to `/admin/staff?tab=categories` redirects to `/profile` again. The admin cannot reach the admin screens (even to undo the change) until they submit the profile.
  - From that moment every other never-completed staff member is gated the same way on their next page load.
- **Where:** `components/staff/StaffShell.tsx` (`if (await needsProfile(user)) redirect("/profile")`) and `lib/profile/gate.ts` (`needsProfile` counts any self-service category).
- **Suggested fix:**
  - Exempt admins on `/admin/**` from the gate, or never redirect an admin who just made the change.
  - Say in the confirm that "כל הצוות יתבקש למלא את הקטגוריה בכניסה הבאה".
- **Note:** this existed before round 2. The new confirm makes the path easy to reach.

### N2 (minor, a11y): Rename (save or Escape) still drops keyboard focus
- **Account:** admin, `/rooms/manage` → "חדרים".
- **Steps:** click "שינוי שם של …", edit the name, then press Enter or Escape.
- **Expected:** focus returns to the pencil button.
- **Actual:** `document.activeElement` is `<body>`. Tab happens to continue from the row, but screen readers lose their place.
- **Root cause:** `RoomsList.tsx` stores the pencil element in `renameTrigger`. That element unmounts when the row switches to the form, so `closeRename()` focuses a detached node. Fix: focus by room id after re-render, e.g. query `button[aria-label="שינוי שם של {name}"]` or keep refs per room.

### N3 (major on phones): `/rooms/manage` scrolls sideways at 375 px
- **Account:** admin, mobile preset.
- **Steps:** open `/rooms/manage`.
- **Expected:** no horizontal page scroll; only the weekly grid scrolls inside its own box.
- **Actual:**
  - `document.documentElement.scrollWidth` is 511 on a 375 px viewport, and the page opens scrolled (`scrollX = -136`).
  - Text on the right edge is clipped, e.g. the week summary and section headings.
  - The slot editor is 478 px wide.
- **Root cause:** the weekly grid's `.overflow-x-auto` box (478 px) sits in `div.grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]`. Below `xl` the grid has one `auto` track, which grows to the table's min-content. Fix: add `min-w-0` to the grid children, or use `grid-cols-[minmax(0,1fr)]` at every width.
- `/rooms`, `/rooms/[id]` and the categories editor all measured `scrollWidth` 375 at the same width. Only the known period-chip scroller overflows there, and it stays inside its own box.

### N4 (minor): Period ranges render backwards in RTL
- **Account:** any.
- **Where it shows:** "ביטול ההזמנה של Demo Viewer (שיעורים 3–4)" (zoomed screenshot), the summary line, the confirm questions, and "ההזמנות הקרובות שלי".
- **Expected:** "3–4", reading the same way as the times beside it.
- **Actual:** the en dash (U+2013) is a bidi neutral between two numbers in an RTL paragraph, so the range is laid out as "4–3". The times next to it are wrapped in `<bdi dir="ltr">` and read "09:30–11:00", so the two look inconsistent.
- **Fix:** wrap the number range in `<bdi dir="ltr">` (as `Times` does), or put it in the ICU message as `{first}‏–{last}` with marks.

### N5 (minor): Revoking a label leaves the person's future bookings in place, and they can no longer see or cancel them
- **Steps:**
  1. Give `grade10` "מורה".
  2. As `grade10`, book ספרייה on 30/11, period 6.
  3. Remove the label.
- **Actual:** the booking still blocks the room ("Grade 10 Coordinator"). `grade10` gets 403 on `?mine=1` and on cancel, and the admin gets no warning.
- **Expected:** either cancel the person's future bookings when the last booking power is removed, or warn in the labels dialog: "ל־Grade 10 Coordinator יש 1 הזמנה עתידית — לבטל אותה?".

### N6 (minor): The categories "become free" confirm doesn't take focus
- After clicking "שמירה" (with the toggle off), focus stays on the name input while "כן, לשמור / ביטול" appear below.
- The form's own "ביטול" and the confirm's "ביטול" now sit side by side with the same name.
- **Fix:** focus "כן, לשמור", and label the second button "לא".

---

## 2. UX discomforts

1. **An evening visit opens on a dead day.** At 21:00 `/rooms` shows only "הסתיים" cells. → After the last period has ended, default to the next school day and show a note: "הצגנו את יום שני, 30 בנובמבר — היום כבר הסתיים".
2. **The "ביטול" button in "ההזמנות הקרובות שלי" has no specific accessible name.** With several bookings a screen reader hears "ביטול" repeatedly. → Pass `label`: "ביטול ההזמנה בספרייה, 30 בנובמבר, שיעורים 3–4".
3. **The released cell's `aria-label` hides the tag.** "הזמנת חדר … בשיעור 2" overrides the visible "פונה להיום". → Append ", פונה חד־פעמית".
4. **Filter auto-submit reloads the page and focus lands on `<body>`.** Keyboard users must Tab back to the filters after every chip. The URL also keeps an empty `q=`. → Restore focus to the changed control (e.g. `?focus=` or `autofocus` on the matching input), and drop empty params.
5. **Focus is lost after a successful cancel on `/rooms/[id]`** (the row is replaced). → Move focus to the "ההזמנה בוטלה." status, or to the first free checkbox.
6. **Stale room feedback.** "חדר … הוזז." stays under the row through later actions (it was still visible when the archive confirm opened). → Clear the row feedback on the next action, or after a few seconds.
7. **Every archive icon is red** on every row. The list looks alarming. → Keep the icon neutral and turn red on hover/focus, as before.
8. **Week summary wraps inside a time range** ("(08:00–" / "14:00)") at 721 px. → Use `whitespace-nowrap` on each day item, or one line per day.
9. **No guard against leaving the page with unsaved week changes.** The notice "יש שינויים שלא נשמרו" is good, but navigating away or collapsing the `<details>` loses the edits silently. → Add `beforeunload` while dirty; and on collapse, ask or keep the draft.
10. **Week errors don't point at the period.** "בדקו שכל שיעור מסתיים אחרי שהוא מתחיל…" is generic; the bad inputs are red but have no `aria-describedby`. → Name it: "יום ראשון, שיעור 2 מתחיל לפני שהשיעור הקודם הסתיים", and link it to the inputs.
11. **Room-rename errors aren't tied to the input.** "כבר יש חדר בשם הזה." appears inline (good), but the input has no `aria-invalid` or `aria-describedby`.
12. **Removing a fixed slot gives no confirmation message.** After "הסרת השימוש הקבוע" the editor closes and no status is announced. → "השימוש הקבוע הוסר."
13. **Room blockers are listed per period and without names.** "הזמנה ב־8 בדצמבר, שיעור 1; הזמנה ב־8 בדצמבר, שיעור 2". → Group by booking and name the booker: "הזמנה של Demo Admin ב־8 בדצמבר, שיעורים 1–2".
14. **The collapsed category row still doesn't show powers.** "QA אפשרות" has no "· הזמנת חדרים" in the list, although the label dialog and profile show it. → Reuse the same caption.
15. **The admin-only flip confirm doesn't say how many people are affected** (asked in round 1). → "3 אנשי צוות יאבדו את הזמנת החדרים".
16. **Unticking "ניהול" also unticks "הזמנה"**, even if booking had been ticked on its own before. → Remember the previous "book" value.
17. **Searching the staff list for "grade10@" shows "@grade10"** in the RTL input. → `dir="auto"` on the search input.
18. **Small text in phone cells.** The period and time line is 11 px at 375 px. → 12 px.

---

## 3. Ratings

| Screen | UI | UX | Why | What would take it to 9 |
|---|---|---|---|---|
| `/rooms` | 8 | 8 | Clear states in words, links everywhere, a good phone layout, and filters that apply at once. | **UI:** fix the reversed ranges (N4) and the chip scroller (known).<br>**UX:** open on the next school day after hours (UX 1), and keep focus after a filter change (UX 4). |
| `/rooms/[id]` | 9 | 8 | Very clear rows, a live summary, a disabled Book for invalid picks, a single named cancel with confirm, and day navigation. | **UX:** reversed ranges (N4), focus after cancel (UX 5), and a specific name for "ביטול" in my bookings (UX 2). |
| `/rooms/manage`: period times | 8 | 8 | The collapsed summary, undo, the dirty notice, the overlap check and blocker messages are strong. | **UI:** summary wrapping (UX 8) and the phone overflow (N3).<br>**UX:** `beforeunload`, and an error that names the period (UX 9–10). |
| `/rooms/manage`: rooms | 8 | 8 | In-place archive with clear blockers, success messages per row, and move keeps focus. | **UI:** neutral archive icons and stale feedback (UX 6–7).<br>**UX:** rename focus (N2), `aria-invalid` on the rename input, and blockers grouped with names (UX 13). |
| `/rooms/manage`: fixed weekly use | 7 | 8 | Quick-pick dates, a weekday-specific error, emails in the picker, no stale data, confirm on remove and undo. | **UI:** the phone overflow (N3) is the blocker.<br>**UX:** a status after removing a slot (UX 12). |
| Admin-assigned categories | 8 | 6 | "כלול בניהול" and the flip confirm are good. | **UX:** fix the admin being locked into `/profile` (N1), focus the confirm and rename its "ביטול" (N6), show the affected count (UX 15), and powers in the collapsed row (UX 14). |
| Label assignment dialog | 9 | 8 | Each option shows its power, there's Cancel plus X, focus returns, and the staff row shows "חדרים: הזמנה". | **UX:** warn about future bookings when removing the last booking power (N5). |
| `/profile` read-only labels | 9 | 9 | A clean "התיוגים שלי" card with a lock badge and powers, "חזרה" instead of save, and the nav is back. | (at 9) |

---

## 4. Hebrew copy

| Where | Current | Suggested |
|---|---|---|
| Released cell on a date that isn't today | "פונה להיום" (seen on 7/12 while today is 29/11) | "פונה חד־פעמית" or "פונה לתאריך זה" |
| ConfirmButton "no" | "לא" | fine; for the room archive, "השארה" reads better next to "העברה לארכיון" |
| Categories flip confirm | "הקטגוריה תהפוך לבחירה חופשית…" | add: "כל הצוות יתבקש לבחור בה בכניסה הבאה." |
| Week error | "בדקו שכל שיעור מסתיים אחרי שהוא מתחיל, ומתחיל אחרי שהשיעור הקודם הסתיים." | name it: "{day}, שיעור {n}: …" |
| Room blockers | "הזמנה ב־8 בדצמבר, שיעור 1; הזמנה ב־8 בדצמבר, שיעור 2" | "הזמנה של {name} ב־8 בדצמבר, שיעורים 1–2" |
| Remove-slot success | (none) | "השימוש הקבוע הוסר." |
| Rooms heading "(היום)" | rendered flush: "29 בנובמבר(היום)" in text extraction | visual spacing is OK; for screen readers use ", היום" |

The rest of the round 1 table is applied and reads well: "שיעור 1" vs "שיעורים 3–4", "לומדים ביום שישי", "מי משתמש בחדר", "פינוי חד־פעמי", "הוספת קטגוריה / שמירה", and the profile copy.

---

## 5. What I could not test

- **Keyboard typing into native date inputs.** My tools can't type into `<input type="date">`, so I set values via the DOM. The risk is untested: auto-submit-on-change may navigate after the first complete date while someone types a date segment by segment. Please check by hand in Chrome and Safari.
- **The slot editor beside the grid at `xl`** (≥ 1280 px). The pane is narrower than that, and emulated 1280 px screenshots were unreliable. I only verified the stacked layout.
- **A deactivated staff member holding "מורה"**, and the `/demo` sandbox.
- **Real screen-reader output.** Accessible names and focus were checked through the DOM only.

## 6. Data left behind

Everything I created was removed; the final API check matched the baseline:

- **Bookings:** viewer ספרייה 30/11 p3–4 (cancelled by the admin through the manager confirm), admin "חדר QA" 8/12 p1–2, and `grade10` ספרייה 30/11 p6. All were cancelled. No bookings remain on 30/11, 7/12 or 8/12, and the admin's `?mine=1` is empty.
- **Room:** "חדר QA סבב 2" (renamed "…2ב", moved and moved back), with its Monday p2 slot and the 7/12 release. The release was undone, the slot removed, and the room archived through the UI.
- **Week:** unchanged. One save was refused (409), and the overlap test was undone.
- **Category:** "QA קטגוריה" was created, flipped to free, then archived. Only the seeded "תפקיד" (מורה, אחראי/ת חדרים) is active.
- **Labels:** `grade10` got "מורה" and it was removed again; they are back to no access.
- **Side effects I couldn't undo:**
  - Because of N1 I had to submit the admin's `/profile` with nothing selected, so `admin@demo-school.test` now has `profile_completed_at` set.
  - For about 2 minutes "QA קטגוריה" was a free category. Any staff member who loaded a page then would have been sent to `/profile`.
  - Archived rooms and categories, and cancelled bookings, remain as history (by design).
- **Pre-existing, not mine:** the release of מעבדת מדעים Sunday p1 on 2026-11-29 is still in place (now in the past).
