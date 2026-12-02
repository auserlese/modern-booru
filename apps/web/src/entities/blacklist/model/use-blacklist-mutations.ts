import { useMutation } from "@tanstack/react-query";

import type { SourceId } from "~/shared/api";

import { addBlacklistEntry, removeBlacklistEntry } from "../api/blacklist-queries";

export const useAddBlacklistEntry = () =>
  useMutation({
    mutationFn: ({ term, source }: { term: string; source: SourceId | null }) =>
      addBlacklistEntry(term, source),
  });

export const useRemoveBlacklistEntry = () =>
  useMutation({ mutationFn: (id: string) => removeBlacklistEntry(id) });
