import { firestore } from "@/lib/firebase/admin";
import {
  collections,
  dataWithId,
  documentsByIds,
  ensureDemoActors,
  parseJson,
  queryInChunks,
} from "@/lib/firebase/pilot";
import type { EvidenceReview } from "@/lib/nestloop-ai";

const DAY = 24 * 60 * 60 * 1000;

function sortBy(rows: Record<string, unknown>[], field: string, direction: "asc" | "desc" = "desc") {
  return rows.sort((left, right) => {
    const difference = Number(left[field] ?? 0) - Number(right[field] ?? 0);
    return direction === "asc" ? difference : -difference;
  });
}

export function mapListing(
  row: Record<string, unknown>,
  evidence?: EvidenceReview,
) {
  const photos = parseJson<Array<{ key?: string; url?: string; kind?: string } | string>>(
    row.photos_json,
    [],
  );
  const reconfirmedAt = Number(row.reconfirmed_at);
  const days = Number.isFinite(reconfirmedAt)
    ? Math.max(0, Math.floor((Date.now() - reconfirmedAt) / DAY))
    : null;
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    area: String(row.area),
    locality: String(row.locality),
    title: String(row.title),
    rent: Number(row.room_rent_paise) / 100,
    effective: Number(row.effective_monthly_paise) / 100,
    deposit: String(row.deposit_text),
    moveIn: String(row.move_in),
    room: String(row.room_text),
    bath: String(row.bath_text),
    balcony: String(row.balcony_text),
    household: String(row.household_text),
    commute: String(row.commute_text),
    distanceKm: 0,
    commuteMinutes: 0,
    confirmed:
      days === null
        ? "Confirmation date unavailable"
        : days === 0
          ? "Confirmed today"
          : days === 1
            ? "Confirmed yesterday"
            : `Confirmed ${days} days ago`,
    fit: 0,
    scene: "sage",
    tags: parseJson<string[]>(row.tags_json, []),
    rules: parseJson<string[]>(row.rules_json, []),
    description: String(row.description),
    furnished: Boolean(row.furnished),
    privateBath: Boolean(row.private_bath),
    privateBalcony: Boolean(row.private_balcony),
    status: String(row.status),
    views: Number(row.view_count ?? 0),
    sourceText: String(row.source_text ?? ""),
    evidenceReview: evidence,
    photos: photos
      .filter((photo) => typeof photo === "string" || photo.kind !== "video")
      .map((photo) =>
        typeof photo === "string" ? photo : photo.url ?? (photo.key ? `/api/media/${photo.key}` : ""),
      )
      .filter(Boolean),
    videoUrl: photos
      .flatMap((photo) =>
        typeof photo !== "string" && photo.kind === "video" && photo.url ? [photo.url] : [],
      )
      .at(0),
  };
}

