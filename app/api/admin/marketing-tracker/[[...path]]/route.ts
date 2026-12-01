import { NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/admin-auth";
import { getSpojexApiBaseUrl } from "@/lib/env";
import { requestAccessToken } from "@/lib/spojex/server";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ path?: string[] }>;
};

async function proxy(
  request: Request,
  context: RouteContext,
  method: "GET" | "POST" | "PATCH" | "DELETE",
) {
  const permission = method === "GET" ? "marketing_tracker:read" : "marketing_tracker:write";
  const auth = await requireAdminPermission(permission);
  if (!auth.ok) return auth.error;

  const token = await requestAccessToken();
  if (!token) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { path = [] } = await context.params;
  const suffix = path.length > 0 ? `/${path.map(encodeURIComponent).join("/")}` : "";
  const qs = new URL(request.url).searchParams.toString();
  const url = `${getSpojexApiBaseUrl()}/api/v1/admin/marketing-tracker${suffix}${qs ? `?${qs}` : ""}`;

  const init: RequestInit = {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(method === "POST" || method === "PATCH" ? { "Content-Type": "application/json" } : {}),
    },
    cache: "no-store",
  };

  if (method === "POST" || method === "PATCH") {
    const raw = await request.text();
    init.body = raw || "{}";
  }

  const res = await fetch(url, init);
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const detail = payload.detail;
    const message =
      typeof detail === "string"
        ? detail
        : typeof payload.error === "string"
          ? payload.error
          : typeof payload.message === "string"
            ? payload.message
            : "Marketing tracker request failed";
    return NextResponse.json({ error: message }, { status: res.status });
  }

  return NextResponse.json(payload, { status: res.status });
}

export async function GET(request: Request, context: RouteContext) {
  return proxy(request, context, "GET");
}

export async function POST(request: Request, context: RouteContext) {
  return proxy(request, context, "POST");
}

export async function PATCH(request: Request, context: RouteContext) {
  return proxy(request, context, "PATCH");
}

export async function DELETE(request: Request, context: RouteContext) {
  return proxy(request, context, "DELETE");
}
