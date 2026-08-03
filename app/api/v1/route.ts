import { FieldValue } from "firebase-admin/firestore";
import { firestore } from "@/lib/firebase/admin";
import { bootstrap } from "@/lib/firebase/bootstrap";
import {
  canAccessConversation,
  conversationRecipient,
  createNotification,
  incrementalActivity,
  markConversationRead,
} from "@/lib/firebase/messaging";
import { syncMediaAttachments } from "@/lib/firebase/media";
import {
  actorById,
  collections,
  ensureDemoActors,
  parseJson,
  recordEvent,
  requireActiveActor,
} from "@/lib/firebase/pilot";
import { searchListings } from "@/lib/firebase/search";
import { calculateCommute, geocodeApproximateLocation } from "@/lib/commute";
import {
  analyzeListingEvidence,
  interpretSearch,
  type EvidenceReview,
  type TimeBand,
  type TravelMode,
} from "@/lib/nestloop-ai";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Action = { action: string; actorId: string; [key: string]: unknown };
type Actor = Record<string, unknown> & { id: string; display_name: string; role: string };
const WEEK = 7 * 24 * 60 * 60 * 1000;

function openAIConfig() {
  return { apiKey: process.env.OPENAI_API_KEY, model: process.env.OPENAI_MODEL };
}

function mapboxAccessToken() {
  return process.env.MAPBOX_ACCESS_TOKEN;
}

function isPositiveMoney(value: unknown) {
  return Number.isInteger(value) && Number(value) >= 100000 && Number(value) <= 100000000;
}

function strings(value: unknown, limit = 20) {
  return Array.isArray(value)
    ? value.map(String).map((item) => item.trim()).filter(Boolean).slice(0, limit)
    : [];
}

