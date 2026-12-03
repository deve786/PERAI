CREATE TABLE `ai_extractions` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`document_id` text NOT NULL,
	`doc_type` text NOT NULL,
	`raw_result_json` text NOT NULL,
	`confirmed_json` text NOT NULL,
	`fields_changed_count` integer DEFAULT 0 NOT NULL,
	`confirmed_at` text NOT NULL,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `ai_extractions_document_idx` ON `ai_extractions` (`document_id`);--> statement-breakpoint
CREATE TABLE `ai_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`document_id` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`result_json` text,
	`model` text,
	`finished_at` text,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `ai_jobs_status_idx` ON `ai_jobs` (`status`);--> statement-breakpoint
CREATE INDEX `ai_jobs_document_idx` ON `ai_jobs` (`document_id`);--> statement-breakpoint
CREATE TABLE `dose_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`medicine_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`scheduled_at` text NOT NULL,
	`slot` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`action_at` text,
	`notification_id` text,
	FOREIGN KEY (`medicine_id`) REFERENCES `medicines`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dose_logs_medicine_time_uq` ON `dose_logs` (`medicine_id`,`scheduled_at`);--> statement-breakpoint
CREATE INDEX `dose_logs_profile_time_idx` ON `dose_logs` (`profile_id`,`scheduled_at`);--> statement-breakpoint
CREATE TABLE `lab_values` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`profile_id` text NOT NULL,
	`document_id` text,
	`visit_id` text,
	`test_code` text,
	`test_name_raw` text NOT NULL,
	`value_numeric` real,
	`value_text` text,
	`unit` text,
	`ref_low` real,
	`ref_high` real,
	`ref_text` text,
	`flag` text DEFAULT 'unknown' NOT NULL,
	`tested_on` text NOT NULL,
	`lab_name` text,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`visit_id`) REFERENCES `visits`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `lab_values_profile_test_idx` ON `lab_values` (`profile_id`,`test_code`,`tested_on`);--> statement-breakpoint
CREATE INDEX `lab_values_visit_idx` ON `lab_values` (`visit_id`);--> statement-breakpoint
CREATE TABLE `medicines` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`profile_id` text NOT NULL,
	`visit_id` text,
	`document_id` text,
	`name` text NOT NULL,
	`generic_name` text,
	`strength` text,
	`form` text DEFAULT 'tablet' NOT NULL,
	`dose_amount` text,
	`frequency_pattern` text,
	`times_per_day` integer DEFAULT 1 NOT NULL,
	`slots` text DEFAULT '[]' NOT NULL,
	`food_timing` text DEFAULT 'any' NOT NULL,
	`start_date` text,
	`end_date` text,
	`duration_days` integer,
	`is_sos` integer DEFAULT false NOT NULL,
	`is_ongoing` integer DEFAULT false NOT NULL,
	`instructions` text,
	`stock_count` real,
	`refill_alert_days` integer DEFAULT 3 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`reminders_enabled` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`visit_id`) REFERENCES `visits`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `medicines_profile_status_idx` ON `medicines` (`profile_id`,`status`);--> statement-breakpoint
CREATE INDEX `medicines_visit_idx` ON `medicines` (`visit_id`);--> statement-breakpoint
ALTER TABLE `visits` ADD `follow_up_source` text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE `visits` ADD `ai_summary` text;