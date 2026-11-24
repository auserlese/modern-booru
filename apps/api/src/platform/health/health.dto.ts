import { healthResponseSchema } from "@nocturne/schemas";
import { createZodDto } from "nestjs-zod";

export class HealthResponseDto extends createZodDto(healthResponseSchema) {}
