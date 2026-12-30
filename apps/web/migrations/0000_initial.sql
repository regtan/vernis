CREATE TABLE `comment` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`version_no` integer NOT NULL,
	`user_id` text,
	`guest_hash` text,
	`author_name` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`work_id`,`version_no`) REFERENCES `work_version`(`work_id`,`version_no`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "comment_author_length" CHECK(instr("comment"."author_name", char(0)) = 0 AND length("comment"."author_name") BETWEEN 1 AND 30),
	CONSTRAINT "comment_body_length" CHECK(instr("comment"."body", char(0)) = 0 AND length("comment"."body") BETWEEN 1 AND 1000),
	CONSTRAINT "comment_actor" CHECK("comment"."user_id" IS NULL OR "comment"."guest_hash" IS NULL)
);
--> statement-breakpoint
CREATE INDEX `idx_comment_work` ON `comment` (`work_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `idx_comment_guest` ON `comment` (`guest_hash`,`created_at`);--> statement-breakpoint
CREATE TABLE `invitation` (
	`id` text PRIMARY KEY NOT NULL,
	`code_hash` text NOT NULL,
	`code_hint` text NOT NULL,
	`issued_by` text,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`used_by` text,
	`revoked_at` integer,
	FOREIGN KEY (`issued_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`used_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invitation_code_hash_unique` ON `invitation` (`code_hash`);--> statement-breakpoint
CREATE INDEX `idx_invitation_issuer` ON `invitation` (`issued_by`,`created_at`);--> statement-breakpoint
CREATE TABLE `reaction` (
	`work_id` text NOT NULL,
	`actor_key` text NOT NULL,
	`emoji` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`work_id`, `actor_key`, `emoji`),
	FOREIGN KEY (`work_id`) REFERENCES `work`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "reaction_emoji" CHECK("reaction"."emoji" IN ('like','love','fire','laugh','think','eyes'))
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE `work` (
	`id` text PRIMARY KEY NOT NULL,
	`share_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`title` text NOT NULL,
	`next_version_no` integer DEFAULT 2 NOT NULL,
	`hidden_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "work_title_length" CHECK(instr("work"."title", char(0)) = 0 AND length("work"."title") BETWEEN 1 AND 100)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `work_share_id_unique` ON `work` (`share_id`);--> statement-breakpoint
CREATE INDEX `idx_work_owner` ON `work` (`owner_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `work_version` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`version_no` integer NOT NULL,
	`content_key` text NOT NULL,
	`byte_size` integer NOT NULL,
	`created_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`work_id`) REFERENCES `work`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "positive_version" CHECK(typeof("work_version"."version_no") = 'integer' AND "work_version"."version_no" >= 1),
	CONSTRAINT "version_size" CHECK(typeof("work_version"."byte_size") = 'integer' AND "work_version"."byte_size" BETWEEN 1 AND 5242880)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `work_version_content_key_unique` ON `work_version` (`content_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `work_version_number` ON `work_version` (`work_id`,`version_no`);--> statement-breakpoint
CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_account_user` ON `account` (`user_id`);--> statement-breakpoint
CREATE TABLE `rate_limit` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`count` integer NOT NULL,
	`last_request` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rate_limit_key_unique` ON `rate_limit` (`key`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `idx_session_user` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`username` text,
	`display_username` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `user_username_unique` ON `user` (`username`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_verification_identifier` ON `verification` (`identifier`);