import {
  apiErrorSchema,
  confirmAdultSchema,
  meSchema,
  preferencesSchema,
  preferencesStateSchema,
} from "@nocturne/schemas";
import { createZodDto } from "nestjs-zod";

export class MeDto extends createZodDto(meSchema) {}
export class PreferencesDto extends createZodDto(preferencesSchema) {}
export class PreferencesStateDto extends createZodDto(preferencesStateSchema) {}
export class ConfirmAdultDto extends createZodDto(confirmAdultSchema) {}
export class AccountErrorDto extends createZodDto(apiErrorSchema) {}
