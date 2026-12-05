CREATE TABLE "game_of_the_year" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"year" smallint NOT NULL,
	"game_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game_of_the_year" ADD CONSTRAINT "game_of_the_year_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_of_the_year" ADD CONSTRAINT "game_of_the_year_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "game_of_the_year_owner_year_idx" ON "game_of_the_year" USING btree ("owner_id","year");--> statement-breakpoint
CREATE UNIQUE INDEX "game_of_the_year_owner_game_idx" ON "game_of_the_year" USING btree ("owner_id","game_id");