"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { adminFetch, deleteAdmin, patchAdmin, postAdmin } from "@/lib/hooks";
import { FB_API } from "@/lib/football";
import { getSpojexClient } from "@/lib/spojex/client";
import { cn } from "@/lib/utils";

export const fieldClass =
  "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary disabled:opacity-60";
export const labelClass = "mb-1.5 block text-sm font-medium text-foreground";
export const buttonClass =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium hover:bg-muted disabled:opacity-50";
export const primaryButtonClass =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-50";

/** GET through the admin proxy; unwraps `{data}` and throws the backend message. */
export async function fbGet<T>(path: string): Promise<T> {
  const res = await adminFetch(`${FB_API}${path}`);
  const payload = (await res.json().catch(() => ({}))) as { data?: T; error?: string };
  if (!res.ok) throw new Error(payload.error || "Could not load football data");
  return payload.data as T;
}

export function fbPost<T>(path: string, body: Record<string, unknown>): Promise<T> {
  return postAdmin(`${FB_API}${path}`, body) as Promise<T>;
}

export function fbPatch<T>(path: string, body: Record<string, unknown>): Promise<T> {
  return patchAdmin(`${FB_API}${path}`, body) as Promise<T>;
}

export function fbDelete(path: string) {
  return deleteAdmin(`${FB_API}${path}`);
}

const TABS = [
  { href: "/admin/football", label: "Leagues" },
  { href: "/admin/football/teams", label: "Teams" },
];

export function FbTabs() {
  const pathname = usePathname();
  return (
    <nav className="-mx-1 mb-4 flex gap-1 overflow-x-auto pb-1 sm:mb-6">
      {TABS.map((t) => {
        const active =
          t.href === "/admin/football"
            ? pathname === t.href || pathname.startsWith("/admin/football/leagues")
            : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={cn(
              "whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium",
              active ? "bg-primary text-primary-foreground" : "text-text-secondary hover:bg-muted hover:text-text-primary",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function TeamLogo({ url, name, size = 28 }: { url?: string | null; name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-text-secondary"
      style={{ width: size, height: size }}
    >
      {initials || "?"}
    </span>
  );
}

type OrgOption = { id: string; name: string };

/** Optional link from a team to its SpoJex organization page. */
export function OrgSelect({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const [orgs, setOrgs] = useState<OrgOption[]>([]);
  useEffect(() => {
    getSpojexClient()
      .from("organizations")
      .select("id, name")
      .is("deleted_at", null)
      .is("archived_at", null)
      .order("name")
      .limit(500)
      .then(({ data }) => setOrgs((data ?? []) as OrgOption[]));
  }, []);
  return (
    <select className={fieldClass} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      <option value="">Not linked</option>
      {orgs.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  );
}

export function FormBadges({ form }: { form: string[] }) {
  const tone: Record<string, string> = {
    W: "bg-emerald-500 text-white",
    D: "bg-zinc-400 text-white",
    L: "bg-red-500 text-white",
  };
  if (!form.length) return <span className="text-xs text-text-secondary">—</span>;
  return (
    <span className="inline-flex gap-1">
      {form.map((r, i) => (
        <span key={i} className={cn("inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold", tone[r])}>
          {r}
        </span>
      ))}
    </span>
  );
}
