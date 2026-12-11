> **[INFRASTRUCTURE.md](INFRASTRUCTURE.md) (2026-12-11):** המערכת עברה מ-Supabase ו-Vercel לתשתית **Google Cloud** (`or-review-client`: Cloud Run `or-review-staging` + Cloud SQL PostgreSQL 15 `or_review_db`). אין לאתחל Supabase או Vercel.

# OR-system
מערכת אימונים וליווי בעברית. **פיתוח Backend ו-Frontend מלא לבחינה בסביבה מבודדת מאושר; אישור עיצוב ושחרור לייצור עדיין נדרשים.** כל האפיון המקורי כלול בגרסה הראשונה.

- [אפיון מרכזי](docs/specification/V1.md)
- [מסמך המקור](docs/specification/original.md)
- [מטריצת דרישות ובדיקות](docs/specification/requirements-traceability.md)
- [מפת המחקרים והרפרנסים](docs/research/INDEX.md)
- [תוכנית עבודה](docs/plans/v1-delivery.md)
- [מוצר](PRODUCT.md) · [עיצוב](DESIGN.md) · [פלטה](design/palette.json)
- [תהליך Anti-Slop](docs/design/anti-slop-workflow.md) · [מניפסט כלים](.engineering-os-tools.json)
- [ניהול סודות ומסירה](docs/security/env-inventory.md)

אין לפרסם נתוני לקוחות או סודות. Reuse First. פיתוח מועמד Frontend לבחינה מותר לפי V1 §24 בלבד; אישור UI/UX של הבעלים והלקוחה ושערי שחרור נשארים תנאי לייצור. Backend שאינו תלוי בעיצוב מותר לאחר תכנון וביקורת אבטחה.

- [מפרט משפטי ופרטיות L01–L24](docs/legal/master-spec.md) · [מחקר ושימוש חוזר](docs/legal/research-and-reuse.md) · [הנחיות Backend](docs/legal/backend-handoff.md)

## פיתוח מקומי של הבקאנד

נדרשים Node 24, Docker וכלי הלקוח של PostgreSQL 17. התקנה ובדיקה מקומית:

```sh
npm ci
npm run db:start
npm run test:db
npm test
npm run typecheck
npm run build
npm run test:integration
```

- [ארכיטקטורה והרשאות](docs/architecture/backend.md)
- [חוזי API וסנכרון אימונים](docs/architecture/api-contracts.md)
- [הפעלה, גיבוי ומסירה](docs/architecture/operations.md)
- [שימוש חוזר ואימות כלים](docs/architecture/reuse-and-tooling.md)

## עיצוב ומסירת פיתוח
- [V6 Editorial Wellness — קטלוג Figma פעיל](https://www.figma.com/design/6q5VANaMje3bBBSWcn91Mx?node-id=83-1665) · [החלטות וראיות V6](DESIGN.md) · [מבנה מידע V4 מחייב](docs/design/workspace-v4.md) · [מסירת Frontend](docs/design/figma-to-frontend-handoff.md). מלאי V4 נשמר כראיה היסטורית, לא כמלאי הפעיל.
- דף נחיתה ציבורי ועריכה/פרסום על ידי אור: LP01–LP08 ב-[V1 §23](docs/specification/V1.md). Backend-first ושערי אישור UI/UX ושחרור נשמרים.
- מסמכי Backend משקפים ראיות בענף `feat/v1-backend` ב־`01b5291530bf9d1cb3a7d8b5f2346b631a27eedc`; אין להסיק שקוד הענף מוזג ל-main או שהבדיקות הורצו מחדש. מועמד Frontend לבחינה מאושר לפי §24; שחרור לייצור ממתין לאישור.

- [חוזה הבנצ'מרקים והסמכת מועמד Frontend](docs/specification/frontend-benchmark-qualification.md) · [V1 §24](docs/specification/V1.md#frontend-review-candidate). V9 HTML הוצא מבסיס המימוש; הפיגמה נשמרת כראיה היסטורית.
