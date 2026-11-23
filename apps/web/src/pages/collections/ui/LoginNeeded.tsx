import { Link } from "react-router";

import { m } from "@/shared/i18n";
import { buttonVariants } from "@/shared/ui/primitives/button";

export function LoginNeeded() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <p className="text-base font-medium">{m.collections_login_title()}</p>
      <p className="text-muted-foreground">{m.collections_login_body()}</p>
      <Link
        to="/login"
        className={buttonVariants()}
      >
        {m.user_login()}
      </Link>
    </div>
  );
}
