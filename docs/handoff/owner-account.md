# Or's owner account: activation, recovery and operator procedures

Production: Cloud Run `or-system` (`or-review-client`, `us-central1`), database `or_system_db`.
The account already exists. Do not create another one. These procedures never show, change or reset Or's password.

## Who can do what

| Action | Who | How |
|---|---|---|
| Check the account state (no secrets) | Operator | Actions → **Owner Account (operator)** → Run workflow on `main`. action `status` |
| Send Or a fresh activation or password link | Operator | Same workflow: action `issue`, delivery `auto`, confirm `OWNER` |
| Void every open link | Operator | action `void`, confirm `OWNER` |
| Or lost her phone (authenticator) | Operator | action `reset-factor`, confirm `OWNER`. This signs her out everywhere. She signs in with her password and reconnects the app under "החשבון שלי" |
| Change password, email, authenticator, sign out devices | Or herself | `/coach/account` ("החשבון שלי") |

The workflow runs only from `main`. Workload Identity is IAM-restricted to `refs/heads/main`. The workflow:
- refuses to act unless exactly one active owner exists;
- never prints an email address, link, token or secret.

## Delivering the link

`issue` voids every earlier link first. It then creates one link: single use, valid 48 hours by default and never more than 72.

- If the live service has `RESEND_API_KEY` and `EMAIL_FROM`, delivery `auto` emails the link to the address on Or's account.
- If not, the link is stored as the only version of the Secret Manager secret `OR_OWNER_ACTIVATION_LINK`; earlier versions are destroyed. To hand it over:
  1. Open Google Cloud Console → Security → Secret Manager → `OR_OWNER_ACTIVATION_LINK` → latest version → **View secret value**. Use the browser; nothing is installed locally.
  2. Send the link to Or privately, for example in a direct WhatsApp message. Do not paste it into GitHub, email threads with others, tickets or reports.
  3. When Or confirms she is in, run the `void` action. This step is optional, because the link already stops working once she uses it.
- If delivery fails, the new link is voided immediately and the run fails with the reason.

Whether the link sets a first password or a new one depends on the account: a link opened before any password exists shows the activation screen; otherwise it shows "בחירת סיסמה חדשה".

## Required permissions (Antigravity / operator)

The deployer service account (`GCP_DEPLOYER_SA`) needs:
- `secretmanager.secretAccessor` on the secrets the service uses for `SESSION_SECRET`, and on `RESEND_API_KEY` and `EMAIL_FROM` if configured;
- `secretmanager.admin` on `OR_OWNER_ACTIVATION_LINK`, or project-level create permission once.

If a permission is missing, the run stops with `BLOCKED: …` and issues nothing usable.

## Retired: the shared owner TOTP seed

Owner step-up now uses the authenticator Or enrols herself (`auth.totp_factors`, sealed). The environment variables `OWNER_TOTP_SECRET` and `OWNER_TOTP_USER_ID` are no longer read. The earlier seed was exposed in a report:
1. Disable its Secret Manager versions.
2. Remove the variables from the service.

## הוראות לאור (לשלוח לה יחד עם הקישור)

> **הפעלת החשבון שלך**
> 1. פתחי את הקישור שקיבלת. הוא אישי, עובד פעם אחת ותקף ליומיים.
> 2. בחרי סיסמה של 10 תווים לפחות וכתבי אותה שוב לאישור. הרשימה מתחת לשדה מסמנת מה כבר מתקיים.
> 3. לחצי "הפעלת החשבון". אחר כך תגיעי לדף הכניסה: האימייל שלך והסיסמה שבחרת.
> 4. בתוך המערכת, "החשבון שלי" נמצא בתפריט (במובייל: הסמל בפינה העליונה). שם אפשר לשנות סיסמה, כתובת אימייל ושם, לחבר אפליקציית אימות ולנתק מכשירים.
> 5. כדאי לחבר מיד אפליקציית אימות (Google Authenticator או דומה): "החשבון שלי" ← "אפליקציית אימות". היא נדרשת לפעולות רגישות.
>
> שכחת סיסמה? בדף הכניסה לחצי "שכחתי סיסמה". אם המייל לא מגיע, כתבי לי ואשלח קישור חדש.
> הקישור לא עובד או פג תוקפו? אותו דבר: כתבי לי ואשלח קישור חדש. הקודם יבוטל.
