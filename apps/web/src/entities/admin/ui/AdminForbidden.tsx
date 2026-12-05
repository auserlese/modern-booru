import type { AppAbility } from "@unibooru/schemas";
import { LuLock } from "react-icons/lu";

import { m } from "~/shared/i18n";
import { AppLink } from "~/shared/ui/components/app-link";
import { buttonVariants } from "~/shared/ui/primitives/button";

import { type AdminSection, permittedSections } from "../model/sections";

/**
 * The page a direct visit gets without the permission: what is missing, who can give it, and the parts of Admin
 * the viewer can open instead. A visitor who is not logged in is sent to log in first.
 */
export function AdminForbidden({
  section,
  ability,
  signedIn,
  loginHref,
}: {
  section: AdminSection | null;
  ability: AppAbility;
  signedIn: boolean;
  loginHref: string;
}) {
  const elsewhere = permittedSections(ability).filter((other) => other.id !== section?.id);

  return (
    <div
      role="alert"
      className="flex max-w-md flex-col items-start gap-4 py-10 md:py-16"
    >
      <span
        aria-hidden
        className="flex size-10 items-center justify-center rounded-full border border-border-strong text-muted-foreground"
      >
        <LuLock size={18} />
      </span>
      <div className="flex flex-col gap-1.5">
        <h2 className="text-xl font-semibold tracking-[-0.01em] text-balance">
          {section ? m.admin_forbidden_title_section({ section: section.label() }) : m.admin_forbidden_title()}
        </h2>
        <p className="text-sm text-pretty text-muted-foreground">
          {!signedIn
            ? m.admin_forbidden_signed_out()
            : section
              ? m.admin_forbidden_body_section({ permission: `${section.subject}:${section.action}` })
              : m.admin_forbidden_body()}
        </p>
      </div>
      {!signedIn ? (
        <AppLink
          to={loginHref}
          className={buttonVariants({ className: "pointer-coarse:h-11" })}
        >
          {m.user_login()}
        </AppLink>
      ) : elsewhere.length > 0 ? (
        <nav
          aria-label={m.admin_forbidden_elsewhere()}
          className="flex flex-col gap-2"
        >
          <p className="text-xs text-subtle">{m.admin_forbidden_elsewhere()}</p>
          <ul className="flex flex-wrap gap-2">
            {elsewhere.map((other) => (
              <li key={other.id}>
                <AppLink
                  to={other.href}
                  className={buttonVariants({ variant: "outline", className: "pointer-coarse:h-11" })}
                >
                  {other.label()}
                </AppLink>
              </li>
            ))}
          </ul>
        </nav>
      ) : (
        <AppLink
          to="/"
          className={buttonVariants({ variant: "outline", className: "pointer-coarse:h-11" })}
        >
          {m.admin_forbidden_home()}
        </AppLink>
      )}
    </div>
  );
}
