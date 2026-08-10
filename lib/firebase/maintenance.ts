import { firestore } from "@/lib/firebase/admin";
import { cleanupOrphanedMedia } from "@/lib/firebase/media";
import { createNotification } from "@/lib/firebase/messaging";
import { collections, dataWithId } from "@/lib/firebase/pilot";

const DAY = 24 * 60 * 60 * 1000;

export async function runMaintenance(now = Date.now()) {
  const snapshot = await firestore.collection(collections.listings).where("status", "==", "live").get();
  const listings = snapshot.docs.map(dataWithId);
  let stale = 0;
  let reminded = 0;
  for (const listing of listings) {
    const expiresAt = Number(listing.expires_at ?? 0);
    if (!expiresAt) continue;
    if (expiresAt <= now) {
      await firestore.collection(collections.listings).doc(String(listing.id)).update({ status: "stale", updated_at: now });
      await createNotification({
        userId: String(listing.owner_id),
        kind: "listing",
        title: "Listing needs reconfirmation",
        body: "Your listing is no longer shown in discovery. Reconfirm it to make it live again.",
        targetId: String(listing.id),
        now,
      });
      stale += 1;
    } else if (expiresAt <= now + DAY) {
      const prior = await firestore
        .collection(collections.notifications)
        .where("user_id", "==", String(listing.owner_id))
        .where("target_id", "==", String(listing.id))
        .get();
      if (!prior.docs.some((doc) => doc.data().title === "Reconfirm your listing soon")) {
        await createNotification({
          userId: String(listing.owner_id),
          kind: "listing",
          title: "Reconfirm your listing soon",
          body: "Your listing will leave discovery within 24 hours unless you reconfirm availability.",
          targetId: String(listing.id),
          now,
        });
        reminded += 1;
      }
    }
  }
  const orphanedMedia = await cleanupOrphanedMedia(now - DAY);
  return { stale, reminded, orphanedMedia };
}
