# Coach side: plan for an intuitive workspace

Date: 24.12.2026. Status: **proposal, nothing here is built.** Evidence and measurements: [coach-side-intuitive.md](../research/coach-side-intuitive.md) (section numbers below refer to it).

## Four rules for every coach screen

1. **Start from the work, not from the tools.** What needs her comes before numbers, filters and forms.
2. **Finish where you started.** An item can be closed on the screen that showed it.
3. **A form opens when asked**, already filled with what the system knows, and with one main button.
4. **A private mark can be undone. What a trainee is told, or money and terms, is confirmed first**, with name, date and result in the question.

Brand, palette, fonts and components stay. No new package. No new coach destination: only `settings/[section]` is added, so that one page of ten subjects becomes short pages.

## Order of work

Sizes: S up to half a day of focused work, M about one to two, L three or more, for a developer. They are estimates.

| # | Change | Size | Depends on | Collides with work in progress on 24.12.2026 |
|---|---|---|---|---|
| 1 | Home as one work list | M | – | training and trainee labs both edit `page.tsx` and `src/lib/coach.ts` |
| 2 | Undo and "tomorrow" | M | 1 | migration numbers only |
| 3 | Pain handled in one place | M | – | clients lab: `clients/[id]/page.tsx`, `actions.ts`, chat |
| 4 | Client page: what matters now, forms on request | M | clients lab merged | **strong**: clients, training and progress labs edit the same page |
| 5 | Program editor for the phone | L | training lab merged | **strong**: training lab edits `builder.tsx` |
| 6 | Finished workout: from home to sets and a reply | M | training lab's performed-workout screen | **strong** |
| 7 | Calendar: week first, schedule in a sheet | M | training lab merged | **strong**: groups, move and cancel |
| 8 | Navigation: programs visible, labelled menu | S | owner's yes | progress and trainee labs edit `shell.css` |
| 9 | Messages: conversation first | S | clients lab merged | **strong**: `chat/thread.tsx`, `messages/page.tsx` |
| 10 | Payment that starts filled | S–M | owner's decision on reference | light: `reports/finance-panel.tsx` |
| 11 | Settings as an index | M | clients lab merged | **strong**: `settings/page.tsx` |
| 12 | First use, empty screens, skeletons | S–M | 1 | light |

Recommended batches: **A** 1, 2, 3, 8 · **B** 4, 6, 9 · **C** 5, 7 · **D** 10, 11, 12. "Lab" means one of the four separate branches now in work: training (programs, calendar, groups, performed workouts), clients (invitations, ending, renewal, messages, follow-up, settings forms), progress and trainee. Merge them first, then start A.
Batches B to D must begin by checking what the merged labs already solved.

Paths below are inside `src/app/(coach)/coach/` unless they start with `src/` or `supabase/`.

---

## 1. "היום": one work list

**Change.** Order: short greeting, one line of numbers, the list, today's sessions, the week.

- The four tiles become one line of links, "3 מפגשים היום · 2/8 אימונים השבוע". It drops the urgent tile, because the list says it. The full week table stays below.
- "שיבוץ אימון" and "הזמנת מתאמנת" stay above the list, as two equal quiet buttons in one row, so the 3-tap invitation does not get longer.
- The list also receives **unread messages**, **finished workouts**, **new leads**, **a trainee with no program**, and an **invitation that expired**. Only facts the database already holds; no new personal data.
- One row per person and kind. Fixed order: pain, then people waiting for an answer (message, low score), then things with a date (ending membership, overdue questionnaire), then news (finished workout, lead). At most **five** rows are open, then "עוד 4". Pain is never folded away.
- Each row: who, what, when, one main action and a quiet "טופל". Pain keeps the black card and lime mark, as today.
- A draft left in the program editor appears as the last row: "טיוטה פתוחה: כוח · גוף מלא". It is stored on that device only.
- Today's sessions show the next one first. A tap opens that workout; a group opens its participants, not an empty calendar.

**Why.** 3.1. Today 0 of 4 items are fully visible, and messages are missing.
**Files.** `page.tsx`, `today.css`, `week-matrix.tsx` (position), `src/lib/coach.ts` (`attentionQueue`), tests of the queue.
**Accept when** (390×844, seed data, no review bar): first two rows fully visible with no scroll (0–1 → 2 or more); list starts at 260 px or less (549, with the bar, → 260); an unread message, a finished workout and a lead each appear once; the unread row leaves when the thread is read; with 20 items the page shows five and pain stays first.

