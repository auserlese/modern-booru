import { Link, useNavigate } from "react-router";

import { Avatar, useAccount, useAuthActions } from "@/entities/account";
import { m } from "@/shared/i18n";
import { buttonVariants } from "@/shared/ui/primitives/button";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/shared/ui/primitives/menu";

/** The avatar menu for an Account, or a Log in link for a visitor. */
export function UserMenu({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { account, isPending } = useAccount();
  const { logOut } = useAuthActions();
  const navigate = useNavigate();

  if (isPending) {
    return <span className="size-8" />;
  }

  if (!account) {
    return (
      <Link
        to="/login"
        className={buttonVariants({ variant: "outline" })}
      >
        {m.user_login()}
      </Link>
    );
  }

  const soon = m.user_soon();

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
        <MenuItem
          onClick={() => {
            void navigate("/collections/favorites");
          }}
        >
          {m.user_favorites()}
        </MenuItem>
        <MenuItem
          onClick={() => {
            void navigate("/collections");
          }}
        >
          {m.user_collections()}
        </MenuItem>
        <MenuItem
          disabled
          title={soon}
        >
          <span>{m.user_following()}</span>
          <span className="ml-auto text-xs text-muted-foreground">{soon}</span>
        </MenuItem>
        <MenuSeparator />
        <MenuItem onClick={onOpenSettings}>{m.user_settings()}</MenuItem>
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
