"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { StatusBadge } from "@/components/status-badge";
import { adminCacheKey, invalidateAdminCache } from "@/lib/admin-session-cache";
import { adminFetch, postAdminResponse } from "@/lib/hooks";
import { useAdminQuery } from "@/lib/use-admin-query";
import { cn, formatDate } from "@/lib/utils";

type PlanRow = {
  id: string;
  slug: string;
  name: string;
  price_amount?: number | null;
  currency?: string | null;
  billing_period?: string | null;
  modules?: string[] | null;
};

type SubscriptionRow = {
  id: string;
  plan_id: string | null;
  plan_name?: string;
  starts_on: string | null;
  ends_on: string | null;
  status: string;
  note?: string;
};

type Payload = {
  gym?: {
    app_plan_id?: string | null;
    app_plan_slug?: string | null;
    monthly_payment?: number | null;
  };
  current_plan?: PlanRow | null;
  plans?: PlanRow[];
  subscriptions?: SubscriptionRow[];
  error?: string;
};

const fieldClass =
  "h-10 w-full rounded-lg border border-border bg-card px-3 text-sm text-text-primary shadow-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60";

function money(amount: number | null | undefined, currency?: string | null) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return "-";
  return `${n.toLocaleString()} ${currency || "ETB"}`;
}

type Props = {
  gymId: string;
  canWrite: boolean;
  onChanged?: () => void;
  compact?: boolean;
};

