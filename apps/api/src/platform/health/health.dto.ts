import { healthResponseSchema } from "@unibooru/schemas";
import { createZodDto } from "nestjs-zod";

export class HealthResponseDto extends createZodDto(healthResponseSchema) {}
