import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const listings = sqliteTable(
  "listings",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    ownerId: text("owner_id").notNull(),
    title: text("title").notNull(),
    locality: text("locality").notNull(),
    roomRentPaise: integer("room_rent_paise").notNull(),
    effectiveMonthlyPaise: integer("effective_monthly_paise").notNull(),
    status: text("status", {
      enum: ["draft", "live", "stale", "filled", "withdrawn", "suspended"],
    })
      .notNull()
      .default("draft"),
    reconfirmedAt: integer("reconfirmed_at", { mode: "timestamp_ms" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("listings_slug_unique").on(table.slug),
    index("listings_status_locality_idx").on(table.status, table.locality),
  ],
);

export const interestRequests = sqliteTable(
  "interest_requests",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id),
    seekerId: text("seeker_id").notNull(),
    message: text("message").notNull(),
    status: text("status", {
      enum: [
        "received",
        "shortlisted",
        "visit_proposed",
        "accepted",
        "rejected",
        "withdrawn",
      ],
    })
      .notNull()
      .default("received"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("interest_requests_listing_seeker_unique").on(
      table.listingId,
      table.seekerId,
    ),
  ],
);

export const messages = sqliteTable(
  "interest_messages",
  {
    id: text("id").primaryKey(),
    interestRequestId: text("interest_request_id").notNull(),
    senderId: text("sender_id").notNull(),
    body: text("body").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("interest_messages_request_created_idx").on(
      table.interestRequestId,
      table.createdAt,
    ),
  ],
);

export const moderationReports = sqliteTable("moderation_reports", {
  id: text("id").primaryKey(),
  reporterId: text("reporter_id").notNull(),
  subjectType: text("subject_type").notNull(),
  subjectId: text("subject_id").notNull(),
  category: text("category").notNull(),
  description: text("description"),
  status: text("status", {
    enum: ["open", "triaged", "actioned", "dismissed", "closed"],
  })
    .notNull()
    .default("open"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const pilotEvents = sqliteTable(
  "pilot_events",
  {
    id: text("id").primaryKey(),
    eventName: text("event_name").notNull(),
    actorId: text("actor_id"),
    targetId: text("target_id"),
    payloadJson: text("payload_json"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("pilot_events_name_created_idx").on(
      table.eventName,
      table.createdAt,
    ),
  ],
);
