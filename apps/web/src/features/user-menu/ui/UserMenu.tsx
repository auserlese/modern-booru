import { Avatar, useAccount, useAuthActions } from "@/entities/account";
import { m } from "@/shared/i18n";
import { SlidersIcon } from "@/shared/ui/components/icons";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/shared/ui/primitives/menu";
import { AppLink } from "@/shared/ui/components/app-link";

/** The avatar menu for an Account, or a Log in link for a visitor. */
export function UserMenu() {
  const { account, isPending } = useAccount();
  const { logOut } = useAuthActions();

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
          <SlidersIcon size={16} />
        </AppLink>
        <AppLink
          to="/login"
          className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12.5px] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {m.user_login()}
        </AppLink>
        <AppLink
          to="/register"
          className="inline-flex h-8 items-center rounded-full bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground outline-none hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/50 max-[720px]:hidden"
        >
          {m.user_signup()}
        </AppLink>
      </div>
    );
  }

  return (
    <Menu>
      <MenuTrigger
        aria-label={m.user_menu_label({ name: account.username })}
        className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Avatar name={account.username} />
      </MenuTrigger>
      <MenuContent>
        <div className="px-2.5 py-2">
          <p className="text-sm font-medium">{account.username}</p>
          <p className="text-xs text-muted-foreground">{account.email}</p>
        </div>
        <MenuSeparator />
        <MenuItem render={<AppLink to="/collections/favorites" />}>{m.user_favorites()}</MenuItem>
        <MenuItem render={<AppLink to="/collections" />}>{m.user_collections()}</MenuItem>
        <MenuItem render={<AppLink to="/following" />}>{m.user_following()}</MenuItem>
        <MenuSeparator />
        <MenuItem render={<AppLink to="/settings" />}>{m.user_settings()}</MenuItem>
        <MenuItem
          onClick={() => {
            void logOut();
          }}
        >
          {m.user_logout()}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
