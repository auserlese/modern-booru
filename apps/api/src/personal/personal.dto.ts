import {
  apiErrorSchema,
  blacklistEntrySchema,
  blacklistSchema,
  collectionBatchResultSchema,
  collectionBatchSchema,
  collectionItemPageSchema,
  collectionItemSortSchema,
  collectionItemSchema,
  collectionListSchema,
  collectionSchema,
  createBlacklistEntrySchema,
  createCollectionSchema,
  createSavedSearchSchema,
  importLocalSchema,
  importResultSchema,
  MEMBERSHIP_MAX_POSTS,
  membershipSchema,
  renameCollectionSchema,
  renameSavedSearchSchema,
  savedSearchListSchema,
  savedSearchSchema,
  sourceIdSchema,
} from "@unibooru/schemas";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";

export class PersonalErrorDto extends createZodDto(apiErrorSchema) {}

const idSchema = z.string().min(1).max(60);

/** A collection id: a uuid, or `favorites` for the Account's own. */
const collectionIdSchema = z.union([z.literal("favorites"), z.uuid()]);

export class CollectionDto extends createZodDto(collectionSchema) {}
export class CollectionListDto extends createZodDto(collectionListSchema) {}
export class CreateCollectionDto extends createZodDto(createCollectionSchema) {}
export class RenameCollectionDto extends createZodDto(renameCollectionSchema) {}
export class CollectionParamsDto extends createZodDto(z.object({ id: collectionIdSchema })) {}
export class CollectionItemParamsDto extends createZodDto(
  z.object({ id: collectionIdSchema, postId: idSchema })
) {}
export class CollectionItemDto extends createZodDto(collectionItemSchema) {}
export class CollectionItemPageDto extends createZodDto(collectionItemPageSchema) {}
export class CollectionItemsQueryDto extends createZodDto(
  z.object({
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(30),
    sort: collectionItemSortSchema.default("newest"),
    source: sourceIdSchema.optional(),
  })
) {}
export class CollectionBatchDto extends createZodDto(collectionBatchSchema) {}
export class CollectionBatchResultDto extends createZodDto(collectionBatchResultSchema) {}
export class MembershipQueryDto extends createZodDto(
  z.object({
    postIds: z
      .string()
      .max(MEMBERSHIP_MAX_POSTS * 40)
      .transform((value) => value.split(",").filter(Boolean))
      .pipe(z.array(idSchema).max(MEMBERSHIP_MAX_POSTS)),
  })
) {}
export class MembershipDto extends createZodDto(membershipSchema) {}

export class BlacklistDto extends createZodDto(blacklistSchema) {}
export class BlacklistEntryDto extends createZodDto(blacklistEntrySchema) {}
export class CreateBlacklistEntryDto extends createZodDto(createBlacklistEntrySchema) {}
export class UuidParamsDto extends createZodDto(z.object({ id: z.uuid() })) {}

export class SavedSearchDto extends createZodDto(savedSearchSchema) {}
export class SavedSearchListDto extends createZodDto(savedSearchListSchema) {}
export class SavedSearchQueryDto extends createZodDto(
  z.object({ source: sourceIdSchema.optional() })
) {}
export class CreateSavedSearchDto extends createZodDto(createSavedSearchSchema) {}
export class RenameSavedSearchDto extends createZodDto(renameSavedSearchSchema) {}

export class ImportLocalDto extends createZodDto(importLocalSchema) {}
export class ImportResultDto extends createZodDto(importResultSchema) {}
