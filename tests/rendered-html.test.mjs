import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function source(path) {
  return readFile(new URL(path, root), "utf8");
}

test("ships the agreed occupied-home MVP flows", async () => {
  const app = await source("app/NestlyApp.tsx");

  assert.match(app, /Find a room/);
  assert.match(app, /Post a vacancy/);
  assert.match(app, /I’m interested/);
  assert.match(app, /Send profile & interest/);
  assert.match(app, /Interested people/);
  assert.match(app, /Report conversation/);
  assert.match(app, /Block user/);
  assert.match(app, /Pause listing/);
  assert.match(app, /Withdraw listing/);
  assert.doesNotMatch(app, /WhatsApp/i);
  assert.match(app, /Mark as filled/);
  assert.match(app, /Bellandur pilot · 18\+/);
});

test("uses room-marketplace language instead of job language", async () => {
  const app = await source("app/NestlyApp.tsx");
  const firebase = await source("lib/firebase/pilot.ts");
  const api = await source("app/api/v1/route.ts");

  assert.doesNotMatch(app, />Apply\b/i);
  assert.doesNotMatch(app, /\bApplications?\b/);
  assert.doesNotMatch(app, /\bApplicants?\b/);
  assert.match(firebase, /interests: "interests"/);
  assert.match(api, /interest\.send/);
  assert.match(api, /listing\.reconfirm/);
});

test("includes installable app metadata", async () => {
  const manifest = await source("app/manifest.ts");
  const serviceWorker = await source("public/sw.js");

  assert.match(manifest, /display: "standalone"/);
  assert.match(manifest, /short_name: "Nestly"/);
  assert.match(manifest, /icon-192\.png/);
  assert.match(manifest, /icon-512\.png/);
  assert.match(serviceWorker, /nestly-shell-v1/);
});

test("keeps the seeker, poster, and operations journeys separate", async () => {
  const app = await source("app/NestlyApp.tsx");

  assert.match(app, /beginInterest/);
  assert.match(app, /hasCompleteProfile/);
  assert.match(app, /go\("profile-setup"\)/);
  assert.match(app, /go\("interest"\)/);
  assert.match(app, /go\("inbox"\)/);
  assert.match(app, /listing\.draft/);
  assert.match(app, /listing\.publish/);
  assert.match(app, /get\("mode"\) !== "operations"/);
  assert.doesNotMatch(app, /Moderator console/);
});

test("implements the pilot backend contracts", async () => {
  const api = await source("app/api/v1/route.ts");
  const health = await source("app/api/health/route.ts");
  const firebase = await source("lib/firebase/pilot.ts");

  for (const action of [
    "search.parse",
    "auth.request-code",
    "auth.verify-code",
    "interest.send",
    "message.send",
    "visit.propose",
    "visit.respond",
    "listing.draft",
    "listing.publish",
    "listing.update",
    "listing.draft.discard",
    "listing.status",
    "profile.settings",
    "search.save",
    "notification.read-all",
    "account.delete",
    "report.create",
    "report.resolve",
    "user.block",
  ]) {
    assert.match(api, new RegExp(action.replace(".", "\\.")));
  }
  assert.match(api, /canAccessConversation/);
  assert.match(firebase, /authChallenges: "auth_challenges"/);
  assert.match(firebase, /listingDrafts: "listing_drafts"/);
  assert.match(firebase, /moderationActions: "moderation_actions"/);
  assert.match(firebase, /userSettings: "user_settings"/);
  assert.match(firebase, /savedSearches: "saved_searches"/);
  assert.match(firebase, /notifications: "notifications"/);
  assert.match(health, /status: "ok"/);
});

test("connects the remaining deck controls to real pilot behavior", async () => {
  const app = await source("app/NestlyApp.tsx");
  const api = await source("app/api/v1/route.ts");
  const media = await source("app/api/media/route.ts");
  const firebase = await source("lib/firebase/pilot.ts");
  const search = await source("lib/firebase/search.ts");

  assert.match(app, /apiBootstrap/);
  assert.match(app, /setInterval\(\(\) => void loadActivity\(\), 5000\)/);
  assert.match(app, /type="file"/);
  assert.match(app, /Save this search/);
  assert.match(app, /Add must-have/);
  assert.match(app, /Add preference/);
  assert.match(app, /Move|Use as/);
  assert.match(app, /Filters results/);
  assert.match(app, /Improves ranking/);
  assert.match(app, /Approx\. \$\{distanceKm\.toFixed\(1\)\} km from \$\{anchor\}/);
  assert.match(app, /Describe requirements by voice/);
  assert.match(app, /Commute preferences/);
  assert.match(app, /Add a destination/);
  assert.match(search, /preferenceMatches/);
  assert.match(app, /Evidence completeness/);
  assert.match(app, /AI detected — tap to reject/);
  assert.match(app, /Two room photos are required/);
  assert.match(api, /commute\.calculate/);
  assert.match(api, /listing\.evidence\.recheck/);
  assert.match(firebase, /evidenceReviews: "evidence_reviews"/);
  assert.match(app, /Mark all read/);
  assert.match(app, /navigator\.share/);
  assert.match(app, /Reconfirm availability/);
  assert.match(app, /Type DELETE to remove your pilot account/);
  assert.match(app, /afterAuth/);
  assert.match(api, /videoUrl/);
  assert.match(firebase, /notifications: "notifications"/);
  assert.match(media, /Poster access is required/);
  assert.match(media, /uploadedBy: actorId/);
  assert.match(media, /\/api\/media\/\$\{key\}/);
  assert.match(app, /Move-in extras/);
  assert.match(app, /extra\.create/);
  assert.match(app, /extra\.reserve/);
  assert.match(firebase, /extras: "move_in_extras"/);
});