## 2. Undo and "tomorrow"

**Change.** "טופל" removes the row at once and shows "סומן כטופל · ביטול" at the bottom. The same undo stays under a closed line "טופלו היום (3)", so nobody must catch a disappearing message. Next to it, "מחר" returns the row the next morning. **Pain has no "מחר"** and is closed only with its own button.

**How.** One small `<UndoBar>` in `src/components/ui/`, `role="status"`, placed above the bottom bar and not covering focus. `useOptimistic`, with the failure text from `src/lib/attempt.ts`. In the database: `snoozed_until` on notifications, and two owner-checked functions, un-read and snooze, with audit in line with the present ones.
Do not use optimistic display for payment, renewal, cancellation or publishing.

**Why.** 3.5, 3.9. **Files.** `handled-button.tsx`, `actions.ts`, new `src/components/ui/undo-bar.tsx`, a new migration with database tests.
**Accept when:** row leaves within 100 ms of the tap on a slowed connection; undo works by keyboard and is still there after reload; a refused action puts the row back with a reason; a trainee cannot call the new functions; pain cannot be snoozed, also not by a direct call.

## 3. Pain handled in one place

**Change.** The pain row opens a sheet with the full report, its workout and exercise, and a reply box. Buttons: main **"שליחה וסימון כטופל"**, second "שליחה בלבד", quiet "סימון כטופל בלי הודעה". The same block replaces the banner on the client page. The reply goes to the normal conversation. No ready medical advice and no prefilled text.
Send first, then close. If sending fails, the report stays open and the text stays in the box.

**Why.** 3.1; today the reply and the closing are on different pages. **Files.** new `pain-reply.tsx`, `page.tsx`, `clients/[id]/page.tsx`, `src/components/chat/actions.ts` (reuse the send action).
**Accept when:** taps 6 → 3 (open, focus the box, send); screens 4 → 1; the message is in the conversation; the report closes only after the message is saved; a repeated tap sends once.

## 4. Client page

**Change.** Four tabs stay. The header keeps the name, one status line, and the two buttons "הודעה" and "שיבוץ"; a labelled "עוד פעולות" menu holds: assign program, record payment, renew, freeze, restriction, end.

- **סקירה** answers "what about her now?", in this order: open pain · next workout, or "אין תוכנית, לשייך" · last finished workout with a link to its sets · last questionnaire · membership in one line ("עד 14.5, נותרו 10 אימונים, שולם") · suggestion in one line · health declaration in one line with its state and the full text behind it. Contact details are *read* with call and mail links; "עריכה" opens the form.
- **מסגרת**: first a summary, then history. Renew, change, freeze, restriction and payment are buttons that open one form each. Fields open on arrival: 13 → 0. No raw internal ids: "ליווי Premium, 14.11–14.5".
- Renewal and plan change show one sentence first: "ליווי Premium יוארך עד 14.6 במחיר ₪450".
- A client with no membership shows "עוד אין מסגרת", not "הכול בסדר".
- Program: "שיוך תוכנית" opens a searchable list of existing programs and says what it replaces.

**Why.** 3.3, 3.4, 3.5. The contact form stands before the next workout today. **Files.** `clients/[id]/page.tsx`, `business-controls.tsx`, `clients/page.tsx`, and the assignment part from the training lab. Reuse the confirm dialog from the clients lab.
**Accept when:** with no open pain, next workout 1639 px → first screen (780 or less); overview 2.9 → 2 screens or fewer; membership 3.3 → 1.5 or fewer; assign an existing program: impossible → 4 taps or fewer from the client page; renew 2 → 3 taps with a summary (one tap added on purpose); nothing that exists today is lost, checked with a list of all current actions.

## 5. Program editor on the phone

**Change.** The largest gain for the hardest job.

