import { useEffect } from "react";
import { Outlet, useLocation, useNavigate } from "react-router";

import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { keepReturnTo, readReturnTo } from "~/shared/lib/return-to";

import { AuthArt } from "./ui/AuthArt";
import { AppLink } from "~/shared/ui/components/app-link";

/** Back to the page the visitor left to get here (the `from` param), else the grid: an auth page is never a dead end. */
function useBackToBrowsing() {
  const navigate = useNavigate();
  const { search } = useLocation();

  return () => {
    void navigate(readReturnTo(search));
  };
}

const TAB =
  "flex h-8 flex-1 items-center justify-center rounded-lg text-[13px] text-subtle transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-secondary aria-[current=page]:text-foreground";

/** Only log in and sign up get the tab switch; the other steps are reached from a link or an email. */
function useTab() {
  const { pathname } = useLocation();

  if (pathname.endsWith("/login")) {
    return "login";
  }

  return pathname.endsWith("/register") ? "register" : undefined;
}

/**
 * The full-screen split every auth step lives in: art on the left, and on the right a top row with the way back
 * and the step's form, centred. Escape is the same way back.
 */
export default function AuthLayout() {
  const back = useBackToBrowsing();
  const tab = useTab();
  const { search, pathname } = useLocation();
  const keep = keepReturnTo(search);

  // The first field autofocuses; on a touch screen that raises the keyboard over the form, so let it go.
  useEffect(() => {
    if (
      pathname &&
      window.matchMedia("(pointer: coarse)").matches &&
      document.activeElement instanceof HTMLElement
    ) {
      document.activeElement.blur();
    }
  }, [pathname]);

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

        <main className="flex flex-1 items-center justify-center px-4 py-8 motion-safe:animate-in motion-safe:duration-200 motion-safe:fade-in">
          <div className="flex w-full max-w-[360px] flex-col gap-4">
            {tab ? (
              <nav
                aria-label={m.auth_tabs_label()}
                className="flex gap-0.5 rounded-[6px] border bg-card p-[3px]"
              >
                <AppLink
                  to={`/login${keep}`}
                  replace
                  aria-current={tab === "login" ? "page" : undefined}
                  className={cn(TAB)}
                >
                  {m.auth_tab_login()}
                </AppLink>

                <AppLink
                  to={`/register${keep}`}
                  replace
                  aria-current={tab === "register" ? "page" : undefined}
                  className={cn(TAB)}
                >
                  {m.auth_tab_register()}
                </AppLink>
              </nav>
            ) : null}
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
