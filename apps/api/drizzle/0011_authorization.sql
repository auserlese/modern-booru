CREATE TABLE "account_permission" (
	"account_id" text NOT NULL,
	"action" text NOT NULL,
	"resource" text NOT NULL,
	"effect" text NOT NULL,
	"conditions" jsonb,
	"expires_at" timestamp with time zone,
	"granted_by" text,
	"reason" text,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_permission_account_id_action_resource_pk" PRIMARY KEY("account_id","action","resource"),
	CONSTRAINT "account_permission_effect_check" CHECK ("account_permission"."effect" in ('allow', 'deny'))
);
--> statement-breakpoint
CREATE TABLE "account_role" (
	"account_id" text NOT NULL,
	"role_key" text NOT NULL,
	"expires_at" timestamp with time zone,
	"granted_by" text,
	"reason" text,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_role_account_id_role_key_pk" PRIMARY KEY("account_id","role_key")
);
--> statement-breakpoint
CREATE TABLE "admin_audit" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "admin_audit_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" text,
	"action" text NOT NULL,
	"target" text,
	"before" jsonb,
	"after" jsonb,
	"reason" text,
	"request_id" text
);
--> statement-breakpoint
CREATE TABLE "authz_version" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"version" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "authz_version_single_row" CHECK ("authz_version"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "instance_setting" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "role" (
	"key" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"system" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "role_permission" (
	"role_key" text NOT NULL,
	"action" text NOT NULL,
	"resource" text NOT NULL,
	"effect" text NOT NULL,
	"conditions" jsonb,
	CONSTRAINT "role_permission_role_key_action_resource_effect_pk" PRIMARY KEY("role_key","action","resource","effect"),
	CONSTRAINT "role_permission_effect_check" CHECK ("role_permission"."effect" in ('allow', 'deny'))
);
--> statement-breakpoint
ALTER TABLE "account_permission" ADD CONSTRAINT "account_permission_account_id_user_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_permission" ADD CONSTRAINT "account_permission_granted_by_user_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_role" ADD CONSTRAINT "account_role_account_id_user_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_role" ADD CONSTRAINT "account_role_role_key_role_key_fk" FOREIGN KEY ("role_key") REFERENCES "public"."role"("key") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_role" ADD CONSTRAINT "account_role_granted_by_user_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instance_setting" ADD CONSTRAINT "instance_setting_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_role_key_role_key_fk" FOREIGN KEY ("role_key") REFERENCES "public"."role"("key") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_role_role_idx" ON "account_role" USING btree ("role_key");--> statement-breakpoint
CREATE INDEX "admin_audit_at_idx" ON "admin_audit" USING btree ("at");--> statement-breakpoint
CREATE INDEX "admin_audit_actor_idx" ON "admin_audit" USING btree ("actor_id","at");--> statement-breakpoint
CREATE INDEX "admin_audit_action_idx" ON "admin_audit" USING btree ("action","at");--> statement-breakpoint
CREATE FUNCTION "admin_audit_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'admin_audit is append-only';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "admin_audit_no_update_delete" BEFORE UPDATE OR DELETE ON "admin_audit" FOR EACH ROW EXECUTE FUNCTION "admin_audit_append_only"();--> statement-breakpoint
CREATE TRIGGER "admin_audit_no_truncate" BEFORE TRUNCATE ON "admin_audit" FOR EACH STATEMENT EXECUTE FUNCTION "admin_audit_append_only"();--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON "admin_audit" FROM CURRENT_USER;--> statement-breakpoint
INSERT INTO "authz_version" ("id", "version") VALUES (1, 0);--> statement-breakpoint
INSERT INTO "role" ("key", "name", "system") VALUES
	('owner', 'Owner', true),
	('admin', 'Admin', true),
	('moderator', 'Moderator', true),
	('member', 'Member', true);--> statement-breakpoint
INSERT INTO "role_permission" ("role_key", "action", "resource", "effect") VALUES
	('member', 'use', 'personal-data', 'allow'),
	('member', 'refresh', 'catalog', 'allow'),
	('moderator', 'read', 'account', 'allow'),
	('moderator', 'read', 'role', 'allow'),
	('admin', 'view-unrestricted', 'content', 'allow'),
	('admin', 'read', 'settings', 'allow'),
	('admin', 'write', 'settings', 'allow'),
	('admin', 'read', 'account', 'allow'),
	('admin', 'read', 'role', 'allow'),
	('admin', 'assign', 'role', 'allow'),
	('admin', 'grant', 'permission', 'allow'),
	('admin', 'read', 'audit', 'allow'),
	('owner', 'view-unrestricted', 'content', 'allow'),
	('owner', 'read', 'settings', 'allow'),
	('owner', 'write', 'settings', 'allow'),
	('owner', 'read', 'account', 'allow'),
	('owner', 'read', 'role', 'allow'),
	('owner', 'assign', 'role', 'allow'),
	('owner', 'assign-owner', 'role', 'allow'),
	('owner', 'grant', 'permission', 'allow'),
	('owner', 'read', 'audit', 'allow');
