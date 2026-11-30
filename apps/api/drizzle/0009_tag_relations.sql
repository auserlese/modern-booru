CREATE TABLE "tag_relations" (
	"source" text NOT NULL,
	"kind" text NOT NULL,
	"antecedent" text NOT NULL,
	"consequent" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tag_relations_source_kind_antecedent_consequent_pk" PRIMARY KEY("source","kind","antecedent","consequent")
);
