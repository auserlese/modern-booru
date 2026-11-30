import { clamp } from "es-toolkit";

/** "01 / 12": both numbers padded to the width of the total, so the counter does not jump while paging. */
export function positionLabel(index: number, total: number): string {
  const width = String(Math.max(total, 1)).length;
  const pad = (value: number) => String(value).padStart(Math.max(width, 2), "0");

  return `${pad(index + 1)} / ${pad(total)}`;
}

/** Progress through the Pool as a percentage, 0 for a single Post. */
export function progressPercent(index: number, total: number): number {
  return total <= 1 ? 0 : (index / (total - 1)) * 100;
}

/** The next index after a step, clamped to the Posts loaded. */
export function stepIndex(index: number, step: 1 | -1, loaded: number): number {
  return clamp(index + step, 0, Math.max(loaded - 1, 0));
}
