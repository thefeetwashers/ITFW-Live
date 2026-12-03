// Password rules + validation for the change-password and
// forgot-password flows (founder-routing build, Dec 3, 2026).
//
// Server rule (matches /api/register-role and the live site): a new
// password must be at least 12 characters. The live strength meter
// (passwordChecks in src/components/onboarding/RoleForms.tsx) is
// client-side guidance only — the server enforces length + match,
// never the meter's extra checks, so a password the meter calls
// "Fair" is still accepted when it is 12+ characters.
//
// Pure functions only — no Supabase, no email, no secrets — so the
// smoke test can exercise them with fake data. No password is ever
// logged or returned by anything in this file: validators return
// error STRINGS only, never the password itself.

export const MIN_PASSWORD_LENGTH = 12;

/** Server-side new-password errors (empty = valid). */
export function validateNewPassword(
  newPassword: string,
  confirmPassword: string
): string[] {
  const errors: string[] = [];
  if (!newPassword) {
    errors.push("Enter a new password.");
    return errors;
  }
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    errors.push(
      `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`
    );
  }
  if (newPassword !== confirmPassword) {
    errors.push("New password and confirmation do not match.");
  }
  return errors;
}

export type ChangePasswordInput = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
};

/** Change-password input errors (empty = valid). The current
 *  password must be present — the route verifies it against Supabase
 *  Auth (reauthentication); a session alone never changes a password. */
export function validateChangePasswordInput(
  input: ChangePasswordInput
): string[] {
  const errors: string[] = [];
  if (!input.currentPassword) {
    errors.push("Enter your current password.");
  }
  errors.push(...validateNewPassword(input.newPassword, input.confirmPassword));
  return errors;
}

export type ResetPasswordInput = {
  email: string;
  code: string;
  newPassword: string;
  confirmPassword: string;
};

/** Forgot-password reset input errors (empty = valid). The code must
 *  be 6 digits; the route then checks it against the SHA-256 hash in
 *  login_codes (purpose 'password_reset') for the account that
 *  requested it. */
export function validateResetPasswordInput(
  input: ResetPasswordInput
): string[] {
  const errors: string[] = [];
  if (!input.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
    errors.push("A valid email is required.");
  }
  if (!/^\d{6}$/.test(input.code)) {
    errors.push("The reset code is 6 digits.");
  }
  errors.push(...validateNewPassword(input.newPassword, input.confirmPassword));
  return errors;
}

/** The reset-code email (SES, via src/lib/email.ts). The code is the
 *  only secret in it; the email never contains a password — old or
 *  new — and no password is ever accepted as an input here. */
export function resetCodeEmail(code: string): { subject: string; text: string } {
  return {
    subject: `Your Immigration with NIPTEI password reset code: ${code}`,
    text:
      `Your password reset code is ${code}.\n\n` +
      `It expires in 10 minutes and can be used once. Enter it on the ` +
      `forgot-password page together with your new password (at least 12 characters).\n\n` +
      `If you did not ask to reset your password, ignore this email — no one can ` +
      `change your password without this code.\n\n` +
      `Immigration with NIPTEI — https://immigration.niptei.com`,
  };
}
