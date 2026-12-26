# מחקר לצד המתאמנים (סעיפים 14, 15, 16)

**איך לקרוא את זה.** ״נקרא במקור״ = פתחתי את המסמך. ״דרך חיפוש״ = הרשת חסמה את האתר, וקראתי רק את התקציר שמנוע החיפוש החזיר. מספרים שמסומנים ״דרך חיפוש״ צריך לאמת במקור לפני שמצטטים אותם הלאה. ניסיון לפתוח את blog.duolingo.com ואת pubmed.ncbi.nlm.nih.gov נכשל.

**חוזק:** סקירה = סיכום של הרבה מחקרים. מחקר = מחקר או מאמר אחד. חברה = טענה של חברה על עצמה.

## עקרונות

| עיקרון | מה המקור אומר | מה לוקחים | מה לא לוקחים |
|---|---|---|---|
| רצף | דואולינגו: הפרדה בין יעד יומי לרצף העלתה חזרה אחרי 14 יום ב־3.3% [1]. שבעה ימי רצף הולכים יחד עם פי 3.6 סיכוי לסיים קורס, וזה קשר ולא סיבה [2]. רצף שנשבר מחליש את הרצון להמשיך, גם כשזה לא באשמת האדם [3] | צעד קטן וברור, תגובה מיידית, שביל | רצף ימים, איפוס, ״תקן את הרצף״ |
| הרגל | חציון של 59 עד 66 ימים, טווח 4 עד 335 [4]. פספוס אחד לא פגע מהותית [5] | תצוגה של שמונה שבועות, שבוע קשה לא מאפס | הבטחה ש״21 יום זה הרגל״ |
| חזרה אחרי הפסקה | בניסוי עם יותר מ־60,000 חברי מכוני כושר, תגמול קטן על חזרה אחרי אימון שהוחמץ היה בין המצליחים. רק ל־8% מהתוכניות הייתה השפעה שנמשכה [6] | מסך ״טוב לראות אותך שוב״ בלי רשימת חובות | תגמול כספי |
| תחושת מסוגלות | משוב על מה שהאדם עצמו עשה נקשר למסוגלות גבוהה יותר משכנוע מילולי. ההשפעה הכוללת קטנה (d=0.16) [7] | ״הכי כבד שלך עד היום״, ״לעומת הפעם הקודמת״ | מחמאות כלליות |
| קרבה ליעד | המאמץ עולה ככל שהסוף קרוב, וגם התקדמות מדומה עובדת [8] | יעד קצר של שבוע | התקדמות מדומה |
| בחירה עצמית | מוטיבציה מבחירה ותחושת יכולת נקשרות להתמדה בפעילות [9] | דילוג, הזזה, עצירה באמצע | לחץ, אשמה, דירוג |
| משחוק | השפעה קטנה עד בינונית על פעילות (g=0.42), חלשה יותר במעקב [10] | מד שבועי אחד | נקודות, ליגות, מטבעות |
| שקילה ודימוי גוף | בממוצע כמעט אין קשר להפרעות אכילה, ויש קשר שלילי קטן למצב הנפשי. הרבה ניסויים לא כללו אנשים עם הפרעות אכילה [11]. סקירות על אפליקציות כושר מצאו קשר לאשמה וללחץ, בלי הוכחה לסיבה [12] | קו ממוצע, מילים ניטרליות, דילוג, הצעה להסתיר משקל | אדום וירוק, יעד משקל, השוואת גוף |
| אימון כוח באפליקציה | בניסוי אחד 81% השלמה עם אפליקציה, 52% עם קובץ, 88% עם ליווי [13] | התוכנית נוחה לשימוש, ואור נשארת במרכז | הנחה שאפליקציה מחליפה מאמנת |
| תנועה | אישור הצלחה הוא ״סגירה וקבלה״, ולא קונפטי. 100 עד 300 אלפיות שנייה, ואישור רק אחרי שמירה אמיתית [14]. מי שביקש פחות תנועה צריך לקבל פחות תנועה [15] | סימון שמצטייר, פס שמתקדם, שמש שעולה, גרסה בלי תנועה | קונפטי, צליל, תנועה בלי סיבה |

## מוצרים אחרים (טענות של חברות, דרך חיפוש)

