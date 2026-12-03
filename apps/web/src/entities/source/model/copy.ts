import type { SourceId, SourceInfo } from "~/shared/api";
import { m } from "~/shared/i18n";

type Copy = { hint: () => string; perk: () => string; userLabel: () => string };

/** Translated sentences for the Sources that take a key. The API's English is the fallback for a Source not listed here. */
const COPY: Partial<Record<SourceId, Copy>> = {
  danbooru: { hint: m.source_hint_danbooru, perk: m.source_perk_danbooru, userLabel: m.source_user_label_danbooru },
  gelbooru: { hint: m.source_hint_gelbooru, perk: m.source_perk_gelbooru, userLabel: m.source_user_label_gelbooru },
  safebooru: { hint: m.source_hint_safebooru, perk: m.source_perk_safebooru, userLabel: m.source_user_label_safebooru },
  e621: { hint: m.source_hint_e621, perk: m.source_perk_e621, userLabel: m.source_user_label_e621 },
  yandere: { hint: m.source_hint_yandere, perk: m.source_perk_yandere, userLabel: m.source_user_label_yandere },
  konachan: { hint: m.source_hint_konachan, perk: m.source_perk_konachan, userLabel: m.source_user_label_konachan },
};

export function sourceCopy(source: SourceInfo) {
  const copy = COPY[source.id];

  return {
    hint: copy?.hint() ?? source.hint,
    perk: copy?.perk() ?? source.perk,
    userLabel: copy?.userLabel() ?? source.userLabel ?? "",
  };
}
