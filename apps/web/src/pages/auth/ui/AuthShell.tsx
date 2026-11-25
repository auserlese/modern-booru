import { useEffect } from "react";
import { useNavigate } from "react-router";

import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";

import { AuthArt } from "./AuthArt";
import { AppLink } from "@/shared/ui/components/app-link";

/** Back through history when this visit came from inside the app, else to the grid: an auth page is never a dead end. */
function useBackToBrowsing() {
  const navigate = useNavigate();

  return () => {
    const state: unknown = window.history.state;
    const inApp =
      typeof state === "object" && state !== null && "idx" in state && typeof state.idx === "number" && state.idx > 0;
    const fromHere = document.referrer !== "" && new URL(document.referrer).origin === window.location.origin;

    void (inApp || fromHere ? navigate(-1) : navigate("/"));
  };
}

const TAB =
  "flex h-8 flex-1 items-center justify-center rounded-lg text-[13px] text-subtle transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-secondary aria-[current=page]:text-foreground";

/**
 * The full-screen split every auth step lives in: art on the left, and on the right a top row with the way back
 * and the step's form, centred. Escape is the same way back.
 */
export function AuthShell({
  tab,
  children,
}: {
  tab?: "login" | "register";
  children: React.ReactNode;
}) {
  const back = useBackToBrowsing();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        back();
      }
    };

    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);
    };
  });

  return (
    <div className="grid h-dvh grid-cols-1 bg-background min-[821px]:grid-cols-[minmax(0,1fr)_minmax(380px,520px)]">
      <AuthArt />
      <div className="flex flex-col overflow-y-auto px-6 pt-4 pb-8 min-[821px]:border-l">
        <div className="flex">
          <button
            type="button"
            onClick={back}
            className="inline-flex items-center gap-2 rounded-md border bg-transparent px-2.5 py-[5px] text-[12.5px] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span aria-hidden>‹</span>
            {m.auth_back_to_browsing()}
          </button>
        </div>
        <main className="flex flex-1 items-center justify-center px-4 py-8 motion-safe:animate-in motion-safe:duration-300 motion-safe:fade-in motion-safe:slide-in-from-bottom-2">
          <div className="flex w-full max-w-[360px] flex-col gap-4">
            {tab ? (
              <nav
                aria-label={m.auth_tabs_label()}
                className="flex gap-0.5 rounded-[6px] border bg-card p-[3px]"
              >
                <AppLink
                  to="/login"
                  replace
                  aria-current={tab === "login" ? "page" : undefined}
                  className={cn(TAB)}
                >
                  {m.auth_tab_login()}
                </AppLink>
                <AppLink
                  to="/register"
                  replace
                  aria-current={tab === "register" ? "page" : undefined}
                  className={cn(TAB)}
                >
                  {m.auth_tab_register()}
                </AppLink>
              </nav>
            ) : null}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
