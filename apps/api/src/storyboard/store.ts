import { readFile } from "node:fs/promises";

import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";

import { type StoryboardLayout, storyboardLayoutSchema } from "./layout";
import { manifestKey } from "./state";

/** Where sprites and their manifests live. The manifest is written last, so its presence means the sprite is whole. */
export type StoryboardStore = {
  getManifest(key: string): Promise<StoryboardLayout | null>;
  putSprite(key: string, file: string): Promise<void>;
  putManifest(key: string, layout: StoryboardLayout): Promise<void>;
};

export type S3StoreOptions = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
};

const missing = (error: unknown, ...names: string[]) =>
  error instanceof S3ServiceException &&
  (names.includes(error.name) || error.$metadata.httpStatusCode === 404);

export class S3StoryboardStore implements StoryboardStore {
  private readonly client: S3Client;
  private bucketReady: Promise<void> | null = null;

  constructor(private readonly options: S3StoreOptions) {
    this.client = new S3Client({
      endpoint: options.endpoint,
      region: options.region,
      forcePathStyle: options.forcePathStyle,
      credentials: { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey },
    });
  }

  /** Creates the bucket the first time something is written; a fresh SeaweedFS has none. Safe to race. */
  private ensureBucket(): Promise<void> {
    this.bucketReady ??= (async () => {
      const Bucket = this.options.bucket;

      try {
        await this.client.send(new HeadBucketCommand({ Bucket }));
      } catch (error) {
        if (!missing(error, "NotFound", "NoSuchBucket")) {
          throw error;
        }

        try {
          await this.client.send(new CreateBucketCommand({ Bucket }));
        } catch (createError) {
          if (
            !(createError instanceof S3ServiceException) ||
            !["BucketAlreadyOwnedByYou", "BucketAlreadyExists"].includes(createError.name)
          ) {
            throw createError;
          }
        }
      }
    })().catch((error: unknown) => {
      this.bucketReady = null;
      throw error;
    });

    return this.bucketReady;
  }

  async getManifest(key: string): Promise<StoryboardLayout | null> {
    try {
      const answer = await this.client.send(
        new GetObjectCommand({ Bucket: this.options.bucket, Key: manifestKey(key) })
      );
      const parsed = storyboardLayoutSchema.safeParse(
        JSON.parse((await answer.Body?.transformToString()) ?? "")
      );

      return parsed.success ? parsed.data : null;
    } catch (error) {
      if (missing(error, "NoSuchKey", "NoSuchBucket") || error instanceof SyntaxError) {
        return null;
      }

      throw error;
    }
  }

  async putSprite(key: string, file: string): Promise<void> {
    await this.ensureBucket();
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.options.bucket,
        Key: key,
        Body: await readFile(file),
        ContentType: "image/jpeg",
      })
    );
  }

  async putManifest(key: string, layout: StoryboardLayout): Promise<void> {
    await this.ensureBucket();
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.options.bucket,
        Key: manifestKey(key),
        Body: JSON.stringify(layout),
        ContentType: "application/json",
      })
    );
  }
}

export class MemoryStoryboardStore implements StoryboardStore {
  readonly sprites = new Map<string, Buffer>();
  readonly manifests = new Map<string, StoryboardLayout>();

  getManifest(key: string) {
    return Promise.resolve(this.manifests.get(key) ?? null);
  }

  async putSprite(key: string, file: string) {
    this.sprites.set(key, await readFile(file));
  }

  putManifest(key: string, layout: StoryboardLayout) {
    this.manifests.set(key, layout);

    return Promise.resolve();
  }
}
