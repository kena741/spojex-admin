"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";
import AdminPageHeader from "@/components/admin-header";
import {
  AdminEmpty,
  AdminErrorAlert,
  AdminLoadingRow,
  AdminReloadButton,
  AdminTableShell,
} from "@/components/admin-layout";
import { StatusBadge } from "@/components/status-badge";
import { LeagueModal } from "@/components/football/league-modal";
import { FbTabs, buttonClass, fbGet, fbPatch, fbPost, primaryButtonClass } from "@/components/football/shared";
import { OrderCell, useSaveOrder, useSortableRows } from "@/components/football/sortable";
import { adminCacheKey } from "@/lib/admin-session-cache";
import type { FbLeague } from "@/lib/football";
import { useAdminPermissions } from "@/lib/use-admin-permissions";
import { useAdminQuery } from "@/lib/use-admin-query";

export default function FootballLeaguesPage() {
  const { can } = useAdminPermissions();
  const canWrite = can("football:write");
  const { data, loading, refreshing, error, refresh, replace } = useAdminQuery<FbLeague[]>({
    key: adminCacheKey(["football", "leagues"]),
    fetcher: async () => (await fbGet<{ leagues: FbLeague[] }>("/leagues")).leagues,
  });
  const leagues = data ?? [];
  const [editing, setEditing] = useState<FbLeague | "new" | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  const saveOrder = useSaveOrder({
    items: leagues,
    show: (next) => {
      setRowError(null);
      replace(next);
    },
    save: (ids) => fbPost("/leagues/reorder", { ids }),
    onFailed: (message) => {
      setRowError(message);
      refresh();
    },
  });
  const sort = useSortableRows(leagues, saveOrder);

  const toggle = async (l: FbLeague) => {
    setRowError(null);
    try {
      await fbPatch(`/leagues/${l.id}`, { is_active: !l.is_active });
      refresh();
    } catch (e) {
      setRowError(e instanceof Error ? e.message : "Could not update the league");
    }
  };

  return (
    <div>
      <AdminPageHeader
        title="Football"
        description="Leagues, teams, fixtures and scores. League tables are worked out from finished matches."
        actions={
          <>
            <AdminReloadButton onClick={refresh} refreshing={refreshing} />
            {canWrite ? (
              <button type="button" className={`${primaryButtonClass} h-10 px-4`} onClick={() => setEditing("new")}>
                <Plus className="h-4 w-4" /> Add league
              </button>
            ) : null}
          </>
        }
      />
      <FbTabs />
      {error ? <AdminErrorAlert message={error} /> : null}
      {rowError ? <AdminErrorAlert message={rowError} /> : null}
      {canWrite && leagues.length > 1 ? (
        <p className="mb-3 text-sm text-text-secondary">Drag leagues into the order they should appear in the app.</p>
      ) : null}
      <AdminTableShell>
        {loading && !data ? <AdminLoadingRow label="Loading leagues…" /> : null}
        {!loading && leagues.length === 0 && !error ? (
          <AdminEmpty title="No leagues yet" description="Add a league season, then add its teams and fixtures." />
        ) : null}
        {leagues.length ? (
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase text-text-secondary">
              <tr>
                <th className="py-3 pl-3 pr-1">Order</th>
                <th className="px-4 py-3">League</th>
                <th className="px-4 py-3">Season</th>
                <th className="px-4 py-3 text-right">Teams</th>
                <th className="px-4 py-3 text-right">Played / matches</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {sort.rows.map((l, i) => (
                <tr key={l.id} {...sort.rowProps(l.id)}>
                  <OrderCell position={i + 1} name={l.name} enabled={canWrite} handleProps={sort.handleProps(l.id)} />
                  <td className="px-4 py-3">
                    <Link href={`/admin/football/leagues/${l.id}`} className="font-medium text-text-primary hover:underline">
                      {l.name}
                    </Link>
                    <p className="text-xs text-text-secondary">
                      {[l.name_am, l.country].filter(Boolean).join(" · ")}
                    </p>
                  </td>
                  <td className="px-4 py-3">{l.season || "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{l.team_count ?? 0}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {l.finished_count ?? 0} / {l.match_count ?? 0}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={l.is_active ? "success" : "neutral"}>{l.is_active ? "Visible in app" : "Hidden"}</StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <Link href={`/admin/football/leagues/${l.id}`} className={buttonClass}>
                        Open
                      </Link>
                      {canWrite ? (
                        <>
                          <button type="button" className={buttonClass} onClick={() => setEditing(l)}>
                            Edit
                          </button>
                          <button type="button" className={buttonClass} onClick={() => toggle(l)}>
                            {l.is_active ? "Hide" : "Show"}
                          </button>
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </AdminTableShell>
      <LeagueModal
        league={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          refresh();
        }}
      />
    </div>
  );
}
