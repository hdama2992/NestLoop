CREATE TABLE `interest_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`seeker_id` text NOT NULL,
	`message` text NOT NULL,
	`status` text DEFAULT 'received' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `interest_requests_listing_seeker_unique` ON `interest_requests` (`listing_id`,`seeker_id`);--> statement-breakpoint
CREATE TABLE `listings` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`owner_id` text NOT NULL,
	`title` text NOT NULL,
	`locality` text NOT NULL,
	`room_rent_paise` integer NOT NULL,
	`effective_monthly_paise` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`reconfirmed_at` integer,
	`expires_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `listings_slug_unique` ON `listings` (`slug`);--> statement-breakpoint
CREATE INDEX `listings_status_locality_idx` ON `listings` (`status`,`locality`);--> statement-breakpoint
CREATE TABLE `interest_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`interest_request_id` text NOT NULL,
	`sender_id` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `interest_messages_request_created_idx` ON `interest_messages` (`interest_request_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `moderation_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`reporter_id` text NOT NULL,
	`subject_type` text NOT NULL,
	`subject_id` text NOT NULL,
	`category` text NOT NULL,
	`description` text,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pilot_events` (
	`id` text PRIMARY KEY NOT NULL,
	`event_name` text NOT NULL,
	`actor_id` text,
	`target_id` text,
	`payload_json` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `pilot_events_name_created_idx` ON `pilot_events` (`event_name`,`created_at`);