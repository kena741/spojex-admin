"use client";

import { useEffect, useState } from "react";
import { buttonClass, fbDelete, fbGet, fbPost, fieldClass, labelClass } from "@/components/football/shared";
import { useFbSearch } from "@/components/football/use-search";
import type { FbPlayer } from "@/lib/football";

const detail = (p: FbPlayer) =>
  [
    p.position || "No position",
    p.jersey_number ? `#${p.jersey_number}` : null,
    p.user_id ? (p.username ? `@${p.username}` : "SpoJex profile") : null,
  ]
    .filter(Boolean)
    .join(" · ");

/**
 * The team's squad. Players are typed in by name, or linked from their SpoJex
 * athlete profile once the team has a page. Saves on click, apart from the
 * team form.
 */
export function SquadEditor({ teamId, hasPage }: { teamId: string; hasPage: boolean }) {
  const [players, setPlayers] = useState<FbPlayer[] | null>(null);
  const [lines, setLines] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fbGet<{ players: FbPlayer[] }>(`/teams/${teamId}/players`)
      .then((d) => live && setPlayers(d.players))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [teamId]);

  const query = q.trim();
  const search = useFbSearch<FbPlayer>("/players/search", "players", query, hasPage && query.length >= 2);

  const change = async (run: () => Promise<unknown>, onDone?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await run();
      onDone?.();
      setPlayers((await fbGet<{ players: FbPlayer[] }>(`/teams/${teamId}/players`)).players);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update the squad");
    } finally {
      setBusy(false);
    }
  };

  const inSquad = new Set((players ?? []).map((p) => p.id));
  const results = search.results?.filter((p) => !inSquad.has(p.id)) ?? null;
  const shownError = error ?? search.error;

  return (
    <div className="border-t border-border pt-3">
      <label className={labelClass} htmlFor="squad-lines">
        Squad{players?.length ? ` (${players.length})` : ""}
      </label>
      <textarea
        id="squad-lines"
        className={`${fieldClass} h-24 py-2`}
        value={lines}
        maxLength={8000}
        placeholder={"7, Bukayo Saka, Forward\n1, David Raya, Goalkeeper"}
        onChange={(e) => setLines(e.target.value)}
      />
      <div className="mt-1 flex items-start justify-between gap-3">
        <p className="text-xs text-text-secondary">
          One player per line: number, name, position. Adding a name again updates that player.
        </p>
        <button
          type="button"
          className={`${buttonClass} shrink-0`}
          disabled={busy || lines.trim().length < 2}
          onClick={() => change(() => fbPost(`/teams/${teamId}/squad`, { lines }), () => setLines(""))}
        >
          Add players
        </button>
      </div>

      {hasPage ? (
        <>
          <input
            aria-label="Search SpoJex players"
            className={`${fieldClass} mt-2`}
            value={q}
            maxLength={80}
            placeholder="Or search players with a SpoJex profile"
            onChange={(e) => setQ(e.target.value)}
          />
          {results?.length ? (
            <ul className="mt-1 divide-y divide-border rounded-lg border border-border">
              {results.map((p) => (
                <PlayerRow key={p.id} player={p}>
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={busy}
                    onClick={() => change(() => fbPost(`/teams/${teamId}/players`, { user_id: p.user_id }))}
                  >
                    Add
                  </button>
                </PlayerRow>
              ))}
            </ul>
          ) : results && !search.error ? (
            <p className="mt-1 text-xs text-text-secondary">No other football player matches.</p>
          ) : null}
        </>
      ) : (
        <p className="mt-2 text-xs text-text-secondary">
          To link players&apos; SpoJex profiles too, give the team an organization page first.
        </p>
      )}

      {shownError ? <p className="mt-1 text-xs text-red-600">{shownError}</p> : null}
      {players?.length ? (
        <ul className="mt-3 max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {players.map((p) => (
            <PlayerRow key={p.id} player={p}>
              <button
                type="button"
                className={buttonClass}
                disabled={busy}
                onClick={() => change(() => fbDelete(`/teams/${teamId}/players/${p.id}`))}
              >
                Remove
              </button>
            </PlayerRow>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function PlayerRow({ player, children }: { player: FbPlayer; children: React.ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 px-3 py-2">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-text-primary">{player.name}</p>
        <p className="truncate text-xs text-text-secondary">{detail(player)}</p>
      </div>
      {children}
    </li>
  );
}