export function GymPlatformSubscriptionCard({
  gymId,
  canWrite,
  onChanged,
  compact = false,
}: Props) {
  const [planId, setPlanId] = useState("");
  const [startsOn, setStartsOn] = useState(() => new Date().toISOString().slice(0, 10));
  const [endsOn, setEndsOn] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const addDays = (date: string, days: number) => {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };

  const cacheKey = adminCacheKey(["gyms", gymId, "platform-plan"]);
  const { data, loading, error, refresh } = useAdminQuery<Payload>({
    key: cacheKey,
    fetcher: async () => {
      const res = await adminFetch(`/api/admin/gyms/${gymId}/platform-plan`);
      const payload = (await res.json()) as Payload;
      if (!res.ok) throw new Error(payload.error || "Failed to load Spojex plan");
      return payload;
    },
  });

  const plans = data?.plans ?? [];
  const current = data?.current_plan ?? null;
  const subscriptions = data?.subscriptions ?? [];

  const selected = useMemo(
    () => plans.find((p) => p.id === (planId || current?.id)) ?? null,
    [plans, planId, current?.id],
  );

  const assign = async (freeTrial = false) => {
    const id = (planId || current?.id || "").trim();
    if (!id) {
      setActionError("Select a Spojex platform plan");
      return;
    }
    const trialStarts = new Date().toISOString().slice(0, 10);
    const trialEnds = addDays(trialStarts, 15);
    setSaving(true);
    setActionError(null);
    setNotice(null);
    try {
      await postAdminResponse(`/api/admin/gyms/${gymId}/platform-plan`, {
        plan_id: id,
        starts_on: freeTrial ? trialStarts : (startsOn || undefined),
        ends_on: freeTrial ? trialEnds : (endsOn || undefined),
        free_trial: freeTrial,
        note: freeTrial
          ? "15-day free trial"
          : (note || undefined),
      });
      setNotice(
        freeTrial
          ? `Started 15-day free trial for ${selected?.name || "plan"} (until ${formatDate(trialEnds)}).`
          : `Assigned ${selected?.name || "plan"}. Face check-in unlocks on Professional+.`,
      );
      invalidateAdminCache(cacheKey);
      invalidateAdminCache(adminCacheKey(["gyms", gymId]));
      await refresh();
      onChanged?.();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Failed to assign plan");
    } finally {
      setSaving(false);
    }
  };

  const clearPlan = async () => {
    setSaving(true);
    setActionError(null);
    setNotice(null);
    try {
      await postAdminResponse(`/api/admin/gyms/${gymId}/platform-plan`, { clear: true });
      setNotice("Cleared Spojex plan (Starter ceiling).");
      setPlanId("");
      invalidateAdminCache(cacheKey);
      invalidateAdminCache(adminCacheKey(["gyms", gymId]));
      await refresh();
      onChanged?.();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Failed to clear plan");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      className={cn(
        "rounded-xl border border-border bg-card",
        compact ? "p-4" : "p-5",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-text-primary">
            Spojex platform plan
          </h3>
          <p className="mt-1 text-sm text-text-secondary">
            Our SaaS subscription for this gym (Starter / Professional / Business) — not the
            gym&apos;s own member membership plans.
          </p>
        </div>
        <Link
          href="/admin/app-memberships"
          className="text-sm font-medium text-primary hover:underline"
        >
          All app memberships
        </Link>
      </div>

      {loading ? (
        <p className="mt-4 text-sm text-text-hint">Loading…</p>
      ) : error ? (
        <p className="mt-4 text-sm text-red-700">{error}</p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <StatusBadge tone={current ? "success" : "neutral"}>
              {current?.name || data?.gym?.app_plan_slug || "No plan (Starter ceiling)"}
            </StatusBadge>
            {current?.slug ? (
              <span className="text-xs text-text-hint">slug: {current.slug}</span>
            ) : null}
            {current ? (
              <span className="text-xs text-text-secondary">
                {money(current.price_amount, current.currency)}/
                {current.billing_period || "month"}
              </span>
            ) : null}
          </div>

          {canWrite ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm sm:col-span-2">
                <span className="text-text-secondary">Assign platform plan</span>
                <select
                  className={fieldClass}
                  value={planId || current?.id || ""}
                  disabled={saving || plans.length === 0}
                  onChange={(e) => setPlanId(e.target.value)}
                >
                  <option value="">Select plan…</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.price_amount != null
                        ? ` · ${money(p.price_amount, p.currency)}/${p.billing_period || "month"}`
                        : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                <span className="text-text-secondary">Starts</span>
                <input
                  type="date"
                  className={fieldClass}
                  value={startsOn}
                  disabled={saving}
                  onChange={(e) => setStartsOn(e.target.value)}
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="text-text-secondary">Ends (optional)</span>
                <input
                  type="date"
                  className={fieldClass}
                  value={endsOn}
                  disabled={saving}
                  onChange={(e) => setEndsOn(e.target.value)}
                />
              </label>
              <label className="grid gap-1 text-sm sm:col-span-2">
                <span className="text-text-secondary">Note</span>
                <input
                  className={fieldClass}
                  value={note}
                  disabled={saving}
                  placeholder="Receipt / reason"
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button
                  type="button"
                  className="inline-flex h-9 items-center rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                  disabled={saving}
                  onClick={() => void assign(false)}
                >
                  {saving ? "Saving…" : "Assign Spojex plan"}
                </button>
                <button
                  type="button"
                  className="inline-flex h-9 items-center rounded-lg border border-emerald-600 bg-emerald-50 px-3.5 text-sm font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                  disabled={saving}
                  onClick={() => void assign(true)}
                >
                  Give 15-day free trial
                </button>
                <button
                  type="button"
                  className="inline-flex h-9 items-center rounded-lg border border-border bg-card px-3.5 text-sm font-medium text-text-primary hover:bg-muted disabled:opacity-50"
                  disabled={saving || !current}
                  onClick={() => void clearPlan()}
                >
                  Clear plan
                </button>
                <Link
                  href="/admin/settings?tab=gym_plans"
                  className="inline-flex h-9 items-center text-sm font-medium text-primary hover:underline"
                >
                  Edit plan catalog
                </Link>
              </div>
            </div>
          ) : null}

          {actionError ? (
            <p className="mt-3 text-sm text-red-700">{actionError}</p>
          ) : null}
          {notice ? (
            <p className="mt-3 text-sm text-emerald-700">{notice}</p>
          ) : null}

          {subscriptions.length > 0 ? (
            <div className="mt-5 border-t border-border pt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-text-hint">
                Subscription history
              </p>
              <ul className="mt-2 space-y-2">
                {subscriptions.slice(0, compact ? 3 : 8).map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                  >
                    <span className="font-medium text-text-primary">
                      {row.plan_name || "Plan"}
                    </span>
                    <StatusBadge
                      tone={row.status === "active" ? "success" : "neutral"}
                    >
                      {row.status}
                    </StatusBadge>
                    <span className="text-xs text-text-secondary">
                      {row.starts_on ? formatDate(row.starts_on) : "—"}
                      {" → "}
                      {row.ends_on ? formatDate(row.ends_on) : "—"}
                    </span>
                    {row.note ? (
                      <span className="w-full text-xs text-text-hint">{row.note}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
