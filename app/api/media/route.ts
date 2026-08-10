import { createHash } from "node:crypto";
import sharp from "sharp";
import { firebaseStorage, firestore } from "@/lib/firebase/admin";
import { deleteOwnedMedia, registerMedia } from "@/lib/firebase/media";
import { collections, ensureDemoActors, requireActiveActor } from "@/lib/firebase/pilot";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_SIZE = 8 * 1024 * 1024;

export async function POST(request: Request) {
  await ensureDemoActors();
  const form = await request.formData();
  const actorId = String(form.get("actorId") ?? "");
  const actor = await requireActiveActor(actorId);
  if (actor.role !== "poster" && actor.role !== "admin") {
    return Response.json({ error: "Poster access is required." }, { status: 403 });
  }
  const files = form.getAll("files").filter((item): item is File => item instanceof File);
  if (!files.length || files.length > 8) {
    return Response.json({ error: "Choose between one and eight images." }, { status: 422 });
  }

  const uploaded: Array<{ id: string; key: string; name: string; url: string }> = [];
  for (const file of files) {
    if (!ALLOWED_TYPES.has(file.type) || file.size > MAX_FILE_SIZE) {
      return Response.json({ error: "Images must be JPG, PNG or WebP and no larger than 8 MB." }, { status: 422 });
    }
    let processed: Buffer;
    try {
      processed = await sharp(Buffer.from(await file.arrayBuffer()))
        .rotate()
        .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      return Response.json({ error: `${file.name} is not a valid supported image.` }, { status: 422 });
    }
    const key = `listing-media/${actorId}/${crypto.randomUUID()}.webp`;
    const contentHash = createHash("sha256").update(processed).digest("hex");
    await firebaseStorage.bucket().file(key).save(processed, {
      resumable: false,
      contentType: "image/webp",
      metadata: {
        cacheControl: "private, max-age=0, no-store",
        metadata: { uploadedBy: actorId, contentHash, originalName: file.name.slice(0, 180) },
      },
    });
    const id = await registerMedia({
      key,
      ownerId: actorId,
      originalName: file.name,
      contentType: "image/webp",
      byteSize: processed.byteLength,
    });
    await firestore.collection(collections.mediaAssets).doc(id).update({ content_hash: contentHash });
    uploaded.push({ id, key, name: file.name.slice(0, 180), url: `/api/media/${key}` });
  }
  return Response.json({ uploaded }, { status: 201 });
}

export async function DELETE(request: Request) {
  await ensureDemoActors();
  const url = new URL(request.url);
  const actorId = url.searchParams.get("actorId") ?? "";
  const key = url.searchParams.get("key") ?? "";
  const actor = await requireActiveActor(actorId);
  if (actor.role !== "poster" && actor.role !== "admin") {
    return Response.json({ error: "Poster access is required." }, { status: 403 });
  }
  if (!key.startsWith(`listing-media/${actorId}/`) || key.includes("..")) {
    return Response.json({ error: "Media was not found." }, { status: 404 });
  }
  const result = await deleteOwnedMedia(actorId, key);
  if (result === "missing") return Response.json({ error: "Media was not found." }, { status: 404 });
  if (result === "attached") {
    return Response.json({ error: "Remove this photo from the listing before deleting it." }, { status: 409 });
  }
  return Response.json({ deleted: true });
}
