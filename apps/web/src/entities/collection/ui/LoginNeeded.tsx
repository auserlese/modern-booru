import { useLocation } from "react-router";

import { m } from "~/shared/i18n";
import { withReturnTo } from "~/shared/lib/return-to";
import { buttonVariants } from "~/shared/ui/primitives/button";
import { AppLink } from "~/shared/ui/components/app-link";

/** What a visitor sees where an Account's Collections would be: why they need one, and the way in. */
export function LoginNeeded() {
  const location = useLocation();

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <p className="text-base font-medium">{m.collections_login_title()}</p>
      <p className="text-muted-foreground">{m.collections_login_body()}</p>
      <div className="mt-1 flex items-center gap-2">
        <AppLink
          to={withReturnTo("/login", location)}
          className={buttonVariants()}
        >
          {m.user_login()}
        </AppLink>
        <AppLink
          to={withReturnTo("/register", location)}
          className={buttonVariants({ variant: "outline" })}
        >
          {m.user_signup()}
        </AppLink>
      </div>
    </div>
  );
}
