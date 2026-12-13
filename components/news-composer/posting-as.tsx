"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import {
  asOrgFlag,
  clearRecentOrgs,
  loadRecentOrgs,
  preferLiveOrg,
  rememberRecentOrg,
  syncRecentOrgs,
  type RecentOrg,
} from "@/lib/news-composer-prefs";
import { getSpojexClient } from "@/lib/spojex/client";
import { toBackendMediaUrl } from "@/lib/spojex-media";
import type { OrganizationRow } from "@/lib/types";
import { cn } from "@/lib/utils";

export type PostingOrg = Pick<
  OrganizationRow,
  "id" | "name" | "logo_url" | "verified" | "is_platform" | "public_id"
>;

function normalizePostingOrg(raw: Record<string, unknown>): PostingOrg | null {
  const id = typeof raw.id === "string" ? raw.id : "";
  if (!id) return null;
  return {
    id,
    name: typeof raw.name === "string" ? raw.name : "",
    logo_url: typeof raw.logo_url === "string" ? raw.logo_url : null,
    public_id: typeof raw.public_id === "string" ? raw.public_id : null,
    verified: asOrgFlag(raw.verified),
    is_platform: asOrgFlag(raw.is_platform),
  };
}

function orgStatusLabel(org: Pick<PostingOrg, "verified" | "is_platform">) {
  const verified = asOrgFlag(org.verified);
  const platform = asOrgFlag(org.is_platform);
  if (verified && platform) return "Verified · Platform";
  if (verified) return "Verified";
  return "Unverified";
}

type PostingAsProps = {
  value: string;
  org: PostingOrg | null;
  disabled?: boolean;
  locked?: boolean;
  onChange: (orgId: string, org: PostingOrg) => void;
};

