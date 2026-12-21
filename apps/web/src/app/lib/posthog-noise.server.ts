/**
 * Errors that are a scanner at the door, not a visitor in trouble. Bots probe `/wp-login.php` and the like with a
 * foreign `Origin`, and React Router rejects the form post ("request.url origin does not match origin header").
 * Counting them buries the errors real visitors hit.
 */
const NOISE = [/request\.url origin does not match (the )?origin header/i];

export const isScannerNoise = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";

  return NOISE.some((pattern) => pattern.test(message));
};
