CREATE TABLE "alert_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"location_name" text NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"timezone" text NOT NULL,
	"rules" jsonb NOT NULL,
	"description" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"local_date" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"window_end" timestamp with time zone NOT NULL,
	"features" jsonb NOT NULL,
	"rule_match" boolean NOT NULL,
	"model_probability" real,
	"explanation" jsonb NOT NULL,
	"channels" text[] DEFAULT '{}' NOT NULL,
	"feedback" smallint,
	"feedback_at" timestamp with time zone,
	"feedback_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alerts_feedback_token_unique" UNIQUE("feedback_token")
);
--> statement-breakpoint
CREATE TABLE "user_models" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"feature_names" jsonb NOT NULL,
	"coefficients" jsonb NOT NULL,
	"intercept" double precision NOT NULL,
	"means" jsonb NOT NULL,
	"scales" jsonb NOT NULL,
	"n_samples" integer NOT NULL,
	"cv_accuracy" real,
	"trained_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"units" text DEFAULT 'imperial' NOT NULL,
	"email_alerts" boolean DEFAULT true NOT NULL,
	"telegram_chat_id" text,
	"telegram_link_token" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_telegram_link_token_unique" UNIQUE("telegram_link_token")
);
--> statement-breakpoint
ALTER TABLE "alert_profiles" ADD CONSTRAINT "alert_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_profile_id_alert_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."alert_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_models" ADD CONSTRAINT "user_models_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alert_profiles_user_idx" ON "alert_profiles" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "alerts_profile_day_uq" ON "alerts" USING btree ("profile_id","local_date");--> statement-breakpoint
CREATE INDEX "alerts_user_idx" ON "alerts" USING btree ("user_id","created_at");