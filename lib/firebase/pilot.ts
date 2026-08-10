import type { DocumentData, QueryDocumentSnapshot } from "firebase-admin/firestore";
import { firestore, isFirebaseEmulator } from "@/lib/firebase/admin";

export const collections = {
  users: "users",
  listings: "listings",
  saves: "saves",
  interests: "interests",
  messages: "messages",
  visits: "visits",
  reports: "reports",
  blocks: "blocks",
  events: "events",
  authChallenges: "auth_challenges",
  listingDrafts: "listing_drafts",
  evidenceReviews: "evidence_reviews",
  moderationActions: "moderation_actions",
  userSettings: "user_settings",
  savedSearches: "saved_searches",
  notifications: "notifications",
  extras: "move_in_extras",
  mediaAssets: "media_assets",
  conversationReads: "conversation_reads",
  deviceTokens: "device_tokens",
} as const;

const now = () => Date.now();

export async function ensureDemoActors() {
  if (!isFirebaseEmulator() && process.env.ALLOW_DEMO_ACTORS !== "true") return;
  const createdAt = now();
  const actors = [
    {
      id: "demo-seeker",
      phone_e164: "+919876543210",
      phone_verified_at: createdAt,
      display_name: "Ananya Rao",
      role: "seeker",
      adult_confirmed_at: createdAt,
      workplace: "Ecoworld",
      budget_paise: 2200000,
      move_in: "2026-08-10",
      bio: "I’m easygoing, keep shared spaces tidy, and value quiet communication.",
      preferences_json: JSON.stringify(["non-smoking", "quiet-weekdays", "shared-cleaning"]),
      status: "active",
      created_at: createdAt,
      updated_at: createdAt,
    },
    {
      id: "demo-poster",
      phone_e164: "+919811223344",
      phone_verified_at: createdAt,
      display_name: "Rahul Menon",
      role: "poster",
      adult_confirmed_at: createdAt,
      workplace: "Bellandur",
      budget_paise: null,
      move_in: null,
      bio: "Current household member posting a genuine vacancy.",
      preferences_json: "[]",
      status: "active",
      created_at: createdAt,
      updated_at: createdAt,
    },
    {
      id: "demo-admin",
      phone_e164: "+919800000001",
      phone_verified_at: createdAt,
      display_name: "Pilot Operations",
      role: "admin",
      adult_confirmed_at: createdAt,
      workplace: null,
      budget_paise: null,
      move_in: null,
      bio: "Founder-operated moderation account.",
      preferences_json: "[]",
      status: "active",
      created_at: createdAt,
      updated_at: createdAt,
    },
  ];
  const batch = firestore.batch();
  for (const actor of actors) {
    const userRef = firestore.collection(collections.users).doc(actor.id);
    const settingsRef = firestore.collection(collections.userSettings).doc(actor.id);
    const existing = await userRef.get();
    if (!existing.exists) batch.set(userRef, actor);
    const settings = await settingsRef.get();
    if (!settings.exists) {
      batch.set(settingsRef, {
        id: actor.id,
        user_id: actor.id,
        preferences_json: JSON.stringify(["Quiet evenings", "Non-smoking", "Shared cleaning"]),
        alerts_json: JSON.stringify({ messages: true, visits: true, listingFreshness: true }),
        privacy_json: JSON.stringify({ profileDiscoverable: true, preciseWorkplace: false }),
        accepted_terms_at: createdAt,
        updated_at: createdAt,
      });
    }
  }
  await batch.commit();
}

export function dataWithId(
  snapshot: QueryDocumentSnapshot<DocumentData>,
): Record<string, unknown> {
  return { id: snapshot.id, ...snapshot.data() } as Record<string, unknown>;
}

export async function actorById(actorId: string) {
  const snapshot = await firestore.collection(collections.users).doc(actorId).get();
  return snapshot.exists ? ({ id: snapshot.id, ...snapshot.data() } as Record<string, unknown>) : null;
}

export async function requireActiveActor(actorId: string) {
  const actor = await actorById(actorId);
  if (!actor || actor.status !== "active") {
    throw new Response("Active user not found.", { status: 401 });
  }
  return actor;
}

export async function recordEvent(
  eventName: string,
  actorId: string,
  targetId: string,
  payload?: unknown,
) {
  const ref = firestore.collection(collections.events).doc();
  await ref.set({
    id: ref.id,
    event_name: eventName,
    actor_id: actorId,
    target_id: targetId,
    payload_json: payload ? JSON.stringify(payload) : null,
    created_at: now(),
  });
}

export function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string") return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export async function documentsByIds(collection: string, ids: string[]) {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return [];
  const snapshots = await firestore.getAll(
    ...unique.map((id) => firestore.collection(collection).doc(id)),
  );
  return snapshots
    .filter((snapshot) => snapshot.exists)
    .map(
      (snapshot) =>
        ({ id: snapshot.id, ...snapshot.data() }) as Record<string, unknown>,
    );
}

export async function queryInChunks(
  collection: string,
  field: string,
  values: string[],
) {
  const unique = [...new Set(values)].filter(Boolean);
  const rows: Record<string, unknown>[] = [];
  for (let index = 0; index < unique.length; index += 30) {
    const chunk = unique.slice(index, index + 30);
    const snapshot = await firestore
      .collection(collection)
      .where(field, "in", chunk)
      .get();
    rows.push(...snapshot.docs.map(dataWithId));
  }
  return rows;
}
