"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { AdminErrorAlert, AdminModal } from "@/components/admin-layout";
import { buttonClass, fbDelete, fbGet, fbPost, fieldClass, labelClass, primaryButtonClass } from "@/components/football/shared";
import { goalLabel, matchMinute, type FbGoal, type FbGoalKind, type FbMatch, type FbPlayer } from "@/lib/football";

const OTHER = "other";

/** Who scored in a match. A live score goes up and down with the goals; a final one does not change. */
export function GoalsModal({ match: m, onClose, onChanged }: { match: FbMatch; onClose: () => void; onChanged: () => void }) {
  const [team, setTeam] = useState(m.home_team_id);
  const [squads, setSquads] = useState<Record<string, FbPlayer[]>>({});
  const [player, setPlayer] = useState("");
  const [name, setName] = useState("");
  const [minute, setMinute] = useState(() => (m.status === "live" ? matchMinute(m.kickoff_at).replace(/\D.*$/, "") : ""));
  const [kind, setKind] = useState<FbGoalKind>("goal");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let open = true;
    fbGet<{ players: FbPlayer[] }>(`/teams/${team}/players`)
      .then((r) => open && setSquads((s) => ({ ...s, [team]: r.players })))
      .catch(() => open && setSquads((s) => ({ ...s, [team]: [] })));
    return () => {
      open = false;
    };
  }, [team]);

  const squad = squads[team];
  const typed = player === OTHER || squad?.length === 0;
  const ready = typed ? name.trim() !== "" : player !== "";

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setPlayer("");
      setName("");
      setKind("goal");
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the goal");
    } finally {
      setBusy(false);
    }
  };

  const add = () =>
    run(() =>
      fbPost(`/matches/${m.id}/goals`, {
        team_id: team,
        player_id: typed ? null : player,
        player_name: typed ? name.trim() : "",
        minute: minute === "" ? null : Number.parseInt(minute, 10),
        kind,
      }),
    );

  const list = (side: FbGoal["side"], title: string) => (
    <div>
      <p className={labelClass}>{title}</p>
      {m.goals.filter((g) => g.side === side).map((g) => (
        <div key={g.id} className="flex items-center justify-between gap-2 py-1 text-sm">
          <span>{goalLabel(g)}</span>
          <button
            type="button"
            className="text-text-secondary hover:text-red-600"
            disabled={busy}
            aria-label={`Remove ${goalLabel(g)}`}
            onClick={() => run(() => fbDelete(`/matches/${m.id}/goals/${g.id}`))}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ))}
      {m.goals.some((g) => g.side === side) ? null : <p className="text-sm text-text-secondary">No goals added</p>}
    </div>
  );

  return (
    <AdminModal
      open
      title={`Goals: ${m.home_name} ${m.home_score ?? 0}–${m.away_score ?? 0} ${m.away_name}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={buttonClass} onClick={onClose}>
            Close
          </button>
          <button type="button" className={primaryButtonClass} disabled={busy || !ready} onClick={add}>
            {busy ? "Saving…" : "Add goal"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <AdminErrorAlert message={error} /> : null}
        <div className="grid grid-cols-2 gap-4">
          {list("home", m.home_name)}
          {list("away", m.away_name)}
        </div>
        <div className="grid grid-cols-2 gap-3 border-t border-border pt-4">
          <label>
            <span className={labelClass}>Player&apos;s team</span>
            <select
              className={fieldClass}
              value={team}
              onChange={(e) => {
                setTeam(e.target.value);
                setPlayer("");
              }}
            >
              <option value={m.home_team_id}>{m.home_name}</option>
              <option value={m.away_team_id}>{m.away_name}</option>
            </select>
          </label>
          <label>
            <span className={labelClass}>Who scored</span>
            <select className={fieldClass} value={typed ? OTHER : player} disabled={!squad} onChange={(e) => setPlayer(e.target.value)}>
              <option value="">{squad ? "Choose player…" : "Loading…"}</option>
              {squad?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.jersey_number ? `${p.jersey_number}. ` : ""}
                  {p.name}
                </option>
              ))}
              <option value={OTHER}>Not in the squad…</option>
            </select>
          </label>
          {typed ? (
            <label className="col-span-2">
              <span className={labelClass}>Player name</span>
              <input className={fieldClass} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
            </label>
          ) : null}
          <label>
            <span className={labelClass}>Minute</span>
            <input
              className={fieldClass}
              inputMode="numeric"
              value={minute}
              onChange={(e) => setMinute(e.target.value.replace(/\D/g, "").slice(0, 3))}
            />
          </label>
          <label>
            <span className={labelClass}>Type</span>
            <select className={fieldClass} value={kind} onChange={(e) => setKind(e.target.value as FbGoalKind)}>
              <option value="goal">Goal</option>
              <option value="penalty">Penalty</option>
              <option value="own_goal">Own goal</option>
            </select>
          </label>
        </div>
        <p className="text-xs text-text-secondary">
          {m.status === "live"
            ? "Adding a goal also raises the live score, unless you already typed it in."
            : "The final score does not change here."}
        </p>
      </div>
    </AdminModal>
  );
}
