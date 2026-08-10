import { firestore, firebaseStorage } from "@/lib/firebase/admin";
import { collections } from "@/lib/firebase/pilot";

export function mediaKeyFromUrl(value: string) {
  try {
    const url = new URL(value, "https://nestloop.local");
    if (!url.pathname.startsWith("/api/media/")) return null;
    const key = decodeURIComponent(url.pathname.slice("/api/media/".length));
    return key.startsWith("listing-media/") && !key.includes("..") ? key : null;
  } catch {
    return null;
  }
}

export async function registerMedia(input: {
  key: string;
  ownerId: string;
  originalName: string;
  contentType: string;
  byteSize: number;
}) {
  const ref = firestore.collection(collections.mediaAssets).doc();
  const now = Date.now();
  await ref.set({
    id: ref.id,
    key: input.key,
    owner_id: input.ownerId,
    original_name: input.originalName.slice(0, 180),
    content_type: input.contentType,
    byte_size: input.byteSize,
    status: "uploaded",
    attachment_type: null,
    attachment_id: null,
    created_at: now,
    updated_at: now,
  });
  return ref.id;
}

export async function syncMediaAttachments(input: {
  ownerId: string;
  attachmentType: "draft" | "listing" | "extra";
  attachmentId: string;
  urls: string[];
}) {
  const keys = [...new Set(input.urls.map(mediaKeyFromUrl).filter(Boolean))] as string[];
  const current = await firestore
    .collection(collections.mediaAssets)
    .where("owner_id", "==", input.ownerId)
    .where("attachment_id", "==", input.attachmentId)
    .get();
  const requested = keys.length
    ? await firestore
        .collection(collections.mediaAssets)
        .where("owner_id", "==", input.ownerId)
        .where("key", "in", keys.slice(0, 30))
        .get()
    : null;
  const batch = firestore.batch();
  const now = Date.now();
  for (const asset of current.docs) {
    if (!keys.includes(String(asset.data().key))) {
      batch.update(asset.ref, {
        status: "uploaded",
        attachment_type: null,
        attachment_id: null,
        updated_at: now,
      });
    }
  }
  for (const asset of requested?.docs ?? []) {
    batch.update(asset.ref, {
      status: "attached",
      attachment_type: input.attachmentType,
      attachment_id: input.attachmentId,
      updated_at: now,
    });
  }
  await batch.commit();
}

export async function deleteOwnedMedia(ownerId: string, key: string) {
  const assets = await firestore
    .collection(collections.mediaAssets)
    .where("owner_id", "==", ownerId)
    .where("key", "==", key)
    .limit(1)
    .get();
  const asset = assets.docs[0];
  if (!asset) return "missing" as const;
  if (asset.data().status === "attached") return "attached" as const;
  await firebaseStorage.bucket().file(key).delete({ ignoreNotFound: true });
  await asset.ref.update({ status: "deleted", updated_at: Date.now() });
  return "deleted" as const;
}

export async function cleanupOrphanedMedia(olderThan: number) {
  const assets = await firestore
    .collection(collections.mediaAssets)
    .where("status", "==", "uploaded")
    .get();
  const expired = assets.docs.filter((asset) => Number(asset.data().updated_at) < olderThan).slice(0, 100);
  const bucket = firebaseStorage.bucket();
  for (const asset of expired) {
    await bucket.file(String(asset.data().key)).delete({ ignoreNotFound: true });
    await asset.ref.update({ status: "deleted", updated_at: Date.now() });
  }
  return expired.length;
}
