import { env } from "cloudflare:workers";

export const dynamic = "force-dynamic";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_SIZE = 8 * 1024 * 1024;

export async function POST(request: Request) {
  const form = await request.formData();
  const files = form
    .getAll("files")
    .filter((item): item is File => item instanceof File);

  if (!files.length) {
    return Response.json({ error: "Choose at least one image." }, { status: 422 });
  }
  if (files.length > 8) {
    return Response.json({ error: "Upload up to 8 images at a time." }, { status: 422 });
  }

  const uploaded: Array<{ key: string; name: string }> = [];
  for (const file of files) {
    if (!ALLOWED_TYPES.has(file.type) || file.size > MAX_FILE_SIZE) {
      return Response.json(
        { error: "Images must be JPG, PNG or WebP and no larger than 8 MB." },
        { status: 422 },
      );
    }
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
    const key = `pilot/${crypto.randomUUID()}.${extension}`;
    await env.MEDIA.put(key, file.stream(), {
      httpMetadata: { contentType: file.type },
      customMetadata: {
        originalName: file.name,
        uploadedBy: "demo-poster",
      },
    });
    uploaded.push({ key, name: file.name });
  }

  return Response.json({ uploaded }, { status: 201 });
}
