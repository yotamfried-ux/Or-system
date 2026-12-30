# Full check in the browser, as a coach and as a trainee

A person's check of everything the application does, made in a browser by two connected people: a coach and a trainee. The automatic tests already cover the rules. This check asks what they cannot: does it work on the deployed site, does each side see what the other did, how fast, and is it comfortable to use.

The tester only looks and reports. **Nothing is fixed during the check.**

## Where, and with whom

| | |
|---|---|
| Site | The [demo site](demo-site.md): `https://or-review-staging-dtghxha5oq-uc.a.run.app`. It runs the same version as the live site, with its own database. Every page carries a strip that says it is a demo. No strip means the wrong site: stop. |
| Coach | The test coach, `delivered+tester-coach@resend.dev`, who has the owner's permissions. The owner gives the password privately. Other people of the demo are visible to this coach too. |
| Trainee 1 | The test trainee, `delivered+tester-trainee@resend.dev`, shown as "מתאמן בדיקות": already joined and connected to the test coach, with an active package. The owner gives the password privately. How the two are made: [`testers`](demo-site.md). |
| Trainee 2 | **A new one, created by this check:** the coach sends an invitation, and the trainee joins through the link. The address must be new to the demo and in a mailbox the owner lets the tester read. An alias such as `name+qa1@…` works when the mailbox supports it. Needed for part B, group workouts, the waiting list and privacy between trainees. Without an address, mark those rows "Not reached" and go on. |
| Live site | Only what a visitor sees at `https://app.orzandbank.com` (part A), without sending a contact form if there is one. Never sign in, invite or change anything there: real people use it. |

Use a separate browser profile (or one ordinary and one private window) for each person, side by side.

### Rules

1. Never write a password, an e-mail address, a link from a mail or a code in the report, a file name, a commit or a pull request. The repository is public. Write "coach", "trainee 1", "trainee 2".
2. Never run a workflow, a script, SQL or a deployment, and never change code or cloud settings.
3. Send mail only to the addresses the owner gave. Do not invite an address that belongs to somebody else.
4. Work on trainee 1 and on the people this check created. Everybody else may be looked at and filtered, but not ended, deleted or changed.
5. Before changing a setting of the coach, write down its value. Put it back at the end of the part.
6. Do not turn on two-step sign-in for the test coach and do not change the password or address of the coach or of trainee 1: the accounts are used again. Look at those screens without saving. Try them with trainee 2.
7. Do not try to break in, and do not load the site with many requests.
8. A result is **Pass** only after it was done on the screen and seen. What was read in the code, or assumed, is not a pass.

### Not available on the demo site

Mark these **Not checkable here**, not as faults: uploading photos, certificates and videos; public registration; the contact form of the landing page, which is not shown there; everything a clock sends (reminders before a workout, automatic questionnaires, renewals). The application has no online payment on purpose: the coach records payments by hand.

## How to check

**Every step is checked four times over:**

1. **Works.** The press does what its label says, and the screen says that it was done.
2. **Arrives.** The other person sees it, with the same numbers, words, date and hour.
3. **Time.** Seconds from the confirming press until the other side shows it. Measure without touching the other window first. When nothing appears within 60 seconds, reload the other window and note that a reload was needed.
4. **Comfort.** Found without searching, few presses, readable, nothing cut, covered, jumping or in a confusing wording.

**What to expect about time.** An open page asks every 2 seconds whether the other side saved something, and then shows it by itself, without a reload. This holds for everything the two sides share: messages, measurements, questionnaires, pain reports, notes, workouts, bookings, programs, details, membership and freezes. After two minutes without a touch or a key it asks every 5 seconds, after fifteen minutes every 30 seconds, and the first touch asks at once. A hidden window does not ask until it is shown again, so keep both windows visible. Three exceptions: while a field is being filled in, a line "יש כאן מידע חדש" with the button "להציג" appears instead; an open dialog is left alone until it closes; and a running workout, a questionnaire that is being filled in and a program that is being built take the news when that screen is left. Therefore:

| What | Fault when |
|---|---|
| Anything the other side saved, on a page that is open and in use | later than 5 seconds |
| The same, on a page that nobody touched for more than two minutes | later than 10 seconds, or 40 seconds after fifteen minutes |
| The same, after opening or reloading the page | missing on the first load |
| A page opens, or a press is answered | regularly slower than 3 seconds. The first page after a quiet period may take longer, because the demo sleeps. Note it separately |

