import { useOutletContext } from "react-router";

/** What the Admin layout hands every section: who is looking, and where logging in returns to. */
export type AdminOutletContext = { signedIn: boolean; loginHref: string };

export const useAdminOutlet = () => useOutletContext<AdminOutletContext>();
