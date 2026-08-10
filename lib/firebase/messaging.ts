import { firestore, firebaseMessaging } from "@/lib/firebase/admin";
import { collections, dataWithId, documentsByIds, parseJson } from "@/lib/firebase/pilot";

export type NotificationKind = "interest" | "message" | "visit" | "listing" | "moderation";

export async function canAccessConversation(actorId: string, interestId: string) {
  const interest = await firestore.collection(collections.interests).doc(interestId).get();
  if (!interest.exists) return false;
  const data = interest.data()!;
  return data.seeker_id === actorId || data.owner_id === actorId;
}

export async function conversationRecipient(actorId: string, interestId: string) {
  const interest = await firestore.collection(collections.interests).doc(interestId).get();
  if (!interest.exists) return null;
  const data = interest.data()!;
  if (data.seeker_id === actorId) return String(data.owner_id);
  if (data.owner_id === actorId) return String(data.seeker_id);
  return null;
}

export async function createNotification(input: {
  userId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  targetId?: string;
  now?: number;
}) {
  const settings = await firestore.collection(collections.userSettings).doc(input.userId).get();
  const alerts = parseJson<Record<string, boolean>>(settings.data()?.alerts_json, {});
  const preference =
    input.kind === "message" || input.kind === "interest"
      ? "messages"
      : input.kind === "visit"
        ? "visits"
        : input.kind === "listing"
          ? "listingFreshness"
          : null;
  if (preference && alerts[preference] === false) return null;

  const ref = firestore.collection(collections.notifications).doc();
  const createdAt = input.now ?? Date.now();
  const notification = {
    id: ref.id,
    user_id: input.userId,
    kind: input.kind,
    title: input.title.slice(0, 160),
    body: input.body.slice(0, 500),
    target_id: input.targetId ?? null,
    read_at: null,
    created_at: createdAt,
  };
  await ref.set(notification);

  const tokens = await firestore
    .collection(collections.deviceTokens)
    .where("user_id", "==", input.userId)
    .get();
  const registrationTokens = tokens.docs.map((doc) => String(doc.data().token)).filter(Boolean);
  if (registrationTokens.length) {
    await firebaseMessaging
      .sendEachForMulticast({
        tokens: registrationTokens.slice(0, 500),
        notification: { title: notification.title, body: notification.body },
        data: {
          kind: input.kind,
          targetId: input.targetId ?? "",
        },
        webpush: { fcmOptions: { link: "/" } },
      })
      .catch(() => undefined);
  }
  return notification;
}

export async function markConversationRead(
  actorId: string,
  interestId: string,
  readAt = Date.now(),
) {
  if (!(await canAccessConversation(actorId, interestId))) return false;
  const receiptId = `${interestId}_${actorId}`;
  const batch = firestore.batch();
  batch.set(
    firestore.collection(collections.conversationReads).doc(receiptId),
    { id: receiptId, interest_id: interestId, user_id: actorId, last_read_at: readAt },
    { merge: true },
  );
  const notifications = await firestore
    .collection(collections.notifications)
    .where("user_id", "==", actorId)
    .where("target_id", "==", interestId)
    .get();
  for (const notification of notifications.docs) {
    if (notification.data().kind === "message" && !notification.data().read_at) {
      batch.update(notification.ref, { read_at: readAt });
    }
  }
  await batch.commit();
  return true;
}

export async function incrementalActivity(actorId: string, since: number) {
  const safeSince = Number.isFinite(since) && since > 0 ? since : 0;
  const interestSnapshots = await Promise.all([
    firestore.collection(collections.interests).where("seeker_id", "==", actorId).get(),
    firestore.collection(collections.interests).where("owner_id", "==", actorId).get(),
  ]);
  const interestIds = [
    ...new Set(interestSnapshots.flatMap((snapshot) => snapshot.docs.map((doc) => doc.id))),
  ];
  const messageRows: Record<string, unknown>[] = [];
  for (let index = 0; index < interestIds.length; index += 30) {
    const chunk = interestIds.slice(index, index + 30);
    if (!chunk.length) continue;
    const snapshot = await firestore
      .collection(collections.messages)
      .where("interest_id", "in", chunk)
      .get();
    messageRows.push(
      ...snapshot.docs
        .map(dataWithId)
        .filter((message) => Number(message.created_at) > safeSince),
    );
  }
  const senderIds = messageRows.map((message) => String(message.sender_id));
  const senders = new Map(
    (await documentsByIds(collections.users, senderIds)).map((user) => [
      String(user.id),
      String(user.display_name),
    ]),
  );
  const notificationSnapshot = await firestore
    .collection(collections.notifications)
    .where("user_id", "==", actorId)
    .get();
  const notifications = notificationSnapshot.docs
    .map(dataWithId)
    .filter((notification) => Number(notification.created_at) > safeSince)
    .sort((a, b) => Number(a.created_at) - Number(b.created_at));
  return {
    messages: messageRows
      .map(
        (message) =>
          ({
            ...message,
            sender_name: senders.get(String(message.sender_id)),
          }) as Record<string, unknown>,
      )
      .sort((a, b) => Number(a.created_at) - Number(b.created_at)),
    notifications,
    unreadCount: notificationSnapshot.docs.filter((doc) => !doc.data().read_at).length,
    serverTime: Date.now(),
  };
}
