CREATE TABLE `doctors` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`name` text NOT NULL,
	`department` text,
	`hospital_id` text,
	`phone` text,
	`consult_days` text,
	`fee` integer,
	`notes` text,
	FOREIGN KEY (`hospital_id`) REFERENCES `hospitals`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `documents` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`visit_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`type` text DEFAULT 'other' NOT NULL,
	`file_path` text NOT NULL,
	`thumbnail_path` text,
	`mime_type` text NOT NULL,
	`file_size` integer DEFAULT 0 NOT NULL,
	`width` integer,
	`height` integer,
	`page_order` integer DEFAULT 0 NOT NULL,
	`ocr_text` text,
	`title` text,
	FOREIGN KEY (`visit_id`) REFERENCES `visits`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `documents_visit_idx` ON `documents` (`visit_id`,`page_order`);--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`visit_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`category` text DEFAULT 'other' NOT NULL,
	`amount` integer NOT NULL,
	`paid_on` text NOT NULL,
	`note` text,
	FOREIGN KEY (`visit_id`) REFERENCES `visits`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `expenses_profile_paid_idx` ON `expenses` (`profile_id`,`paid_on`);--> statement-breakpoint
CREATE TABLE `hospitals` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`name` text NOT NULL,
	`place` text,
	`phone` text,
	`op_timings` text,
	`op_fee` integer,
	`notes` text
);
--> statement-breakpoint
CREATE TABLE `profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`name` text NOT NULL,
	`relation` text DEFAULT 'self' NOT NULL,
	`dob` text,
	`gender` text,
	`blood_group` text,
	`allergies` text,
	`chronic_conditions` text,
	`phone` text,
	`photo_path` text,
	`color` text DEFAULT '#0F9D8A' NOT NULL,
	`is_default` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tags` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`name` text NOT NULL,
	`color` text
);
--> statement-breakpoint
CREATE TABLE `visit_tags` (
	`visit_id` text NOT NULL,
	`tag_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	PRIMARY KEY(`visit_id`, `tag_id`),
	FOREIGN KEY (`visit_id`) REFERENCES `visits`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `visit_tags_tag_idx` ON `visit_tags` (`tag_id`);--> statement-breakpoint
CREATE TABLE `visits` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`profile_id` text NOT NULL,
	`hospital_id` text,
	`doctor_id` text,
	`op_number` text,
	`visit_date` text NOT NULL,
	`department` text,
	`visit_type` text DEFAULT 'op' NOT NULL,
	`reason` text,
	`diagnosis` text,
	`notes` text,
	`follow_up_date` text,
	`follow_up_notification_ids` text,
	`parent_visit_id` text,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`hospital_id`) REFERENCES `hospitals`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`doctor_id`) REFERENCES `doctors`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `visits_profile_date_idx` ON `visits` (`profile_id`,`visit_date`);--> statement-breakpoint
CREATE INDEX `visits_op_number_idx` ON `visits` (`op_number`);--> statement-breakpoint
CREATE INDEX `visits_hospital_idx` ON `visits` (`hospital_id`);--> statement-breakpoint
CREATE INDEX `visits_doctor_idx` ON `visits` (`doctor_id`);