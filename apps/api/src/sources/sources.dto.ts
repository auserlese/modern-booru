import {
  apiErrorSchema,
  moreFromArtistSchema,
  noteListSchema,
  poolPageSchema,
  poolPostsSchema,
  poolSchema,
  reverseSearchSchema,
  similarPostsSchema,
  postPageSchema,
  postSchema,
  sourceIdSchema,
  showcaseSchema,
  sourceListSchema,
  tagCategorySchema,
  tagListSchema,
  tagSchema,
} from "@unibooru/schemas";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export class SourceListDto extends createZodDto(sourceListSchema) {}
export class PostDto extends createZodDto(postSchema) {}
export class PostPageDto extends createZodDto(postPageSchema) {}
export class ShowcaseDto extends createZodDto(showcaseSchema) {}
export class TagDto extends createZodDto(tagSchema) {}
export class TagListDto extends createZodDto(tagListSchema) {}

/** The category the Tag catalog holds for a name; null when it does not know the name. */
export class TagCategoryDto extends createZodDto(
  z.object({ category: tagCategorySchema.nullable() })
) {}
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

export class PostNeighborsQueryDto extends createZodDto(
  z.object({
    q: z.string().max(500).default(""),
    /** Send `q` to the Source untouched, in its own syntax. */
    raw: z.stringbool().default(false),
  })
) {}

export class ShowcaseQueryDto extends createZodDto(
  z.object({ source: sourceIdSchema.default("danbooru") })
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

export class PoolDto extends createZodDto(poolSchema) {}
export class PoolPageDto extends createZodDto(poolPageSchema) {}
export class PoolPostsDto extends createZodDto(poolPostsSchema) {}
export class NoteListDto extends createZodDto(noteListSchema) {}
export class SimilarPostsDto extends createZodDto(similarPostsSchema) {}
export class MoreFromArtistDto extends createZodDto(moreFromArtistSchema) {}
export class ReverseSearchDto extends createZodDto(reverseSearchSchema) {}

export class ListPoolsQueryDto extends createZodDto(
  z.object({
    source: sourceIdSchema.default("danbooru"),
    q: z.string().max(100).default(""),
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(DEFAULT_PAGE_SIZE),
  })
) {}

export class PoolParamsDto extends createZodDto(z.object({ id: z.string().min(1).max(100) })) {}

export class PoolPostsQueryDto extends createZodDto(
  z.object({
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  })
) {}

export class RelatedQueryDto extends createZodDto(
  z.object({ limit: z.coerce.number().int().min(1).max(40).default(12) })
) {}
