import { env } from "cloudflare:workers";

export const dynamic = "force-dynamic";

type PilotAction =
  | { action: "message"; body: string }
  | { action: "publish"; title?: string }
  | { action: "filled"; listingId?: string }
  | { action: "interest"; listingId?: string }
  | { action: "visit"; interestRequestId?: string };

async function ensureSchema() {
  const db = env.DB;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS listings (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        owner_id TEXT NOT NULL,
        title TEXT NOT NULL,
        locality TEXT NOT NULL,
        room_rent_paise INTEGER NOT NULL,
        effective_monthly_paise INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft',
        reconfirmed_at INTEGER,
        expires_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS interest_messages (
        id TEXT PRIMARY KEY,
        interest_request_id TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS pilot_events (
        id TEXT PRIMARY KEY,
        event_name TEXT NOT NULL,
        actor_id TEXT,
        target_id TEXT,
        payload_json TEXT,
        created_at INTEGER NOT NULL
      )
    `),
    db.prepare(
      "CREATE INDEX IF NOT EXISTS interest_messages_request_created_idx ON interest_messages(interest_request_id, created_at)",
    ),
    db.prepare(
      "CREATE INDEX IF NOT EXISTS pilot_events_name_created_idx ON pilot_events(event_name, created_at)",
    ),
  ]);
}

export async function GET() {
  await ensureSchema();
  const [messages, events] = await Promise.all([
    env.DB.prepare(
      "SELECT id, sender_id, body, created_at FROM interest_messages WHERE interest_request_id = ? ORDER BY created_at ASC LIMIT 100",
    )
      .bind("demo-interest")
      .all(),
    env.DB.prepare(
      "SELECT event_name, target_id, created_at FROM pilot_events ORDER BY created_at DESC LIMIT 50",
    ).all(),
  ]);
  return Response.json({ messages: messages.results, events: events.results });
}

export async function POST(request: Request) {
  await ensureSchema();
  const payload = (await request.json()) as PilotAction;
  const now = Date.now();
  const id = crypto.randomUUID();

  if (payload.action === "message") {
    const body = payload.body.trim();
    if (!body || body.length > 2000) {
      return Response.json(
        { error: "Message must contain 1–2,000 characters." },
        { status: 422 },
      );
    }
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO interest_messages (id, interest_request_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)",
      ).bind(id, "demo-interest", "demo-poster", body, now),
      env.DB.prepare(
        "INSERT INTO pilot_events (id, event_name, actor_id, target_id, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(
        crypto.randomUUID(),
        "message_sent",
        "demo-poster",
        "demo-interest",
        JSON.stringify({ length: body.length }),
        now,
      ),
    ]);
    return Response.json({ id, createdAt: now }, { status: 201 });
  }

  const eventName =
    payload.action === "publish"
      ? "listing_published"
      : payload.action === "filled"
        ? "listing_closed"
        : payload.action === "interest"
          ? "interest_sent"
          : "visit_proposed";
  const targetId =
    "listingId" in payload
      ? payload.listingId
      : "interestRequestId" in payload
        ? payload.interestRequestId
        : "green-glen-sunlit-room";

  if (payload.action === "publish") {
    await env.DB.prepare(`
      INSERT INTO listings (
        id, slug, owner_id, title, locality, room_rent_paise,
        effective_monthly_paise, status, reconfirmed_at, expires_at,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(slug) DO UPDATE SET
        status = excluded.status,
        reconfirmed_at = excluded.reconfirmed_at,
        expires_at = excluded.expires_at,
        updated_at = excluded.updated_at
    `)
      .bind(
        "demo-listing",
        "green-glen-sunlit-room",
        "demo-poster",
        payload.title ?? "Sunlit room with a private balcony",
        "Bellandur",
        1850000,
        2134000,
        "live",
        now,
        now + 7 * 24 * 60 * 60 * 1000,
        now,
        now,
      )
      .run();
  }

  if (payload.action === "filled") {
    await env.DB.prepare(
      "UPDATE listings SET status = 'filled', updated_at = ? WHERE id = ?",
    )
      .bind(now, payload.listingId ?? "demo-listing")
      .run();
  }

  await env.DB.prepare(
    "INSERT INTO pilot_events (id, event_name, actor_id, target_id, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind(id, eventName, "demo-user", targetId ?? null, JSON.stringify(payload), now)
    .run();

  return Response.json({ id, event: eventName }, { status: 201 });
}
