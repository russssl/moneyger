ALTER TABLE "wishlist_item" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE "wishlist_item" SET "position" = ranked.position FROM (
  SELECT "id", (row_number() OVER (PARTITION BY "user_id" ORDER BY "priority", "created_at") - 1)::integer AS position FROM "wishlist_item"
) AS ranked WHERE "wishlist_item"."id" = ranked."id";
