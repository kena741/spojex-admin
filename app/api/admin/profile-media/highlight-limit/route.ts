import { NextResponse } from "next/server";
import { requireAnyAdminPermission } from "@/lib/admin-auth";
import { logAdminActivity } from "@/lib/admin-activity-log";

export const dynamic = "force-dynamic";

const ROW_ID = "profile_media";
// Keep in step with profile_media_guard.py on the backend.
const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 50;

function valid(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_LIMIT
  );
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** How many highlights each user can add (`app_settings/profile_media`). */
export async function GET() {
  const auth = await requireAnyAdminPermission([
    "users:read",
    "profiles:read",
    "settings:read",
    "settings:write",
  ]);
  if (!auth.ok) return auth.error;
  const { data, error } = await auth.context.client
    .from("app_settings")
    .select("id, data")
    .eq("id", ROW_ID)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const saved = Number(asObject(data?.data).max_highlights);
  return NextResponse.json({
    max_highlights: valid(saved) ? saved : DEFAULT_LIMIT,
  });
}

export async function PUT(request: Request) {
  const auth = await requireAnyAdminPermission(["users:write", "settings:write"]);
  if (!auth.ok) return auth.error;
  const body = (await request.json().catch(() => ({}))) as {
    max_highlights?: unknown;
  };
  const limit = body.max_highlights;
  if (!valid(limit)) {
    return NextResponse.json(
      { error: `Enter a whole number from 1 to ${MAX_LIMIT}.` },
      { status: 400 },
    );
  }
  const client = auth.context.client;
  const { data: existing, error: readError } = await client
    .from("app_settings")
    .select("id, data")
    .eq("id", ROW_ID)
    .maybeSingle();
  if (readError) {
    return NextResponse.json({ error: readError.message }, { status: 500 });
  }
  const row = {
    data: { ...asObject(existing?.data), max_highlights: limit },
    updated_at: new Date().toISOString(),
  };
  const { error } = existing
    ? await client.from("app_settings").update(row).eq("id", ROW_ID)
    : await client.from("app_settings").insert({ id: ROW_ID, ...row });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await logAdminActivity({
    context: auth.context,
    request,
    action: "update",
    resource_type: "settings",
    resource_id: ROW_ID,
    summary: `Highlights per user set to ${limit}`,
  });
  return NextResponse.json({ max_highlights: limit });
}
