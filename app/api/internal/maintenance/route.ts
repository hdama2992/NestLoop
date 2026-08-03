import { runMaintenance } from "@/lib/firebase/maintenance";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const expected = process.env.CRON_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!expected || supplied !== expected) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }
  return Response.json({ completed: true, ...(await runMaintenance()) });
}
