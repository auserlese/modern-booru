import type {
  zAddBlacklistEntryResponse,
  zAddCollectionItemResponse,
  zCreateFollowResponse,
  zCreateSavedSearchResponse,
  zGetFeedResponse,
  zGetFeedSummaryResponse,
  zGetForYouResponse,
  zGetTasteResponse,
  zListHistoryResponse,
  zSetVoteBody,
  zGetPostActionsResponse,
  zGetPoolResponse,
  zEnsureStoryboardResponse,
  zGetPostDetailResponse,
  zGetPostResponse,
  zGetTagResponse,
  zListCollectionItemsResponse,
  zListCollectionsResponse,
  zListCommentsResponse,
  zListMoreFromArtistResponse,
  zListNotesResponse,
  zListPoolPostsResponse,
  zListPoolsResponse,
  zListPostsResponse,
  zListSimilarPostsResponse,
  zReverseSearchPostResponse,
  zConnectCredentialResponse,
  zListSourcesResponse,
} from "@unibooru/api-client";
import type { z } from "zod";

// The wire models, named once. They are inferred from the generated schemas, never written by hand.
export type Post = z.infer<typeof zGetPostResponse>;
export type Storyboard = z.infer<typeof zEnsureStoryboardResponse>;
export type PostDetail = z.infer<typeof zGetPostDetailResponse>;
export type PostPage = z.infer<typeof zListPostsResponse>;
/** A Post as a grid tile draws it, with the viewer's own heart and Vote. */
export type PostCard = PostPage["items"][number];
export type TagCount = PostPage["tagCounts"][number];
export type PostCardMine = NonNullable<PostCard["mine"]>;
/** What a tile draws of a Post; a whole Post and a card both fit it. */
export type PostTile = Omit<PostCard, "mine">;
export type Tag = z.infer<typeof zGetTagResponse>;
export type TagCategory = Tag["category"];
export type Rating = Post["rating"];
export type Rendition = Post["renditions"]["thumb"][number];
export type SourceInfo = z.infer<typeof zListSourcesResponse>["items"][number];
export type SourceId = SourceInfo["id"];
export type Capability = SourceInfo["capabilities"][number];
export type CredentialStatus = z.infer<typeof zConnectCredentialResponse>;
export type Collection = z.infer<typeof zListCollectionsResponse>["items"][number];
export type CollectionItem = z.infer<typeof zAddCollectionItemResponse>;
export type CollectionItemPage = z.infer<typeof zListCollectionItemsResponse>;
export type BlacklistEntry = z.infer<typeof zAddBlacklistEntryResponse>;
export type SavedSearch = z.infer<typeof zCreateSavedSearchResponse>;
export type PostActions = z.infer<typeof zGetPostActionsResponse>["actions"][string];
export type Sync = NonNullable<PostActions["favorite"]>["sync"];
export type SyncState = Sync["state"];
export type VoteValue = NonNullable<PostActions["vote"]>["value"];
export type VoteReason = NonNullable<z.infer<typeof zSetVoteBody>["reason"]>;
export type PostComment = z.infer<typeof zListCommentsResponse>["items"][number];
export type Follow = z.infer<typeof zCreateFollowResponse>;
export type FollowKind = Follow["kind"];
export type FeedPage = z.infer<typeof zGetFeedResponse>;
export type FeedItem = FeedPage["items"][number];
export type FeedSummary = z.infer<typeof zGetFeedSummaryResponse>;
export type Pool = z.infer<typeof zGetPoolResponse>;
export type PoolPage = z.infer<typeof zListPoolsResponse>;
export type PoolPosts = z.infer<typeof zListPoolPostsResponse>;
export type Note = z.infer<typeof zListNotesResponse>["items"][number];
export type SimilarPosts = z.infer<typeof zListSimilarPostsResponse>;
export type MoreFromArtist = z.infer<typeof zListMoreFromArtistResponse>;
export type ReverseSearch = z.infer<typeof zReverseSearchPostResponse>;
export type ReverseMatch = ReverseSearch["items"][number];
export type ForYouPage = z.infer<typeof zGetForYouResponse>;
export type ForYouItem = ForYouPage["items"][number];
export type TasteProfile = z.infer<typeof zGetTasteResponse>;
export type TasteTag = TasteProfile["likes"][number];
export type TasteAffinity = TasteTag;
export type TasteGroup = Exclude<keyof TasteProfile["leaders"], "voiceActor">;
export type TastePair = TasteProfile["pairs"][number];
export type HistoryStatus = z.infer<typeof zListHistoryResponse>["items"][number];
export type HistoryKind = HistoryStatus["kinds"][number];
