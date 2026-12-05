import { useAdminAbility } from "../model/queries";
import { type AdminSectionId, sectionById } from "../model/sections";
import { useAdminOutlet } from "../model/outlet";
import { AdminForbidden } from "./AdminForbidden";

/** Renders a section for a viewer whose ability opens it, its skeleton while that is unknown, and the 403 page otherwise. */
export function SectionGate({
  section,
  skeleton,
  children,
}: {
  section: AdminSectionId;
  skeleton: React.ReactNode;
  children: React.ReactNode;
}) {
  const { signedIn, loginHref } = useAdminOutlet();
  const { ability, isPending } = useAdminAbility();
  const current = sectionById(section);

  if (isPending) {
    return skeleton;
  }

  if (!ability.can(current.action, current.subject)) {
    return (
      <AdminForbidden
        section={current}
        ability={ability}
        signedIn={signedIn}
        loginHref={loginHref}
      />
    );
  }

  return children;
}