export function PostingAs({ value, org, disabled, locked, onChange }: PostingAsProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [orgs, setOrgs] = useState<PostingOrg[]>([]);
  const [recent, setRecent] = useState<RecentOrg[]>([]);
  const [loading, setLoading] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);

  const fetchOrgs = useCallback(async (): Promise<PostingOrg[] | null> => {
    try {
      const { data, error } = await getSpojexClient()
        .from("organizations")
        .select("id, name, public_id, logo_url, is_platform, verified, archived_at, deleted_at")
        .is("deleted_at", null)
        .is("archived_at", null)
        .order("is_platform", { ascending: false })
        .order("name")
        .limit(500);
      if (error) return null;
      const rows = ((data ?? []) as Array<Record<string, unknown>>)
        .filter((item) => !item.archived_at && !item.deleted_at)
        .map((item) => normalizePostingOrg(item))
        .filter((item): item is PostingOrg => item !== null);
      setOrgs(rows);
      // Rewrite stored recents from live data so verified / name / logo are never stale.
      // Also upgrades an unverified recent twin to the verified platform org of the same name.
      setRecent(syncRecentOrgs(rows));
      return rows;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    setRecent(loadRecentOrgs());
    void (async () => {
      const rows = await fetchOrgs();
      if (rows && value) {
        const direct = rows.find((item) => item.id === value) ?? null;
        const name = (org?.name || direct?.name || "").trim().toLowerCase();
        const twins = name
          ? rows.filter((item) => item.name.trim().toLowerCase() === name)
          : direct
            ? [direct]
            : [];
        const match = preferLiveOrg(twins, direct);
        if (match && (!org || match.id !== org.id || match.verified !== org.verified)) {
          onChange(match.id, match);
        }
      }
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hydrate once from value
  }, []);

  // Refresh live org data (and with it the stored recents) each time the picker opens.
  useEffect(() => {
    if (open && !loading) void fetchOrgs();
  }, [open, loading, fetchOrgs]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return orgs;
    return orgs.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        (item.public_id || "").toLowerCase().includes(q),
    );
  }, [orgs, query]);

  const selected = org || orgs.find((item) => item.id === value) || null;

  // Recent entries always render from live rows (never stale localStorage flags).
  const recentOrgs = useMemo(() => {
    const byId = new Map(orgs.map((item) => [item.id, item]));
    const byName = new Map<string, PostingOrg[]>();
    for (const org of orgs) {
      const key = org.name.trim().toLowerCase();
      if (!key) continue;
      const list = byName.get(key) ?? [];
      list.push(org);
      byName.set(key, list);
    }
    const out: PostingOrg[] = [];
    const seen = new Set<string>();
    for (const item of recent) {
      const direct = byId.get(item.id) ?? null;
      const twins = byName.get((direct?.name || item.name || "").trim().toLowerCase()) ?? [];
      const chosen = preferLiveOrg(twins, direct);
      if (!chosen || seen.has(chosen.id)) continue;
      seen.add(chosen.id);
      out.push(chosen);
    }
    return out;
  }, [orgs, recent]);

  const clearRecent = () => {
    clearRecentOrgs();
    setRecent([]);
  };

  const pick = (next: PostingOrg) => {
    const twins = orgs.filter(
      (item) => item.name.trim().toLowerCase() === next.name.trim().toLowerCase(),
    );
    const chosen = preferLiveOrg(twins, next) ?? next;
    rememberRecentOrg(chosen);
    setRecent(syncRecentOrgs(orgs));
    onChange(chosen.id, chosen);
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled || locked}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex w-full items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5 text-left shadow-sm",
          "hover:bg-muted/40 disabled:opacity-60",
          open && "ring-2 ring-primary/20",
        )}
      >
        <OrgAvatar org={selected} />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wide text-text-hint">
            Posting as
          </p>
          <p className="truncate text-sm font-semibold text-text-primary">
            {selected?.name || (loading ? "Loading…" : "Choose organization")}
          </p>
          {selected ? (
            <p className="text-xs text-text-secondary">{orgStatusLabel(selected)}</p>
          ) : (
            <p className="text-xs text-rose-600">Required before publish</p>
          )}
        </div>
        {!locked ? <ChevronsUpDown className="h-4 w-4 shrink-0 text-text-hint" /> : null}
      </button>

      {open ? (
        <div className="absolute left-0 right-0 z-40 mt-2 overflow-hidden rounded-xl border border-border bg-card shadow-xl">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <Search className="h-4 w-4 text-text-hint" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search organizations"
              className="h-9 w-full bg-transparent text-sm outline-none"
            />
          </div>
          <div className="max-h-72 overflow-y-auto py-1">
            {!query.trim() && recentOrgs.length > 0 ? (
              <div className="flex items-center justify-between px-3 py-1.5">
                <span className="text-[11px] font-medium uppercase text-text-hint">Recent</span>
                <button
                  type="button"
                  onClick={clearRecent}
                  className="rounded px-1.5 py-0.5 text-[11px] font-medium text-text-secondary hover:bg-muted hover:text-text-primary"
                >
                  Clear
                </button>
              </div>
            ) : null}
            {!query.trim()
              ? recentOrgs.map((item) => (
                <OrgOption
                  key={`recent-${item.id}`}
                  org={item}
                  selected={item.id === value}
                  onPick={pick}
                />
              ))
              : null}
            <div className="px-3 py-1.5 text-[11px] font-medium uppercase text-text-hint">
              {query.trim() ? "Results" : "All"}
            </div>
            {filtered.length === 0 ? (
              <p className="px-3 py-4 text-sm text-text-secondary">No organizations found.</p>
            ) : (
              filtered.slice(0, 80).map((item) => (
                <OrgOption
                  key={item.id}
                  org={item}
                  selected={item.id === value}
                  onPick={pick}
                />
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function OrgAvatar({ org }: { org: PostingOrg | null }) {
  const src = org?.logo_url ? toBackendMediaUrl(org.logo_url) : "";
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" className="h-10 w-10 rounded-full object-cover bg-muted" />
    );
  }
  const initial = (org?.name || "?").trim().charAt(0).toUpperCase() || "?";
  return (
    <div className="grid h-10 w-10 place-items-center rounded-full bg-muted text-sm font-semibold text-text-secondary">
      {initial}
    </div>
  );
}

function OrgOption({
  org,
  selected,
  onPick,
}: {
  org: PostingOrg;
  selected: boolean;
  onPick: (org: PostingOrg) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onPick(org)}
      className={cn(
        "flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted/60",
        selected && "bg-muted/40",
      )}
    >
      <OrgAvatar org={org} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{org.name}</p>
        <p className="text-xs text-text-secondary">{orgStatusLabel(org)}</p>
      </div>
      {selected ? <Check className="h-4 w-4 text-primary" /> : null}
    </button>
  );
}
