import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";

import { sourcesQuery } from "@/entities/source";
import { SearchBox } from "@/features/search-box";
import { SettingsDialog } from "@/features/settings-dialog";
import { UserMenu } from "@/features/user-menu";
import { m } from "@/shared/i18n";
import { useBrowseParams } from "@/shared/lib/browse-params";

/** The top bar: brand, search, the Source, settings and the account. */
export function AppHeader() {
  const search = useBrowseParams();
  const sources = useQuery(sourcesQuery);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const sourceName =
    sources.data?.items.find((item) => item.id === search.source)?.name ?? "Danbooru";

  return (
    <header className="sticky top-0 z-30 -mx-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-background/90 px-4 py-3 backdrop-blur">
      <Link
        to="/"
        className="font-mono text-sm font-semibold tracking-widest text-primary uppercase"
      >
        {m.app_name()}
      </Link>
      <SearchBox />
      <span
        className="rounded-md border px-2 py-1 font-mono text-xs text-muted-foreground"
        title={m.browse_source_label()}
      >
        {sourceName}
      </span>
      <button
        type="button"
        onClick={() => {
          setSettingsOpen(true);
        }}
        aria-label={m.settings_open()}
        title={m.settings_open()}
        className="inline-flex size-8 items-center justify-center rounded-lg border text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <circle
            cx="12"
            cy="12"
            r="3"
          />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
        </svg>
      </button>
      <UserMenu
        onOpenSettings={() => {
          setSettingsOpen(true);
        }}
      />
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
      />
    </header>
  );
}
