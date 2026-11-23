CREATE TABLE "feed_items" (
	"target_id" uuid NOT NULL,
	"post_id" text NOT NULL,
	"native_id" bigint NOT NULL,
	"posted_at" timestamp with time zone NOT NULL,
	"snapshot" jsonb NOT NULL,
	CONSTRAINT "feed_items_target_id_post_id_pk" PRIMARY KEY("target_id","post_id")
);
--> statement-breakpoint
CREATE TABLE "feed_seen" (
	"user_id" text NOT NULL,
	"post_id" text NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feed_seen_user_id_post_id_pk" PRIMARY KEY("user_id","post_id")
);
--> statement-breakpoint
CREATE TABLE "follow_targets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"key" text NOT NULL,
	"q" text NOT NULL,
	"raw" boolean DEFAULT false NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"high_water" bigint,
	"failures" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"polled_at" timestamp with time zone,
	"next_poll_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "follows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"target_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"q" text NOT NULL,
	"since_id" bigint,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "feed_items" ADD CONSTRAINT "feed_items_target_id_follow_targets_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."follow_targets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_seen" ADD CONSTRAINT "feed_seen_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_target_id_follow_targets_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."follow_targets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feed_items_recent_idx" ON "feed_items" USING btree ("target_id","native_id");--> statement-breakpoint
CREATE INDEX "feed_items_post_idx" ON "feed_items" USING btree ("post_id");--> statement-breakpoint
CREATE INDEX "feed_seen_at_idx" ON "feed_seen" USING btree ("seen_at");--> statement-breakpoint
CREATE UNIQUE INDEX "follow_targets_key_idx" ON "follow_targets" USING btree ("source","key");--> statement-breakpoint
CREATE INDEX "follow_targets_due_idx" ON "follow_targets" USING btree ("next_poll_at");--> statement-breakpoint
CREATE UNIQUE INDEX "follows_user_target_idx" ON "follows" USING btree ("user_id","target_id");--> statement-breakpoint
CREATE INDEX "follows_target_idx" ON "follows" USING btree ("target_id");