function mediaUrls(value: unknown) {
  return strings(value, 8).filter((url) => url.startsWith("/api/media/") || /^https:\/\//i.test(url));
}

async function isRateLimited(actorId: string, action: string, now: number) {
  const sensitive = action.startsWith("auth.") || action === "message.send" || action === "report.create";
  const limit = sensitive ? 20 : 100;
  const events = await firestore
    .collection(collections.events)
    .where("actor_id", "==", actorId)
    .get();
  return events.docs.filter((event) => Number(event.data().created_at) >= now - 60_000).length >= limit;
}

async function persistEvidenceReview(
  subjectType: "draft" | "listing",
  subjectId: string,
  ownerId: string,
  review: EvidenceReview,
) {
  const id = `${subjectType}_${subjectId}`;
  const ref = firestore.collection(collections.evidenceReviews).doc(id);
  const existing = await ref.get();
  const now = Date.now();
  await ref.set({
    id,
    subject_type: subjectType,
    subject_id: subjectId,
    owner_id: ownerId,
    review_json: JSON.stringify(review),
    model: review.source === "openai" ? process.env.OPENAI_MODEL ?? "gpt-5.6" : "local-fallback",
    version: review.version,
    created_at: existing.data()?.created_at ?? now,
    updated_at: now,
  });
}

async function evidenceReview(subjectType: "draft" | "listing", subjectId: string) {
  const snapshot = await firestore
    .collection(collections.evidenceReviews)
    .doc(`${subjectType}_${subjectId}`)
    .get();
  return parseJson<EvidenceReview | null>(snapshot.data()?.review_json, null);
}

async function canManage(actorId: string, collection: string, id: string) {
  const snapshot = await firestore.collection(collection).doc(id).get();
  return snapshot.exists && snapshot.data()?.owner_id === actorId;
}

function evidencePhotos(photos: unknown) {
  if (!Array.isArray(photos)) return [];
  return photos.slice(0, 8).map((photo, index) => {
    const item = photo as Record<string, unknown>;
    return {
      id: String(item.id ?? `photo-${index + 1}`).slice(0, 80),
      url: String(item.url ?? "").slice(0, 800),
      imageUrl: String(item.url ?? "").startsWith("https://") ? String(item.url) : undefined,
      ownerLabels: strings(item.ownerLabels, 10),
      rejectedAiLabels: strings(item.rejectedAiLabels, 10),
    };
  });
}

async function counterpart(actorId: string, interestId: string) {
  return conversationRecipient(actorId, interestId);
}

export async function GET(request: Request) {
  try {
    await ensureDemoActors();
    const url = new URL(request.url);
    const actorId = url.searchParams.get("actor") ?? "demo-seeker";
    await requireActiveActor(actorId);
    if (url.searchParams.has("since")) {
      return Response.json(await incrementalActivity(actorId, Number(url.searchParams.get("since"))));
    }
    return Response.json(await bootstrap(actorId));
  } catch (error) {
    if (error instanceof Response) return error;
    console.error("Firebase bootstrap failed", error);
    return Response.json({ error: "Unable to load NestLoop data." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let payload: Action;
  try {
    payload = (await request.json()) as Action;
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!payload?.action || !payload.actorId) {
    return Response.json({ error: "Action and actor are required." }, { status: 400 });
  }
  await ensureDemoActors();
  let actor: Actor;
  try {
    actor = (await requireActiveActor(payload.actorId)) as Actor;
  } catch (error) {
    if (error instanceof Response) return error;
    return Response.json({ error: "Active user not found." }, { status: 401 });
  }
  const now = Date.now();
  if (await isRateLimited(payload.actorId, payload.action, now)) {
    return Response.json(
      { error: "Too many requests. Please wait a minute and try again." },
      { status: 429, headers: { "retry-after": "60" } },
    );
  }

  try {
    switch (payload.action) {
      case "search.parse": {
        const query = String(payload.query ?? "").trim();
        if (query.length < 12 || query.length > 1200) {
          return Response.json({ error: "Search description must contain 12–1,200 characters." }, { status: 422 });
        }
        const extracted = await interpretSearch(query, openAIConfig());
        const explicitAnchor = String(payload.commuteAnchor ?? "").trim().slice(0, 80);
        const interpreted = {
          ...extracted,
          commuteAnchor: explicitAnchor
            ? { label: explicitAnchor, query: `${explicitAnchor}, Bengaluru, Karnataka`, privacy: "approximate" as const }
            : extracted.commuteAnchor,
          travelMode: (payload.travelMode as TravelMode | undefined) ?? extracted.travelMode,
          timeBand: (payload.timeBand as TimeBand | undefined) ?? extracted.timeBand,
        };
        await recordEvent("search_parsed", actor.id, actor.id, { source: interpreted.source });
        return Response.json({ interpreted });
      }
      case "search.results": {
        const results = await searchListings({
          mustHaves: strings(payload.mustHaves, 20),
          preferences: strings(payload.preferences, 20),
          maxBudgetPaise: isPositiveMoney(payload.maxBudgetPaise) ? Number(payload.maxBudgetPaise) : undefined,
          commuteAnchor: String(payload.commuteAnchor ?? "").trim().slice(0, 120) || undefined,
          travelMode: (payload.travelMode as TravelMode) ?? "driving",
          timeBand: (payload.timeBand as TimeBand) ?? "now",
          mapboxAccessToken: mapboxAccessToken(),
          limit: Number(payload.limit ?? 30),
        });
        await recordEvent("search_results_viewed", actor.id, actor.id, { resultCount: results.length });
        return Response.json({ results });
      }
      case "commute.calculate": {
        const anchorLabel = String(payload.anchorLabel ?? "").trim();
        const listingId = String(payload.listingId ?? "");
        if (anchorLabel.length < 2 || anchorLabel.length > 120) {
          return Response.json({ error: "Choose a valid commute landmark or locality." }, { status: 422 });
        }
        const listing = await firestore.collection(collections.listings).doc(listingId).get();
        if (!listing.exists || listing.data()?.status !== "live") {
          return Response.json({ error: "Listing not found." }, { status: 404 });
        }
        const row = listing.data()!;
        const latitude = Number(row.latitude_e6) / 1_000_000;
        const longitude = Number(row.longitude_e6) / 1_000_000;
        const commute = await calculateCommute({
          anchorLabel,
          listingLabel: `${row.locality}, Bengaluru`,
          listingCoordinates: latitude && longitude ? { latitude, longitude } : undefined,
          mode: (payload.travelMode as TravelMode) ?? "driving",
          timeBand: (payload.timeBand as TimeBand) ?? "now",
          mapboxAccessToken: mapboxAccessToken(),
        });
        return Response.json({ listingId, commute });
      }
      case "listing.evidence.recheck": {
        const subjectType = payload.subjectType as "draft" | "listing";
        const subjectId = String(payload.subjectId ?? "");
        const collection = subjectType === "draft" ? collections.listingDrafts : collections.listings;
        if (!(["poster", "admin"].includes(actor.role)) || !(await canManage(actor.id, collection, subjectId))) {
          return Response.json({ error: "Listing draft not found." }, { status: 404 });
        }
        const sourceText = String(payload.sourceText ?? "").trim();
        const facts = (payload.facts ?? {}) as Record<string, boolean>;
        const review = await analyzeListingEvidence({
          sourceText: sourceText.slice(0, 4000),
          facts,
          photos: evidencePhotos(payload.photos),
          confirmedClaimKeys: strings(payload.confirmedClaimKeys, 12),
          config: openAIConfig(),
        });
        await persistEvidenceReview(subjectType, subjectId, actor.id, review);
        await recordEvent("listing_evidence_rechecked", actor.id, subjectId, { source: review.source });
        return Response.json({ review });
      }
      case "auth.request-code": {
        const destination = String(payload.destination ?? "").trim();
        if (destination.length < 6 || destination.length > 180) {
          return Response.json({ error: "Enter a valid phone number or email." }, { status: 422 });
        }
        const ref = firestore.collection(collections.authChallenges).doc();
        await ref.set({ id: ref.id, actor_id: actor.id, destination, code: "2468", expires_at: now + 600_000, created_at: now });
        return Response.json({ challengeId: ref.id, demoCode: "2468", expiresAt: now + 600_000 });
      }
      case "auth.verify-code": {
        const id = String(payload.challengeId ?? "");
        const ref = firestore.collection(collections.authChallenges).doc(id);
        const challenge = await ref.get();
        if (!challenge.exists || challenge.data()?.actor_id !== actor.id || challenge.data()?.code !== String(payload.code) || Number(challenge.data()?.expires_at) < now) {
          return Response.json({ error: "The verification code is invalid or expired." }, { status: 422 });
        }
        await ref.update({ verified_at: now });
        return Response.json({ verified: true });
      }
      case "save.toggle": {
        const listingId = String(payload.listingId ?? "");
        const id = `${actor.id}_${listingId}`;
        const ref = firestore.collection(collections.saves).doc(id);
        const existing = await ref.get();
        if (existing.exists) await ref.delete();
        else await ref.set({ id, user_id: actor.id, listing_id: listingId, created_at: now });
        await recordEvent(existing.exists ? "listing_unsaved" : "listing_saved", actor.id, listingId);
        return Response.json({ saved: !existing.exists });
      }
      case "interest.send": {
        if (actor.role !== "seeker") return Response.json({ error: "Only seekers can send interest." }, { status: 403 });
        const listingId = String(payload.listingId ?? "");
        const listing = await firestore.collection(collections.listings).doc(listingId).get();
        if (!listing.exists || listing.data()?.status !== "live" || listing.data()?.owner_id === actor.id) {
          return Response.json({ error: "This listing cannot receive interest." }, { status: 422 });
        }
        const message = String(payload.message ?? "").trim();
        const workplace = String(payload.workplace ?? "").trim();
        const moveIn = String(payload.moveIn ?? "").trim();
        if (message.length < 20 || message.length > 1200 || !workplace || !moveIn || !isPositiveMoney(payload.budgetPaise)) {
          return Response.json({ error: "Complete your note, workplace, move-in date, and valid budget." }, { status: 422 });
        }
        const id = `${listingId}_${actor.id}`;
        const ref = firestore.collection(collections.interests).doc(id);
        const existing = await ref.get();
        await ref.set({
          id,
          listing_id: listingId,
          owner_id: listing.data()!.owner_id,
          seeker_id: actor.id,
          message,
          move_in: moveIn,
          workplace: workplace.slice(0, 160),
          budget_paise: Number(payload.budgetPaise),
          status: "received",
          created_at: existing.data()?.created_at ?? now,
          updated_at: now,
        });
        await createNotification({ userId: String(listing.data()!.owner_id), kind: "interest", title: "New interest in your room", body: `${actor.display_name} sent an interest request.`, targetId: listingId });
        await recordEvent("interest_sent", actor.id, listingId);
        return Response.json({ id, status: "received" }, { status: existing.exists ? 200 : 201 });
      }
      case "interest.status": {
        const id = String(payload.interestId ?? "");
        const ref = firestore.collection(collections.interests).doc(id);
        const interest = await ref.get();
        if (!interest.exists) return Response.json({ error: "Interest not found." }, { status: 404 });
        const status = String(payload.status ?? "");
        const isWithdrawal = status === "withdrawn" && interest.data()?.seeker_id === actor.id;
        const isPosterDecision = status !== "withdrawn" && interest.data()?.owner_id === actor.id;
        if (!isWithdrawal && !isPosterDecision) return Response.json({ error: "Interest not found." }, { status: 404 });
        await ref.update({ status, updated_at: now });
        if (isPosterDecision) {
          await createNotification({ userId: String(interest.data()!.seeker_id), kind: "interest", title: "Your interest was updated", body: `The household marked your request as ${status}.`, targetId: id });
        }
        return Response.json({ status });
      }
      case "message.send": {
        const interestId = String(payload.interestId ?? "");
        if (!(await canAccessConversation(actor.id, interestId))) return Response.json({ error: "Conversation not found." }, { status: 404 });
        const body = String(payload.body ?? "").trim();
        if (!body || body.length > 2000) return Response.json({ error: "Message must contain 1–2,000 characters." }, { status: 422 });
        const ref = firestore.collection(collections.messages).doc();
        await ref.set({ id: ref.id, interest_id: interestId, sender_id: actor.id, body, created_at: now });
        const recipient = await counterpart(actor.id, interestId);
        if (recipient) await createNotification({ userId: recipient, kind: "message", title: `${actor.display_name} sent a message`, body, targetId: interestId });
        await recordEvent("message_sent", actor.id, interestId, { length: body.length });
        return Response.json({ id: ref.id, createdAt: now }, { status: 201 });
      }
      case "conversation.read": {
        const interestId = String(payload.interestId ?? "");
        const readAt = Math.min(Number(payload.readAt ?? now), now);
        if (!(await markConversationRead(actor.id, interestId, readAt))) return Response.json({ error: "Conversation not found." }, { status: 404 });
        return Response.json({ read: true, readAt });
      }
      case "visit.propose": {
        const interestId = String(payload.interestId ?? "");
        const startsAt = Number(payload.startsAt);
        if (!(await canAccessConversation(actor.id, interestId))) return Response.json({ error: "Interest not found." }, { status: 404 });
        if (!Number.isFinite(startsAt) || startsAt < now + 1_800_000 || startsAt > now + 90 * 24 * 60 * 60 * 1000) {
          return Response.json({ error: "Choose a visit time between 30 minutes and 90 days from now." }, { status: 422 });
        }
        const ref = firestore.collection(collections.visits).doc();
        await ref.set({ id: ref.id, interest_id: interestId, proposed_by: actor.id, starts_at: startsAt, status: "proposed", created_at: now, updated_at: now });
        await firestore.collection(collections.interests).doc(interestId).update({ status: "visit_proposed", updated_at: now });
        const recipient = await counterpart(actor.id, interestId);
        if (recipient) await createNotification({ userId: recipient, kind: "visit", title: "A home visit was proposed", body: new Date(startsAt).toLocaleString("en-IN"), targetId: ref.id });
        return Response.json({ id: ref.id, status: "proposed" }, { status: 201 });
      }
      case "visit.respond": {
        const id = String(payload.visitId ?? "");
        const ref = firestore.collection(collections.visits).doc(id);
        const visit = await ref.get();
        if (!visit.exists || !(await canAccessConversation(actor.id, String(visit.data()?.interest_id)))) return Response.json({ error: "Visit not found." }, { status: 404 });
        const status = String(payload.status ?? "");
        await ref.update({ status, updated_at: now });
        const recipient = await counterpart(actor.id, String(visit.data()!.interest_id));
        if (recipient) await createNotification({ userId: recipient, kind: "visit", title: "Visit updated", body: `The visit was ${status}.`, targetId: id });
        return Response.json({ status });
      }
      case "listing.status":
      case "listing.reconfirm": {
        const listingId = String(payload.listingId ?? "");
        const ref = firestore.collection(collections.listings).doc(listingId);
        const listing = await ref.get();
        if (!listing.exists || (actor.role !== "admin" && listing.data()?.owner_id !== actor.id)) return Response.json({ error: "Listing not found." }, { status: 404 });
        const reconfirm = payload.action === "listing.reconfirm";
        const status = reconfirm ? "live" : String(payload.status ?? "paused");
        await ref.update({ status, ...(reconfirm ? { reconfirmed_at: now, expires_at: now + WEEK } : {}), updated_at: now });
        await recordEvent(reconfirm ? "listing_reconfirmed" : `listing_${status}`, actor.id, listingId);
        return Response.json(reconfirm ? { reconfirmedAt: now, expiresAt: now + WEEK } : { status });
      }
      case "listing.view": {
        const listingId = String(payload.listingId ?? "");
        await firestore.collection(collections.listings).doc(listingId).update({ view_count: FieldValue.increment(1) });
        await recordEvent("listing_viewed", actor.id, listingId);
        return Response.json({ viewed: true });
      }
      case "listing.draft": {
        if (!(["poster", "admin"].includes(actor.role))) return Response.json({ error: "Only household posters can create listings." }, { status: 403 });
        const sourceText = String(payload.sourceText ?? "").trim();
        const locality = String(payload.locality ?? "").trim();
        const rentMatch = sourceText.match(/₹\s*([\d,]+)/);
        if (sourceText.length < 30 || sourceText.length > 4000 || !locality || !rentMatch) {
          return Response.json({ error: "Provide a locality and include monthly rent using ₹ in a 30–4,000 character vacancy post." }, { status: 422 });
        }
        const normalized = sourceText.toLowerCase();
        const privateBath = /attached bath(?:room)?/.test(normalized);
        const privateBalcony = /(?:private )?balcony/.test(normalized);
        const furnished = normalized.includes("furnished");
        const photos = mediaUrls(payload.photos);
        const ref = firestore.collection(collections.listingDrafts).doc();
        const review = await analyzeListingEvidence({
          sourceText,
          facts: { privateBath, privateBalcony, furnished },
          photos: photos.map((url, index) => ({ id: `photo-${index + 1}`, url })),
          config: openAIConfig(),
        });
        const draft = {
          title: `Private room${privateBalcony ? " with a balcony" : privateBath ? " with an attached bath" : ""} in ${locality.split(",")[0]}`,
          locality,
          roomRentPaise: Number(rentMatch[1].replaceAll(",", "")) * 100,
          effectiveMonthlyPaise: Number(rentMatch[1].replaceAll(",", "")) * 100,
          privateBath,
          privateBalcony,
          furnished,
          moveIn: String(payload.availableFrom ?? "").trim().slice(0, 80) || sourceText.match(/\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i)?.[0] || "Flexible",
          photos,
          videoUrl: /^https?:\/\//i.test(String(payload.videoUrl ?? "")) ? String(payload.videoUrl).slice(0, 500) : undefined,
          evidenceReview: review,
        };
        await ref.set({ id: ref.id, owner_id: actor.id, source_text: sourceText, draft_json: JSON.stringify(draft), status: "draft", created_at: now, updated_at: now });
        await persistEvidenceReview("draft", ref.id, actor.id, review);
        await syncMediaAttachments({ ownerId: actor.id, attachmentType: "draft", attachmentId: ref.id, urls: photos });
        return Response.json({ id: ref.id, draft }, { status: 201 });
      }
      case "listing.publish": {
        if (!(["poster", "admin"].includes(actor.role))) return Response.json({ error: "Only household posters can publish listings." }, { status: 403 });
        const title = String(payload.title ?? "").trim();
        const locality = String(payload.locality ?? "").trim();
        const sourceText = String(payload.sourceText ?? "").trim();
        if (title.length < 12 || !locality || sourceText.length < 30 || !isPositiveMoney(payload.roomRentPaise) || !isPositiveMoney(payload.effectiveMonthlyPaise) || Number(payload.effectiveMonthlyPaise) < Number(payload.roomRentPaise)) {
          return Response.json({ error: "Complete the listing title, locality, description, and costs." }, { status: 422 });
        }
        const photos = mediaUrls(payload.photos);
        if (photos.length < 2) return Response.json({ error: "Add at least two room photos before publishing." }, { status: 422 });
        const draftId = String(payload.draftId ?? "");
        if (!draftId && actor.role !== "admin") {
          return Response.json({ error: "Review the listing evidence before publishing." }, { status: 422 });
        }
        const draft = draftId
          ? await firestore.collection(collections.listingDrafts).doc(draftId).get()
          : null;
        if (
          draftId &&
          (!draft?.exists || draft.data()?.owner_id !== actor.id || draft.data()?.status !== "draft")
        ) {
          return Response.json({ error: "Listing draft not found." }, { status: 404 });
        }
        const prior = draftId ? await evidenceReview("draft", draftId) : null;
        if (
          actor.role !== "admin" &&
          (!prior?.claims.length ||
            prior.claims.some((claim) => claim.supportedCount < claim.requiredCount))
        ) {
          return Response.json({ error: "Support every advertised feature with photo evidence before publishing." }, { status: 422 });
        }
        const ref = firestore.collection(collections.listings).doc();
        const normalized = sourceText.toLowerCase();
        const moveIn = String(payload.moveIn ?? "Flexible").trim().slice(0, 80) || "Flexible";
        const location = await geocodeApproximateLocation(locality, mapboxAccessToken());
        const deposit = sourceText.match(/deposit(?:\s+of|\s+is|\s*:)?\s*₹?\s*([\d,]+)/i);
        const household = sourceText.match(/we(?:'|’)re\s+([^.!]{4,100})/i)?.[1]?.trim();
        const media = [...photos, ...(/^https?:\/\//i.test(String(payload.videoUrl ?? "")) ? [{ kind: "video", url: String(payload.videoUrl).slice(0, 500) }] : [])];
        const listing = {
          id: ref.id,
          slug: `${locality.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${ref.id.slice(0, 8)}`,
          owner_id: actor.id,
          title: title.slice(0, 160),
          locality: locality.slice(0, 80),
          area: `${locality} · Available ${moveIn}`,
          description: sourceText.slice(0, 1200),
          room_rent_paise: Number(payload.roomRentPaise),
          effective_monthly_paise: Number(payload.effectiveMonthlyPaise),
          deposit_text: deposit ? `₹${Number(deposit[1].replaceAll(",", "")).toLocaleString("en-IN")}` : "Not provided",
          move_in: moveIn,
          room_text: normalized.includes("furnished") ? "Private, furnished" : "Private, furnishing not specified",
          bath_text: payload.privateBath ? "Attached bathroom" : "Shared bathroom",
          balcony_text: payload.privateBalcony ? "Private balcony" : "Shared or no balcony",
          household_text: household ? household.replace(/^./, (letter) => letter.toUpperCase()) : "Household details not provided",
          commute_text: "Add a commute anchor for routed travel time",
          rules_json: JSON.stringify([normalized.includes("quiet") ? "Quiet weekdays" : null, /non[- ]smoking/.test(normalized) ? "Non-smoking" : null].filter(Boolean)),
          tags_json: JSON.stringify([locality.toLowerCase(), normalized.includes("furnished") ? "furnished" : null].filter(Boolean)),
          photos_json: JSON.stringify(media),
          source_text: sourceText.slice(0, 4000),
          furnished: normalized.includes("furnished"),
          private_bath: Boolean(payload.privateBath),
          private_balcony: Boolean(payload.privateBalcony),
          latitude_e6: location ? Math.round(location.latitude * 1_000_000) : null,
          longitude_e6: location ? Math.round(location.longitude * 1_000_000) : null,
          geocode_precision: location?.precision ?? null,
          geocode_provider: location?.provider ?? null,
          status: "live",
          reconfirmed_at: now,
          expires_at: now + WEEK,
          view_count: 0,
          created_at: now,
          updated_at: now,
        };
        await ref.set(listing);
        const review = await analyzeListingEvidence({
          sourceText,
          facts: { privateBath: Boolean(payload.privateBath), privateBalcony: Boolean(payload.privateBalcony), furnished: normalized.includes("furnished") },
          photos: photos.map((url, index) => ({ id: `photo-${index + 1}`, url, ownerLabels: prior?.photos.find((photo) => photo.url === url)?.ownerLabels })),
          confirmedClaimKeys: prior?.claims.filter((claim) => claim.state === "owner_confirmed").map((claim) => claim.key),
          config: openAIConfig(),
        });
        await persistEvidenceReview("listing", ref.id, actor.id, review);
        await syncMediaAttachments({ ownerId: actor.id, attachmentType: "listing", attachmentId: ref.id, urls: photos });
        if (draftId) await firestore.collection(collections.listingDrafts).doc(draftId).update({ status: "published", updated_at: now });
        await recordEvent("listing_published", actor.id, ref.id);
        return Response.json({ id: ref.id, slug: listing.slug }, { status: 201 });
      }
      case "listing.update": {
        const id = String(payload.listingId ?? "");
        const ref = firestore.collection(collections.listings).doc(id);
        const existing = await ref.get();
        if (!existing.exists || (actor.role !== "admin" && existing.data()?.owner_id !== actor.id)) return Response.json({ error: "Listing not found." }, { status: 404 });
        const title = String(payload.title ?? "").trim();
        const locality = String(payload.locality ?? "").trim();
        const description = String(payload.description ?? "").trim();
        if (title.length < 12 || description.length < 30 || !locality || !isPositiveMoney(payload.roomRentPaise) || !isPositiveMoney(payload.effectiveMonthlyPaise)) return Response.json({ error: "Complete all listing details." }, { status: 422 });
        const photos = mediaUrls(payload.photos);
        if (photos.length < 2) return Response.json({ error: "Keep at least two room photos on a live listing." }, { status: 422 });
        const location = await geocodeApproximateLocation(locality, mapboxAccessToken());
        await ref.update({
          title: title.slice(0, 160), locality: locality.slice(0, 80), area: `${locality} · Occupied home`, description: description.slice(0, 1200),
          room_rent_paise: Number(payload.roomRentPaise), effective_monthly_paise: Number(payload.effectiveMonthlyPaise), move_in: String(payload.moveIn ?? "Flexible").slice(0, 80),
          private_bath: Boolean(payload.privateBath), private_balcony: Boolean(payload.privateBalcony), bath_text: payload.privateBath ? "Attached bathroom" : "Shared bathroom", balcony_text: payload.privateBalcony ? "Private balcony" : "Shared or no balcony",
          photos_json: JSON.stringify([...photos, ...(/^https?:\/\//i.test(String(payload.videoUrl ?? "")) ? [{ kind: "video", url: String(payload.videoUrl).slice(0, 500) }] : [])]),
          latitude_e6: location ? Math.round(location.latitude * 1_000_000) : null, longitude_e6: location ? Math.round(location.longitude * 1_000_000) : null, geocode_precision: location?.precision ?? null, geocode_provider: location?.provider ?? null,
          updated_at: now,
        });
        const review = await analyzeListingEvidence({ sourceText: description, facts: { privateBath: Boolean(payload.privateBath), privateBalcony: Boolean(payload.privateBalcony), furnished: Boolean(existing.data()?.furnished) }, photos: photos.map((url, index) => ({ id: `photo-${index + 1}`, url })), config: openAIConfig() });
        await persistEvidenceReview("listing", id, actor.id, review);
        await syncMediaAttachments({ ownerId: actor.id, attachmentType: "listing", attachmentId: id, urls: photos });
        return Response.json({ updated: true, evidenceReview: review });
      }
      case "listing.draft.discard": {
        const id = String(payload.draftId ?? "");
        const ref = firestore.collection(collections.listingDrafts).doc(id);
        const draft = await ref.get();
        if (!draft.exists || draft.data()?.owner_id !== actor.id || draft.data()?.status !== "draft") return Response.json({ error: "Draft not found." }, { status: 404 });
        await ref.update({ status: "discarded", updated_at: now });
        await syncMediaAttachments({ ownerId: actor.id, attachmentType: "draft", attachmentId: id, urls: [] });
        return Response.json({ discarded: true });
      }
      case "profile.update": {
        const displayName = String(payload.displayName ?? "").trim();
        if (displayName.length < 2 || !isPositiveMoney(payload.budgetPaise)) return Response.json({ error: "Complete your profile details." }, { status: 422 });
        await firestore.collection(collections.users).doc(actor.id).update({ display_name: displayName.slice(0, 80), workplace: String(payload.workplace ?? "").trim().slice(0, 160), budget_paise: Number(payload.budgetPaise), move_in: String(payload.moveIn ?? "").trim().slice(0, 80), bio: String(payload.bio ?? "").trim().slice(0, 500), updated_at: now });
        return Response.json({ updated: true });
      }
      case "profile.settings": {
        const ref = firestore.collection(collections.userSettings).doc(actor.id);
        await ref.set({ id: actor.id, user_id: actor.id, preferences_json: JSON.stringify(strings(payload.preferences, 20)), alerts_json: JSON.stringify(payload.alerts ?? {}), privacy_json: JSON.stringify(payload.privacy ?? {}), ...(payload.acceptTerms ? { accepted_terms_at: now } : {}), updated_at: now }, { merge: true });
        return Response.json({ updated: true });
      }
      case "search.save": {
        const query = String(payload.query ?? "").trim();
        if (query.length < 12) return Response.json({ error: "Search is too short to save." }, { status: 422 });
        const ref = firestore.collection(collections.savedSearches).doc();
        await ref.set({ id: ref.id, user_id: actor.id, query: query.slice(0, 1200), filters_json: JSON.stringify(payload.filters ?? {}), created_at: now, updated_at: now });
        return Response.json({ id: ref.id }, { status: 201 });
      }
      case "extra.create": {
        const listingId = String(payload.listingId ?? "");
        if (!(await canManage(actor.id, collections.listings, listingId))) return Response.json({ error: "Listing not found." }, { status: 404 });
        const ref = firestore.collection(collections.extras).doc();
        await ref.set({ id: ref.id, listing_id: listingId, seller_id: actor.id, title: String(payload.title ?? "").trim().slice(0, 120), description: String(payload.description ?? "").trim().slice(0, 500), condition: String(payload.condition ?? "good"), price_paise: Number(payload.pricePaise), photo_url: String(payload.photoUrl ?? "").slice(0, 500) || null, status: "available", reserved_by: null, created_at: now, updated_at: now });
        return Response.json({ id: ref.id }, { status: 201 });
      }
      case "extra.reserve": {
        if (actor.role !== "seeker") return Response.json({ error: "Only seekers can reserve move-in extras." }, { status: 403 });
        const id = String(payload.extraId ?? "");
        const ref = firestore.collection(collections.extras).doc(id);
        let sellerId = "";
        let title = "item";
        try {
          await firestore.runTransaction(async (transaction) => {
            const extra = await transaction.get(ref);
            if (!extra.exists || extra.data()?.status !== "available") throw new Error("unavailable");
            sellerId = String(extra.data()!.seller_id); title = String(extra.data()!.title);
            transaction.update(ref, { status: "reserved", reserved_by: actor.id, updated_at: now });
          });
        } catch {
          return Response.json({ error: "This item is no longer available." }, { status: 409 });
        }
        await createNotification({ userId: sellerId, kind: "listing", title: "Move-in extra reserved", body: `${actor.display_name} is interested in ${title}.`, targetId: id });
        return Response.json({ reserved: true });
      }
      case "extra.status": {
        const id = String(payload.extraId ?? "");
        const ref = firestore.collection(collections.extras).doc(id);
        const extra = await ref.get();
        if (!extra.exists || (actor.role !== "admin" && extra.data()?.seller_id !== actor.id)) return Response.json({ error: "Move-in extra not found." }, { status: 404 });
        const status = String(payload.status ?? "available");
        await ref.update({ status, ...(status === "available" ? { reserved_by: null } : {}), updated_at: now });
        return Response.json({ updated: true });
      }
      case "notification.read": {
        const id = String(payload.notificationId ?? "");
        const ref = firestore.collection(collections.notifications).doc(id);
        const notification = await ref.get();
        if (!notification.exists || notification.data()?.user_id !== actor.id) return Response.json({ error: "Notification not found." }, { status: 404 });
        await ref.update({ read_at: now });
        return Response.json({ read: true });
      }
      case "notification.read-all": {
        const notifications = await firestore.collection(collections.notifications).where("user_id", "==", actor.id).get();
        const batch = firestore.batch();
        for (const notification of notifications.docs) if (!notification.data().read_at) batch.update(notification.ref, { read_at: now });
        await batch.commit();
        return Response.json({ read: true });
      }
      case "device.register": {
        const token = String(payload.token ?? "").trim();
        if (token.length < 20 || token.length > 4096) return Response.json({ error: "Invalid notification token." }, { status: 422 });
        const id = `${actor.id}_${await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)).then((hash) => Array.from(new Uint8Array(hash)).slice(0, 8).map((byte) => byte.toString(16).padStart(2, "0")).join(""))}`;
        await firestore.collection(collections.deviceTokens).doc(id).set({ id, user_id: actor.id, token, platform: "web", created_at: now, updated_at: now });
        return Response.json({ registered: true });
      }
      case "account.delete": {
        if (payload.confirmation !== "DELETE") return Response.json({ error: "Type DELETE to confirm account deletion." }, { status: 422 });
        await firestore.collection(collections.users).doc(actor.id).update({ status: "deleted", display_name: "Deleted user", phone_e164: null, bio: null, workplace: null, updated_at: now });
        const owned = await firestore.collection(collections.listings).where("owner_id", "==", actor.id).get();
        const batch = firestore.batch();
        for (const listing of owned.docs) batch.update(listing.ref, { status: "withdrawn", updated_at: now });
        await batch.commit();
        return Response.json({ deleted: true });
      }
      case "report.create": {
        const subjectType = String(payload.subjectType ?? "");
        const subjectId = String(payload.subjectId ?? "");
        if (!(["listing", "user", "message"].includes(subjectType)) || !subjectId) return Response.json({ error: "Choose something valid to report." }, { status: 422 });
        const ref = firestore.collection(collections.reports).doc();
        await ref.set({ id: ref.id, reporter_id: actor.id, subject_type: subjectType, subject_id: subjectId, category: String(payload.category ?? "other").slice(0, 80), description: String(payload.description ?? "").trim().slice(0, 1000) || null, priority: /money|threat|harass/i.test(String(payload.category)) ? "high" : "normal", status: "open", created_at: now, updated_at: now });
        return Response.json({ id: ref.id }, { status: 201 });
      }
      case "report.resolve": {
        if (actor.role !== "admin") return Response.json({ error: "Moderator access is required." }, { status: 403 });
        const id = String(payload.reportId ?? "");
        const ref = firestore.collection(collections.reports).doc(id);
        const report = await ref.get();
        if (!report.exists) return Response.json({ error: "Report not found." }, { status: 404 });
        await ref.update({ status: String(payload.status ?? "triaged"), updated_at: now });
        const actionRef = firestore.collection(collections.moderationActions).doc();
        await actionRef.set({ id: actionRef.id, report_id: id, moderator_id: actor.id, action: String(payload.accountAction ?? "none"), reason: String(payload.resolution ?? "").slice(0, 1000), created_at: now });
        return Response.json({ resolved: true });
      }
      case "user.block": {
        const blockedUserId = String(payload.blockedUserId ?? "");
        if (!blockedUserId || blockedUserId === actor.id || !(await actorById(blockedUserId))) return Response.json({ error: "User not found." }, { status: 404 });
        const id = `${actor.id}_${blockedUserId}`;
        await firestore.collection(collections.blocks).doc(id).set({ id, blocker_id: actor.id, blocked_user_id: blockedUserId, created_at: now });
        return Response.json({ blocked: true });
      }
      default:
        return Response.json({ error: "Unsupported action." }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(`Firebase action failed: ${payload.action}`, error);
    return Response.json({ error: "The request could not be completed." }, { status: 500 });
  }
}
