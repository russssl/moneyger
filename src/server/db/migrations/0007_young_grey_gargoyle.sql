ALTER TABLE "wishlist_item" ADD COLUMN "priority" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "wishlist_item" ADD COLUMN "target_date" varchar(10);