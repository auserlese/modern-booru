import { Link } from "react-router";

import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";

const TILES = [
  "bg-tag-artist/50",
  "bg-tag-character/35",
  "bg-secondary",
  "bg-tag-copyright/45",
  "bg-muted",
  "bg-tag-meta/40",
  "bg-tag-artist/25",
  "bg-secondary",
  "bg-tag-character/50",
  "bg-tag-copyright/25",
  "bg-tag-meta/25",
  "bg-tag-artist/60",
  "bg-muted",
  "bg-tag-copyright/55",
  "bg-tag-character/25",
  "bg-secondary",
  "bg-tag-meta/55",
  "bg-tag-artist/35",
] as const;

/** Spans give the mosaic its uneven, collage rhythm; the tile colours come from the theme's tag palette. */
const SPANS = [
  "row-span-2",
  "",
  "",
  "col-span-2",
  "row-span-2",
  "",
  "",
  "",
  "col-span-2",
  "",
  "",
  "row-span-2",
  "",
  "",
  "",
  "col-span-2",
  "",
  "",
] as const;

/** Decorative art, so it is hidden from assistive technology and below the large breakpoint. */
function Mosaic() {
  return (
    <div
      aria-hidden
      className="relative hidden overflow-hidden border-r bg-card lg:block"
    >
      <div className="absolute inset-0 grid auto-rows-[7rem] grid-cols-4 gap-2 p-2">
        {TILES.map((tone, index) => (
          <span
            key={tone + String(index)}
            className={cn("rounded-md", tone, SPANS[index])}
          />
        ))}
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/40 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 p-10">
        <p className="font-mono text-sm tracking-[0.2em] text-primary uppercase">{m.app_name()}</p>
        <p className="mt-3 max-w-sm text-2xl font-semibold tracking-tight text-balance">
          {m.auth_art_tagline()}
        </p>
      </div>
    </div>
  );
}

const TAB =
  "flex-1 rounded-md px-3 py-1.5 text-center text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-secondary aria-[current=page]:text-foreground";

/** The split screen every auth step lives in: art on the left, one form on the right. */
export function AuthShell({
  tab,
  children,
}: {
  tab?: "login" | "register";
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <Mosaic />
      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <Link
            to="/"
            className="mb-8 inline-block font-mono text-sm font-semibold tracking-[0.2em] text-primary uppercase"
          >
            {m.app_name()}
          </Link>
          {tab ? (
            <nav
              aria-label={m.auth_tabs_label()}
              className="mb-6 flex gap-1 rounded-lg border bg-card p-1"
            >
              <Link
                to="/login"
                aria-current={tab === "login" ? "page" : undefined}
                className={TAB}
              >
                {m.auth_tab_login()}
              </Link>
              <Link
                to="/register"
                aria-current={tab === "register" ? "page" : undefined}
                className={TAB}
              >
                {m.auth_tab_register()}
              </Link>
            </nav>
          ) : null}
          {children}
        </div>
      </main>
    </div>
  );
}
