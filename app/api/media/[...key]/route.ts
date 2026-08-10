import { firebaseStorage, firestore } from "@/lib/firebase/admin";
import { collections } from "@/lib/firebase/pilot";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string[] }> },
) {
  const { key: segments } = await params;
  const key = segments.join("/");
  if (!key.startsWith("listing-media/") || key.includes("..")) {
    return new Response("Not found", { status: 404 });
  }
  const assets = await firestore
    .collection(collections.mediaAssets)
    .where("key", "==", key)
    .limit(1)
    .get();
  const asset = assets.docs[0];
  if (!asset || asset.data().status === "deleted") return new Response("Not found", { status: 404 });
  try {
    const [body] = await firebaseStorage.bucket().file(key).download();
    const attached = asset.data().status === "attached";
    return new Response(new Uint8Array(body), {
      headers: {
        "content-type": String(asset.data().content_type ?? "image/webp"),
        "cache-control": attached ? "public, max-age=86400, immutable" : "private, max-age=0, no-store",
        "content-security-policy": "default-src 'none'; sandbox",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
