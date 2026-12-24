import { type ErrorCode } from "./errors";

/** What a new password is missing, or null when it is acceptable. */
export function passwordProblem(password: string): ErrorCode | null {
  if (password.length < 8) return "password_too_short";
  if (!/[A-Z]/.test(password)) return "password_no_uppercase";
  if (!/[a-z]/.test(password)) return "password_no_lowercase";
  if (!/[0-9]/.test(password)) return "password_no_number";
  return null;
}
