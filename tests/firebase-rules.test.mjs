import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { getBytes, ref, uploadBytes } from "firebase/storage";

const projectId = "demo-nestloop";
let testEnv;

before(async () => {
  const [firestoreRules, storageRules] = await Promise.all([
    readFile("firestore.rules", "utf8"),
    readFile("storage.rules", "utf8"),
  ]);

  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { host: "127.0.0.1", port: 8080, rules: firestoreRules },
    storage: { host: "127.0.0.1", port: 9199, rules: storageRules },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.clearStorage();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "listings/live-room"), {
      owner_id: "poster-one",
      status: "live",
    });
    await setDoc(doc(context.firestore(), "listings/draft-room"), {
      owner_id: "poster-one",
      status: "draft",
    });
  });
});

after(async () => {
  await testEnv?.cleanup();
});

test("Firestore exposes only live listings or an owner's own listing", async () => {
  const guest = testEnv.unauthenticatedContext().firestore();
  const owner = testEnv.authenticatedContext("poster-one").firestore();
  const stranger = testEnv.authenticatedContext("poster-two").firestore();

  const publicListing = await assertSucceeds(getDoc(doc(guest, "listings/live-room")));
  assert.equal(publicListing.data()?.status, "live");
  await assertFails(getDoc(doc(guest, "listings/draft-room")));
  await assertSucceeds(getDoc(doc(owner, "listings/draft-room")));
  await assertFails(getDoc(doc(stranger, "listings/draft-room")));
});

test("Firestore clients cannot bypass the server to create or modify listings", async () => {
  const owner = testEnv.authenticatedContext("poster-one").firestore();

  await assertFails(setDoc(doc(owner, "listings/new-room"), {
    owner_id: "poster-one",
    status: "live",
  }));
  await assertFails(setDoc(doc(owner, "listings/draft-room"), {
    owner_id: "poster-one",
    status: "live",
  }));
});

test("Storage accepts only an owner's supported room image under 8 MB", async () => {
  const ownerStorage = testEnv.authenticatedContext("poster-one").storage();
  const strangerStorage = testEnv.authenticatedContext("poster-two").storage();
  const imageBytes = new Uint8Array([137, 80, 78, 71]);

  await assertSucceeds(uploadBytes(
    ref(ownerStorage, "listing-media/poster-one/room.png"),
    imageBytes,
    { contentType: "image/png" },
  ));
  await assertFails(uploadBytes(
    ref(strangerStorage, "listing-media/poster-one/stolen.png"),
    imageBytes,
    { contentType: "image/png" },
  ));
  await assertFails(uploadBytes(
    ref(ownerStorage, "listing-media/poster-one/notes.txt"),
    new TextEncoder().encode("not an image"),
    { contentType: "text/plain" },
  ));
  await assertFails(uploadBytes(
    ref(ownerStorage, "listing-media/poster-one/oversized.png"),
    new Uint8Array(8 * 1024 * 1024),
    { contentType: "image/png" },
  ));
});

test("Storage media is publicly readable after an allowed upload", async () => {
  const ownerStorage = testEnv.authenticatedContext("poster-one").storage();
  const publicStorage = testEnv.unauthenticatedContext().storage();
  const path = "listing-media/poster-one/public-room.webp";

  await assertSucceeds(uploadBytes(
    ref(ownerStorage, path),
    new Uint8Array([82, 73, 70, 70]),
    { contentType: "image/webp" },
  ));
  const downloaded = await assertSucceeds(getBytes(ref(publicStorage, path)));
  assert.equal(downloaded.byteLength, 4);
});
