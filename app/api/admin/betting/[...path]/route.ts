import { NextResponse } from "next/server";
import { requireAnyAdminPermission } from "@/lib/admin-auth";
import { proxyFootball } from "@/lib/football-server";

type Ctx = { params: Promise<{ path: string[] }> };

const SAFE_SEGMENT = /^[A-Za-z0-9_-]+$/;

/** Betting admin API — proxied to /api/v1/admin/betting/* (backend validates + audits). */
async function handle(request: Request, { params }: Ctx, method: "GET" | "POST" | "PATCH") {
  const { path } = await params;
  if (!path.length || !path.every((p) => SAFE_SEGMENT.test(p))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const auth = await requireAnyAdminPermission(
    method === "GET" ? ["betting:read", "betting:write"] : ["betting:write"],
  );
  if (!auth.ok) return auth.error;
  const body = method === "GET" ? undefined : await request.json().catch(() => ({}));
  return proxyFootball(path.join("/"), method, new URL(request.url).search, body, "betting");
}

export function GET(request: Request, ctx: Ctx) {
  return handle(request, ctx, "GET");
}

export function POST(request: Request, ctx: Ctx) {
  return handle(request, ctx, "POST");
}

export function PATCH(request: Request, ctx: Ctx) {
  return handle(request, ctx, "PATCH");
}
