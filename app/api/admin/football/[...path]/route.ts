import { NextResponse } from "next/server";
import { requireAnyAdminPermission } from "@/lib/admin-auth";
import { fbPermissionFor } from "@/lib/football";
import { proxyFootball } from "@/lib/football-server";

type Ctx = { params: Promise<{ path: string[] }> };

const SAFE_SEGMENT = /^[A-Za-z0-9_-]+$/;

async function handle(request: Request, { params }: Ctx, method: string) {
  const { path } = await params;
  if (!path.length || !path.every((p) => SAFE_SEGMENT.test(p))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const auth = await requireAnyAdminPermission(fbPermissionFor(method, path));
  if (!auth.ok) return auth.error;
  const search = new URL(request.url).search;
  let body: unknown;
  if (method !== "GET" && method !== "DELETE") {
    body = await request.json().catch(() => ({}));
  }
  return proxyFootball(path.join("/"), method, search, body);
}

/** Football admin API — proxied to /api/v1/admin/football/* (backend validates + audits). */
export function GET(request: Request, ctx: Ctx) {
  return handle(request, ctx, "GET");
}

export function POST(request: Request, ctx: Ctx) {
  return handle(request, ctx, "POST");
}

export function PATCH(request: Request, ctx: Ctx) {
  return handle(request, ctx, "PATCH");
}

export function DELETE(request: Request, ctx: Ctx) {
  return handle(request, ctx, "DELETE");
}
