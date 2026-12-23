"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import AdminPageHeader from "@/components/admin-header";
import {
  AdminEmpty,
  AdminErrorAlert,
  AdminLoadingRow,
  AdminReloadButton,
  AdminSearchInput,
  AdminTableShell,
} from "@/components/admin-layout";
import { StatusBadge } from "@/components/status-badge";
import { FbTabs, TeamLogo, buttonClass, fbGet, fbPatch, primaryButtonClass } from "@/components/football/shared";
import { TeamModal } from "@/components/football/team-modal";
import { adminCacheKey } from "@/lib/admin-session-cache";
import type { FbTeam } from "@/lib/football";
import { useAdminPermissions } from "@/lib/use-admin-permissions";
import { useAdminQuery } from "@/lib/use-admin-query";

export default function FootballTeamsPage() {
  const { can } = useAdminPermissions();
  const canWrite = can("football:write");
  const [q, setQ] = useState("");
  const { data, loading, refreshing, error, refresh } = useAdminQuery<FbTeam[]>({
    key: adminCacheKey(["football", "teams", q.trim()]),
    fetcher: async () =>
      (await fbGet<{ teams: FbTeam[] }>(`/teams${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`)).teams,
  });
  const teams = data ?? [];
  const [editing, setEditing] = useState<FbTeam | "new" | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  const toggle = async (t: FbTeam) => {
    setRowError(null);
    try {
      await fbPatch(`/teams/${t.id}`, { is_active: !t.is_active });
      refresh();
    } catch (e) {
      setRowError(e instanceof Error ? e.message : "Could not update the team");
    }
  };

  return (
    <div>
      <AdminPageHeader
        title="Football"
        actions={
          <>
            <AdminReloadButton onClick={refresh} refreshing={refreshing} />
            {canWrite ? (
              <button type="button" className={`${primaryButtonClass} h-10 px-4`} onClick={() => setEditing("new")}>
                <Plus className="h-4 w-4" /> Add team
              </button>
            ) : null}
          </>
        }
      />
      <FbTabs />
      <div className="mb-4 max-w-sm">
        <AdminSearchInput value={q} onChange={setQ} placeholder="Search teams" />
      </div>
      {error ? <AdminErrorAlert message={error} /> : null}
      {rowError ? <AdminErrorAlert message={rowError} /> : null}
      <AdminTableShell>
        {loading && !data ? <AdminLoadingRow label="Loading teams…" /> : null}
        {!loading && teams.length === 0 && !error ? (
          <AdminEmpty title="No teams" description={q ? "No team matches that search." : "Add the clubs that play in your leagues."} />
        ) : null}
        {teams.length ? (
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase text-text-secondary">
              <tr>
                <th className="px-4 py-3">Team</th>
                <th className="px-4 py-3">City</th>
                <th className="px-4 py-3">Organization page</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {teams.map((t) => (
                <tr key={t.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <TeamLogo url={t.logo_url} name={t.name} />
                      <div>
                        <p className="font-medium text-text-primary">{t.name}</p>
                        <p className="text-xs text-text-secondary">{[t.short_name, t.name_am].filter(Boolean).join(" · ")}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">{t.city || "—"}</td>
                  <td className="px-4 py-3 text-text-secondary">{t.organization_name || "Not linked"}</td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={t.is_active ? "success" : "neutral"}>{t.is_active ? "Active" : "Hidden"}</StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canWrite ? (
                      <div className="flex justify-end gap-2">
                        <button type="button" className={buttonClass} onClick={() => setEditing(t)}>
                          Edit
                        </button>
                        <button type="button" className={buttonClass} onClick={() => toggle(t)}>
                          {t.is_active ? "Hide" : "Show"}
                        </button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </AdminTableShell>
      <TeamModal
        team={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          refresh();
        }}
      />
    </div>
  );
}