test("retains the explicitly excluded demo authentication flow", async () => {
  const app = await source("app/NestlyApp.tsx");
  const api = await source("app/api/v1/route.ts");

  assert.match(api, /auth\.request-code/);
  assert.match(api, /auth\.verify-code/);
  assert.match(api, /2468/);
  assert.match(app, /function AuthScreen/);
});

test("implements provider-backed AI, routing, and evidence fallbacks", async () => {
  const ai = await source("lib/nestly-ai.ts");
  const commute = await source("lib/commute.ts");
  const firebase = await source("lib/firebase/pilot.ts");

  assert.match(ai, /text:\s*\{\s*format:\s*\{\s*type: "json_schema"/);
  assert.match(ai, /store: false/);
  assert.match(ai, /input_image/);
  assert.match(ai, /requiredCount: 2/);
  assert.match(ai, /contentHash/);
  assert.match(ai, /not_photo_supported/);
  assert.match(ai, /deterministicContradictions/);
  assert.match(commute, /search\/geocode\/v6\/forward/);
  assert.match(commute, /directions\/v5\/mapbox/);
  assert.match(commute, /driving-traffic/);
  assert.match(commute, /privacy: "approximate"/);
  assert.match(firebase, /evidenceReviews: "evidence_reviews"/);
});

test("includes non-AI pilot operations and safeguards", async () => {
  const app = await source("app/NestlyApp.tsx");
  const api = await source("app/api/v1/route.ts");
  const maintenance = await source("lib/firebase/maintenance.ts");
  const messaging = await source("lib/firebase/messaging.ts");
  const serviceWorker = await source("public/sw.js");

  assert.match(api, /isRateLimited/);
  assert.match(api, /Too many requests/);
  assert.match(maintenance, /runMaintenance/);
  assert.match(maintenance, /Reconfirm your listing soon/);
  assert.match(messaging, /sendEachForMulticast/);
  assert.match(app, /serviceWorker\.register\("\/sw\.js"\)/);
  assert.match(app, /Device notifications/);
  assert.match(serviceWorker, /notificationclick/);
});

test("uses the published listing and a compact profile-first interest flow", async () => {
  const app = await source("app/NestlyApp.tsx");

  assert.match(app, /publishedListingId = result\.id/);
  assert.match(app, /setSelectedListingId\(publishedListingId\)/);
  assert.match(app, /<LiveScreen go=\{go\} listing=\{selectedListing\}/);
  assert.match(app, /Review and send/);
  assert.match(app, /Optional note/);
  assert.match(app, /Send profile & interest/);
  assert.match(app, /go\("profile-setup"\).*Edit|Edit[\s\S]*go\("profile-setup"\)/);
  assert.doesNotMatch(app, /Help the household understand you/);
  assert.doesNotMatch(app, /I can confirm my workplace and move-in window/);
});

test("keeps search, listing, conversation, and settings states truthful", async () => {
  const app = await source("app/NestlyApp.tsx");
  const api = await source("app/api/v1/route.ts");

  assert.doesNotMatch(app, /Local extraction is active/);
  assert.match(app, /visibleListings\.length === 1 \? "match" : "matches"/);
  assert.match(app, /Comparing from/);
  assert.match(app, /Photos not added yet/);
  assert.match(app, /Total monthly cost/);
  assert.match(app, /itemisation not provided yet/);
  assert.match(app, /Member names and contact details stay private/);
  assert.match(app, /No conversations yet/);
  assert.doesNotMatch(app, /Usually replies today/);
  assert.match(app, /Profile & settings/);
  assert.doesNotMatch(app, /Profile 85% complete/);
  assert.doesNotMatch(app, /Demo session/);
  assert.match(api, /reconfirmed_at/);
});

test("keeps the reproduced V1 functional defects fixed", async () => {
  const app = await source("app/NestlyApp.tsx");
  const api = await source("app/api/v1/route.ts");
  const search = await source("lib/firebase/search.ts");
  const ai = await source("lib/nestly-ai.ts");
  const firebaseClient = await source("lib/firebase/client.ts");
  const serviceWorker = await source("public/sw.js");

  assert.match(search, /normalizedText\.includes\(normalizedCriterion\)/);
  assert.doesNotMatch(ai, /"bed", "wardrobe", "desk", "private_room"/);
  assert.match(app, /extractPosterBasics/);
  assert.match(app, /hasCompleteClaimEvidence/);
  assert.match(api, /Support every advertised feature with photo evidence/);
  assert.match(app, /visit\?\.status === "proposed"/);
  assert.match(app, /Propose a visit/);
  assert.match(app, /LAST_JOURNEY_KEY/);
  assert.match(app, /lastJourney === "poster" \? "dashboard" : "results"/);
  assert.match(app, /function navigateFromPoster/);
  assert.match(app, /next === "results" \|\| next === "saved"[\s\S]*setJourney\("seeker"\)/);
  assert.match(app, /rent \+ costs not provided/);
  assert.match(app, /params\.get\("listing"\)/);
  assert.match(app, /setSelectedListingId\(listingId\)/);
  assert.match(app, /`\/\?listing=\$\{encodeURIComponent\(listing\.id\)\}`/);
  assert.match(app, /window\.location\.origin/);
  assert.doesNotMatch(app, /People can browse without creating an account/);
  assert.match(firebaseClient, /getToken/);
  assert.match(app, /action: "device\.register"/);
  assert.match(serviceWorker, /addEventListener\("push"/);
});
