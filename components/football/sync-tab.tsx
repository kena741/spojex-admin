"use client";

import { useState } from "react";
import { AdminErrorAlert, AdminLoadingRow, AdminTableShell } from "@/components/admin-layout";
import {
  buttonClass,
  fbGet,
  fbPatch,
  fbPost,
  fieldClass,
  labelClass,
  primaryButtonClass,
} from "@/components/football/shared";
import { StatusBadge } from "@/components/status-badge";
import { adminCacheKey } from "@/lib/admin-session-cache";
import { kickoffLabel, type FbSync, type FbTeam } from "@/lib/football";
import { useAdminQuery } from "@/lib/use-admin-query";

/** Accepts the plain name or a pasted SportScore address of the league. */
function leagueSlug(input: string) {
  const parts = input.trim().toLowerCase().replace(/[?#].*$/, "").split("/").filter(Boolean);
  const at = parts.indexOf("competition");
  return at >= 0 ? (parts[at + 2] ?? "") : (parts.at(-1) ?? "");
}

/** Connects a league to SportScore, pairs the teams and turns updates on or off. */
export function SyncTab({ leagueId, teams, canWrite }: { leagueId: string; teams: FbTeam[]; canWrite: boolean }) {
  const path = `/leagues/${leagueId}/sync`;
  const { data, loading, error, refresh } = useAdminQuery<FbSync>({
    key: adminCacheKey(["football", "sync", leagueId]),
    fetcher: () => fbGet<FbSync>(path),
    staleTime: 0,
  });
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setFailed(null);
    try {
      await work();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "Could not save");
    } finally {
      await refresh();
      setBusy(false);
    }
  };

  if (!data) {
    return error ? (
      <AdminErrorAlert message={error} />
    ) : (
      <AdminTableShell>{loading ? <AdminLoadingRow label="Loading…" /> : null}</AdminTableShell>
    );
  }

  const missing = data.teams.filter((t) => !t.team_id).length;
  const toggle = () => {
    if (
      !data.enabled &&
      !window.confirm(
        "Turn on automatic updates?\n\nSportScore will add matches, kick-off times, live scores and final scores to this league. " +
          "Bets are still only paid after an admin confirms the result.",
      )
    )
      return;
    void act(() => fbPatch(path, { on: !data.enabled }));
  };

  return (
    <div className="space-y-4">
      {failed ? <AdminErrorAlert message={failed} /> : null}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge tone={data.enabled ? "success" : "neutral"}>{data.enabled ? "On" : "Off"}</StatusBadge>
          <p className="min-w-0 flex-1 text-sm text-text-secondary">
            Matches, kick-off times, scores and scorers from{" "}
            <a href="https://sportscore.com/" target="_blank" rel="noreferrer" className="underline">
              SportScore
            </a>
            . A match you change by hand is left alone. Bets are only paid after you confirm the result.
          </p>
          {canWrite && data.slug ? (
            <button type="button" className={data.enabled ? buttonClass : primaryButtonClass} disabled={busy} onClick={toggle}>
              {data.enabled ? "Turn off" : "Turn on"}
            </button>
          ) : null}
        </div>
        {data.last_error ? (
          <p className="mt-3 text-sm text-red-600">
            Last try failed ({kickoffLabel(data.error_at)}): {data.last_error}
          </p>
        ) : null}
        {data.slug ? (
          <p className="mt-3 text-xs text-text-secondary">
            Last update: {data.last_ok_at ? kickoffLabel(data.last_ok_at) : "never"} · {data.requests} of {data.daily_limit}{" "}
            requests used today, all leagues together
          </p>
        ) : null}
      </div>

      {canWrite ? (
        <form
          className="rounded-xl border border-border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              await fbPost(path, { slug: leagueSlug(name ?? data.slug) });
              setName(null);
            });
          }}
        >
          <label className={labelClass} htmlFor="sync-slug">
            League on SportScore
          </label>
          <div className="flex gap-2">
            <input
              id="sync-slug"
              className={fieldClass}
              value={name ?? data.slug}
              onChange={(e) => setName(e.target.value)}
              placeholder="english-premier-league, or paste the league's SportScore link"
              maxLength={300}
            />
            <button
              type="submit"
              className={`${buttonClass} h-10 whitespace-nowrap`}
              disabled={busy || leagueSlug(name ?? data.slug).length < 2}
            >
              {data.slug ? "Check teams again" : "Connect"}
            </button>
          </div>
        </form>
      ) : null}

      {data.teams.length ? (
        <AdminTableShell>
          <p className="border-b border-border px-4 py-3 text-sm">
            {missing
              ? `${missing} ${missing === 1 ? "team is" : "teams are"} not paired yet. Their matches are skipped.`
              : "All teams are paired."}
          </p>
          <table className="w-full min-w-[520px] text-sm">
            <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase text-text-secondary">
              <tr>
                <th className="px-4 py-3">SportScore team</th>
                <th className="px-4 py-3">Our team</th>
              </tr>
            </thead>
            <tbody>
              {data.teams.map((t) => (
                <tr key={t.slug} className="border-b border-border last:border-0">
                  <td className="px-4 py-2 font-medium">{t.name}</td>
                  <td className="px-4 py-2">
                    <select
                      aria-label={`Our team for ${t.name}`}
                      className={fieldClass}
                      value={t.team_id ?? ""}
                      disabled={!canWrite || busy}
                      onChange={(e) =>
                        void act(() => fbPost(`${path}/teams`, { slug: t.slug, team_id: e.target.value || null }))
                      }
                    >
                      <option value="">Not paired</option>
                      {teams.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTableShell>
      ) : null}
    </div>
  );
}
