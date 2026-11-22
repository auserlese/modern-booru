import { useNavigate } from "react-router";

import { m } from "@/shared/i18n";
import { useBrowseParams } from "@/shared/lib/browse-params";
import { browseHref } from "@/shared/lib/routes";
import { Button } from "@/shared/ui/primitives/button";

/**
 * The raw text goes to the API as `q`. Parsing it into a Query is the query engine's job, not this box's.
 * Keyed by the URL's query so Back and tag clicks reset what the input shows.
 */
export function SearchBox() {
  const { source, q } = useBrowseParams();
  const navigate = useNavigate();

  return (
    <form
      role="search"
      key={q}
      className="flex w-full max-w-xl items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const text = new FormData(event.currentTarget).get("q");

        void navigate(browseHref({ source, q: typeof text === "string" ? text.trim() : "" }));
      }}
    >
      <input
        type="search"
        name="q"
        defaultValue={q}
        aria-label={m.browse_search_label()}
        placeholder={m.browse_search_placeholder()}
        autoComplete="off"
        spellCheck={false}
        className="h-9 min-w-0 flex-1 rounded-lg border bg-card px-3 font-mono text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
      />
      <Button type="submit">{m.browse_search_submit()}</Button>
    </form>
  );
}
