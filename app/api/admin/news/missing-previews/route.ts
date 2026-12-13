import { NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export type MissingPreviewRow = {
  id: string;
  title: string;
  status: string;
  video_url: string;
};

/**
 * Sport news videos (any status) with no preview image, so the app shows a
 * blank placeholder card. Fill them with the editor's extract-poster action.
 */
export async function GET() {
  const auth = await requireAdminPermission("news:read");
  if (!auth.ok) return auth.error;

  const { data, error } = await auth.context.client
    .from("sport_news")
    .select("id, title, status, video_url, image_url, cover_url, image_urls")
    .neq("video_url", "")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const rows: MissingPreviewRow[] = [];
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    const video = text(row.video_url);
    if (!video) continue;
    const gallery = Array.isArray(row.image_urls)
      ? row.image_urls.some((u) => text(u))
      : false;
    if (text(row.image_url) || text(row.cover_url) || gallery) continue;
    rows.push({
      id: `${row.id}`,
      title: text(row.title),
      status: text(row.status),
      video_url: video,
    });
  }
  return NextResponse.json({ data: rows });
}
