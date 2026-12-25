# Coach work plan, approved 2026-12-25

The owner approved this plan with all its recommendations and the corrections below. It is the requirement for the work that follows. Where it differs from older documents (V1, coach-side-plan), this one wins. General rule from the owner: take the logical, efficient solution that is right for the long run and simplest for the coach.

## 1. Quick fixes
- Sign-in page: no message about the other account. Both accounts can still be signed in.
- Landing questionnaire, workouts a week: add "1", with the sentence "נתכנן סביב יום אימון אחד בשבוע."
- An exercise without an alternative is **not** a gap. The "waiting for content" counter and the coverage banner go. A small mark stays only on an exercise that has no instructions or no demonstration.
- The archive of exercises **stays**, with its name.

## 2. Programs (first priority)
- Start from the trainee: list with search, first those without a program or long on the same one. Then the starting point: present program, new (type and number of workouts), or a copy of another. Then one screen: all workouts side by side on a computer, A/B/C tabs on a phone.
- Sets, repetitions and rest are edited in the row. The rest is behind one menu. Exercise picker with pictures, body area, search, several at once, recently used. Two or three marked together can go in as one sequence.
- Duplicate and delete a workout are always visible, also with one workout. Every delete can be undone. Reorder by dragging, by menu and by keyboard.
- Audiences, types and the template library go. A program can be saved for reuse with one tick when it is sent.
- Seconds instead of repetitions, a range of repetitions, and three exercises in a row, also on the trainee's workout screen.
- A new program replaces the present one and booked workouts move to the matching workout by a permanent workout id. Unmatched ones stay until the coach moves or cancels them. Editing for one trainee never changes a program that others share.
- Drafts are kept on the server per trainee, so work moves from phone to computer.
- The trainee gets one notice in the application after the first date is booked.
- An archived exercise inside an existing program does not block an update of that program.

## 3. Calendar
- Computer: day, week, month. Phone: day, **week** and month. The phone week shows all seven days, not a cut-off computer grid.
- Moving: **drag** in day and week on a computer, long press and drag on a phone, and also "הזזה" inside the workout. A finished or missed workout offers to book it again from its own panel. Every change can be undone. Dragging has a full alternative without dragging.
- The filter is **at the top**, one short line: whose workouts, which kind, with cancelled ones behind the same control. No column of tick boxes.
- "לבד" was not understood. The kinds are called "עם אור" and "אימון עצמאי" (a workout that the trainee does alone, takes none of the coach's time, never causes a conflict). In the coach's own screens: "איתי" is not used either. One line explains the row the first time.
- Length: 60 minutes by default, one setting, can differ per workout. Overlap warns, shows the next free time, and allows "לקבוע בכל זאת".
- The kind is filled from the membership and the coach can change it for each workout.
- The 24-hour rule and working hours bind trainees, never the coach.
- An empty place opens a small panel with day and hour. Every item opens the same panel. Panels close with X, Escape and a press outside, and the calendar never jumps.
- Existing abilities stay: weekly series, group sessions with people, the explanation about a trainee without a program.

## 4. Settings
The list: working hours; moving and cancelling; holidays and closed days; reminders to trainees; follow-up and measurements; workout defaults; price list. Nothing else.
- **Rules in one short sentence.** Each rule of moving and cancelling reads as a sentence that the coach understands at once, and shows what a trainee will see. No versions, drafts or reasons on the screen. Every combination of the rules is tested against the server, not only on the screen.
- The 48-hour rule comes from the signed terms and is shown, not edited.
- **Not in settings:** landing page editing, site pictures, business name, phone and email, answering hours, automatic reply, quiet hours, enquiries while the form is off, privacy and legal. Privacy requests still reach the coach as work on the home page. The upload of an exercise video moves to the exercise editor. Public site tables, functions and pictures stay untouched, and nothing unpublishes the site.
- Quiet hours have no setting. Reminders simply are not sent at night.
- **Follow-up:** a default for new trainees, and on each trainee's card a separate automation: on or off, how often, day, hour, and "send now".
- **Measurements:** free recurrence (every N days, weeks or months) for each kind: weight, circumferences, photos. A default, and a different one for each trainee.
- **Price list:** the coach edits existing packages in plain fields: name, price, what is included, length, sessions, and whether it is offered. A change has a start date. What a trainee agreed to is kept with the membership and never changes by itself.
- **Account:** the only place inside the system to change a password. "שכחתי סיסמה" stays outside.

## 5. Emails to trainees
Same design as the existing emails. Each opens the exact screen in one press: signed in, straight there; signed out, sign in and land there. No sign-in without identification from a link. No health details, weights or notes in an email.
- Reminder before a workout (default a day before, the coach chooses). Not sent when the workout was moved, cancelled or done.
- Moved or cancelled by the coach, after the time for undo. One email for a series.
- Follow-up questionnaire waiting, and measurement due. Several on the same day become one email.
- A trainee can turn reminders off.

## 6. Reports and payments
- The overview as in the approved example: four figures, income by month, who has to pay, movement, adherence, who to contact. Press a figure to see its rows.
- **Payments are not typed.** The system works out what each trainee owes from the package and its periods. The coach confirms with one short press that the money arrived. A different amount, date or method is a second step. An undo follows.
- A renewed period creates its own charge at the price agreed, so the sum of debts is right after a renewal.
- Confirming exactly the expected amount needs no code from the authentication application. A different amount, a refund and a cancellation still do.
- **Who to contact** follows clear rules, each with its reason, ordered by urgency, so nobody is missed: see `src/lib` for the rules when built. Each row leads to the action, and can be put off.
- One Excel file: trainees, payments, workouts. No contact or medical details.

## 7. Gaps document
Goes into [open gaps](../runbooks/open-cloud-gaps.md): what a trainee pays when the price changes around the day of joining; privacy and legal texts; every action that has to be done in the cloud.
