import type {
  zAddBlacklistEntryResponse,
  zAddCollectionItemResponse,
  zCreateSavedSearchResponse,
  zGetPostActionsResponse,
  zGetPostResponse,
  zGetTagResponse,
  zListCollectionItemsResponse,
  zListCollectionsResponse,
  zListCommentsResponse,
  zListPostsResponse,
  zListCredentialsResponse,
  zListSourcesResponse,
} from "@nocturne/api-client";
import type { z } from "zod";

// The wire models, named once. They are inferred from the generated schemas, never written by hand.
export type Post = z.infer<typeof zGetPostResponse>;
export type PostPage = z.infer<typeof zListPostsResponse>;
export type Tag = z.infer<typeof zGetTagResponse>;
export type TagCategory = Tag["category"];
export type Rendition = Post["renditions"]["thumb"][number];
export type SourceInfo = z.infer<typeof zListSourcesResponse>["items"][number];
export type SourceId = SourceInfo["id"];
export type Capability = SourceInfo["capabilities"][number];
export type CredentialStatus = z.infer<typeof zListCredentialsResponse>["items"][number];
export type Collection = z.infer<typeof zListCollectionsResponse>["items"][number];
export type CollectionItem = z.infer<typeof zAddCollectionItemResponse>;
export type CollectionItemPage = z.infer<typeof zListCollectionItemsResponse>;
export type BlacklistEntry = z.infer<typeof zAddBlacklistEntryResponse>;
export type SavedSearch = z.infer<typeof zCreateSavedSearchResponse>;
export type PostActions = z.infer<typeof zGetPostActionsResponse>["actions"][string];
export type Sync = NonNullable<PostActions["favorite"]>["sync"];
export type SyncState = Sync["state"];
export type VoteValue = NonNullable<PostActions["vote"]>["value"];
export type PostComment = z.infer<typeof zListCommentsResponse>["items"][number];
