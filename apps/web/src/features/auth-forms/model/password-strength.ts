export const MIN_PASSWORD_LENGTH = 8;

const STEPS = [0, 1, 2, 3, 4] as const;
export type Strength = (typeof STEPS)[number];

const CLASSES = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/];

/**
 * A coarse meter, not a gate: 0 is too short to accept, 4 is long and varied. Only the length floor is
 * enforced, because Better Auth checks that; the rest guides the person choosing a password.
 */
export function passwordStrength(password: string): Strength {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return 0;
  }

  const variety = CLASSES.filter((pattern) => pattern.test(password)).length;
  let score = 1;

  if (password.length >= 12) {
    score += 1;
  }

  if (variety >= 3 || password.length >= 16) {
    score += 1;
  }

  if (variety === 4 && password.length >= 12) {
    score += 1;
  }

  return STEPS[Math.min(score, 4)] ?? 0;
}
