import { createContext, useContext } from "react";

/** The per-response CSP nonce, provided by `entry.server`. The browser hides it from the DOM, so on the client it is absent. */
export const NonceContext = createContext<string | undefined>(undefined);

export const useNonce = () => useContext(NonceContext);
