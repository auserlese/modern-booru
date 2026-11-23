/** A stable hue from the name, so the same person always gets the same colour. */
export function hueOf(name: string): number {
  let hash = 0;

  for (const char of name) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 360;
  }

  return hash;
}
