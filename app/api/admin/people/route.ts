import { NextResponse } from "next/server";
import { requireAnyAdminPermission } from "@/lib/admin-auth";
import { athleteRoles, mediaRoles, professionalRoles } from "@/lib/catalog";
import { getSpojexApiBaseUrl } from "@/lib/env";
import {
  collectProfileBadges,
  listAssignmentUserIds,
  profileTypeBadges,
  type AssignmentLike,
} from "@/lib/people/assignment-badges";
import { createAdminClient } from "@/lib/spojex/admin";
import { requestAccessToken } from "@/lib/spojex/server";

export const dynamic = "force-dynamic";

type ProfileKind = "athlete" | "professional" | "media" | "fan" | "all";

const ATHLETE_ROLE_SLUGS = ["athlete", "player", ...athleteRoles.map((r) => r.id)];
const PROFESSIONAL_ROLE_SLUGS = [
  "professional",
  ...professionalRoles.map((r) => r.id),
];
const MEDIA_ROLE_SLUGS = ["media", ...mediaRoles.map((r) => r.id)];

/**
 * Paginated People directory with summary KPIs.
 * Profile-type filter matches active ``user_role_assignments`` (M7 SoT),
 * not only the ``users.role`` primary mirror.
 */
export async function GET(request: Request) {
  const auth = await requireAnyAdminPermission(["users:read", "profiles:read"]);
  if (!auth.ok) return auth.error;

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().replace(/[%(),]/g, " ");
  const profile = (url.searchParams.get("profile") ?? "all") as ProfileKind;
  const verified = (url.searchParams.get("verified") ?? "all").trim();
  const legend = (url.searchParams.get("legend") ?? "all").trim();
  const status = (url.searchParams.get("status") ?? "active").trim(); // active | restricted | all
  const orgId = (url.searchParams.get("org_id") ?? "").trim();
  const registeredFrom = (url.searchParams.get("from") ?? "").trim();
  const registeredTo = (url.searchParams.get("to") ?? "").trim();
  const sort = (url.searchParams.get("sort") ?? "created_at").trim();
  const order = (url.searchParams.get("order") ?? "desc").toLowerCase() === "asc";
  const page = Math.max(Number(url.searchParams.get("page") ?? 1) || 1, 1);
  const pageSize = Math.min(Math.max(Number(url.searchParams.get("page_size") ?? 30) || 30, 1), 100);
  const offset = (page - 1) * pageSize;

  const client = createAdminClient();

  // Summary KPIs (stock + period)
  const since30 = new Date();
  since30.setDate(since30.getDate() - 30);

  const [totalRes, newRes, pendingVerRes] = await Promise.all([
    client.from("users").select("id", { count: "exact", head: true }).is("deleted_at", null),
    client
      .from("users")
      .select("id", { count: "exact", head: true })
      .is("deleted_at", null)
      .gte("created_at", since30.toISOString()),
    // Unverified people (not only submitted identity_verification_requests).
    client
      .from("users")
      .select("id", { count: "exact", head: true })
      .is("deleted_at", null)
      .eq("verified", false),
  ]);

  // Restricted = soft-deleted in last 90d (visible when status=restricted)
  const restrictedRes = await client
    .from("users")
    .select("id", { count: "exact", head: true })
    .not("deleted_at", "is", null);

  const summary = {
    total_people: totalRes.count ?? 0,
    new_registrations_30d: newRes.count ?? 0,
    pending_verifications: pendingVerRes.count ?? 0,
    restricted_accounts: restrictedRes.count ?? 0,
  };

  // Optional: users in an org (owner or member)
  let orgUserIds: string[] | null = null;
  if (orgId) {
    const ids = new Set<string>();
    const owner = await client
      .from("organizations")
      .select("user_id, deleted_at")
      .eq("id", orgId)
      .is("deleted_at", null)
      .maybeSingle();
    if (owner.data?.user_id) ids.add(String(owner.data.user_id));
    const members = await client
      .from("organization_members")
      .select("user_id")
      .eq("organization_id", orgId)
      .eq("status", "active")
      .limit(2000);
    for (const m of members.data ?? []) {
      if (m.user_id) ids.add(String(m.user_id));
    }
    orgUserIds = [...ids];
    if (!orgUserIds.length) {
      return NextResponse.json({
        summary,
        data: [],
        total: 0,
        page,
        page_size: pageSize,
      });
    }
  }

  let query = client
    .from("users")
    .select(
      "id, user_id, display_name, full_name, username, email, phone, role, avatar_url, verified, is_legend, city, country, created_at, updated_at, deleted_at, active_roles",
      { count: "exact" },
    );

  if (status === "active") query = query.is("deleted_at", null);
  else if (status === "restricted") query = query.not("deleted_at", "is", null);

  if (verified === "yes") query = query.eq("verified", true);
  if (verified === "no") query = query.eq("verified", false);
  if (legend === "yes") query = query.eq("is_legend", true);
  if (legend === "no") query = query.eq("is_legend", false);

  if (registeredFrom) query = query.gte("created_at", registeredFrom);
  if (registeredTo) query = query.lte("created_at", registeredTo);

  if (orgUserIds) query = query.in("id", orgUserIds);

  // Profile filter: assignment SoT ∪ users.role mirror (backfill gaps + secondary roles).
  if (profile !== "all") {
    const token = await requestAccessToken();
    const assignIds = token
      ? await listAssignmentUserIds({
          baseUrl: getSpojexApiBaseUrl(),
          token,
          profile,
        })
      : null;

    const mirrorSlugs =
      profile === "athlete"
        ? ATHLETE_ROLE_SLUGS
        : profile === "professional"
          ? PROFESSIONAL_ROLE_SLUGS
          : profile === "media"
            ? MEDIA_ROLE_SLUGS
            : [
                "fan",
                "supporter",
                "community",
                "parent",
                "guardian",
                "parent_guardian",
              ];

    if (assignIds == null) {
      query = query.in("role", mirrorSlugs);
    } else {
      const { data: mirrorRows } = await client
        .from("users")
        .select("id, role")
        .in("role", mirrorSlugs)
        .limit(500);
      const ids = new Set<string>(assignIds);
      for (const row of mirrorRows ?? []) {
        const id = String((row as { id?: string }).id ?? "").trim();
        if (id) ids.add(id);
      }
      // Media via assignments only when mirror has no legacy media roles — still keep assign hits.
      if (!ids.size) {
        return NextResponse.json({
          summary,
          data: [],
          total: 0,
          page,
          page_size: pageSize,
        });
      }
      query = query.in("id", [...ids]);
    }
  }

  if (q.length >= 1) {
    query = query.or(
      `display_name.ilike.%${q}%,full_name.ilike.%${q}%,email.ilike.%${q}%,username.ilike.%${q}%,phone.ilike.%${q}%`,
    );
  }

  const sortCol = ["created_at", "updated_at", "display_name", "full_name"].includes(sort)
    ? sort
    : "created_at";
  query = query.order(sortCol, { ascending: order }).range(offset, offset + pageSize - 1);

  const { data, error, count } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const ids = rows.map((r) => String(r.id));

  // Owned org names (compact)
  const orgByOwner: Record<string, { id: string; name: string }[]> = {};
  if (ids.length) {
    const { data: orgs } = await client
      .from("organizations")
      .select("id, name, user_id")
      .in("user_id", ids)
      .is("deleted_at", null)
      .limit(500);
    for (const o of orgs ?? []) {
      const uid = String(o.user_id);
      if (!orgByOwner[uid]) orgByOwner[uid] = [];
      orgByOwner[uid].push({ id: String(o.id), name: String(o.name) });
    }
  }

  // Latest verification request status
  const verByUser: Record<string, string> = {};
  if (ids.length) {
    const { data: vers } = await client
      .from("identity_verification_requests")
      .select("user_id, status, created_at")
      .in("user_id", ids)
      .order("created_at", { ascending: false })
      .limit(ids.length * 3);
    for (const v of vers ?? []) {
      const uid = String(v.user_id);
      if (!verByUser[uid]) verByUser[uid] = String(v.status);
    }
  }

  // Badges from backend active_roles embed (assignment SoT), then users.role mirror.
  const enriched = rows.map((r) => {
    const id = String(r.id);
    const badges = collectProfileBadges({
      activeRoles: Array.isArray(r.active_roles) ? (r.active_roles as AssignmentLike[]) : null,
      role: r.role == null ? null : String(r.role),
    });
    return {
      ...r,
      profile_types: profileTypeBadges(badges),
      organizations: orgByOwner[id] ?? [],
      verification_request_status: verByUser[id] ?? null,
      account_status: r.deleted_at ? "restricted" : "active",
      last_activity_at: r.updated_at ?? null,
      last_activity_tracked: Boolean(r.updated_at),
    };
  });

  return NextResponse.json({
    summary,
    data: enriched,
    total: count ?? enriched.length,
    page,
    page_size: pageSize,
  });
}
