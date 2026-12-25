"use client";

import { useEffect, useState } from "react";
import { buttonClass, fbDelete, fbGet, fbPost, fieldClass, labelClass } from "@/components/football/shared";
import type { FbPlayer } from "@/lib/football";

const detail = (p: FbPlayer) =>
  [p.position || "No position", p.jersey_number ? `#${p.jersey_number}` : null, p.username ? `@${p.username}` : null]
    .filter(Boolean)
    .join(" · ");

/**
 * Links football athlete profiles to a team. Saves on click, apart from the
 * team form. Players are members of the team's organization page.
 */
export function SquadEditor({ teamId, hasPage }: { teamId: string; hasPage: boolean }) {
  const [players, setPlayers] = useState<FbPlayer[] | null>(null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<FbPlayer[]>([]);
  const [searched, setSearched] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasPage) return;
    let live = true;
    fbGet<{ players: FbPlayer[] }>(`/teams/${teamId}/players`)
      .then((d) => live && setPlayers(d.players))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [teamId, hasPage]);

  const query = q.trim();
  useEffect(() => {
    if (query.length < 2) return;
    let live = true;
    const timer = window.setTimeout(() => {
      fbGet<{ players: FbPlayer[] }>(`/players/search?q=${encodeURIComponent(query)}`)
        .then((d) => {
          if (!live) return;
          setFound(d.players);
          setSearched(query);
        })
        .catch((e: Error) => live && setError(e.message));
    }, 300);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  const change = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await run();
      setPlayers((await fbGet<{ players: FbPlayer[] }>(`/teams/${teamId}/players`)).players);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update the squad");
    } finally {
      setBusy(false);
    }
  };

  const inSquad = new Set((players ?? []).map((p) => p.user_id));
  const results = query.length >= 2 ? found.filter((p) => !inSquad.has(p.user_id)) : [];

  return (
    <div>
      <label className={labelClass} htmlFor="squad-search">
        Squad
      </label>
      {!hasPage ? (
        <p className="text-xs text-text-secondary">Link or create the team&apos;s organization page first, then add players.</p>
      ) : (
        <>
          <input
            id="squad-search"
            className={fieldClass}
            value={q}
            maxLength={80}
            placeholder="Search football players on SpoJex"
            onChange={(e) => setQ(e.target.value)}
          />
          {results.length ? (
            <ul className="mt-1 divide-y divide-border rounded-lg border border-border">
              {results.map((p) => (
                <PlayerRow key={p.user_id} player={p}>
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
          ) : query.length >= 2 && searched === query ? (
            <p className="mt-1 text-xs text-text-secondary">
              No other football player matches. Players need an athlete profile in the app.
            </p>
          ) : null}
          {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : null}
          {players?.length ? (
            <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
              {players.map((p) => (
                <PlayerRow key={p.user_id} player={p}>
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={busy}
                    onClick={() => change(() => fbDelete(`/teams/${teamId}/players/${p.user_id}`))}
                  >
                    Remove
                  </button>
                </PlayerRow>
              ))}
            </ul>
          ) : players ? (
            <p className="mt-2 text-xs text-text-secondary">No players yet. The Squad tab stays hidden in the app until you add one.</p>
          ) : null}
        </>
      )}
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
