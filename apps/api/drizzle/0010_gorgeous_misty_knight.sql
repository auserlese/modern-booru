CREATE TABLE "catalog_sweeps" (
	"source" text PRIMARY KEY NOT NULL,
	"cursor" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_progress_at" timestamp with time zone DEFAULT now() NOT NULL,
	"pages_done" integer DEFAULT 0 NOT NULL,
	"status" text NOT NULL,
	"next_run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text
);
