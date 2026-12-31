# Owner feedback, 28.12.2026: the phone first, and one look for both sides

Status: the visual proposal was **approved** on 28.12.2026. It is built in five parts, and each one is released by itself.

| Part | What | State |
|---|---|---|
| 1 | One coach at a time, progress reaches the coach, controls that do not move, Rubik everywhere | live |
| 2 | Coach side: floating menu, home, trainees, invitations, progress, one pair of words for the way of training | live |
| 3 | Program building with everything editable in place, fixed weekdays, an exercise opens while choosing, two calendars | built |
| 4 | Trainee side by the same principles, a workout attached to a message in one press | after 3 |
| 5 | Hebrew of the exercise library, consistent demonstrations, a check of the whole system on every size | last |

## What was decided

- **Colours.** The main action is sky, every other button is sand without a border, lime marks what is chosen or new. Text stays black and the page background stays as it was. The tokens are `--act`, `--sand`, `--hi` and `--sky` in `src/styles/ds.css`. The landing page keeps its own.
- **Menu.** It floats at the bottom of the phone, on both sides. On a computer the same names stand at the side, in the same order.
- **Home.** Four numbers: מתאמנים היום, דורש טיפול, הודעות חדשות, חבילות שנגמרות. Each opens its list in the same place. The week and the first steps stay. The page opens on what waits for her, and otherwise on the day.
- **Finished workouts** are inside דורש טיפול under a line of their own, and are not part of its number: nothing has to be done about them.
- **A request to end the membership** waits in דורש טיפול and in the list of trainees until it is marked as handled, put off to tomorrow, or withdrawn.
- **Trainees.** A search, one filter button that says how many filters are on, and a card for each person.
- **Pending invitations** are counted on the home page, on the menu and in the list, also when there are none.
- **Progress** has a page of its own, and the same view opens first in the card of each trainee. The card has three parts: התקדמות, תוכנית, פרטים.
- **Words.** פרונטלי is with Or, אונליין is alone by the program. On the coach side there is no other word for either.
- **התמדה** is the workouts done out of those whose day has come, in the last four weeks. A workout of today counts once it ended. A partial one counts as due, and not as done.

### Building a program (part 3)

- **Everything is written in place.** Sets, repetitions, rest, effort (RPE, since 2026-12-30) and the note stand open on the exercise itself. The menu keeps only what is rare: seconds, a range, a drop set, repetitions in reserve (RIR), and sets that differ. When effort differs between the sets, its field becomes a button that opens them.
- **Fixed days.** Each workout may have weekdays of its own, chosen above its exercises. They repeat every week until the program is replaced or the membership ends. This is not a booking: nobody comes, there is no hour, and it takes no session from a package.
- The dates are kept twelve weeks ahead in the same table as every workout (`calendar_workouts.fixed_day`), and the daily jobs add the following weeks. A day the trainee already has for that workout is left alone. When a program ends, only future dates that nobody touched are removed.
- **The trainee gets one notice** about a program with days, and none for each date.
- **An exercise opens while choosing**, with its demonstration and instructions, and also from the program. Ticking and opening are two separate controls.
- **Two calendars.** פרונטלי has hours, and it is where שיבוץ אימון books. אונליין is filled by the programs and has no hours. One press moves between them, the design is the same, and every link opens the calendar its workout stands in.
- Whoever trains online and has no next workout is sent to the days of the program, and not to a booking.

## A trainee's note about an exercise (approved by the owner on 2026-12-28)

- A trainee writes to Or about one exercise, in the workout and after it. The note is kept (`exercise_notes`) so that Or can read it and answer.
- It reaches Or on the home page ("דורש טיפול"), in the workout and in the trainee's progress. "תשובה" opens the conversation with the note attached, and sending the answer ends the wait.
- In a conversation one press attaches a note, a workout or an exercise.
- One wording on both sides: "פרונטלי" is a workout with Or, "אונליין" is a workout that is done alone. A workout without a program is called "אימון פרונטלי".
- A trainee who has both kinds chooses between them at the top of the week. What is ahead is shown eight at a time, because fixed days fill twelve weeks.

## Phone and landing page (asked for by the owner on 2026-12-30)

- The first line of the landing page is "תוכנית שמתאימה את עצמה אלייך ובונה לך הרגלים שנשארים.", and under it, small, "אימונים אישיים · קבוצות קטנות · ליווי אונליין". Or's Instagram is linked in "היכרות" and at the bottom of the page.
- The landing menu on a phone is as wide as the bar and light like it. The button turns into an X, and it also closes with a tap outside, Escape, or reading on. The bar is lower.
- The coach's "תפריט" on a phone opens over the page and closes back to it.
- The calendar on a phone: everything that chooses what is shown stands in two rows instead of five, and an hour is lower.
- Every page of the demo site says that it is the demo and links to the real site.
