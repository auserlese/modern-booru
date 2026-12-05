import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";

import { tasteQuery } from "~/entities/taste";
import { type SourceId, SOURCE_IDS } from "~/shared/api";
import { DEFAULT_SOURCE } from "~/shared/lib/routes";
import { lastSource } from "~/shared/storage";

import { viewOf } from "../ui/taste-view";

/** Which Source is showing: the address says (the top bar's Source menu puts it there), else the one visited last. */
export function useTasteSource(): SourceId {
  const named = useSearchParams()[0].get("source");

  return SOURCE_IDS.find((id) => id === named) ?? lastSource.read() ?? DEFAULT_SOURCE;
}

/** The Posts the page pictures, in the order the detail view steps through them. Empty until the profile is ready. */
export function useTasteShelf(source: SourceId): string[] {
  const taste = useQuery(tasteQuery(source)).data;

  return taste?.ready ? viewOf(taste, source).shelfIds : [];
}
