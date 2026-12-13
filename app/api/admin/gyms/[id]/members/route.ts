import { NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/admin-auth";
import { getSpojexApiBaseUrl } from "@/lib/env";
import { requestAccessToken } from "@/lib/spojex/server";

export const dynamic = "force-dynamic";

type MembershipEmbed = {
  id?: string;
  status?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  gym_plans?: { title?: string | null } | { title?: string | null }[] | null;
};

type MemberRow = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
  member_code?: string | null;
  is_active?: boolean | null;
  created_at?: string | null;
  users?:
    | { id?: string; display_name?: string | null; email?: string | null }
    | { id?: string; display_name?: string | null; email?: string | null }[]
    | null;
  gym_memberships?: MembershipEmbed[] | null;
};

function planTitleFromMembership(ms: MembershipEmbed | null | undefined) {
  if (!ms) return null;
  const plans = ms.gym_plans;
  if (Array.isArray(plans)) return plans[0]?.title?.trim() || null;
  return plans?.title?.trim() || null;
}

function mapLocalMember(row: MemberRow) {
  const user = Array.isArray(row.users) ? row.users[0] : row.users;
  const memberships = Array.isArray(row.gym_memberships) ? row.gym_memberships : [];
  const current = memberships[0] ?? null;
  const planTitle = planTitleFromMembership(current);
  const active = row.is_active !== false;
  const status = (current?.status || "").toLowerCase();
  let accessType = "community_only";
  if (!active) accessType = "inactive_roster";
  else if (status === "active" || status === "expiring_soon") accessType = "paid_subscription";
  else if (status === "pending") accessType = "pending_payment";
  else if (status === "expired") accessType = "expired_subscription";

  return {
    id: row.id,
    user_id: row.user_id ?? null,
    full_name: row.full_name || "",
    phone: row.phone ?? null,
    email: row.email ?? null,
    member_code: row.member_code ?? null,
    is_active: active,
    created_at: row.created_at ?? undefined,
    user_display_name: user?.display_name ?? null,
    user_email: user?.email ?? null,
    plan_label: planTitle || (accessType === "community_only" ? "Community roster (no plan)" : "—"),
    membership_count: memberships.length,
    entitlement: {
      access_type: accessType,
      plan_title: planTitle,
    },
    current_membership: current
      ? {
          id: current.id,
          status: current.status ?? undefined,
          start_date: current.start_date ?? null,
          end_date: current.end_date ?? null,
          purchased_plan_title: planTitle,
        }
      : null,
    source_note:
      accessType === "community_only"
        ? "Roster-only: active gym_members row without a current gym_memberships entitlement."
        : null,
  };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminPermission("gyms:read");
  if (!auth.ok) return auth.error;
  const { id } = await params;
  const incoming = new URL(request.url);
  const qs = new URLSearchParams();
  for (const key of ["q", "access", "plan_id", "page", "page_size"]) {
    const value = incoming.searchParams.get(key);
    if (value) qs.set(key, value);
  }

  const token = await requestAccessToken();
  let pythonError: string | null = null;
  if (token) {
    try {
      const res = await fetch(
        `${getSpojexApiBaseUrl()}/api/v1/admin/gyms/${id}/members?${qs}`,
        { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" },
      );
      const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (res.ok) return NextResponse.json({ ...payload, source: "python" });
      pythonError =
        (typeof payload.message === "string" && payload.message) ||
        (typeof payload.error === "string" && payload.error) ||
        (typeof payload.detail === "string" && payload.detail) ||
        `Python gyms API returned ${res.status}`;
    } catch (error) {
      pythonError = error instanceof Error ? error.message : "Python gyms API unreachable";
    }
  } else {
    pythonError = "No admin session token for Python gyms API";
  }

  // Fallback: Spojex table-client roster (same pattern as /plans).
  const q = (incoming.searchParams.get("q") || "").trim();
  const page = Math.max(1, Number(incoming.searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(
    100,
    Math.max(1, Number(incoming.searchParams.get("page_size") || 40) || 40),
  );
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = auth.context.client
    .from("gym_members")
    .select(
      "id, user_id, full_name, phone, email, member_code, is_active, created_at, users:user_id(id, display_name, email), gym_memberships(id, status, start_date, end_date, gym_plans(title))",
      { count: "exact" },
    )
    .eq("gym_id", id)
    .order("created_at", { ascending: false })
    .range(from, to);

  if (q) {
    query = query.or(
      `full_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%,member_code.ilike.%${q}%`,
    );
  }

  const { data, error, count } = await query;
  if (error) {
    const simple = await auth.context.client
      .from("gym_members")
      .select(
        "id, user_id, full_name, phone, email, member_code, is_active, created_at, users:user_id(id, display_name, email)",
        { count: "exact" },
      )
      .eq("gym_id", id)
      .order("created_at", { ascending: false })
      .range(from, to);
    if (simple.error) {
      return NextResponse.json(
        {
          error: pythonError
            ? `${pythonError}. Local fallback also failed: ${simple.error.message}`
            : simple.error.message,
          data: [],
          total: 0,
        },
        { status: 503 },
      );
    }
    const rows = ((simple.data ?? []) as MemberRow[]).map(mapLocalMember);
    return NextResponse.json({
      data: rows,
      total: Number(simple.count ?? rows.length),
      page,
      page_size: pageSize,
      source: "table_client",
      warning: pythonError,
    });
  }

  const rows = ((data ?? []) as MemberRow[]).map(mapLocalMember);
  return NextResponse.json({
    data: rows,
    total: Number(count ?? rows.length),
    page,
    page_size: pageSize,
    source: "table_client",
    warning: pythonError,
  });
}