- **A fixed bar at the bottom**: "הוספת תרגיל" and "פרסום". It replaces the bottom navigation on this page only, with a visible way back.
- "הוספת תרגיל" opens the library **as a sheet**: search, then recent, then all. Several can be chosen before closing: "הוספת 3 תרגילים".
- **An exercise is one line**, "סקוואט עם מוט · 4 סטים · 8 חזרות · 120 שנ׳ · RPE 8". A tap opens its sets. One row of values applies to all sets; "סטים שונים" opens each. New exercises start with her saved training defaults.
- RPE and the note stand open on the exercise, beside sets, repetitions and rest (RPE since 2026-12-30, at the coach's request, [C1](../runbooks/open-cloud-gaps.md#asked-for-by-the-coach)). RIR sits under the three dots, and shows in the line once filled.
- Publishing opens one step: name, assign to whom (may be nobody), and what will be replaced. The search for a client leaves the top of the page.
- On a computer the library stays beside the program. Only the short line is new there.
- If the set line has been filled in unevenly, it says so ("4 סטים, 8–12"); it never hides a difference.

**Why.** 3.3, 3.4, 3.8; the search moves about 980 px down with each exercise. **Files.** `programs/[id]/builder.tsx`, `picker.tsx`, `local-draft.ts`, its CSS. Keep the saved data shape and the browser draft.
**Accept when:** seed program 7.4 → 2.5 screens or fewer; visible fields 76 → 4 or fewer; build and assign with 3 exercises: scroll 5184 → 600 px or less, taps not above 10; the add button never moves; a draft made before the change still opens; published content is identical to before for the same input; order can still be changed without dragging; focused fields are not covered by the bar or keyboard at 320 px.

## 6. Finished workout

**Change.** The row "נועה סיימה אימון A · לפני שעה" opens the workout: per exercise, **planned beside performed**, last time in small text, her note, and one reply line. Differences are marked by text and weight, not by red. Partial workouts say what was left out. Replying marks the row as handled.

**Why.** Seeing results is the reason for the coach side, and today it ends in a status word. TrueCoach and FITR describe the same step (excerpts). **Files.** `page.tsx`, `src/lib/coach.ts`, the training lab's screen, chat send action.
**Accept when:** taps from home to the sets: impossible → 1; to a sent reply → 3; scroll 2152 → 300 px or less to the first exercise.

## 7. Calendar

**Change.** On the phone the calendar opens at **today**, as a list of days with a strip of seven dates above. The scheduling form moves into a sheet: from "+" on a day (date known), from a client page (client known), or from the top button. It suggests the client's next unplanned workout and her usual hour, both visible and editable. "כל שבוע" stays, closed.
Cancel is separate from move and asks with name and time, and says that the trainee will be told. For a repeating one: "רק הפעם" or "מכאן והלאה".

**Why.** 3.3, 3.4, 3.5. Cal.com treats cancelling later repeats as an explicit choice (extract). **Files.** `calendar/page.tsx`, `item-actions.tsx`, the schedule form and CSS; server parts from the training lab.
**Accept when:** today 1550 → 300 px or less; schedule for a known client 6 → 4 taps or fewer and 5 → 2 decisions; move 1101 → 300 px scroll or less; no cancellation without a named question; back closes the sheet and keeps the week.

## 8. Navigation

**Change.** Bottom bar: **היום · לקוחות · תוכניות · לוח שנה · הודעות**. "עוד" leaves the bar. The two unlabelled icons at the top become one labelled button, "תפריט", with דוחות, אתר, הגדרות, חשבון and יציאה, each with a few words. A real gear replaces the sun-like icon. The order is the same on the computer.

**Why.** 3.2. **Files.** `src/components/shell/nav.tsx`, `coach-shell.tsx`, `shell.css`, `more/page.tsx` (kept, so old links work), `src/components/ui/icons.tsx`.
**Accept when:** programs from any screen 2 → 1 tap; no icon-only destination; five labels fit on one line at 320 px and with text at 200% nothing is lost; every old address still opens.

## 9. Messages

**Change.** The list first: waiting people on top, one line of the last message, search behind an icon with a label when there are fewer than ten people. In a conversation the suggestion is one line, "הצעה לפי דיווח כאב · לצפייה", and the last message and the text box are in view at opening. A small link opens the client's next workout without leaving the conversation.

**Why.** 3.7 and Everfit's inbox with client details beside the talk (excerpt). **Files.** `messages/page.tsx`, `messages/[id]/page.tsx`, `src/components/coach/suggestion-card.tsx`, `src/components/chat/thread.tsx`.
**Accept when:** the conversation starts at 260 px or less (793 today); the text box is visible at opening; answer from home 4 → 3 taps (row, box, send), 3 → 2 screens; the basis for the suggestion is still one tap away.

## 10. Payment

**Change.** "רישום תשלום" on a membership opens a sheet that knows the client and membership. The amount starts from the membership price if one is stored, otherwise empty. The method is six or seven buttons, and the date is today. If a fresh code is needed (15 minutes), it is asked **before** the fields. Reference becomes "(לא חובה)", if the owner agrees. The main button says the action: "רישום ₪450 במזומן".

**Why.** 3.4. The database already allows an empty reference; the form does not. **Files.** `reports/finance-panel.tsx`, `reports/actions.ts` (the check on `missing_reference`), `use-ledger-operation.ts`, `clients/[id]/page.tsx`. The security rule itself does not change.
**Accept when:** typed fields 2 → 0 when price and default date are right; with an expired code no field is asked before the code; an old draft and repeated sending still create one record; the amount can always be changed, and the record keeps what she confirmed.

## 11. Settings

**Change.** One short index of six rows with the present value of each, for example "שעות שקט · 21:00–08:00". Pages: אימונים ומעקב · הזמנות וביטולים · מחירון · פרטי העסק והאתר · התראות ושעות שקט · פרטיות ומשפטי. Leads move to לקוחות ("פניות חדשות") and to the home list. Save and its answer stay beside the thing that was changed.

**Why.** 3.3; ten subjects on 7 screens. **Files.** `settings/page.tsx` split to `settings/[section]/page.tsx`, `clients/page.tsx`. Old `#anchors` lead to the new pages.
**Accept when:** index is one screen; any setting in 2 taps from the menu and at most 2 screens long; leads 2347 px deep → 1 tap from home; all present settings still found by the coverage list.

**דוחות** (8.1 screens) gets only one thing now: a short row of links to its sections, with the payment form opened on request. A deeper redesign should wait for real use.

## 12. First use, empty screens, waiting

- **First use.** On היום while there is no active client: פרטי העסק · תוכנית ראשונה · הזמנת מתאמנת · שיבוץ ראשון. Real state, any order, whole row is the link, and it goes away by itself. No percent and no tour.
- **Empty screens.** One sentence and one action. "אין מה לטפל בו כרגע. המפגש הבא: ליאת, 19:00."
- **Waiting.** `loading.tsx` for home, clients, client page, calendar, messages and reports, shaped like the page so that nothing jumps.

**Why.** 3.6, 3.9. **Files.** `page.tsx`, new `loading.tsx` files, existing empty components.
**Accept when:** a new account can reach "invited" in 4 taps or fewer from home (3 today, must not grow by more than one); each empty screen has exactly one main action; skeleton shows within 100 ms and layout shift stays 0.1 or less.

---

## Checks for every change

1. Repeat the ten jobs of the research on 390 and 1440 px, and add before → after to the table. Extend `tests/e2e/ux-measure.spec.ts`; do not weaken existing tests.
2. axe, keyboard, 320 to 1920 px, 200% text, reduced motion, right to left with mixed numbers.
3. Screenshots before and after, looked at by a person.
4. **Try it with Or**, on her phone, before batch C. Five tasks, no help: "מי צריכה אותך עכשיו?", "נועה דיווחה על כאב, תטפלי בזה", "מה דנה עשתה באימון האחרון?", "תשבצי לליאת אימון ליום ראשון", "תבני תוכנית קצרה ותשייכי אותה". Note success, wrong turns and her words. If she misses one twice, the design changes, not she.

## Decisions for the owner

| Decision | Recommendation |
|---|---|
| Bottom bar: programs in, "עוד" moves up to a menu | Yes |
| May a payment be recorded without a reference? | Yes, optional. The accountant should confirm if the reference is needed for some methods |
| Which finished workouts enter the list? | All at first, folded to one line when there are more than three. Review after two weeks of use |
| "מחר": when does it return? | Next morning at the end of quiet hours; never for pain |
| Is a read but unanswered message still work? | Start with unread only. Ask Or before adding "ממתין לתשובה" |

Not changed here: how often a fresh code is required, medical text, retention, prices and cancellation terms. Those need their own approval.

## Kept on purpose

Invitation in 3 taps, the low-score path in 1 tap, the client tabs, the browser draft in the editor, the week table, the black and lime card for pain, and the explanation behind each suggestion.

## Built differently from the plan (24.12.2026)

- **12, waiting:** no `loading.tsx` pages. With them an unknown or someone else's client would answer 200 instead of 404, which `tests/e2e` checks. The menu shows at once that a page is on its way.
- **11, leads:** their own settings page, one press from the home list and from the menu.
