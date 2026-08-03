import { firestore } from "@/lib/firebase/admin";
import { calculateCommute, type CommuteResult } from "@/lib/commute";
import { collections, dataWithId, parseJson } from "@/lib/firebase/pilot";
import type { TimeBand, TravelMode } from "@/lib/nestloop-ai";

type SearchRequest = {
  mustHaves: string[];
  preferences: string[];
  maxBudgetPaise?: number;
  commuteAnchor?: string;
  travelMode: TravelMode;
  timeBand: TimeBand;
  mapboxAccessToken?: string;
  limit?: number;
};

function matches(listing: Record<string, unknown>, criterion: string, commute?: CommuteResult) {
  const value = criterion.toLowerCase();
  const text = `${listing.title} ${listing.description} ${listing.household_text} ${listing.tags_json}`.toLowerCase();
  if (value.includes("private room")) return String(listing.room_text).toLowerCase().includes("private");
  if (value.includes("furnished")) return Boolean(listing.furnished);
  if (value.includes("balcony")) return Boolean(listing.private_balcony);
  if (value.includes("attached bath")) return Boolean(listing.private_bath);
  if (value.includes("quiet")) return /quiet|calm|peaceful/.test(text);
  if (value.includes("sunlight")) return /sun|light|bright/.test(text);
  const budget = criterion.match(/₹?\s*([\d,]{4,})/);
  if (budget) return Number(listing.effective_monthly_paise) <= Number(budget[1].replaceAll(",", "")) * 100;
  const distance = criterion.match(/([\d.]+)\s*km/i);
  if (distance && commute) return commute.distanceKm <= Number(distance[1]);
  if (value.startsWith("near ") && commute) return commute.distanceKm <= 6;
  const normalizedCriterion = value
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const normalizedText = text
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ");
  return normalizedCriterion.length >= 3 && normalizedText.includes(normalizedCriterion);
}

export async function searchListings(input: SearchRequest) {
  const snapshot = await firestore.collection(collections.listings).where("status", "==", "live").get();
  const now = Date.now();
  const listings = snapshot.docs
    .map(dataWithId)
    .filter((listing) => !listing.expires_at || Number(listing.expires_at) > now)
    .filter((listing) => !input.maxBudgetPaise || Number(listing.effective_monthly_paise) <= input.maxBudgetPaise);
  const results = await Promise.all(
    listings.slice(0, 100).map(async (listing) => {
      const latitude = Number(listing.latitude_e6) / 1_000_000;
      const longitude = Number(listing.longitude_e6) / 1_000_000;
      const commute = input.commuteAnchor
        ? await calculateCommute({
            anchorLabel: input.commuteAnchor,
            listingLabel: `${listing.locality}, Bengaluru`,
            listingCoordinates:
              Number.isFinite(latitude) && Number.isFinite(longitude) && latitude && longitude
                ? { latitude, longitude }
                : undefined,
            mode: input.travelMode,
            timeBand: input.timeBand,
            mapboxAccessToken: input.mapboxAccessToken,
          })
        : undefined;
      const mustMatches = input.mustHaves.filter((criterion) => matches(listing, criterion, commute));
      const preferenceMatches = input.preferences.filter((criterion) => matches(listing, criterion, commute));
      const passes = mustMatches.length === input.mustHaves.length;
      const mustRatio = input.mustHaves.length ? mustMatches.length / input.mustHaves.length : 1;
      const preferenceRatio = input.preferences.length ? preferenceMatches.length / input.preferences.length : 1;
      return {
        listingId: String(listing.id),
        fit: Math.round(55 + mustRatio * 35 + preferenceRatio * 10),
        passes,
        commute,
        explanation: `${mustMatches.length}/${input.mustHaves.length} must-haves matched${preferenceMatches.length ? ` · ${preferenceMatches.slice(0, 2).join(" + ")}` : ""}`,
        matchedPreferences: preferenceMatches,
        tags: parseJson<string[]>(listing.tags_json, []),
      };
    }),
  );
  return results
    .filter((result) => result.passes)
    .sort((left, right) => right.fit - left.fit || (left.commute?.durationMinutes ?? 9999) - (right.commute?.durationMinutes ?? 9999))
    .slice(0, Math.min(Math.max(input.limit ?? 30, 1), 50));
}
