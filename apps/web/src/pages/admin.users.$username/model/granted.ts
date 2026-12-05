import { m } from "~/shared/i18n";
import { formatDate } from "~/shared/lib/format";

/** Who gave a role or grant and when; the API sends an Account id, shown as a name when the list has it. */
export function grantedLine(
  row: { grantedBy: string | null; grantedAt: string },
  usernameOf: (id: string | null) => string | null
): string {
  const when = formatDate(row.grantedAt);

  if (row.grantedBy === null) {
    return m.admin_granted_system({ when });
  }

  return m.admin_granted_by({ who: usernameOf(row.grantedBy) ?? m.admin_someone_lower(), when });
}
