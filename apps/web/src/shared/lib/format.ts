import { getLocale } from "@/shared/i18n";

export function formatCount(value: number): string {
  return new Intl.NumberFormat(getLocale()).format(value);
}

export function formatCompact(value: number): string {
  return new Intl.NumberFormat(getLocale(), {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(iso)
  );
}

/** Tags keep underscores on the wire; people read spaces. */
export function tagLabel(name: string): string {
  return name.replaceAll("_", " ");
}
