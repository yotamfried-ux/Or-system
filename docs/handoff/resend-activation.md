# Momentus — מדריך הפעלה והתחברות ל-Resend (`Q04` / Plug-and-Play)

> **סטטוס נוכחי:**
> - `EMAIL_INTEGRATION_READY`: **PASS** (תשתית קוד, תבניות RTL, `auth.email_outbox`, Webhook + Svix HMAC, ובדיקות אינטגרציה מוכנים)
> - `EMAIL_TEST_TRANSPORT_VERIFIED`: **PASS** (מאומת מול שרת בדיקה מקומי מבודד)
> - `RESEND_ACCOUNT_CONNECTED`: **DEFERRED_CLIENT_ACCOUNT** (ממתין לפתיחת חשבון Resend ע״י אור)
> - `LIVE_EMAIL_DELIVERY_VERIFIED`: **BLOCKED_CLIENT_ACCOUNT** (ממתין לחיבור החשבון והדומיין)

---

## חלק א׳ — מדריך קצר לאור (מה נדרש ממך בבוא העת)

כדי שהמערכת תשלח מיילים אמיתיים (אימות הרשמה, הזמנות, איפוס סיסמה והתראות אבטחה) **מהחשבון והדומיין שלך בלבד**:

1. **פתיחת חשבון Resend:**
   - היכנסי ל-[resend.com](https://resend.com) ופתחי חשבון עם כתובת האימייל העסקית שלך (ומולץ להפעיל אימות דו-שלבי / MFA).
   - **תוכנית מומלצת להתחלה:** תוכנית **Free** (\$0 לחודש, עד 3,000 מיילים בחודש / 100 ביום, 1 Webhook, עד 3 דומיינים). אם היקף השליחה יעלה על 100 מיילים ביום או 3,000 בחודש, ניתן לשדרג ל-**Pro** (\$20 לחודש, 50,000 מיילים ללא מגבלה יומית).
2. **הענקת גישה ליותם (לביצוע החיבור הטכני):**
   - בתוך Resend: **Settings → Team → Invite Member**.
   - הזמיני את יותם בתפקיד **Member** (תפקיד `Member` מאפשר לנהל דומיינים, מפתחות API ו-Webhooks ללא גישה לפרטי תשלום או מחיקת הצוות; תפקיד `Admin` נדרש רק אם תרצי שיותם ינהל גם חיוב).
   - *הערה:* אין להשתמש במפתח או זהות שולח של פרויקט אחר (כגון Tori); ל-Momentus תהיה זהות שולח ייעודית משלה.
3. **דומיין שליחה (DNS):**
   - נדרש דומיין בבעלותך (מומלץ תת-דומיין ייעודי כמו `mail.momentus.co.il` או `noreply@<your-domain>` כדי לבודד מוניטין שליחה מהאתר הראשי).
   - לאחר שנוסיף את הדומיין ב-Resend, תידרשי לאשר (או לאפשר ליותם לעדכן) רשומות **SPF, DKIM ו-DMARC** אצל ספק הדומיין שלך.
4. **אישור הפעלה:**
   - לאחר שהחשבון פתוח והגישה ניתנה, יותם יעביר ל-Antigravity פרומפט הפעלה ייעודי להשלמת החיבור והבדיקות.

---

## חלק ב׳ — הליך החיבור הטכני (Configuration-Only, ללא שינוי קוד)

לאחר קבלת אישור הפעלה מפורש וגישת Team ב-Resend:

1. **אימות דומיין השליחה (SPF / DKIM / DMARC):**
   - הגדרת תת-דומיין ייעודי (למשל `mail.<domain>`) ב-Resend (`Verified`).
   - זהות שולח: `Momentus <no-reply@mail.<domain>>`.
2. **יצירת מפתח API ייעודי לשליחה בלבד (Sending-Only):**
   - יצירת API Key עם הרשאת `Sending access` לדומיין המאומת בלבד (ללא Full access).
3. **הגדרת Webhook לסטטוסי מסירה:**
   - כתובת: `https://<CLOUD_RUN_URL>/api/v1/webhooks/resend`
   - אירועים: `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.failed`, `email.complained`.
   - שמירת ה-Signing Secret (`whsec_...`) ב-Secret Manager.
4. **שמירה ב-Secret Manager (ללא קשיחים בקוד):**
   - `RESEND_API_KEY`
   - `RESEND_WEBHOOK_SECRET`
5. **עדכון תצורת Cloud Run (ללא בנייה מחדש של האפליקציה):**
   - `EMAIL_PROVIDER=resend`
   - `EMAIL_FROM="Momentus <no-reply@mail.<domain>>"`
   - `NEXT_PUBLIC_APP_URL="https://<PUBLIC_URL>"`
   - חיבור הסודות `RESEND_API_KEY` ו-`RESEND_WEBHOOK_SECRET` ב-`gcloud run services update`.
6. **אימות מסירה חיה וסגירת `Q04`:**
   - ביצוע ניסוי שליחה מבוקר לתיבת דואר אמיתית (אימות הגעה, קישור תקף, עדכון `delivery_status = 'delivered'` דרך Webhook, ובדיקת bounce/retry).
   - פתיחת `PUBLIC_REGISTRATION` תתבצע **רק** לאחר אישור מסירה חיה, אישור משפטי/פרטיות ואישור עסקי.

---

## חלק ג׳ — הערכת עלויות צפויה

| רכיב | עלות | הערות |
|---|---|---|
| Resend Free Plan | **\$0 / חודש** | עד 3,000 מיילים/חודש (100/יום), 1 Webhook, 3 דומיינים |
| Resend Pro Plan (אופציונלי לצמיחה) | **\$20 / חודש** | 50,000 מיילים/חודש, ללא מגבלה יומית, \$0.90 ל-1,000 נוספים |
| Secret Manager (2 סודות נוספים) | **~\$0.12 / חודש** | \$0.06 לסוד פעיל |
| דומיין ייעודי | קיים / ~\$12–15 לשנה | אם טרם נרכש דומיין עסקי; תת-דומיין על דומיין קיים הוא **\$0** |
