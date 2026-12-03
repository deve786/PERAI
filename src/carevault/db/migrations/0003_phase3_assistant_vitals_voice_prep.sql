CREATE TABLE `chat_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`thread_id` text NOT NULL,
	`role` text NOT NULL,
	`content` text DEFAULT '' NOT NULL,
	`tool_name` text,
	`tool_args_json` text,
	`tool_result_json` text,
	`citations_json` text,
	`feedback` text,
	`model` text,
	`tokens_in` integer,
	`tokens_out` integer,
	`error` text,
	FOREIGN KEY (`thread_id`) REFERENCES `chat_threads`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `chat_messages_thread_idx` ON `chat_messages` (`thread_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `chat_threads` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`profile_id` text NOT NULL,
	`title` text DEFAULT 'New chat' NOT NULL,
	`pinned` integer DEFAULT false NOT NULL,
	`last_message_at` text,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `chat_threads_profile_idx` ON `chat_threads` (`profile_id`,`last_message_at`);--> statement-breakpoint
CREATE TABLE `doctor_summaries` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`profile_id` text NOT NULL,
	`file_path` text NOT NULL,
	`options_json` text DEFAULT '{}' NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `doctor_summaries_profile_idx` ON `doctor_summaries` (`profile_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `symptom_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`profile_id` text NOT NULL,
	`symptom` text NOT NULL,
	`severity` integer DEFAULT 3 NOT NULL,
	`started_on` text,
	`note` text,
	`logged_at` text NOT NULL,
	`linked_visit_id` text,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`linked_visit_id`) REFERENCES `visits`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `symptoms_profile_idx` ON `symptom_entries` (`profile_id`,`logged_at`);--> statement-breakpoint
CREATE TABLE `visit_prep` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`visit_id` text NOT NULL,
	`questions_json` text DEFAULT '[]' NOT NULL,
	`reports_to_carry_json` text DEFAULT '[]' NOT NULL,
	`checklist_json` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`notification_id` text,
	FOREIGN KEY (`visit_id`) REFERENCES `visits`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `visit_prep_visit_uq` ON `visit_prep` (`visit_id`);--> statement-breakpoint
CREATE TABLE `vitals` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`profile_id` text NOT NULL,
	`type` text NOT NULL,
	`value_1` real NOT NULL,
	`value_2` real,
	`unit` text NOT NULL,
	`context` text,
	`measured_at` text NOT NULL,
	`note` text,
	`source` text DEFAULT 'manual' NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `vitals_profile_type_time_idx` ON `vitals` (`profile_id`,`type`,`measured_at`);--> statement-breakpoint
CREATE TABLE `voice_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`visit_id` text,
	`profile_id` text NOT NULL,
	`file_path` text NOT NULL,
	`duration_sec` integer DEFAULT 0 NOT NULL,
	`transcript` text,
	`transcript_status` text DEFAULT 'none' NOT NULL,
	`transcript_error` text,
	`language` text DEFAULT 'en-IN' NOT NULL,
	`title` text,
	FOREIGN KEY (`visit_id`) REFERENCES `visits`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `voice_notes_visit_idx` ON `voice_notes` (`visit_id`);--> statement-breakpoint
CREATE INDEX `voice_notes_status_idx` ON `voice_notes` (`transcript_status`);