CREATE TYPE "v3"."book_kind" AS ENUM('book', 'article', 'tweet', 'podcast', 'other');--> statement-breakpoint
CREATE TYPE "v3"."import_connection_status" AS ENUM('active', 'needs_reconnect');--> statement-breakpoint
ALTER TYPE "v3"."import_source" ADD VALUE 'readwise';--> statement-breakpoint
CREATE TABLE "v3"."import_book_refs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"source" "v3"."import_source" NOT NULL,
	"external_id" text NOT NULL,
	"book_id" uuid NOT NULL,
	CONSTRAINT "import_book_refs_unique" UNIQUE("user_id","source","external_id")
);
--> statement-breakpoint
ALTER TABLE "v3"."import_book_refs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "v3"."import_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"source" "v3"."import_source" NOT NULL,
	"encrypted_token" text NOT NULL,
	"kinds" text[] DEFAULT '{}'::text[] NOT NULL,
	"daily_sync" boolean DEFAULT true NOT NULL,
	"last_synced_at" timestamp with time zone,
	"status" "v3"."import_connection_status" DEFAULT 'active' NOT NULL,
	"status_reason" text,
	CONSTRAINT "import_connections_user_source_unique" UNIQUE("user_id","source")
);
--> statement-breakpoint
ALTER TABLE "v3"."import_connections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "v3"."import_highlight_refs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"source" "v3"."import_source" NOT NULL,
	"external_id" text NOT NULL,
	"highlight_id" uuid NOT NULL,
	CONSTRAINT "import_highlight_refs_unique" UNIQUE("user_id","source","external_id")
);
--> statement-breakpoint
ALTER TABLE "v3"."import_highlight_refs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "v3"."books" ADD COLUMN "kind" "v3"."book_kind" DEFAULT 'book' NOT NULL;--> statement-breakpoint
ALTER TABLE "v3"."import_book_refs" ADD CONSTRAINT "import_book_refs_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "v3"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "v3"."import_book_refs" ADD CONSTRAINT "import_book_refs_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "v3"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "v3"."import_connections" ADD CONSTRAINT "import_connections_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "v3"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "v3"."import_highlight_refs" ADD CONSTRAINT "import_highlight_refs_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "v3"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "v3"."import_highlight_refs" ADD CONSTRAINT "import_highlight_refs_highlight_id_highlights_id_fk" FOREIGN KEY ("highlight_id") REFERENCES "v3"."highlights"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "import_highlight_refs_highlight_id_idx" ON "v3"."import_highlight_refs" USING btree ("highlight_id");