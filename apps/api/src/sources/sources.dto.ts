import {
  apiErrorSchema,
  postPageSchema,
  postSchema,
  sourceIdSchema,
  sourceListSchema,
  tagListSchema,
  tagSchema,
} from "@nocturne/schemas";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export class SourceListDto extends createZodDto(sourceListSchema) {}
export class PostDto extends createZodDto(postSchema) {}
export class PostPageDto extends createZodDto(postPageSchema) {}
export class TagDto extends createZodDto(tagSchema) {}
export class TagListDto extends createZodDto(tagListSchema) {}
export class ApiErrorDto extends createZodDto(apiErrorSchema) {}

export class ListPostsQueryDto extends createZodDto(
  z.object({
    source: sourceIdSchema.default("danbooru"),
    q: z.string().max(500).default(""),
    /** Send `q` to the Source untouched, in its own syntax. */
    raw: z.stringbool().default(false),
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  })
) {}

export class PostParamsDto extends createZodDto(z.object({ id: z.string().min(1).max(100) })) {}

export class TagQueryDto extends createZodDto(
  z.object({ source: sourceIdSchema.default("danbooru") })
) {}

export class TagParamsDto extends createZodDto(z.object({ name: z.string().min(1).max(200) })) {}

export class AutocompleteQueryDto extends createZodDto(
  z.object({
    source: sourceIdSchema.default("danbooru"),
    q: z.string().min(1).max(100),
    limit: z.coerce.number().int().min(1).max(20).default(10),
  })
) {}
