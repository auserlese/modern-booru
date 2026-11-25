import { m } from "@/shared/i18n";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { AppLink } from "@/shared/ui/components/app-link";

export function LoginNeeded() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <p className="text-base font-medium">{m.collections_login_title()}</p>
      <p className="text-muted-foreground">{m.collections_login_body()}</p>
      <AppLink
        to="/login"
        className={buttonVariants()}
      >
        {m.user_login()}
      </AppLink>
    </div>
  );
}
