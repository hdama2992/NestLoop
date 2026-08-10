import { getApps, initializeApp } from "firebase/app";
import { getMessaging, getToken, isSupported } from "firebase/messaging";

type PushRegistrationResult =
  | { state: "registered"; token: string }
  | { state: "unsupported" | "unconfigured" | "failed"; token?: never };

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export async function registerWebPushToken(
  serviceWorkerRegistration: ServiceWorkerRegistration,
): Promise<PushRegistrationResult> {
  if (
    !firebaseConfig.apiKey ||
    !firebaseConfig.projectId ||
    !firebaseConfig.messagingSenderId ||
    !firebaseConfig.appId
  ) {
    return { state: "unconfigured" };
  }
  if (!(await isSupported())) return { state: "unsupported" };

  try {
    const app =
      getApps().find((candidate) => candidate.name === "nestloop-web") ??
      initializeApp(firebaseConfig, "nestloop-web");
    const messaging = getMessaging(app);
    const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY?.trim();
    const token = await getToken(messaging, {
      serviceWorkerRegistration,
      ...(vapidKey ? { vapidKey } : {}),
    });
    return token ? { state: "registered", token } : { state: "failed" };
  } catch {
    return { state: "failed" };
  }
}