Also note where a person would expect a page to update by itself and it does not. That is a comfort finding, even if the information is there after a reload.

**After each change** reload the page once: the value must stay. **On every screen** look at the browser's console and network for errors, and write down the address and the time.

**Screen sizes.** Do parts B to K once on a computer (1440×900) and once in a phone's shape with touch (390×844). Then open every screen of the lists below at 320×568, 768×1024 and 1920×1080 and look for a sideways scroll, cut text, covered buttons and wasted space. If other browsers are available, repeat parts B, C, E and G in Safari and Firefox. Browser emulation is not a real phone: say in the report which was used. A real iPhone and a real Android phone are better whenever one is at hand.

## Screens that must all be opened

- **Visitor:** `/`, `/online`, `/login`, `/reset`, `/accessibility`, `/privacy`, `/terms`, a wrong address
- **Trainee:** `/onboarding`, `/app`, `/app/program`, `/app/calendar`, `/app/workout/…`, `/app/groups`, `/app/progress`, `/app/checkin/…`, `/app/messages`, `/app/account`, `/app/account/health`, `/app/account/privacy`
- **Coach:** `/coach`, `/coach/clients`, a trainee's page with its three tabs (התקדמות, תוכנית, פרטים), `/coach/programs`, building a program for a trainee, `/coach/programs/exercises`, `/coach/calendar` in both ways (פרונטלי, אונליין) and by day, week and month, `/coach/progress`, `/coach/messages`, a conversation, `/coach/reports`, `/coach/more`, `/coach/account`, `/coach/settings` and each of its pages (שעות עבודה, הזזה וביטול, חופשות וימים סגורים, תזכורות למתאמנים, מעקב ומדידות, ברירות מחדל לאימון, מחירון), `/coach/settings/leads`, `/coach/settings/privacy`

## The check

Go in this order: later parts need what earlier parts made. Give every row a result: **Pass**, **Fail**, **Not checkable here** (why) or **Not reached** (why).

### A. Visitor

| # | Do | Expect |
|---|---|---|
| A1 | Open the landing page on the demo and on the live site, scroll to the end and back | Same text and pictures on both. Smooth, nothing jumps, the full picture of the coach is not cut badly |
| A2 | On a phone's width open the menu, and close it by its button, a tap outside, Escape, scrolling and choosing a place | Opens at once, closes each time, leads to the right section |
| A3 | Turn the program cards, compare the online plans, open every question, finish the questionnaire twice with different answers | Every press answers. The recommendation follows from the answers |
| A4 | Press every WhatsApp, Instagram and e-mail link, without sending anything | The right address and a sensible ready text |
| A5 | Coach: open "פניות מהאתר" (`/coach/settings/leads`) and look at what is there | Opens also with no enquiries, and says so |

### B. Invitation and joining (trainee 2)

| # | Do | Expect |
|---|---|---|
| B1 | Coach: "הזמנת מתאמנת" with an empty, a wrong and then the right address | Clear messages, then a sent invitation. It is counted on the home page, on the menu and in the list |
| B2 | Measure until the mail arrives. Read it on a computer and a phone | Arrives within two minutes, in the inbox, in good Hebrew, the button works |
| B3 | Coach: send the invitation again, then cancel it and invite the same address once more | Each older link no longer works and says so |
| B4 | Trainee: open the link, choose a password (too short, not matching, then right) | Clear messages, then the joining form |
| B5 | Fill in the details, leaving something out each time. Reload in the middle | Leads to each missing field. Nothing typed is lost without a warning |
| B6 | Health declaration: answer one "yes" and look, before anything is signed. Then answer "no" to everything | "Yes" explains the certificate that is needed. Nothing medical is promised |
| B7 | Read and accept the terms, finish the welcome and the tour | Lands on the home page, addressed by the chosen name |
| B8 | Coach: open the new trainee | Name, phone, city, birth date and health answers exactly as typed. The invitation no longer waits |
| B9 | Open the used link again. Sign out, sign in, a wrong password, "שכחתי סיסמה" to the end | Used link refused politely. The old password stops working |

### C. Program and workout

