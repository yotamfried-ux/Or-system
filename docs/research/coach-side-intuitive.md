# Making the coach side intuitive: evidence

Date: 24.12.2026. Scope: every coach screen, for one self-employed personal trainer, in Hebrew, mostly on a phone between sessions.
The plan that follows from this is [coach-side-plan.md](../design/coach-side-plan.md).

This builds on, and does not repeat, [product and design psychology](product-and-design-psychology.md), [UI research](ui-research.md),
[UI/UX learning](../design/ui-ux-learning.md) and the [measurement audit](../design/ux-measurement-audit.md). Those already set two rules that the current screens do not fully meet:
at most three attention items on the owner's home with one action each, and at most one primary action on a screen.

How to read the evidence labels:

- **Read**: the relevant part of the official page, or of its official source file, was read directly (not always the whole page).
- **Extract**: parts of the official page were read through a documentation index (Context7), not the whole page.
- **Excerpt**: only a search result was seen. Treat as a lead. No decision here rests on an excerpt alone.
- **Measured**: counted by a script in the running product with synthetic data.

## 1. The short answer

The screens look good and most single screens work. The difficulty is in the *work*, in four ways:

1. **The home screen does not show all the work.** Unread messages, finished workouts and new leads are missing from it, so Or must remember to check four places.
2. **Jobs cross screens.** Answering one pain report takes 6 taps and 4 screens, because the reply, the report and "mark as read" are in different places.
3. **Rare forms stand open in front of frequent information.** The membership tab shows 13 open fields; the client overview opens on a contact form.
4. **The phone gets the desktop page, stacked.** The exercise library lands below the whole program, and today's sessions land below the scheduling form.

Two promised jobs could not be finished at all in the tested build: seeing the sets a trainee performed, and assigning an existing program without publishing a new version. Both are being built separately.

## 2. Measurements

**Measured**, automated, one run per job, on 390×844 and 1440×900. Taps include opening menus but not taps inside the phone's own date and time picker.
There was **no human timing and no test with Or (n = 0)**: these numbers show length, not understanding. The review build shows a 74 px bar that production does not have.

### Ten frequent jobs

| Job | Phone: taps / screens / scroll px / typed fields | Desktop: taps / screens / scroll px | Where she may get lost |
|---|---|---|---|
| 1. Who needs me now? | 0 / 1 / 0 / 0 | 0 / 1 / 0 | On the phone, 0 of 4 items are fully visible at opening (about 1 without the review bar). An unread message is not in the list |
| 2. Answer a message | 4 / 3 / 168 / 1 | 4 / 3 / 0 | A long suggestion card stands before the conversation; the conversation starts at 793 px |
| 3. See a finished workout | 3 / 4 / 2152 / 0 | 3 / 4 / 22 | Ends at a status word. No sets, no weights |
| 4. Build and assign a program with 3 exercises | 10 / 5 / 5184 / 2 | 9 / 4 / 620 | The exercise search moves down about 980 px with every exercise |
| 4b. Assign an existing program | not possible | not possible | Only by publishing a new version from the editor |
| 5. Schedule a workout | 6 / 2 / 287 / 3 | 6 / 2 / 0 | Five decisions, nothing prefilled |
| 5b. Move a workout | 4 / 2 / 1101 / 1 | 4 / 2 / 0 | Today's card starts at 1550 px; "cancel" acts at once and is next to "move" |
| 6. Renew a membership | 2 / 2 / 597 / 0 | 2 / 2 / 0 | Short, but it acts at once with no summary |
| 6b. Open a membership | 7 / 4 / 2297 / 1 | 7 / 4 / 0 | Two forms and a list on the way |
| 7. Record a payment | 6 / 4 / 1675 / 2, then refused | 6 / 4 / 363, then refused | The need for a fresh code is told only after the form is filled |
| 8. Invite a trainee | 3 / 2 / 0 / 1 | 3 / 2 / 0 | None. **Keep as it is** |
| 9. Handle a pain report | 6 / 4 / 510 / 1 | 6 / 4 / 0 | Reply in one place, close in another |
| 10. Read a low-score questionnaire | 1 / 2 / 118 / 0 | 1 / 2 / 0 | None. **Keep as it is**: this is the model for the other items |

### Screens on the phone

