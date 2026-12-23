import { NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/admin-auth";
import { missingServiceRoleMessage } from "@/lib/api-auth";
import { ensureGymOrganizationViaTables } from "@/lib/ensure-gym-organization";
import { getSpojexApiBaseUrl } from "@/lib/env";
import {
  gymCategories,
  gymStatuses,
  gymVerificationStatuses,
  slugifyGym,
  type GymStatus,
  type GymVerificationStatus,
} from "@/lib/gyms";
import { requestAccessToken } from "@/lib/spojex/server";

export const dynamic = "force-dynamic";

const allowedStatuses = new Set(gymStatuses.map((item) => item.id));
const allowedVerification = new Set(gymVerificationStatuses.map((item) => item.id));

/** Server-side directory (filters, pagination, aggregates) via Python admin API. */
export async function GET(request: Request) {
  const auth = await requireAdminPermission("gyms:read");
  if (!auth.ok) return auth.error;

  const token = await requestAccessToken();
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const incoming = new URL(request.url);
  const params = new URLSearchParams();
  for (const key of [
    "q",
    "status",
    "verification",
    "category",
    "location",
    "featured",
    "page",
    "page_size",
    "sort",
    "order",
  ]) {
    const value = incoming.searchParams.get(key);
    if (value) params.set(key, value);
  }

  const res = await fetch(
    `${getSpojexApiBaseUrl()}/api/v1/admin/gyms?${params}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    },
  );
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    return NextResponse.json(
      { error: (payload as { error?: string }).error || "Failed to load gyms" },
      { status: res.status },
    );
  }
  return NextResponse.json(payload);
}

async function resolveCategorySlug(
  client: { from: (table: string) => any },
  raw: string,
) {
  const category = raw.trim() || "gym";
  const { data, error } = await client
    .from("gym_categories")
    .select("slug")
    .eq("slug", category)
    .maybeSingle();
  if (!error && data?.slug) return data.slug as string;
  // Fallback until migration is applied.
  if (gymCategories.some((item) => item.id === category)) return category;
  return null;
}

export async function POST(request: Request) {
  const auth = await requireAdminPermission("gyms:write");
  if (!auth.ok) return auth.error;

  const body = (await request.json()) as {
    name?: string;
    category?: string;
    city?: string;
    country?: string;
    location?: string;
    address?: string;
    description?: string;
    contact_phone?: string;
    contact_email?: string;
    website?: string;
    logo_url?: string;
    cover_url?: string;
    monthly_payment?: number;
    status?: string;
    verification_status?: string;
    owner_user_id?: string;
    owner_email?: string;
    owner_name?: string;
    activate?: boolean;
    /** Spojex SaaS plan (app_membership_plans.id) when activating. */
    plan_id?: string;
    /** Payment receipt / screenshot URL for the activation ledger. */
    receipt_url?: string;
    screenshot_url?: string;
  };

  const name = body.name?.trim();
  if (!name) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }

  const category = await resolveCategorySlug(
    auth.context.client,
    body.category?.trim() || "gym",
  );
  if (!category) {
    return NextResponse.json({ error: "Invalid category" }, { status: 400 });
  }

  let ownerUserId = body.owner_user_id?.trim() || "";
  const ownerEmail = body.owner_email?.trim().toLowerCase() || "";
  let ownerName = body.owner_name?.trim() || "";

  // Gym create must link to an existing SpoJex user (no orphan gyms).
  if (!ownerUserId && ownerEmail) {
    const { data: owner, error: ownerError } = await auth.context.client
      .from("users")
      .select("id, display_name, email")
      .ilike("email", ownerEmail)
      .maybeSingle();
    if (ownerError) {
      return NextResponse.json({ error: ownerError.message }, { status: 400 });
    }
    if (!owner?.id) {
      return NextResponse.json(
        {
          error:
            "No SpoJex user found with that email. Create the user first, then link them as gym owner.",
        },
        { status: 400 },
      );
    }
    ownerUserId = owner.id;
    if (!ownerName) ownerName = owner.display_name?.trim() || owner.email || "";
  }

  if (!ownerUserId) {
    return NextResponse.json(
      {
        error:
          "Link an existing SpoJex user as the gym owner before creating the gym.",
      },
      { status: 400 },
    );
  }

  {
    const { data: ownerRow, error: ownerCheckError } = await auth.context.client
      .from("users")
      .select("id, display_name, email")
      .eq("id", ownerUserId)
      .maybeSingle();
    if (ownerCheckError) {
      return NextResponse.json({ error: ownerCheckError.message }, { status: 400 });
    }
    if (!ownerRow?.id) {
      return NextResponse.json(
        { error: "Owner user not found. Pick an existing SpoJex account." },
        { status: 400 },
      );
    }
    if (!ownerName) {
      ownerName = ownerRow.display_name?.trim() || ownerRow.email || "";
    }
  }

  const activate = Boolean(body.activate);
  const planId = body.plan_id?.trim() || "";
  const receiptUrl =
    body.receipt_url?.trim() || body.screenshot_url?.trim() || "";
  if (activate && !planId) {
    return NextResponse.json(
      { error: "Select a Spojex plan to activate this gym." },
      { status: 400 },
    );
  }
  if (activate && !receiptUrl) {
    return NextResponse.json(
      { error: "Upload a payment receipt to activate this gym." },
      { status: 400 },
    );
  }

  const status = (
    allowedStatuses.has((body.status ?? "") as GymStatus)
      ? body.status
      : activate
        ? "active"
        : "pending"
  ) as GymStatus;
  const verificationStatus = (
    allowedVerification.has((body.verification_status ?? "") as GymVerificationStatus)
      ? body.verification_status
      : activate
        ? "verified"
        : "pending"
  ) as GymVerificationStatus;

  const monthlyRaw = Number(body.monthly_payment);
  let monthlyPayment =
    Number.isFinite(monthlyRaw) && monthlyRaw >= 0 ? monthlyRaw : 0;

  let planSlug = "";
  let planRow: {
    id: string;
    slug: string;
    name: string;
    price_amount: number;
    currency: string;
  } | null = null;
  if (activate && planId) {
    const token = await requestAccessToken();
    if (!token) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    const planRes = await fetch(
      `${getSpojexApiBaseUrl()}/api/v1/admin/app-membership-plans`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      },
    );
    const planPayload = (await planRes.json().catch(() => ({}))) as {
      data?: Array<{
        id: string;
        slug: string;
        name: string;
        price_amount: number;
        currency: string;
      }>;
      error?: string;
    };
    if (!planRes.ok) {
      return NextResponse.json(
        { error: planPayload.error || "Failed to load selected plan" },
        { status: planRes.status },
      );
    }
    const plan = planPayload.data?.find((item) => item.id === planId);
    if (!plan?.id) {
      return NextResponse.json(
        { error: "Selected plan was not found." },
        { status: 400 },
      );
    }
    planRow = plan;
    planSlug = String(plan.slug || "").trim();
    const planPrice = Number(plan.price_amount);
    if (Number.isFinite(planPrice) && planPrice >= 0) {
      monthlyPayment = planPrice;
    }
  }

  const slugBase = slugifyGym(name) || "gym";
  const slug = `${slugBase}-${Date.now().toString(36).slice(-4)}`;

  // Spojex gyms rows have many NOT NULL columns without Postgres DEFAULTs when
  // the schema came from SQLAlchemy create_all - always send safe empties.
  const { data, error } = await auth.context.client
    .from("gyms")
    .insert({
      name,
      slug,
      category,
      city: body.city?.trim() || "",
      country: body.country?.trim() || "ET",
      location: body.location?.trim() || "",
      address: body.address?.trim() || "",
      description: body.description?.trim() || "",
      contact_phone: body.contact_phone?.trim() || "",
      contact_email: body.contact_email?.trim() || "",
      website: body.website?.trim() || "",
      logo_url: body.logo_url?.trim() || "",
      cover_url: body.cover_url?.trim() || "",
      photos: [],
      facilities: [],
      opening_hours: {},
      bank_info: {},
      business_license_url: "",
      rating_avg: 0,
      rating_count: 0,
      follower_count: 0,
      // Gyms are subscription-billed; no cut on member membership payments.
      commission_pct: 0,
      search_text: "",
      join_code: "",
      is_featured: false,
      feature_status: "none",
      monthly_payment: monthlyPayment,
      status,
      verification_status: verificationStatus,
      owner_user_id: ownerUserId || null,
      owner_name: ownerName,
      ...(activate && planId
        ? {
            app_plan_id: planId,
            app_plan_slug: planSlug,
          }
        : {}),
    })
    .select("*")
    .single();

  if (error) {
    // Retry without app_plan_* if columns are not migrated yet.
    const missingPlanCols =
      /app_plan_/i.test(error.message) || /column/i.test(error.message);
    if (activate && planId && missingPlanCols) {
      const retry = await auth.context.client
        .from("gyms")
        .insert({
          name,
          slug,
          category,
          city: body.city?.trim() || "",
          country: body.country?.trim() || "ET",
          location: body.location?.trim() || "",
          address: body.address?.trim() || "",
          description: body.description?.trim() || "",
          contact_phone: body.contact_phone?.trim() || "",
          contact_email: body.contact_email?.trim() || "",
          website: body.website?.trim() || "",
          logo_url: body.logo_url?.trim() || "",
          cover_url: body.cover_url?.trim() || "",
          photos: [],
          facilities: [],
          opening_hours: {},
          bank_info: {},
          business_license_url: "",
          rating_avg: 0,
          rating_count: 0,
          follower_count: 0,
          commission_pct: 0,
          search_text: "",
          join_code: "",
          is_featured: false,
          feature_status: "none",
          monthly_payment: monthlyPayment,
          status,
          verification_status: verificationStatus,
          owner_user_id: ownerUserId || null,
          owner_name: ownerName,
        })
        .select("*")
        .single();
      if (retry.error) {
        const hint = missingServiceRoleMessage();
        return NextResponse.json(
          {
            error: hint
              ? `${retry.error.message}. ${hint}`
              : retry.error.message,
          },
          { status: 400 },
        );
      }
      return await finalizeGymCreate({
        client: auth.context.client,
        gym: retry.data,
        ownerUserId,
        ownerName,
        contactPhone: body.contact_phone?.trim() || "",
        activate,
        planId,
        planRow,
        receiptUrl,
      });
    }
    const hint = missingServiceRoleMessage();
    return NextResponse.json(
      { error: hint ? `${error.message}. ${hint}` : error.message },
      { status: 400 },
    );
  }

  return await finalizeGymCreate({
    client: auth.context.client,
    gym: data,
    ownerUserId,
    ownerName,
    contactPhone: body.contact_phone?.trim() || "",
    activate,
    planId,
    planRow,
    receiptUrl,
  });
}

async function finalizeGymCreate(args: {
  client: { from: (table: string) => any; rpc: (fn: string, params: Record<string, unknown>) => any };
  gym: Record<string, unknown> | null;
  ownerUserId: string;
  ownerName: string;
  contactPhone: string;
  activate: boolean;
  planId: string;
  planRow: {
    id: string;
    slug: string;
    name: string;
    price_amount: number;
    currency: string;
  } | null;
  receiptUrl: string;
}) {
  const {
    client,
    gym,
    ownerUserId,
    ownerName,
    contactPhone,
    activate,
    planId,
    planRow,
    receiptUrl,
  } = args;
  if (!gym?.id) {
    return NextResponse.json({ data: gym });
  }

  if (ownerUserId) {
    await client.from("gym_staff").upsert(
      {
        gym_id: gym.id,
        user_id: ownerUserId,
        staff_role: "owner",
        is_active: true,
        permissions: {},
      },
      { onConflict: "gym_id,user_id" },
    );
    const ens = await client.rpc("ensure_gym_organization", {
      p_gym_id: gym.id,
    });
    if (ens.error) {
      await ensureGymOrganizationViaTables(client, gym.id as string);
    }
  }

  // Activate on Spojex SaaS plan + ledger row with payment receipt.
  if (activate && planId && planRow) {
    const { data: ownerFull } = await client
      .from("users")
      .select("id, display_name, email, phone")
      .eq("id", ownerUserId)
      .maybeSingle();
    const memberName =
      ownerName ||
      ownerFull?.display_name?.trim() ||
      ownerFull?.email ||
      "Owner";
    const memberPhone =
      (ownerFull?.phone || contactPhone || "").trim() || "0000000000";

    const starts = new Date();
    const ends = new Date(starts);
    ends.setMonth(ends.getMonth() + 1);
    const startsOn = starts.toISOString().slice(0, 10);
    const endsOn = ends.toISOString().slice(0, 10);

    const memberPayload = {
      name: memberName,
      phone: memberPhone,
      plan_id: planId,
      starts_on: startsOn,
      ends_on: endsOn,
      status: "active",
      user_id: ownerUserId || null,
      gym_id: gym.id,
      note: `Activated on gym create · ${planRow.name}`,
      screenshot_url: receiptUrl,
    };

    // Prefer Python admin API (ensures schema + syncs gym.app_plan_*).
    let activated = false;
    const token = await requestAccessToken();
    if (token) {
      const memberRes = await fetch(
        `${getSpojexApiBaseUrl()}/api/v1/admin/app-members`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(memberPayload),
        },
      );
      activated = memberRes.ok;
    }
    if (!activated) {
      await client.from("app_members").insert(memberPayload);
      await client
        .from("gyms")
        .update({
          status: "active",
          verification_status: "verified",
          app_plan_id: planId,
          app_plan_slug: planRow.slug,
          monthly_payment: Number(planRow.price_amount) || 0,
        })
        .eq("id", gym.id);
    }
  }

  const refreshed = await client
    .from("gyms")
    .select("*")
    .eq("id", gym.id)
    .maybeSingle();
  return NextResponse.json({ data: refreshed.data ?? gym });
}
