import assert from "node:assert/strict";
import test from "node:test";

const baseUrl = process.env.NESTLOOP_E2E_BASE_URL;

async function resetFirestore() {
  const host = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";
  const project = process.env.FIREBASE_PROJECT_ID ?? "demo-nestloop";
  const response = await fetch(
    `http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`,
    { method: "DELETE" },
  );
  assert.ok(response.ok, `Could not reset Firestore emulator (${response.status}).`);
}

async function post(payload) {
  const response = await fetch(`${baseUrl}/api/v1`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { error: text };
  }
  return { status: response.status, body };
}

test(
  "rejects invalid or unauthorized V1 user actions",
  { skip: !baseUrl, timeout: 60_000 },
  async () => {
    await resetFirestore();
    await fetch(`${baseUrl}/api/v1?actor=demo-seeker`);

    const cases = [
      {
        name: "unknown actor",
        payload: { action: "search.parse", actorId: "unknown-user", query: "A valid search description" },
        status: 401,
      },
      {
        name: "short search",
        payload: { action: "search.parse", actorId: "demo-seeker", query: "room" },
        status: 422,
      },
      {
        name: "seeker listing creation",
        payload: {
          action: "listing.draft",
          actorId: "demo-seeker",
          sourceText: "Private room in Bellandur for ₹19,500 from 20 Aug.",
          locality: "Bellandur",
        },
        status: 403,
      },
      {
        name: "poster interest",
        payload: {
          action: "interest.send",
          actorId: "demo-poster",
          listingId: "missing",
          message: "I am interested in this room and household.",
          workplace: "Ecoworld",
          moveIn: "20 Aug",
          budgetPaise: 2_200_000,
        },
        status: 403,
      },
      {
        name: "publish without evidence review",
        payload: {
          action: "listing.publish",
          actorId: "demo-poster",
          title: "Private room in Bellandur",
          locality: "Bellandur",
          sourceText: "Private room in Bellandur for ₹19,500 from 20 Aug with utilities extra.",
          roomRentPaise: 1_950_000,
          effectiveMonthlyPaise: 1_950_000,
          photos: ["https://example.com/room-1.webp", "https://example.com/room-2.webp"],
        },
        status: 422,
      },
      {
        name: "missing listing interest",
        payload: {
          action: "interest.send",
          actorId: "demo-seeker",
          listingId: "missing",
          message: "I am interested in this room and household.",
          workplace: "Ecoworld",
          moveIn: "20 Aug",
          budgetPaise: 2_200_000,
        },
        status: 422,
      },
      {
        name: "unauthorized conversation",
        payload: {
          action: "message.send",
          actorId: "demo-seeker",
          interestId: "missing",
          body: "Hello",
        },
        status: 404,
      },
      {
        name: "invalid visit time",
        payload: {
          action: "visit.propose",
          actorId: "demo-seeker",
          interestId: "missing",
          startsAt: Date.now(),
        },
        status: 404,
      },
      {
        name: "invalid notification token",
        payload: { action: "device.register", actorId: "demo-seeker", token: "short" },
        status: 422,
      },
      {
        name: "unconfirmed account deletion",
        payload: { action: "account.delete", actorId: "demo-seeker", confirmation: "NO" },
        status: 422,
      },
      {
        name: "invalid report target",
        payload: {
          action: "report.create",
          actorId: "demo-seeker",
          subjectType: "anything",
          subjectId: "missing",
        },
        status: 422,
      },
    ];

    for (const item of cases) {
      const result = await post(item.payload);
      assert.equal(result.status, item.status, `${item.name}: ${result.body.error}`);
    }

    const registeredDevice = await post({
      action: "device.register",
      actorId: "demo-seeker",
      token: "test-fcm-token-with-enough-length-1234567890",
    });
    assert.equal(registeredDevice.status, 200);
    assert.equal(registeredDevice.body.registered, true);

    const maintenance = await fetch(`${baseUrl}/api/internal/maintenance`, {
      method: "POST",
    });
    assert.equal(maintenance.status, 401);

    await resetFirestore();
  },
);