| # | Do | Expect |
|---|---|---|
| C1 | Coach: build a program for trainee 1 with two workouts, five exercises, sets, repetitions, rest, a note on an exercise and fixed days, one of them today | Everything can be typed in place, with few presses |
| C2 | Reload in the middle. Copy, move, join, delete and undo | The draft is kept and every deletion can be taken back |
| C3 | Send it | The trainee sees the workouts, numbers, notes and days exactly as written. The coach's online calendar shows the same days |
| C4 | Trainee: start today's workout, watch a demonstration, enter weights and repetitions, use the rest timer, swap an exercise | All as planned. The demonstration fits the exercise |
| C5 | Enter an unusual weight, and go back to correct a set | Asks once and does not block. The correction stays |
| C6 | Send a note about an exercise, and report pain with invented text | Both confirmed on the screen |
| C7 | Turn the network off, mark a set, turn it on again | The screen says what happens. The set is saved once |
| C8 | Finish partially. On another day's workout finish everything | Right summary, right state on the home page and the program |
| C9 | Coach: find the workout from the home page, the calendar and the trainee's page | Planned against done, every number and word. Pain stands out first |
| C10 | Coach: answer the exercise note and the pain report | The trainee gets the answer, with the note attached |
| C11 | Coach: change the program and send it again | The trainee gets the new one, and what was already done stays in the history |
| C12 | Exercise library: search, filter by area, open, add an own exercise, edit, archive | Natural Hebrew, consistent demonstrations, found again by search |

### D. Calendar and booking

| # | Do | Expect |
|---|---|---|
| D1 | Coach: book a workout with trainee 1 by pressing an empty hour, then undo and book again | Right day and hour. The trainee sees it |
| D2 | Book a weekly series, move one of it, move all, cancel one | Asks which are meant. Both sides agree after each step |
| D3 | Book two people at the same hour | Warns who is there and offers another hour |
| D4 | Trainee: ask to move a workout. Coach: approve one and decline another | The request appears by itself on any page of the coach. The trainee sees the answer |
| D5 | Trainee: try to move or cancel a workout too late | Explained, not just a missing button |
| D6 | Mark that a workout took place, and correct it. Mark one as missed and book it again | The remaining sessions change by exactly one, and return when corrected |
| D7 | Working hours, closed days and the rules of moving: change, and look at the hours the trainee is offered. Put back | Offered hours follow the rules |
| D8 | Day, week and month, both ways, filter one person, move between weeks | Same workouts in every view, the filter stays, little scrolling on a phone |
| D9 | Compare the hours on both sides with the hour that was booked, also with the computer set to another time zone | Always the hour in Israel |

### E. Measurements, questionnaires and progress

| # | Do | Expect |
|---|---|---|
| E1 | Trainee: enter weight, circumferences, steps, body fat and a note | Saved, and the chart and the change are right |
| E2 | Coach: look at the home page, "התקדמות" and the trainee's page | **Every value exactly as typed.** Note where it appears, after how long, and how many presses it takes to find |
| E3 | Trainee: enter an unusual weight, correct it, delete a row | Asks, and the coach sees the correction |
| E4 | Enter a second measurement on another date | The direction and the size of the change are right on both sides |
| E5 | Coach: send a questionnaire now. Trainee: fill in half, leave, return, send | The draft is kept. All answers reach the coach, low scores stand out |
| E6 | Coach: change how often things are measured, for all and for one trainee. Put back | The trainee is asked for exactly that |
| E7 | Trainee: hide the weight | Gone from every page of the trainee, still seen by the coach |
| E8 | Trainee 2 with no data: open every progress screen, on both sides | Says what will come. No empty boxes, no invented numbers |

### F. Group workouts

| # | Do | Expect |
|---|---|---|
| F1 | Coach: open a group workout with one place for people who belong to a group | It is offered to trainee 1 if the package allows it. Otherwise the reason is clear to the coach |
| F2 | Trainee 1 joins, trainee 2 joins the waiting list, trainee 1 leaves | The place is offered to the first in line. The coach sees every step |
| F3 | Repeat with approval by the coach. Decline, and take it back | Both sides agree |
| F4 | Move, thin out and cancel the workout | Everyone who joined sees it |

### G. Messages

