import { NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/admin-auth";
import { getSpojexApiBaseUrl } from "@/lib/env";
import { requestAccessToken } from "@/lib/spojex/server";

export const dynamic = "force-dynamic";

type PlanRow = {
  id: string;
  slug: string;
  name: string;
  price_amount?: number | null;
  currency?: string | null;
  billing_period?: string | null;
  modules?: string[] | null;
  is_active?: boolean | null;
};

type AppMemberRow = {
  id: string;
  plan_id: string | null;
  plan_name?: string;
  starts_on: string | null;
  ends_on: string | null;
  status: string;
  note?: string;
  screenshot_url?: string;
  gym_id?: string | null;
};

async function pythonFetch(path: string, init?: RequestInit) {
  const token = await requestAccessToken();
  if (!token) return { ok: false as const, status: 401, payload: { error: "Unauthorized" } };
  const res = await fetch(`${getSpojexApiBaseUrl()}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, payload };
}

type AdminDb = {
  from: (table: string) => any;
};

/** Resolve a platform plan the same way the dropdown loads them (Python first). */
async function resolvePlatformPlan(
  client: AdminDb,
  planId: string,
): Promise<{ plan: PlanRow | null; error?: string }> {
  const plansPython = await pythonFetch("/api/v1/admin/app-membership-plans");
  if (plansPython.ok && Array.isArray(plansPython.payload.data)) {
    const plans = plansPython.payload.data as PlanRow[];
    const hit =
      plans.find((p) => String(p.id) === planId) ||
      plans.find((p) => (p.slug || "").toLowerCase() === planId.toLowerCase()) ||
      null;
    if (hit) return { plan: hit };
  }

  const local = await client
    .from("app_membership_plans")
    .select("id, slug, name, price_amount, currency, billing_period, modules, is_active")
    .eq("id", planId)
    .maybeSingle();
  if (local.error) {
    return { plan: null, error: local.error.message as string };
  }
  if (local.data) return { plan: local.data as PlanRow };

  const bySlug = await client
    .from("app_membership_plans")
    .select("id, slug, name, price_amount, currency, billing_period, modules, is_active")
    .eq("slug", planId.toLowerCase())
    .maybeSingle();
  if (bySlug.data) return { plan: bySlug.data as PlanRow };
  if (bySlug.error) return { plan: null, error: bySlug.error.message as string };

  return { plan: null };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminPermission("gyms:read");
  if (!auth.ok) return auth.error;
  const { id: gymId } = await params;

  const gymRes = await auth.context.client
    .from("gyms")
    .select("id, name, app_plan_id, app_plan_slug, monthly_payment, status, verification_status, owner_user_id, owner_name, contact_phone")
    .eq("id", gymId)
    .maybeSingle();
  if (gymRes.error) {
    return NextResponse.json({ error: gymRes.error.message }, { status: 400 });
  }
  if (!gymRes.data) {
    return NextResponse.json({ error: "Gym not found" }, { status: 404 });
  }

  const plansPython = await pythonFetch("/api/v1/admin/app-membership-plans");
  let plans: PlanRow[] = [];
  if (plansPython.ok && Array.isArray(plansPython.payload.data)) {
    plans = plansPython.payload.data as PlanRow[];
  } else {
    const local = await auth.context.client
      .from("app_membership_plans")
      .select("id, slug, name, price_amount, currency, billing_period, modules, is_active, sort_order")
      .order("sort_order", { ascending: true });
    plans = (local.data ?? []) as PlanRow[];
  }

  const membersPython = await pythonFetch(
    `/api/v1/admin/app-members?gym_id=${encodeURIComponent(gymId)}&page_size=50`,
  );
  let subscriptions: AppMemberRow[] = [];
  if (membersPython.ok && Array.isArray(membersPython.payload.data)) {
    subscriptions = membersPython.payload.data as AppMemberRow[];
  } else {
    const local = await auth.context.client
      .from("app_members")
      .select("id, plan_id, starts_on, ends_on, status, note, screenshot_url, gym_id")
      .eq("gym_id", gymId)
      .order("created_at", { ascending: false })
      .limit(50);
    const planById = new Map(plans.map((p) => [p.id, p.name]));
    subscriptions = ((local.data ?? []) as AppMemberRow[]).map((row: AppMemberRow) => ({
      ...row,
      plan_name: row.plan_id ? planById.get(row.plan_id) || "" : "",
    }));
  }

  const currentPlan =
    plans.find((p) => p.id === gymRes.data.app_plan_id) ||
    plans.find((p) => p.slug === (gymRes.data.app_plan_slug || "").trim()) ||
    null;

  return NextResponse.json({
    gym: gymRes.data,
    current_plan: currentPlan,
    plans: plans.filter((p) => p.is_active !== false),
    subscriptions,
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminPermission("gyms:write");
  if (!auth.ok) return auth.error;
  const { id: gymId } = await params;
  const body = (await request.json()) as {
    plan_id?: string;
    starts_on?: string;
    ends_on?: string;
    note?: string;
    screenshot_url?: string;
    free_trial?: boolean;
    clear?: boolean;
  };

  const gymRes = await auth.context.client
    .from("gyms")
    .select("id, name, owner_user_id, owner_name, contact_phone")
    .eq("id", gymId)
    .maybeSingle();
  if (gymRes.error) {
    return NextResponse.json({ error: gymRes.error.message }, { status: 400 });
  }
  if (!gymRes.data) {
    return NextResponse.json({ error: "Gym not found" }, { status: 404 });
  }

  // Clear platform plan (Starter / unpaid ceiling).
  if (body.clear) {
    await auth.context.client
      .from("app_members")
      .update({ status: "expired" })
      .eq("gym_id", gymId)
      .eq("status", "active");
    const { error } = await auth.context.client
      .from("gyms")
      .update({
        app_plan_id: null,
        app_plan_slug: "",
        monthly_payment: 0,
      })
      .eq("id", gymId);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true, cleared: true });
  }

  const planIdRaw = (body.plan_id || "").trim();
  if (!planIdRaw) {
    return NextResponse.json({ error: "Select a Spojex platform plan" }, { status: 400 });
  }

  const resolved = await resolvePlatformPlan(auth.context.client, planIdRaw);
  if (!resolved.plan?.id) {
    return NextResponse.json(
      {
        error: resolved.error
          ? `Platform plan lookup failed: ${resolved.error}`
          : "Platform plan not found",
      },
      { status: 404 },
    );
  }
  const plan = resolved.plan;
  const planId = String(plan.id);

  const starts = body.free_trial
    ? new Date().toISOString().slice(0, 10)
    : (body.starts_on?.trim() || new Date().toISOString().slice(0, 10));
  let ends = body.free_trial ? "" : (body.ends_on?.trim() || "");
  if (body.free_trial) {
    const trialEnd = new Date(`${starts}T00:00:00Z`);
    trialEnd.setUTCDate(trialEnd.getUTCDate() + 15);
    ends = trialEnd.toISOString().slice(0, 10);
  } else if (!ends) {
    const d = new Date(`${starts}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + 1);
    ends = d.toISOString().slice(0, 10);
  }

  const memberPayload = {
    name: (gymRes.data.owner_name || gymRes.data.name || "Gym owner").trim(),
    phone: (gymRes.data.contact_phone || "").trim() || "0000000000",
    plan_id: planId,
    starts_on: starts,
    ends_on: ends,
    status: "active",
    user_id: gymRes.data.owner_user_id || null,
    gym_id: gymId,
    note: body.free_trial
      ? "15-day free trial"
      : ((body.note || "").trim() || `Admin assigned ${plan.name} on gym detail`),
    screenshot_url: (body.screenshot_url || "").trim(),
  };

  const created = await pythonFetch("/api/v1/admin/app-members", {
    method: "POST",
    body: JSON.stringify(memberPayload),
  });
  if (created.ok) {
    // Ensure gym denorm columns are visible even if Python response shape varies.
    await auth.context.client
      .from("gyms")
      .update({
        status: "active",
        verification_status: "verified",
        app_plan_id: planId,
        app_plan_slug: plan.slug || "",
        monthly_payment: body.free_trial ? 0 : (Number(plan.price_amount) || 0),
      })
      .eq("id", gymId);
    return NextResponse.json({ ok: true, source: "python", data: created.payload });
  }

  // Local fallback: insert app_members + sync gym denorm columns.
  await auth.context.client
    .from("app_members")
    .update({ status: "expired" })
    .eq("gym_id", gymId)
    .eq("status", "active");

  const insert = await auth.context.client
    .from("app_members")
    .insert(memberPayload)
    .select("*")
    .maybeSingle();
  if (insert.error) {
    return NextResponse.json(
      {
        error:
          (created.payload.message as string) ||
          (created.payload.error as string) ||
          insert.error.message,
      },
      { status: 400 },
    );
  }

  await auth.context.client
    .from("gyms")
    .update({
      status: "active",
      verification_status: "verified",
      app_plan_id: planId,
      app_plan_slug: plan.slug || "",
      monthly_payment: body.free_trial ? 0 : (Number(plan.price_amount) || 0),
    })
    .eq("id", gymId);

  return NextResponse.json({
    ok: true,
    source: "table_client",
    data: insert.data,
    warning: created.payload.error || created.payload.message || null,
  });
}
