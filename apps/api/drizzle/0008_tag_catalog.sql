CREATE TABLE "tags" (
	"source" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"post_count" integer NOT NULL,
	"source_category" text,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tags_source_name_pk" PRIMARY KEY("source","name")
);