| # | Do | Expect |
|---|---|---|
| G1 | Both in the conversation: ten messages in turn. Measure each | No reload, right order, none twice |
| G2 | Each on another page | The mark of a new message appears by itself, and leaves after reading |
| G3 | Attach a workout and an exercise, send a link, a long text, emoji, English inside Hebrew | Opens for both, stays inside the bubble, right direction |
| G4 | Coach: one message to both trainees | Arrives privately, once each. Neither sees the other |
| G5 | Send without a network | The text is not lost and is not sent twice |

### H. Package, payments and reports

| # | Do | Expect |
|---|---|---|
| H1 | Coach: open a package for trainee 1, and look at both sides | Same package, dates and remaining sessions |
| H2 | Record a payment, a part payment, a refund, and cancel a record | The sums are right after each. Nothing is shown as a debt before the coach confirmed it |
| H3 | Freeze and end the freeze, renew, ask for another package as the trainee and approve | Dates shown before confirming. Both sides agree |
| H4 | Trainee: ask to end the membership, then withdraw | Appears for the coach, and leaves |
| H5 | Reports: press every number, change the period, put off "כדאי לפנות אליהם", export to Excel and open the file | The number equals the rows behind it and the file. The Hebrew in the file is readable |
| H6 | Price list: change a price, look, put back | A trainee who already joined keeps the agreed price |

### I. Account, privacy and separation

| # | Do | Expect |
|---|---|---|
| I1 | Trainee: change name, phone, city and form of address | The coach sees it |
| I2 | Trainee: send a privacy request, then withdraw it | Waits for the coach, and leaves |
| I3 | Turn reminders off and on | The choice is kept |
| I4 | Trainee 2: change the password with a second device signed in | The other device is signed out |
| I5 | Trainee 1 opens addresses of the coach, and a workout address of trainee 2 | Never shows them |
| I6 | Sign out, then press Back | No personal information is shown |
| I7 | Coach: end the coaching of trainee 2, look at both sides, invite the same address again | History is kept, access closes, and returns through the invitation |

### J. The coach's day

| # | Do | Expect |
|---|---|---|
| J1 | Press every box and number of the home page | Opens exactly the people or things it counted |
| J2 | Take care of each kind of task: handled, undo, later | Leaves and returns as said |
| J3 | Search and filter the list of trainees, open, go back | Found by part of a name. Going back keeps the place |
| J4 | Follow one ordinary day without help: who trains today, who needs an answer, who measured, who is about to end | Count the presses for each. Say where you had to search |

### K. Comfort on every screen

- One clear main action. Buttons of the same kind look the same and stay in place while pressed.
- All of it can be done with the keyboard alone, with a visible mark of where you are.
- Text at 200% still fits. With reduced motion on, nothing moves by itself.
- On a phone: a press area of at least 44 pixels, nothing under the bottom menu or the keyboard, the page does not enlarge on focus.
- Contrast is readable, also under the pointer and while pressed.
- Correct Hebrew, the same word for the same thing everywhere, and a form of address that fits the person.
- Loading, empty and error states each say what is happening and what to do.

## The report

In plain Hebrew, for the owner. File: `docs/evidence/user-journey-qa-<date>.md`, in a **draft** pull request that changes nothing else. Screenshots go to the owner directly, not into the repository, because they can show an address.

1. **The answer first:** ready, ready with reservations, or not ready, and why, in three sentences.
2. **Counts:** pass, fail, not checkable, not reached. Commit from `/api/v1/health`, dates, browsers and sizes that were really used.
3. **Findings,** the gravest first:

| Field | Content |
|---|---|
| Number and title | One line on what a person meets |
| Grade | **Blocks:** loss or mix-up of data, a private thing shown, or a main action impossible. **Serious:** wrong information, or a main action only by a way round. **Medium:** slow or confusing. **Small:** looks |
| Where | Person, address, size, browser |
| Steps | Numbered, so that another person gets the same |
| Expected, happened | One line each |
| How often | Out of at least three tries |
| Evidence | Name of the screenshot, console error, hour |

4. **Times:** a table with what was sent, from whom to whom, the middle and the longest of at least three tries, and whether a reload was needed.
5. **Comfort:** the five changes that would help most, for the coach and for the trainee separately. Opinions are marked as opinions.
6. **Every row of this document** with its result.
7. **What was not checked,** and what is needed for it.
8. **What was left on the demo:** which people and records were made, and which settings were changed and put back.
