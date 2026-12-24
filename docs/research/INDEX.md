# מפת המחקר והמקורות — OR
מדריך ניווט יישומי. מסמכי המחקר המלאים נשמרים לצורך מקור, לא כהוראה עיצובית עכשווית אם החלטה חדשה סותרת אותם. מזהי blob מתועדים במסמכים המקושרים. אין להעתיק תוכן מוגן, סאונד, סודות או נתוני לקוח. תוצאות מחקר מוצר הן השערות עד אימות בפועל.

| מקור / מחקר | ממצא לשימוש | קישור |
|---|---|---|
| Engineering OS: ארכיטקטורה, תבניות Web/CRM/dashboard, אבטחה, בדיקות ו-Reuse | Modular monolith, מיפוי כלים, בדיקות מלאות, מסירה | [מחקר א](phase-a-public-engineering.md) |
| Reps — מקור פומבי | תכנון אימונים, תבניות, היסטוריה, תיעוד ומעקב; לא ראיה למבנה פנימי | [אתר](https://www.reps.co.il/) · [מחקר UI](ui-research.md) |
| Engineering OS: UI, content, accessibility, motion, research, growth, messaging | תכנון מסכים, מסעות, ניסוחים, התראות, איכות מוצר | [מחקר UI](ui-research.md) · [מחקר פסיכולוגיה](product-and-design-psychology.md) |
| Tori (קוד ומסמכים נבדקו) | פס היום, רשימות/תור טיפול, סטטוסים, RTL, בדיקות ומנגנון rollback | [מחקר V3](v3-reference-products.md) |
| Portfolio (קוד נבדק) | פרימיום, טיפוגרפיה, ריווח, היררכיה, רספונסיביות | [מחקר V3](v3-reference-products.md) |
| Cost Management (מועמד לקוד) | גרפים ותשתית בדיקות | [מחקר א](phase-a-public-engineering.md) |
| Duolingo (פומבי) | מסלול, streak, freeze, משוב, milestones, תזכורות, סאונד | [מחקר V3](v3-reference-products.md) |
| Reverse engineering | Observe → Model → Test → Explain; לא פולשני; השערות מול ראיות | [Universal skill](https://github.com/emiluzelac/universal-reverse-engineering) · [מחקר V3](v3-reference-products.md) |
| Anti-slop tools | ביקורת עיצוב Operate, ליטוש, lint, design system | [תהליך](../design/anti-slop-workflow.md) |
| V1/V2/V3 | עיצוב Figma ואבות טיפוס מקומיים, מגבלות | [Figma V1](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx) · [V2](../design/v2-preview-validation.md) · [V3](v3-reference-products.md) |
| צד המאמנת: מדידות, פסיכולוגיה, הנדסה ועיצוב (24.12.2026) | תור עבודה אחד, סיום במקום, טפסים לפי בקשה, עורך תוכנית לנייד | [מחקר](coach-side-intuitive.md) · [תוכנית](../design/coach-side-plan.md) |

## מקורות חיצוניים מרכזיים ליישום
- [Nielsen heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) · [visual principles](https://www.nngroup.com/articles/principles-visual-design/) · [progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/): היררכיה, סטטוסים, הפחתת עומס.
- [GOV.UK discovery](https://www.gov.uk/service-manual/user-research/user-research-in-discovery) · [usability testing](https://www.gov.uk/service-manual/user-research/using-moderated-usability-testing) · [error messages](https://design-system.service.gov.uk/components/error-message/): ראיונות, משימות, הודעות.
- [Motivation research](https://pubmed.ncbi.nlm.nih.gov/22726453/) · [physical activity gamification references](https://pubmed.ncbi.nlm.nih.gov/34982715/): עקרונות מוטיבציה; אין הוכחת יעילות OR.
- [Google HEART](https://research.google/pubs/measuring-the-user-experience-on-a-large-scale-user-centered-metrics-for-web-applications/) · [WCAG 2.2](https://www.w3.org/TR/WCAG22/) · [ARIA APG](https://www.w3.org/WAI/ARIA/apg/): מדידה, נגישות, רכיבים.
- [Duolingo path](https://blog.duolingo.com/new-duolingo-home-screen-design/) · [streak](https://blog.duolingo.com/how-duolingo-streak-builds-habit/) · [milestones](https://blog.duolingo.com/streak-milestone-design-animation/) · [friend streak](https://blog.duolingo.com/product-lessons-friend-streak/) · [sound designer portfolio](https://ambroseyu.com/work/duolingo-core-product-sounds). פרטים והסתייגויות במחקר V3.
- [Impeccable](https://github.com/pbakaus/impeccable) · [Hallmark](https://github.com/Nutlope/hallmark) · [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) · [shadcn](https://ui.shadcn.com/docs) · [React Bits](https://reactbits.dev/). לבדוק גרסה, רישיון, התאמה והתקנה; לא להריץ ללא ביקורת.
- תיעוד רשמי לתכנון/אימות לפני מימוש: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Storage access](https://supabase.com/docs/guides/storage/security/access-control), [Supabase transfer](https://supabase.com/docs/guides/platform/project-transfer), [Vercel transfer](https://vercel.com/docs/projects/transferring-projects), [Playwright](https://playwright.dev/docs/intro). אלו הפניות לעבודה עתידית; יש לבדוק עדכניות לפני שימוש.

## Legal research (01.12.2026)
[מפת מקורות רשמיים ושימוש חוזר מ-Tori/Engineering OS](../legal/research-and-reuse.md) · [מפרט משפטי](../legal/master-spec.md) · [פערי Backend](../legal/backend-handoff.md).

## Learning and expanded control plane
[OR UI/UX learning](../design/ui-ux-learning.md) · [EOS catalog](https://github.com/yotamfried-ux/Engineering-OS/blob/main/lessons-learned/product-experience/or-ui-ux-2026-12-01.md) · [Tori reuse and B01–B10](../specification/business-owner-controls-and-reports.md) · [security qualification](../security/security-qualification-plan.md). Pinned evidence, separate prototype vs actual tests, no new clinical or business outcome claim.

- [Engineering OS reusable lesson: simple front, smart backstage](https://github.com/yotamfried-ux/Engineering-OS/blob/main/lessons-learned/product-experience/simple-front-smart-backstage.md) — V4 structural review, not human outcome evidence.

## Current frontend benchmark contract (01.12.2026)
[Direct product and owner taste references, measured comparison, research-to-test traceability](../specification/frontend-benchmark-qualification.md). Public references are not measured competitor superiority. V9 HTML rejected as baseline; Or's palette is inspiration only; V1 §24 controls isolated candidate development.
