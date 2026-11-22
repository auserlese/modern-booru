import { z } from "zod";

/** Every Source the backend can read. Adding one here makes the registry in the API fail to compile until an adapter exists. */
export const sourceIdSchema = z.enum(["danbooru"]);
export type SourceId = z.infer<typeof sourceIdSchema>;

/** One thing a Source can do. The UI disables, never hides, what a Source lacks. */
export const capabilitySchema = z.enum([
  "favorite",
  "vote",
  "comment",
  "notes",
  "pools",
  "similar",
  "reverse_search",
]);
export type Capability = z.infer<typeof capabilitySchema>;

export const capabilities = capabilitySchema.options;

export const sourceInfoSchema = z.object({
  id: sourceIdSchema,
  name: z.string(),
  siteUrl: z.url(),
  /** Capabilities this Source supports through us right now. Anything not listed is unsupported. */
  capabilities: z.array(capabilitySchema),
});
export type SourceInfo = z.infer<typeof sourceInfoSchema>;

export const sourceListSchema = z.object({ items: z.array(sourceInfoSchema) });
export type SourceList = z.infer<typeof sourceListSchema>;