export async function bootstrap(actorId: string) {
  await ensureDemoActors();
  const profileSnapshot = await firestore.collection(collections.users).doc(actorId).get();
  if (!profileSnapshot.exists) throw new Response("Unknown user.", { status: 404 });
  const profile = { id: profileSnapshot.id, ...profileSnapshot.data() } as Record<string, unknown>;
  const isAdmin = profile.role === "admin";
  const now = Date.now();

  const [liveSnapshot, ownedSnapshot, savesSnapshot, seekerInterests, ownerInterests, settingsSnapshot] =
    await Promise.all([
      firestore.collection(collections.listings).where("status", "==", "live").get(),
      firestore.collection(collections.listings).where("owner_id", "==", actorId).get(),
      firestore.collection(collections.saves).where("user_id", "==", actorId).get(),
      firestore.collection(collections.interests).where("seeker_id", "==", actorId).get(),
      firestore.collection(collections.interests).where("owner_id", "==", actorId).get(),
      firestore.collection(collections.userSettings).doc(actorId).get(),
    ]);

  const liveRows = liveSnapshot.docs
    .map(dataWithId)
    .filter((listing) => !listing.expires_at || Number(listing.expires_at) > now);
  const ownedRows = ownedSnapshot.docs.map(dataWithId);
  const interestRows = [
    ...new Map(
      [...seekerInterests.docs, ...ownerInterests.docs].map((doc) => [doc.id, dataWithId(doc)]),
    ).values(),
  ];
  const interestIds = interestRows.map((interest) => String(interest.id));
  const [messageRows, visitRows, evidenceRows, draftSnapshot, savedSearchSnapshot, notificationSnapshot, extrasSnapshot, reportSnapshot] =
    await Promise.all([
      queryInChunks(collections.messages, "interest_id", interestIds),
      queryInChunks(collections.visits, "interest_id", interestIds),
      firestore.collection(collections.evidenceReviews).where("owner_id", "==", actorId).get().then((value) => value.docs.map(dataWithId)),
      firestore.collection(collections.listingDrafts).where("owner_id", "==", actorId).get(),
      firestore.collection(collections.savedSearches).where("user_id", "==", actorId).get(),
      firestore.collection(collections.notifications).where("user_id", "==", actorId).get(),
      firestore.collection(collections.extras).get(),
      isAdmin
        ? firestore.collection(collections.reports).get()
        : firestore.collection(collections.reports).where("reporter_id", "==", actorId).get(),
    ]);

  const listingRowsById = new Map(
    [...liveRows, ...ownedRows].map((listing) => [String(listing.id), listing]),
  );
  const missingListingIds = interestRows
    .map((interest) => String(interest.listing_id))
    .filter((id) => !listingRowsById.has(id));
  for (const listing of await documentsByIds(collections.listings, missingListingIds)) {
    listingRowsById.set(String(listing.id), listing);
  }
  const userRows = await documentsByIds(
    collections.users,
    [
      ...interestRows.map((interest) => String(interest.seeker_id)),
      ...messageRows.map((message) => String(message.sender_id)),
      ...extrasSnapshot.docs.flatMap((extra) => [String(extra.data().seller_id), String(extra.data().reserved_by ?? "")]),
    ],
  );
  const users = new Map(userRows.map((user) => [String(user.id), user]));
  const evidenceBySubject = new Map(
    evidenceRows.map((row) => [
      `${String(row.subject_type)}:${String(row.subject_id)}`,
      parseJson<EvidenceReview | undefined>(row.review_json, undefined),
    ]),
  );
  const settings = settingsSnapshot.data();
  const defaultAlerts = { messages: true, visits: true, listingFreshness: true };
  const defaultPrivacy = { profileDiscoverable: true, preciseWorkplace: false };

  return {
    profile,
    listings: sortBy(liveRows, "reconfirmed_at").map((listing) =>
      mapListing(listing, evidenceBySubject.get(`listing:${listing.id}`)),
    ),
    ownedListings: sortBy(ownedRows, "updated_at").map((listing) =>
      mapListing(listing, evidenceBySubject.get(`listing:${listing.id}`)),
    ),
    saved: savesSnapshot.docs.map((doc) => String(doc.data().listing_id)),
    interests: sortBy(interestRows, "updated_at").map((interest) => {
      const listing = listingRowsById.get(String(interest.listing_id));
      return {
        ...interest,
        listing_title: listing?.title,
        listing_area: listing?.area,
        seeker_name: users.get(String(interest.seeker_id))?.display_name,
      };
    }),
    messages: sortBy(messageRows, "created_at", "asc").slice(-200).map((message) => ({
      ...message,
      sender_name: users.get(String(message.sender_id))?.display_name,
    })),
    visits: sortBy(visitRows, "starts_at", "asc"),
    reports: sortBy(reportSnapshot.docs.map(dataWithId), "created_at"),
    drafts: sortBy(draftSnapshot.docs.map(dataWithId), "updated_at").slice(0, 20).map((row) => ({
      ...row,
      draft: {
        ...parseJson<Record<string, unknown>>(row.draft_json, {}),
        evidenceReview: evidenceBySubject.get(`draft:${row.id}`),
      },
    })),
    settings: {
      preferences: parseJson<string[]>(settings?.preferences_json, parseJson(profile.preferences_json, [])),
      alerts: parseJson(settings?.alerts_json, defaultAlerts),
      privacy: parseJson(settings?.privacy_json, defaultPrivacy),
      acceptedTermsAt: settings?.accepted_terms_at,
    },
    savedSearches: sortBy(savedSearchSnapshot.docs.map(dataWithId), "updated_at").slice(0, 20),
    notifications: sortBy(notificationSnapshot.docs.map(dataWithId), "created_at").slice(0, 100),
    extras: sortBy(extrasSnapshot.docs.map(dataWithId), "updated_at").filter((extra) => {
      const listing = listingRowsById.get(String(extra.listing_id));
      return extra.status !== "withdrawn" &&
        (extra.seller_id === actorId || extra.reserved_by === actorId || listing?.status === "live");
    }).map((extra) => ({
      ...extra,
      listing_title: listingRowsById.get(String(extra.listing_id))?.title,
      seller_name: users.get(String(extra.seller_id))?.display_name,
    })),
    dashboard: {
      views: ownedRows.reduce((total, listing) => total + Number(listing.view_count ?? 0), 0),
      interests: interestRows.filter((interest) => interest.owner_id === actorId).length,
      visits: visitRows.filter((visit) =>
        interestRows.some((interest) => interest.id === visit.interest_id && interest.owner_id === actorId),
      ).length,
    },
  };
}
