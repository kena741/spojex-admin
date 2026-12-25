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
import {
  FbTabs,
  TeamLogo,
  buttonClass,
  fbGet,
  fbPatch,
  fbPost,
  fieldClass,
  primaryButtonClass,
} from "@/components/football/shared";
import { OrderCell, useSaveOrder, useSortableRows } from "@/components/football/sortable";
import { TeamModal } from "@/components/football/team-modal";
import { adminCacheKey } from "@/lib/admin-session-cache";
import type { FbLeague, FbTeam } from "@/lib/football";
import { useAdminPermissions } from "@/lib/use-admin-permissions";
import { useAdminQuery } from "@/lib/use-admin-query";

export default function FootballTeamsPage() {
  const { can } = useAdminPermissions();
  const canWrite = can("football:write");
  const [q, setQ] = useState("");
  const [leagueId, setLeagueId] = useState("");
  const leagues = useAdminQuery<FbLeague[]>({
    key: adminCacheKey(["football", "leagues"]),
    fetcher: async () => (await fbGet<{ leagues: FbLeague[] }>("/leagues")).leagues,
  });
  const { data, loading, refreshing, error, refresh, replace } = useAdminQuery<FbTeam[]>({
    key: adminCacheKey(["football", "teams", leagueId, q.trim()]),
    fetcher: async () => {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (leagueId) params.set("league_id", leagueId);
      return (await fbGet<{ teams: FbTeam[] }>(`/teams?${params}`)).teams;
    },
  });
  const teams = data ?? [];
  const [editing, setEditing] = useState<FbTeam | "new" | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  // Search results are only part of the list, so their order means nothing.
  const canSort = canWrite && !q.trim();
  const saveOrder = useSaveOrder({
    items: teams,
    show: (next) => {
      setRowError(null);
      replace(next);
    },
    save: (ids) => fbPost("/teams/reorder", { ids }),
    onFailed: (message) => {
      setRowError(message);
      refresh();
    },
  });
  const sort = useSortableRows(teams, saveOrder);

  const [creatingPages, setCreatingPages] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const withoutPage = teams.filter((t) => t.is_active && !t.organization_name).length;

  /** Every active team without a club page gets one, whatever the list shows. */
  const createPages = async () => {
    if (
      !window.confirm(
        "Create a club page for every active team that has none? People can then follow the teams. The pages are public, not verified, and owned by the SpoJex account.",
      )
    )
      return;
    setRowError(null);
    setNotice(null);
    setCreatingPages(true);
    try {
      const out = await fbPost<{ created: number; linked: number }>("/teams/pages", {});
      setNotice(
        `${out.created} club page${out.created === 1 ? "" : "s"} created` +
          (out.linked ? `, ${out.linked} linked to an existing page` : "") +
          ".",
      );
      refresh();
    } catch (e) {
      setRowError(e instanceof Error ? e.message : "Could not create the club pages");
    } finally {
      setCreatingPages(false);
    }
  };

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
            {canWrite && withoutPage > 0 ? (
              <button type="button" className={`${buttonClass} h-10 px-4`} disabled={creatingPages} onClick={createPages}>
                {creatingPages ? "Creating…" : "Create missing club pages"}
              </button>
            ) : null}
            {canWrite ? (
              <button type="button" className={`${primaryButtonClass} h-10 px-4`} onClick={() => setEditing("new")}>
                <Plus className="h-4 w-4" /> Add team
              </button>
            ) : null}
          </>
        }
      />
      <FbTabs />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="w-full max-w-sm">
          <AdminSearchInput value={q} onChange={setQ} placeholder="Search teams" />
        </div>
        <select
          aria-label="League"
          className={`${fieldClass} max-w-60`}
          value={leagueId}
          onChange={(e) => setLeagueId(e.target.value)}
        >
          <option value="">All leagues</option>
          {(leagues.data ?? []).map((l) => (
            <option key={l.id} value={l.id}>
              {[l.name, l.season].filter(Boolean).join(" ")}
            </option>
          ))}
        </select>
      </div>
      {canWrite && teams.length > 1 ? (
        <p className="mb-3 text-sm text-text-secondary">
          {canSort
            ? "Drag teams to order them by popularity. The first ones show first in the app."
            : "Clear the search to change the order."}
        </p>
      ) : null}
      {notice ? <p className="mb-3 text-sm text-text-primary">{notice}</p> : null}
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
                <th className="py-3 pl-3 pr-1">{canSort ? "Order" : null}</th>
                <th className="px-4 py-3">Team</th>
                <th className="px-4 py-3">City</th>
                <th className="px-4 py-3">Organization page</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {sort.rows.map((t, i) => (
                <tr key={t.id} {...sort.rowProps(t.id)}>
                  <OrderCell
                    position={i + 1}
                    name={t.name}
                    enabled={canSort}
                    handleProps={sort.handleProps(t.id)}
                    onTop={() => sort.toTop(t.id)}
                  />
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
