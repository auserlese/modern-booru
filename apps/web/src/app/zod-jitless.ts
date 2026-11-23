import { z } from "zod/v4";

// Zod otherwise probes for `new Function` support, which the production CSP (no unsafe-eval) reports as a
// violation. Schemas read the flag when they are built, and a bundler may build them before the entry runs, so the
// flag is set here, in the one module every `import ... from "zod"` resolves to (see the alias in vite.config.ts).
z.config({ jitless: true });

export * from "zod/v4";
export { z, z as default };