| Screen | Height in screens | Fields visible | What is first |
|---|---|---|---|
| היום | 2.7 | 0 | Greeting, two buttons, four number tiles. The queue starts at 549 px |
| לקוחות | 3.6 | 5 | Filter form. The first of 8 people is near 757 px |
| Client: סקירה | 2.9 | 4 | Pain, declaration, suggestion, **contact form at 1323**, next workouts at 1836 (1639 with no open pain) |
| Client: מסגרת | 3.3 | 13 | Payments start at 1944 |
| Client: מעקב | 4.0 | 1 | |
| Program editor, 2 workouts | 7.4 | 76 | Exercise library starts at 5158 |
| לוח שנה | 2.7 | 6 | Scheduling form; the week follows it |
| הודעות | 1.3 | 1 | Explanation and search before the list |
| דוחות | 8.1 | 25 | 11 sections |
| הגדרות | 7.0 | 18 | 10 unrelated subjects; new leads are here, at 2347 |

Other measured growth: in a new program the exercise search sits at 1289, 2014, 2992, 3971 and 4949 px after 0, 1, 2, 3 and 4 exercises. No screen scrolls sideways.

Two facts found in the code change what is possible:

- **The payment reference is optional in the database** (`payment_records.external_reference` may be null, and the stored function turns blank into null). Only the form and its server action refuse a payment without one. A cash payment often has none, so today Or must invent a value.
- **The fresh code is valid for 15 minutes** (`or_private.has_step_up`). The screen can therefore know *before* she types whether a code is needed.

## 3. Evidence and what it means here

### 3.1 One list of work, and act inside it

