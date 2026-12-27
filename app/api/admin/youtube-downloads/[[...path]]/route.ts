import { NextResponse } from "next/server";
import { requireAnyAdminPermission } from "@/lib/admin-auth";
import { proxyFootball } from "@/lib/football-server";

type Ctx = { params: Promise<{ path?: string[] }> };

const SAFE_SEGMENT = /^[A-Za-z0-9_-]+$/;

/** YouTube downloader API, proxied to /api/v1/admin/youtube-downloads (backend validates + audits). */
async function handle(request: Request, { params }: Ctx, method: "GET" | "POST") {
  const { path = [] } = await params;
  if (!path.every((p) => SAFE_SEGMENT.test(p))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const auth = await requireAnyAdminPermission(["youtube:download"]);
  if (!auth.ok) return auth.error;
  const body = method === "GET" ? undefined : await request.json().catch(() => ({}));
  return proxyFootball(path.join("/"), method, "", body, "youtube-downloads");
}

export function GET(request: Request, ctx: Ctx) {
  return handle(request, ctx, "GET");
}

export function POST(request: Request, ctx: Ctx) {
  return handle(request, ctx, "POST");
}
