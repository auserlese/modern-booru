import { z } from "zod";

/** Liveness plus the state of each backing service, so a screen can say what is down. */
export const healthStatusSchema = z.enum(["ok", "degraded"]);

export const serviceStatusSchema = z.enum(["up", "down"]);

export const healthResponseSchema = z.object({
  status: healthStatusSchema,
  services: z.object({
    postgres: serviceStatusSchema,
    redis: serviceStatusSchema,
  }),
  time: z.iso.datetime(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
