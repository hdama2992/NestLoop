import { firebaseProjectId, firebaseStorage, firestore, isFirebaseEmulator } from "@/lib/firebase/admin";
import { collections, ensureDemoActors } from "@/lib/firebase/pilot";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    await ensureDemoActors();
    await firestore.collection(collections.users).limit(1).get();
    return Response.json({
      service: "nestloop-firebase-api",
      status: "ok",
      database: "firestore-ready",
      media: firebaseStorage.bucket().name ? "firebase-storage-ready" : "missing",
      runtime: isFirebaseEmulator() ? "firebase-emulator" : "firebase-production",
      projectId: firebaseProjectId,
      version: "1.0.0-firebase",
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Firebase health check failed", error);
    return Response.json(
      {
        service: "nestloop-firebase-api",
        status: "degraded",
        database: "unavailable",
        timestamp: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
