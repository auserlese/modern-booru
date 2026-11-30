CREATE TABLE "history_imports" (
	"account_id" text NOT NULL,
	"source" text NOT NULL,
	"state" text NOT NULL,
	"kind_index" integer DEFAULT 0 NOT NULL,
	"cursor" text,
	"read" integer DEFAULT 0 NOT NULL,
	"total" integer,
	"pass_started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"next_run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"keep_synced" boolean DEFAULT true NOT NULL,
	"last_error" text,
	CONSTRAINT "history_imports_account_id_source_pk" PRIMARY KEY("account_id","source")
);
--> statement-breakpoint
ALTER TABLE "post_actions" ADD COLUMN "origin" text DEFAULT 'local' NOT NULL;--> statement-breakpoint
ALTER TABLE "post_actions" ADD COLUMN "import_seen_at" timestamp;--> statement-breakpoint
ALTER TABLE "history_imports" ADD CONSTRAINT "history_imports_account_id_user_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "history_imports_due_idx" ON "history_imports" USING btree ("state","next_run_at");