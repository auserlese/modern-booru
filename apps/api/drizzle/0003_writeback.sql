CREATE TABLE "credentials" (
	"account_id" text NOT NULL,
	"source" text NOT NULL,
	"user_label" text NOT NULL,
	"ciphertext" "bytea" NOT NULL,
	"nonce" "bytea" NOT NULL,
	"key_version" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"last_used_at" timestamp,
	"verified_at" timestamp NOT NULL,
	CONSTRAINT "credentials_account_id_source_pk" PRIMARY KEY("account_id","source")
);
--> statement-breakpoint
CREATE TABLE "post_actions" (
	"account_id" text NOT NULL,
	"post_id" text NOT NULL,
	"kind" text NOT NULL,
	"source" text NOT NULL,
	"value" smallint NOT NULL,
	"synced_value" smallint,
	"sync_state" text NOT NULL,
	"sync_reason" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"synced_at" timestamp,
	CONSTRAINT "post_actions_account_id_post_id_kind_pk" PRIMARY KEY("account_id","post_id","kind")
);
--> statement-breakpoint
ALTER TABLE "credentials" ADD CONSTRAINT "credentials_account_id_user_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_actions" ADD CONSTRAINT "post_actions_account_id_user_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "post_actions_sync_idx" ON "post_actions" USING btree ("account_id","source","sync_state");