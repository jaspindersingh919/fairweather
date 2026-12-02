import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Rules } from "@/lib/rules";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  units: text("units", { enum: ["imperial", "metric"] }).notNull().default("imperial"),
  emailAlerts: boolean("email_alerts").notNull().default(true),
  telegramChatId: text("telegram_chat_id"),
  telegramLinkToken: text("telegram_link_token").unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A saved "tell me when..." preference for one place. */
export const alertProfiles = pgTable(
  "alert_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    locationName: text("location_name").notNull(),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    timezone: text("timezone").notNull(),
    /** Canonical metric rules (°C, km/h, %). See src/lib/rules.ts */
    rules: jsonb("rules").$type<Rules>().notNull(),
    /** The plain-English description the rules were generated from, if any. */
    description: text("description"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("alert_profiles_user_idx").on(t.userId)],
);

export type AlertFeatures = {
  temp: number;
  windMax: number;
  precipProbMax: number;
  cloud: number;
  humidity: number;
  startHour: number;
  isWeekend: number;
};

export type Explanation = {
  mode: "rules" | "model";
  reasons: string[];
};

/** An alert the worker sent (one per profile per local day at most). */
export const alerts = pgTable(
  "alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => alertProfiles.id, { onDelete: "cascade" }),
    localDate: text("local_date").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    windowEnd: timestamp("window_end", { withTimezone: true }).notNull(),
    features: jsonb("features").$type<AlertFeatures>().notNull(),
    ruleMatch: boolean("rule_match").notNull(),
    modelProbability: real("model_probability"),
    explanation: jsonb("explanation").$type<Explanation>().notNull(),
    channels: text("channels").array().notNull().default([]),
    /** 1 = good call, -1 = bad call, null = not rated yet */
    feedback: smallint("feedback"),
    feedbackAt: timestamp("feedback_at", { withTimezone: true }),
    feedbackToken: text("feedback_token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("alerts_profile_day_uq").on(t.profileId, t.localDate),
    index("alerts_user_idx").on(t.userId, t.createdAt),
  ],
);

/** Per-user logistic regression, stored as plain JSON (no pickles). */
export const userModels = pgTable("user_models", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  featureNames: jsonb("feature_names").$type<string[]>().notNull(),
  coefficients: jsonb("coefficients").$type<number[]>().notNull(),
  intercept: doublePrecision("intercept").notNull(),
  means: jsonb("means").$type<number[]>().notNull(),
  scales: jsonb("scales").$type<number[]>().notNull(),
  nSamples: integer("n_samples").notNull(),
  cvAccuracy: real("cv_accuracy"),
  trainedAt: timestamp("trained_at", { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type AlertProfile = typeof alertProfiles.$inferSelect;
export type Alert = typeof alerts.$inferSelect;
export type UserModel = typeof userModels.$inferSelect;
