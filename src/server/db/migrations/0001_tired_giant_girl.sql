CREATE TABLE "wallet_digest" (
	"id" varchar(255) PRIMARY KEY NOT NULL,
	"wallet_id" varchar(255) NOT NULL,
	"user_id" varchar(255) NOT NULL,
	"period" varchar(20) NOT NULL,
	"period_start" timestamp NOT NULL,
	"period_end" timestamp NOT NULL,
	"income" numeric DEFAULT '0' NOT NULL,
	"expense" numeric DEFAULT '0' NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "wallet" DROP CONSTRAINT "wallet_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "wallet_digest" ADD CONSTRAINT "wallet_digest_wallet_id_wallet_id_fk" FOREIGN KEY ("wallet_id") REFERENCES "public"."wallet"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "wallet_digest" ADD CONSTRAINT "wallet_digest_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_digest_unique" ON "wallet_digest" USING btree ("wallet_id","period","period_start");--> statement-breakpoint
CREATE INDEX "wallet_digest_user_period_idx" ON "wallet_digest" USING btree ("user_id","period","period_start");--> statement-breakpoint
CREATE INDEX "wallet_digest_wallet_period_idx" ON "wallet_digest" USING btree ("wallet_id","period","period_start");--> statement-breakpoint
ALTER TABLE "wallet" ADD CONSTRAINT "wallet_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;