- **Hevy**: הערכים הקודמים לצד כל סט, וגרף לכל תרגיל [16]. לקחנו את שניהם.
- **TrueCoach ו־Trainerize**: אחוז ביצוע, ציוני דרך ולוח אימונים [17]. לקחנו ״בוצע מתוך מתוכנן״ ולא אחוז שנראה כמו ציון.
- **רשימות המתנה**: Mindbody ו־Zenoti מציעות גם שיבוץ אוטומטי וגם אישור, ו־MyTime עוצרת את הרשימה לפני האימון [18]. לקחנו אישור.

## איך זה נבנה (נקרא במקור, דרך Context7)

- React 19.3: `<ViewTransition>` יציב. ההפחתה של התנועה היא באחריות שלנו [19].
- `useOptimistic` מציג מצב מיידי וחוזר אחורה אם השמירה נכשלה [20].
- Next.js 16 תומך במעברים ב־App Router בלי הגדרה נוספת [21].
- המסקנה: אין צורך בספריית תנועה חדשה.

## מקורות

1. https://blog.duolingo.com/improving-the-streak · חברה, ניסוי פנימי · דרך חיפוש
2. https://blog.duolingo.com/how-duolingo-streak-builds-habit · חברה, קשר בלבד · דרך חיפוש
3. Silverman & Barasch, J. Consumer Research · https://udel.edu/udaily/2024/march/power-of-streaks-motivation-jackie-silverman · מחקר, כמה ניסויים במאמר אחד · דרך חיפוש
4. Singh 2024 · https://pmc.ncbi.nlm.nih.gov/articles/PMC11641623/ · סקירה, 20 מחקרים · דרך חיפוש
5. Lally 2010 · https://www.ucl.ac.uk/news/2009/aug/how-long-does-it-take-form-habit · מחקר, 96 משתתפים · דרך חיפוש
6. Milkman 2021 · https://penntoday.upenn.edu/news/wharton-study-best-ways-boost-workout-habits · מחקר גדול · דרך חיפוש
7. Ashford 2010 · https://pubmed.ncbi.nlm.nih.gov/19586583/ · סקירה, 27 מחקרים · דרך חיפוש
8. Kivetz 2006 · https://business.columbia.edu/faculty/research/goal-gradient-hypothesis-resurrected-purchase-acceleration-illusionary-goal · מחקר, על קניות ולא על ספורט · דרך חיפוש
9. Teixeira 2012 · https://pmc.ncbi.nlm.nih.gov/articles/PMC3441783 · סקירה, 66 מחקרים · דרך חיפוש
10. Mazeas 2022 · https://www.jmir.org/2022/1/e26779 · סקירה, 16 מחקרים · דרך חיפוש
11. Benn 2016 · https://eprints.whiterose.ac.uk/94001 · סקירה · דרך חיפוש
12. https://pubmed.ncbi.nlm.nih.gov/39671845/ ו־https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12547374/ · סקירות של קשרים · דרך חיפוש
13. https://pmc.ncbi.nlm.nih.gov/articles/PMC12529976 · מחקר אחד · דרך חיפוש, **והקישור עצמו לא ודאי**
14. Engineering OS, `docs/ui-ux/MOTION-AND-INTERACTIONS.md` · הנחיה פנימית · נקרא במקור
15. https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html · תקן, רמה AAA · דרך חיפוש
16. https://www.hevyapp.com/features/gym-performance/ · חברה · דרך חיפוש
17. https://www.capterra.com/p/155784/TrueCoach ו־https://apps.apple.com/app/id1439127794 · חברה · דרך חיפוש
18. https://www.mindbodyonline.com/business/education/product-waitlist-improvements , https://help.zenoti.com/en/configuration/fitness-configurations/manage-class-waitlist.html , https://help.mytime.com/support/solutions/articles/31000178107 · חברה · דרך חיפוש
19. https://github.com/reactjs/react.dev/blob/main/src/content/reference/react/ViewTransition.md · נקרא במקור
20. https://github.com/reactjs/react.dev/blob/main/src/content/reference/react/useOptimistic.md · נקרא במקור
21. https://github.com/vercel/next.js/blob/v16.4.5/docs/01-app/02-guides/view-transitions.mdx · נקרא במקור

גם מחקר קיים במאגר נקרא במקור: `docs/research/product-and-design-psychology.md` ו־`docs/research/v3-reference-products.md`. הוא כבר קובע שמנוחה מתוכננת נחשבת, שהקפאה שומרת על הרציפות, שאין דירוג ושצליל הוא רק לפי בחירה.
