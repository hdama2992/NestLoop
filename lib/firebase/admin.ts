import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { getStorage } from "firebase-admin/storage";

const projectId =
  process.env.FIREBASE_PROJECT_ID ??
  process.env.GCLOUD_PROJECT ??
  "demo-nestloop";
const storageBucket =
  process.env.FIREBASE_STORAGE_BUCKET ?? `${projectId}.firebasestorage.app`;
const emulatorMode = Boolean(
  process.env.FIRESTORE_EMULATOR_HOST ||
    process.env.FIREBASE_STORAGE_EMULATOR_HOST ||
    projectId.startsWith("demo-"),
);

function credential() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (raw) return cert(JSON.parse(raw));
  return applicationDefault();
}

export const firebaseAdminApp =
  getApps()[0] ??
  initializeApp({
    projectId,
    storageBucket,
    ...(emulatorMode ? {} : { credential: credential() }),
  });

export const firestore = getFirestore(firebaseAdminApp);
const firebaseRuntime = globalThis as typeof globalThis & {
  __nestlyFirestoreSettingsApplied?: boolean;
};
if (!firebaseRuntime.__nestlyFirestoreSettingsApplied) {
  firestore.settings({ ignoreUndefinedProperties: true });
  firebaseRuntime.__nestlyFirestoreSettingsApplied = true;
}

export const firebaseAuth = getAuth(firebaseAdminApp);
export const firebaseStorage = getStorage(firebaseAdminApp);
export const firebaseMessaging = getMessaging(firebaseAdminApp);
export const firebaseProjectId = projectId;

export function isFirebaseEmulator() {
  return emulatorMode;
}
