export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 1024;
export const PASSWORD_RULE_MESSAGE = "הסיסמה צריכה לכלול לפחות 8 תווים, עם אותיות ומספרים.";

/** True when `password` contains at least one letter (Hebrew or Latin) and one digit. */
export function hasLettersAndNumbers(password: string): boolean {
  return /\p{L}/u.test(password) && /\d/.test(password);
}

/** Validates a new user-chosen password against length and character requirements. */
export function isValidPassword(password: string): boolean {
  return (
    password.length >= MIN_PASSWORD_LENGTH &&
    password.length <= MAX_PASSWORD_LENGTH &&
    hasLettersAndNumbers(password)
  );
}
