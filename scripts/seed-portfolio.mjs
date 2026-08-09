import { readFile } from "node:fs/promises";

const baseUrl = process.env.NESTLOOP_E2E_BASE_URL ?? "http://127.0.0.1:4173";
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";
const projectId = process.env.FIREBASE_PROJECT_ID ?? "demo-nestloop";

if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseUrl)) {
  throw new Error("Portfolio seeding is restricted to a loopback app URL.");
}
if (!projectId.startsWith("demo-")) {
  throw new Error("Portfolio seeding is restricted to a demo Firebase project.");
}

async function request(payload) {
  const response = await fetch(`${baseUrl}/api/v1`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(`${payload.action} failed (${response.status}): ${result.error}`);
  }
  return result;
}

async function resetFirestore() {
  const response = await fetch(
    `http://${firestoreHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
    { method: "DELETE" },
  );
  if (!response.ok) throw new Error(`Could not reset demo Firestore (${response.status}).`);
}

async function uploadPhotos() {
  const form = new FormData();
  form.set("actorId", "demo-poster");
  for (const name of ["nestloop-room-sunlit.png", "nestloop-room-quiet.png"]) {
    const bytes = await readFile(new URL(`../public/assets/${name}`, import.meta.url));
    form.append("files", new Blob([bytes], { type: "image/png" }), name);
  }
  const response = await fetch(`${baseUrl}/api/media`, { method: "POST", body: form });
  const result = await response.json();
  if (!response.ok) throw new Error(`Photo upload failed (${response.status}): ${result.error}`);
  return result.uploaded.map((item) => item.url);
}

await resetFirestore();
await Promise.all([
  fetch(`${baseUrl}/api/v1?actor=demo-seeker`),
  fetch(`${baseUrl}/api/v1?actor=demo-poster`),
]);

const sourceText =
  "Private furnished room available in Bellandur from 20 Aug. ₹19,500 monthly rent plus utilities. Attached bathroom and private balcony. We’re two working professionals and keep weekdays quiet.";
const photos = await uploadPhotos();
const draft = await request({
  action: "listing.draft",
  actorId: "demo-poster",
  sourceText,
  locality: "Bellandur",
  availableFrom: "20 Aug",
  photos,
});
await request({
  action: "listing.evidence.recheck",
  actorId: "demo-poster",
  subjectType: "draft",
  subjectId: draft.id,
  sourceText,
  facts: { privateBath: true, privateBalcony: true, furnished: true },
  photos: [
    {
      id: "photo-1",
      url: photos[0],
      ownerLabels: ["private_room", "balcony", "bed"],
    },
    {
      id: "photo-2",
      url: photos[1],
      ownerLabels: ["private_room", "bathroom"],
    },
  ],
});
const listing = await request({
  action: "listing.publish",
  actorId: "demo-poster",
  draftId: draft.id,
  title: draft.draft.title,
  locality: draft.draft.locality,
  sourceText,
  roomRentPaise: draft.draft.roomRentPaise,
  effectiveMonthlyPaise: draft.draft.effectiveMonthlyPaise,
  moveIn: draft.draft.moveIn,
  privateBath: true,
  privateBalcony: true,
  photos,
});
await request({
  action: "extra.create",
  actorId: "demo-poster",
  listingId: listing.id,
  title: "Study desk",
  condition: "good",
  pricePaise: 250_000,
});
const interest = await request({
  action: "interest.send",
  actorId: "demo-seeker",
  listingId: listing.id,
  message: "I’m interested in this home and would like to speak with the household.",
  moveIn: "2026-08-20",
  workplace: "Ecoworld",
  budgetPaise: 2_200_000,
});
await request({
  action: "interest.status",
  actorId: "demo-poster",
  interestId: interest.id,
  status: "accepted",
});
await request({
  action: "message.send",
  actorId: "demo-poster",
  interestId: interest.id,
  body: "Yes, I’ll share the latest utility estimate here before your visit.",
});

console.log(JSON.stringify({ listingId: listing.id, listingTitle: draft.draft.title }));
