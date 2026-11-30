import { clamp } from "es-toolkit";

/** `ab••••@example.com`: enough for the person to recognise their own address, not for anyone else to read it. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");

  if (at < 1) {
    return email;
  }

  const local = email.slice(0, at);
  const hidden = clamp(local.length - 2, 1, 6);

  return `${local.slice(0, 2)}${"•".repeat(hidden)}${email.slice(at)}`;
}