| Evidence | Label | Meaning here |
|---|---|---|
| Linear [Triage](https://linear.app/docs/triage) and [Inbox](https://linear.app/docs/inbox): new items arrive in one place and are accepted, declined or snoozed; a snoozed item returns at a chosen time or on new activity | Extract | היום becomes the one list. Each item has one main action, "טופל" and "מחר" |
| CoachRx [Needs attention](https://intercom.help/coachrx/en/articles/10047185-needs-attention-section): flags overdue items and missed workouts, with message, snooze and calendar next to them. Everfit [check-in dashboard](https://help.everfit.io/en/articles/16000579-check-in-dashboard-manage-your-client-list): at risk, program ending, form to review. TrueCoach [dashboard](https://truecoach.co/features/dashboard/) sorts by due date and compliance | Excerpt | The leading coaching products seem to meet in the same place: start from exceptions, not from the full client list |
| NN/g [serial task switching](https://www.nngroup.com/articles/serial-task-switching/): keep people oriented, save automatically, allow undo | Extract | Or works in short gaps. Every item must say who, what and when without opening it |
| Mark, Gudith and Klocke, CHI 2008 ([DOI](https://doi.org/10.1145/1357054.1357072)): interrupted people worked faster but reported more stress and effort | Excerpt | Judge the result also by load, not only by taps |
| Altmann and Trafton: a visible cue at return shortens the time to resume ([PMC10896823](https://pmc.ncbi.nlm.nih.gov/articles/PMC10896823/)) | Excerpt | "ממשיכים את הטיוטה: כוח · אימון B" on היום, instead of remembering which program was open |
| Apple HIG [managing notifications](https://developer.apple.com/design/human-interface-guidelines/managing-notifications): state the real urgency of each notification, or people turn all of them off | Read | Pain stays first and marked. A finished workout or a renewal must never look like it |

### 3.2 Navigation

| Evidence | Label | Meaning here |
|---|---|---|
| Apple HIG [tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars): avoid a More tab, because it makes content harder to reach and notice; use about five tabs, with labels | Read | Building programs is a core job, and on the phone it is hidden under "עוד" |
| NN/g [hamburger menus](https://www.nngroup.com/articles/hamburger-menus/): hidden navigation was used in 57% of cases on phones, partly visible navigation in 86% | Extract | Same point, with numbers from a study of websites, not of work tools |
| NN/g [icon usability](https://www.nngroup.com/articles/icon-usability/): an icon needs a visible text label | Extract | The two round icons at the top of the phone have no visible label, and the settings icon reads as "brightness" |
| Material [navigation bar](https://github.com/material-components/material-components-android/blob/master/docs/components/BottomNavigation.md): three to five destinations | Read | Five is the ceiling, so one item must leave when one enters |

### 3.3 Show the frequent, tuck away the rare

| Evidence | Label | Meaning here |
|---|---|---|
| NN/g [progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/): split by frequency of use; more than two levels usually works badly | Extract | One button opens one form. Never a form inside a closed panel inside a tab |
| GOV.UK [details](https://design-system.service.gov.uk/components/details/): do not hide what most users need | Read (source) | Collapse freeze, restriction and contact editing. Do **not** collapse the next workout, the balance or pain |
| GOV.UK [tabs](https://design-system.service.gov.uk/components/tabs/): good for people who use a service regularly; the first tab must be the most relevant; not for things that must be compared | Read (source) | Keep the client tabs. Fix what is in the first one |
| Hick's law describes simple reaction choices, and practice and other conditions change it ([review](https://doi.org/10.1080/17470218.2017.1322622)). Choice overload depends on difficulty and uncertainty, not on the number alone ([Chernev and others, 2015](https://www.kellogg.northwestern.edu/academics-research/research/detail/2015/when-product-assortment-leads-to-choice-overload-a-conceptual/)) | Excerpt | Do not claim "fewer buttons = faster". Remove *decisions she cannot make yet*, and fill in likely answers |

### 3.4 Fewer things to type

| Evidence | Label | Meaning here |
|---|---|---|
| Apple HIG [entering data](https://developer.apple.com/design/human-interface-guidelines/entering-data): offer choices instead of typing, and fill in reasonable values | Read | Payment methods as buttons; amount from the membership price |
| WCAG 2.2 [redundant entry](https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html): recalling something already entered raises stress and mistakes | Read | Opening the payment form from a client must already know the client and membership |
| GOV.UK [question pages](https://design-system.service.gov.uk/patterns/question-pages/): know why each question is asked; mark optional fields "(optional)" | Read (source) | The reference should be "(לא חובה)", as the database already allows |
| Baymard [form fields](https://baymard.com/research-articles/checkout-flow-average-form-fields): the number of fields matters more than the number of steps. Studied in shops | Excerpt | Supports the same direction; weak fit to this product |
| Stripe docs: an invoice paid elsewhere is marked paid from the invoice itself | Extract | Record a payment from the membership it pays, not from an empty form |

### 3.5 Undo, confirm, or neither

| Evidence | Label | Meaning here |
|---|---|---|
| Apple HIG [alerts](https://developer.apple.com/design/human-interface-guidelines/alerts): no alert for common actions that can be undone; alert for uncommon destructive ones that cannot | Read | "טופל" should just work, with undo. Cancelling a workout should ask |
| NN/g [confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/): only for serious results, and name the specifics | Extract | "לבטל את האימון של נועה ביום ה׳ 18:00? היא תקבל הודעה" and never "האם את בטוחה?" |
| Carbon [remove and delete](https://carbondesignsystem.com/patterns/common-actions/): low impact, act without warning; medium impact, confirm | Read (source) | Same split |
| WCAG 2.2 [error prevention](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html): financial and legal actions need to be reversible, checked or confirmed. Its own text says this does not mean confirming every save | Read | Renewal, plan change, payment: a one-line summary before the action |
| WCAG 2.2 [timing adjustable](https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html) | Read | An undo offer that vanishes after a few seconds is not enough. Handled items stay in "טופלו היום" with the same undo |

Rule for this product: **a private mark of Or's is undone; something a trainee is told about, or that touches money or terms, is confirmed first.** The second kind cannot be truly undone, since the notice was already sent.

### 3.6 First use, empty screens, progress

| Evidence | Label | Meaning here |
|---|---|---|
| Apple HIG [onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding): teach inside the real work, delay setup that is not needed, give good defaults | Read | No tour. A short list of real steps that closes itself |
| GOV.UK [task list](https://design-system.service.gov.uk/components/task-list/): only for tasks done over several visits, in any order; the whole row is the link; "completed" is plain text | Read (source) | The exact shape for first use |
| Carbon [empty states](https://carbondesignsystem.com/patterns/empty-states-pattern/) and NN/g [empty states](https://www.nngroup.com/articles/empty-state-interface-design/): say what will be here and give the way to start | Read (source) / Extract | One action per empty screen |
| Goal gradient, Kivetz and others 2006 ([paper](https://business.columbia.edu/sites/default/files-efs/pubfiles/1200/goalgradient.pdf)): effort rises near the goal | Excerpt | Allowed for real setup steps only. The paper also deals with *illusory* progress, which we do not use |

### 3.7 Trust in suggestions

Lee and See 2004 ([abstract](https://pubmed.ncbi.nlm.nih.gov/15151155/), excerpt): people both over-use and under-use automation, and design should support *appropriate* reliance.
The product's suggestion card already says what it is based on and that the decision is hers. Keep that text one tap away, show one line first, and never let a suggestion act alone.

### 3.8 Right to left

- Apple HIG [right to left](https://developer.apple.com/design/human-interface-guidelines/right-to-left), read: Hebrew uses Western digits; never reverse the digits of a number; flip back, next and progress; do not flip clocks, logos or check marks.
- W3C [inline bidi markup](https://www.w3.org/International/articles/inline-bidi-markup/), read in part: text inserted from data needs isolation (`<bdi>`). It matters for the new short set line. **Seen while drawing the wireframes:** "4 × 8" inside a plain `<bdi>` on a Hebrew page is painted as "8 × 4", because a run with no letters takes the direction of the page. So write words, "4 סטים · 8 חזרות", and give any pure number expression `dir="ltr"`.
- Sources disagree on mirroring icons of time (excerpts of Material, Wikimedia and Adobe). We follow Apple and leave clocks alone.

### 3.9 Engineering

| Evidence | Label | Meaning here |
|---|---|---|
| NN/g [response times](https://www.nngroup.com/articles/response-times-3-important-limits/): 0.1 s feels immediate, 1 s keeps the flow | Extract | A tap on "טופל" must change the screen at once |
| [INP](https://web.dev/articles/inp): good is 200 ms or less at the 75th percentile, measured in real use | Read (source repository) | Target for the queue and the editor. A lab run can warn, not prove |
| React [useOptimistic](https://react.dev/reference/react/useOptimistic): shows the expected result, and returns to the real one if the action fails | Read (source repository) | Use for "טופל", snooze and sending. **Not** for payments, renewals, cancellations or publishing |
| Next.js 16.4 docs shipped with the installed version: `loading.js` shows a skeleton at once and lets the page stream; `useLinkStatus` is for subtle pending signs, with route skeletons preferred | Read | Only one coach route has `loading.tsx`. Add it to the slow ones |
| Next.js docs on preserving UI state: a dialog opened from a URL parameter closes when the address changes | Read | Open the scheduling and payment sheets from the address, so the phone's back button closes the sheet and not the page |
| ARIA APG [dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/): on close, focus returns to the opener; for a hard-to-undo step, first focus goes to the least destructive button | Read | The installed Radix dialog returns focus; first focus must be set |
| WCAG 2.2 [focus not obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html) and [target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html): fixed bars must not cover the focused item; 24 px minimum, 44 px enhanced | Read | Matters for a fixed bar at the bottom of the editor. The project keeps 44 px |

No new package is needed. Radix dialog, React and Next.js already cover all of this.

## 4. What not to copy

| Pattern | Seen in | Why not here |
|---|---|---|
| Compliance score or red "at risk" list of people | Coaching dashboards | Judges a person by a percent. We show an event and an action. Red stays for status only |
| Automatic messages in the coach's name | Coaching suites | Her voice is the product. A draft is fine, sending is hers |
| Command palette, keyboard-first work, "inbox zero" cheering | Superhuman, Linear | Built for full-time desk work. Or is on a phone |
| Widgets she arranges herself | General dashboards | Gives design work to the person with the least time |
| Swipe as the only way to act | Mail apps | Hidden, and hard with some disabilities. It may exist only beside a visible button |
| A long guided tour | Many products | Forgotten when needed; see 3.6 |
| Undo by delaying a send for some seconds | Mail apps | If the phone locks or the page closes, it is unclear whether it was sent |
| Program building only on a computer | Trainerize (excerpt) | Or works mostly on a phone. Building must work there, even if a computer is more comfortable |

## 5. Limits

- Blocked from this environment, so not read directly: TrueCoach, Everfit, the FITR and CoachRx help centres, TrainingPeaks, nngroup.com, linear.app, m3.material.io, web.dev, the GOV.UK design system site and PubMed. Official source repositories or index extracts were used where they exist; the label says so.
- Trainerize, Hevy Coach, CoachAccountable, PT Distinction, FITR and Superhuman: excerpts only. Nothing relevant was found for Things. No product was tried hands-on.
- Shop and website studies (Baymard, hidden navigation) may not transfer to a work tool.
- What is missing most is Or herself. Five tasks, 20 minutes, on her own phone, will teach more than another source. The script is in the plan.
