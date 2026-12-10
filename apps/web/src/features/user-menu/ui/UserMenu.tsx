import {
  LuBadgeInfo,
  LuHeart,
  LuLibrary,
  LuLogOut,
  LuSettings,
  LuShieldCheck,
  LuSlidersHorizontal,
} from "react-icons/lu";
import { Avatar, useAccount, useAuthActions } from "~/entities/account";
import { permittedSections, useAdminAbility } from "~/entities/admin";
import { useLocation } from "react-router";
import { useCapture } from "~/shared/analytics";
import { withReturnTo } from "~/shared/lib/return-to";
import { m } from "~/shared/i18n";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/shared/ui/primitives/dropdown-menu";
import { AppLink } from "~/shared/ui/components/app-link";

/** The avatar menu for an Account, or a Log in link for a visitor. */
export function UserMenu() {
  const { account, isPending } = useAccount();
  const capture = useCapture();
  const { logOut } = useAuthActions();
  const location = useLocation();
  const adminHome = permittedSections(useAdminAbility({ enabled: account !== null }).ability)[0];

  if (isPending) {
    return <span className="size-8" />;
  }

  if (!account) {
    return (
      <div className="flex items-center gap-1.5">
        <AppLink
          to="/settings"
          aria-label={m.settings_open()}
          title={m.settings_open()}
          className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <LuSlidersHorizontal size={16} />
        </AppLink>
        <AppLink
          to="/about"
          aria-label={m.about_open()}
          title={m.about_open()}
          className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 max-[900px]:hidden"
        >
          <LuBadgeInfo size={16} />
        </AppLink>
        <AppLink
          to={withReturnTo("/login", location)}
          className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12.5px] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {m.user_login()}
        </AppLink>
        <AppLink
          to={withReturnTo("/register", location)}
          className="inline-flex h-8 items-center rounded-full bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground outline-none hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/50 max-[900px]:hidden"
        >
          {m.user_signup()}
        </AppLink>
      </div>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={m.user_menu_label({ name: account.username })}
        className="ph-no-capture rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Avatar name={account.username} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-52"
      >
        <div className="ph-no-capture px-2.5 py-2">
          <p className="text-sm font-medium">{account.username}</p>
          <p className="text-xs text-muted-foreground">{account.email}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<AppLink to="/collections/favorites" />}>
          <LuHeart />
          {m.user_favorites()}
        </DropdownMenuItem>
        <DropdownMenuItem render={<AppLink to="/collections" />}>
          <LuLibrary />
          {m.user_collections()}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<AppLink to="/settings" />}>
          <LuSettings />
          {m.user_settings()}
        </DropdownMenuItem>
        {adminHome ? (
          <DropdownMenuItem render={<AppLink to={adminHome.href} />}>
            <LuShieldCheck />
            {m.admin_open()}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem render={<AppLink to="/about" />}>
          <LuBadgeInfo />
          {m.about_user_menu()}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => {
            capture("auth:session_end");
            void logOut();
          }}
        >
          <LuLogOut />
          {m.user_logout()}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
