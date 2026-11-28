CREATE TABLE "for_you_picks" (
	"account_id" text NOT NULL,
	"post_id" text NOT NULL,
	"source" text NOT NULL,
	"explore" boolean NOT NULL,
	"served_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "for_you_picks_account_id_post_id_pk" PRIMARY KEY("account_id","post_id")
);
--> statement-breakpoint
ALTER TABLE "post_actions" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "for_you_picks" ADD CONSTRAINT "for_you_picks_account_id_user_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;