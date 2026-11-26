"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import {
  AdminEmpty,
  AdminErrorAlert,
  AdminLoadingRow,
  AdminModal,
  AdminModalFooter,
  AdminReloadButton,
  AdminTableShell,
} from "@/components/admin-layout";
import { StatusBadge } from "@/components/status-badge";
import { adminCacheKey } from "@/lib/admin-session-cache";
import { adminFetch, deleteAdmin, patchAdmin, postAdmin } from "@/lib/hooks";
import { useAdminQuery } from "@/lib/use-admin-query";
import { cn } from "@/lib/utils";

export type GymPlatformPlan = {
  id: string;
  slug: string;
  name: string;
  badge: string;
  price_amount: number;
  currency: string;
  billing_period: string;
  member_limit: number | null;
  features: string[];
  modules?: string[];
  sort_order: number;
  is_active: boolean;
};

type PlansPayload = { data?: GymPlatformPlan[]; error?: string };

const fieldClass =
  "h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-text-primary outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

function money(amount: number, currency: string) {
  const n = Number.isFinite(amount) ? amount : 0;
  return `${n.toLocaleString()} ${currency || "ETB"}`;
}

type Props = {
  canWrite?: boolean;
};

export function GymPlatformPlansEditor({ canWrite = true }: Props) {
  const [actionError, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<GymPlatformPlan | null>(null);
  const [saving, setSaving] = useState(false);

  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");
  const [badge, setBadge] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("ETB");
  const [billingPeriod, setBillingPeriod] = useState("month");
  const [memberLimit, setMemberLimit] = useState("");
  const [featuresText, setFeaturesText] = useState("");
  const [sortOrder, setSortOrder] = useState("0");
  const [isActive, setIsActive] = useState(true);

  const {
    data,
    loading,
    refreshing,
    error: loadError,
    refresh,
  } = useAdminQuery<PlansPayload>({
    key: adminCacheKey(["app-membership-plans", "editor"]),
    fetcher: async () => {
      const res = await adminFetch("/api/admin/app-membership-plans");
      const payload = (await res.json()) as PlansPayload;
      if (!res.ok) throw new Error(payload.error || "Failed to load plans");
      return payload;
    },
  });

  const rows = useMemo(() => {
    const list = [...(data?.data ?? [])];
    list.sort(
      (a, b) =>
        (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name),
    );
    return list;
  }, [data]);

  const error = actionError ?? loadError;

  const resetDraft = (plan?: GymPlatformPlan | null) => {
    setEditing(plan ?? null);
    setSlug(plan?.slug ?? "");
    setName(plan?.name ?? "");
    setBadge(plan?.badge ?? "");
    setPrice(plan ? String(plan.price_amount ?? "") : "");
    setCurrency(plan?.currency || "ETB");
    setBillingPeriod(plan?.billing_period || "month");
    setMemberLimit(
      plan?.member_limit == null || plan.member_limit === undefined
        ? ""
        : String(plan.member_limit),
    );
    setFeaturesText((plan?.features ?? []).join("\n"));
    setSortOrder(String(plan?.sort_order ?? rows.length));
    setIsActive(plan?.is_active !== false);
  };

  const openCreate = () => {
    setError(null);
    setNotice(null);
    resetDraft(null);
    setOpen(true);
  };

  const openEdit = (plan: GymPlatformPlan) => {
    setError(null);
    setNotice(null);
    resetDraft(plan);
    setOpen(true);
  };

  const save = async () => {
    const cleanSlug = slug.trim().toLowerCase().replace(/\s+/g, "-");
    const cleanName = name.trim();
    if (!cleanSlug || !cleanName) {
      setError("Slug and name are required.");
      return;
    }
    const amount = Number(price);
    if (!Number.isFinite(amount) || amount < 0) {
      setError("Enter a valid price.");
      return;
    }
    const features = featuresText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const limitRaw = memberLimit.trim();
    const member_limit = limitRaw === "" ? null : Number(limitRaw);
    if (member_limit != null && (!Number.isFinite(member_limit) || member_limit < 0)) {
      setError("Member limit must be a positive number or empty.");
      return;
    }

    const body = {
      slug: cleanSlug,
      name: cleanName,
      badge: badge.trim(),
      price_amount: amount,
      currency: (currency.trim() || "ETB").toUpperCase(),
      billing_period: billingPeriod.trim() || "month",
      member_limit,
      features,
      sort_order: Number(sortOrder) || 0,
      is_active: isActive,
    };

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      if (editing) {
        await patchAdmin(`/api/admin/app-membership-plans/${editing.id}`, body);
        setNotice(`Updated ${cleanName}.`);
      } else {
        await postAdmin("/api/admin/app-membership-plans", body);
        setNotice(`Created ${cleanName}.`);
      }
      setOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save plan");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (plan: GymPlatformPlan) => {
    if (
      !window.confirm(
        `Delete plan "${plan.name}"? Gyms already on this plan keep their subscription.`,
      )
    ) {
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await deleteAdmin(`/api/admin/app-membership-plans/${plan.id}`);
      setNotice(`Deleted ${plan.name}.`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete plan");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-foreground">Gym platform plans</h3>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            These are the Spojex SaaS tiers gym owners see and pay for on mobile (Starter,
            Professional, Business). Prices and feature bullets update live for unpaid gyms.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <AdminReloadButton
            loading={loading}
            refreshing={refreshing}
            onClick={() => {
              setError(null);
              void refresh();
            }}
          />
          {canWrite ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              Add plan
            </button>
          ) : null}
        </div>
      </div>

      {error ? <AdminErrorAlert message={error} /> : null}
      {notice ? (
        <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-primary">
          {notice}
        </div>
      ) : null}

      <AdminTableShell>
        {loading && !data ? (
          <AdminLoadingRow label="Loading plans…" />
        ) : rows.length === 0 ? (
          <AdminEmpty
            title="No plans yet"
            description="Create Starter, Professional, and Business (or custom tiers) so gym owners can subscribe from the app."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wide text-text-secondary">
                <tr>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-3 py-3 font-medium">Price</th>
                  <th className="px-3 py-3 font-medium">Members</th>
                  <th className="px-3 py-3 font-medium">Features</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((plan) => (
                  <tr key={plan.id} className="align-top transition-colors hover:bg-muted/25">
                    <td className="px-4 py-3">
                      <p className="font-medium text-text-primary">{plan.name}</p>
                      <p className="text-xs text-text-secondary">
                        {plan.slug}
                        {plan.badge ? ` · ${plan.badge}` : ""}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      {money(plan.price_amount, plan.currency)}
                      <span className="text-text-secondary">
                        /{plan.billing_period || "month"}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      {plan.member_limit == null
                        ? "Unlimited"
                        : `Up to ${plan.member_limit}`}
                    </td>
                    <td className="px-3 py-3">
                      <ul className="max-w-xs list-disc space-y-0.5 pl-4 text-xs text-text-secondary">
                        {(plan.features ?? []).slice(0, 4).map((f) => (
                          <li key={f}>{f}</li>
                        ))}
                        {(plan.features ?? []).length > 4 ? (
                          <li>+{(plan.features ?? []).length - 4} more</li>
                        ) : null}
                      </ul>
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge tone={plan.is_active ? "success" : "neutral"}>
                        {plan.is_active ? "Active" : "Inactive"}
                      </StatusBadge>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex justify-end gap-1">
                        {canWrite ? (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(plan)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-text-secondary hover:bg-muted"
                              aria-label={`Edit ${plan.name}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void remove(plan)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-text-secondary hover:bg-muted hover:text-destructive"
                              aria-label={`Delete ${plan.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : (
                          <span className="text-xs text-text-hint">Read only</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminTableShell>

      <AdminModal
        open={open}
        onClose={() => !saving && setOpen(false)}
        title={editing ? `Edit ${editing.name}` : "New gym plan"}
        footer={
          <AdminModalFooter
            onCancel={() => setOpen(false)}
            onSave={() => void save()}
            saving={saving}
            saveLabel={editing ? "Save changes" : "Create plan"}
          />
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Shown to gym owners who have not paid for a Spojex platform subscription.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-text-secondary">
                Name
              </label>
              <input
                className={fieldClass}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Starter"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-text-secondary">
                Slug
              </label>
              <input
                className={cn(fieldClass, editing ? "opacity-70" : "")}
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="starter"
                disabled={Boolean(editing)}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-text-secondary">
                Badge
              </label>
              <input
                className={fieldClass}
                value={badge}
                onChange={(e) => setBadge(e.target.value)}
                placeholder="Entry plan"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-text-secondary">
                Sort order
              </label>
              <input
                className={fieldClass}
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                inputMode="numeric"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-text-secondary">
                Price
              </label>
              <input
                className={fieldClass}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                inputMode="decimal"
                placeholder="1999"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-text-secondary">
                Currency
              </label>
              <input
                className={fieldClass}
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                placeholder="ETB"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-text-secondary">
                Billing period
              </label>
              <input
                className={fieldClass}
                value={billingPeriod}
                onChange={(e) => setBillingPeriod(e.target.value)}
                placeholder="month"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-text-secondary">
                Member limit
              </label>
              <input
                className={fieldClass}
                value={memberLimit}
                onChange={(e) => setMemberLimit(e.target.value)}
                placeholder="100"
                inputMode="numeric"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-text-secondary">
              Features (one per line)
            </label>
            <textarea
              className="min-h-[140px] w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              value={featuresText}
              onChange={(e) => setFeaturesText(e.target.value)}
              placeholder={"Up to 100 members\nMember management\nMembership renewals"}
            />
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-text-primary">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            Active (visible on mobile)
          </label>
        </div>
      </AdminModal>
    </div>
  );
}
