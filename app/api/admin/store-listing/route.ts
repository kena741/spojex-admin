import { NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/admin-auth";
import { getSpojexApiBaseUrl } from "@/lib/env";
import { isStoreUrl } from "@/lib/post-links";

export const dynamic = "force-dynamic";

/** Store details (name, icon, reviews, category) for a post's app link preview. */
export async function GET(request: Request) {
  const auth = await requireAdminPermission("news:write");
  if (!auth.ok) return auth.error;

  const url = new URL(request.url).searchParams.get("url")?.trim() ?? "";
  if (!url || !isStoreUrl(url)) {
    return NextResponse.json({ listing: null });
  }
  const res = await fetch(
    `${getSpojexApiBaseUrl()}/api/v1/platform/store-listing?wait=true&url=${encodeURIComponent(url)}`,
    { cache: "no-store" },
  ).catch(() => null);
  if (!res || !res.ok) return NextResponse.json({ listing: null });
  const body = (await res.json().catch(() => ({}))) as { listing?: unknown };
  return NextResponse.json({ listing: body.listing ?? null });
}
