import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const baseUrl = process.env.NESTLOOP_E2E_BASE_URL;

async function api(payload) {
  const response = await fetch(`${baseUrl}/api/v1`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = await response.json();
  if (!response.ok) {
    throw new Error(`${payload.action} failed (${response.status}): ${body.error}`);
  }
  return body;
}

async function bootstrap(actorId) {
  const response = await fetch(
    `${baseUrl}/api/v1?actor=${encodeURIComponent(actorId)}`,
  );
  assert.equal(response.status, 200);
  return response.json();
}

async function resetFirestore() {
  const host = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";
  const project = process.env.FIREBASE_PROJECT_ID ?? "demo-nestloop";
  const response = await fetch(
    `http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`,
    { method: "DELETE" },
  );
  assert.ok(response.ok, `Could not reset Firestore emulator (${response.status}).`);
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
  assert.equal(response.status, 201, result.error);
  return result.uploaded;
}

async function deleteStorageObjects(uploaded) {
  const host = process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? "127.0.0.1:9199";
  const bucket = process.env.FIREBASE_STORAGE_BUCKET ?? "demo-nestloop.appspot.com";
  await Promise.all(
    uploaded.map((item) =>
      fetch(`http://${host}/v0/b/${bucket}/o/${encodeURIComponent(item.key)}`, {
        method: "DELETE",
      }),
    ),
  );
}

test(
  "poster publishes a real vacancy and seeker completes the room-finding journey",
  { skip: !baseUrl, timeout: 120_000 },
  async () => {
    await resetFirestore();
    let uploaded = [];
    const sourceText =
      "Private furnished room available in Bellandur from 20 Aug. ₹19,500 monthly rent plus utilities. Attached bathroom and private balcony. We’re two working professionals and keep weekdays quiet.";

    try {
      const cleanSeeker = await bootstrap("demo-seeker");
      assert.deepEqual(cleanSeeker.listings, []);
      assert.deepEqual(cleanSeeker.interests, []);
      assert.deepEqual(cleanSeeker.messages, []);

      const cleanPoster = await bootstrap("demo-poster");
      assert.deepEqual(cleanPoster.ownedListings, []);

      uploaded = await uploadPhotos();
      assert.equal(uploaded.length, 2);
      const photos = uploaded.map((item) => item.url);

      const draft = await api({
        action: "listing.draft",
        actorId: "demo-poster",
        sourceText,
        locality: "Bellandur",
        availableFrom: "20 Aug",
        photos,
      });
      assert.equal(draft.draft.roomRentPaise, 1_950_000);
      assert.equal(draft.draft.moveIn, "20 Aug");
      assert.equal(draft.draft.photos.length, 2);
      assert.equal(
        draft.draft.evidenceReview.claims.find((claim) => claim.key === "furnished")
          .supportedCount,
        0,
      );

      const incompleteEvidence = await api({
        action: "listing.evidence.recheck",
        actorId: "demo-poster",
        subjectType: "draft",
        subjectId: draft.id,
        sourceText,
        facts: {
          privateBath: true,
          privateBalcony: true,
          furnished: true,
        },
        photos: [
          {
            id: "photo-1",
            url: photos[0],
            ownerLabels: ["private_room", "balcony"],
          },
          {
            id: "photo-2",
            url: photos[1],
            ownerLabels: ["private_room", "bathroom"],
          },
        ],
      });
      assert.equal(
        incompleteEvidence.review.claims.find((claim) => claim.key === "furnished")
          .supportedCount,
        0,
      );
      assert.ok(incompleteEvidence.review.completenessScore < 100);

      const evidence = await api({
        action: "listing.evidence.recheck",
        actorId: "demo-poster",
        subjectType: "draft",
        subjectId: draft.id,
        sourceText,
        facts: {
          privateBath: true,
          privateBalcony: true,
          furnished: true,
        },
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
      const roomClaim = evidence.review.claims.find(
        (claim) => claim.key === "private_room",
      );
      assert.equal(roomClaim.supportedCount, 2);
      const furnishedClaim = evidence.review.claims.find(
        (claim) => claim.key === "furnished",
      );
      assert.equal(furnishedClaim.supportedCount, 1);

      const published = await api({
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

      const posterAfterPublish = await bootstrap("demo-poster");
      assert.equal(posterAfterPublish.ownedListings.length, 1);
      assert.equal(posterAfterPublish.ownedListings[0].id, published.id);

      const extra = await api({
        action: "extra.create",
        actorId: "demo-poster",
        listingId: published.id,
        title: "Study desk",
        condition: "good",
        pricePaise: 250_000,
      });
      assert.ok(extra.id);

      const interpreted = await api({
        action: "search.parse",
        actorId: "demo-seeker",
        query:
          "I need a furnished private room in Bellandur under ₹22,000 with an attached bathroom, private balcony and a commute to Ecoworld.",
      });
      assert.ok(interpreted.interpreted.mustHaves.length > 0);

      const seekerResults = await bootstrap("demo-seeker");
      assert.equal(seekerResults.listings.length, 1);
      assert.equal(seekerResults.listings[0].id, published.id);

      const ranked = await api({
        action: "search.results",
        actorId: "demo-seeker",
        mustHaves: interpreted.interpreted.mustHaves,
        preferences: interpreted.interpreted.preferences,
        maxBudgetPaise: 2_200_000,
        commuteAnchor: "Ecoworld",
        travelMode: "driving",
        timeBand: "morning",
      });
      assert.equal(ranked.results.length, 1);
      assert.equal(ranked.results[0].listingId, published.id);
      assert.ok(ranked.results[0].commute.distanceKm > 0);

      const unsupportedMustHave = await api({
        action: "search.results",
        actorId: "demo-seeker",
        mustHaves: [...interpreted.interpreted.mustHaves, "Pet friendly"],
        preferences: interpreted.interpreted.preferences,
        maxBudgetPaise: 2_200_000,
        commuteAnchor: "Ecoworld",
        travelMode: "driving",
        timeBand: "morning",
      });
      assert.equal(unsupportedMustHave.results.length, 0);

      const commute = await api({
        action: "commute.calculate",
        actorId: "demo-seeker",
        listingId: published.id,
        anchorLabel: "Ecoworld",
        travelMode: "driving",
        timeBand: "morning",
      });
      assert.ok(commute.commute.distanceKm > 0);
      assert.ok(commute.commute.durationMinutes > 0);

      await api({
        action: "save.toggle",
        actorId: "demo-seeker",
        listingId: published.id,
      });

      const reservedExtra = await api({
        action: "extra.reserve",
        actorId: "demo-seeker",
        extraId: extra.id,
      });
      assert.equal(reservedExtra.reserved, true);

      const interest = await api({
        action: "interest.send",
        actorId: "demo-seeker",
        listingId: published.id,
        message:
          "I’m interested in this home and would like to speak with the household.",
        moveIn: "2026-08-20",
        workplace: "Ecoworld",
        budgetPaise: 2_200_000,
      });

      const updatedInterest = await api({
        action: "interest.send",
        actorId: "demo-seeker",
        listingId: published.id,
        message:
          "I’m still interested and have confirmed that this home fits my move-in window.",
        moveIn: "2026-08-20",
        workplace: "Ecoworld",
        budgetPaise: 2_200_000,
      });
      assert.equal(updatedInterest.id, interest.id);

      const seekerMessage = await api({
        action: "message.send",
        actorId: "demo-seeker",
        interestId: interest.id,
        body: "Is the utilities estimate available before I arrange a visit?",
      });
      assert.ok(seekerMessage.id);

      const posterInbox = await bootstrap("demo-poster");
      assert.equal(posterInbox.interests.length, 1);
      assert.equal(posterInbox.messages.length, 1);

      await api({
        action: "interest.status",
        actorId: "demo-poster",
        interestId: interest.id,
        status: "accepted",
      });
      const posterMessage = await api({
        action: "message.send",
        actorId: "demo-poster",
        interestId: interest.id,
        body: "Yes, I’ll share the latest average utility amount in this chat.",
      });
      assert.ok(posterMessage.id);

      const visit = await api({
        action: "visit.propose",
        actorId: "demo-poster",
        interestId: interest.id,
        startsAt: Date.now() + 2 * 24 * 60 * 60 * 1000,
      });
      assert.ok(visit.id);

      const visitResponse = await api({
        action: "visit.respond",
        actorId: "demo-seeker",
        visitId: visit.id,
        status: "accepted",
      });
      assert.equal(visitResponse.status, "accepted");

      const readReceipt = await api({
        action: "conversation.read",
        actorId: "demo-seeker",
        interestId: interest.id,
        readAt: Date.now(),
      });
      assert.equal(readReceipt.read, true);

      const report = await api({
        action: "report.create",
        actorId: "demo-seeker",
        subjectType: "message",
        subjectId: posterMessage.id,
        category: "harassment",
        description: "Functional test report for moderator handoff.",
      });
      assert.ok(report.id);

      const adminQueue = await bootstrap("demo-admin");
      assert.equal(adminQueue.reports.length, 1);
      const resolution = await api({
        action: "report.resolve",
        actorId: "demo-admin",
        reportId: report.id,
        status: "resolved",
        accountAction: "none",
        resolution: "Reviewed during the V1 functional test.",
      });
      assert.equal(resolution.resolved, true);

      const block = await api({
        action: "user.block",
        actorId: "demo-seeker",
        blockedUserId: "demo-poster",
      });
      assert.equal(block.blocked, true);

      const seekerCompleted = await bootstrap("demo-seeker");
      assert.equal(seekerCompleted.interests[0].status, "visit_proposed");
      assert.equal(seekerCompleted.messages.length, 2);
      assert.equal(seekerCompleted.visits.length, 1);
      assert.ok(seekerCompleted.notifications.length >= 1);
      const activity = await fetch(
        `${baseUrl}/api/v1?actor=demo-seeker&since=0`,
      ).then((response) => response.json());
      assert.equal(activity.messages.length, 2);
      assert.ok(activity.unreadCount >= 1);

      const readAll = await api({
        action: "notification.read-all",
        actorId: "demo-seeker",
      });
      assert.equal(readAll.read, true);

      const paused = await api({
        action: "listing.status",
        actorId: "demo-poster",
        listingId: published.id,
        status: "paused",
      });
      assert.equal(paused.status, "paused");
      assert.equal((await bootstrap("demo-seeker")).listings.length, 0);

      const reconfirmed = await api({
        action: "listing.reconfirm",
        actorId: "demo-poster",
        listingId: published.id,
      });
      assert.ok(reconfirmed.expiresAt > reconfirmed.reconfirmedAt);
      assert.equal((await bootstrap("demo-seeker")).listings.length, 1);
    } finally {
      await resetFirestore();
      await deleteStorageObjects(uploaded);
    }

    const cleanAgain = await bootstrap("demo-seeker");
    assert.deepEqual(cleanAgain.listings, []);
    assert.deepEqual(cleanAgain.interests, []);
    assert.deepEqual(cleanAgain.messages, []);
  },
);
