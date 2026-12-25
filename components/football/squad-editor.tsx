"use client";

import { useEffect, useRef, useState } from "react";
import {
  buttonClass,
  fbDelete,
  fbGet,
  fbPatch,
  fbPost,
  fieldClass,
  labelClass,
  primaryButtonClass,
} from "@/components/football/shared";
import { useFbSearch } from "@/components/football/use-search";
import type { FbPlayer } from "@/lib/football";
import { uploadAdmin } from "@/lib/hooks";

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
  const [editing, setEditing] = useState<string | null>(null);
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
          One player per line: number, name, position. Adding a name again updates that player. Press Edit on a player to
          add their photo.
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
        <ul className="mt-3 max-h-96 divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {players.map((p) =>
            editing === p.id ? (
              <PlayerForm
                key={p.id}
                player={p}
                busy={busy}
                onCancel={() => setEditing(null)}
                onSave={(patch) =>
                  change(() => fbPatch(`/teams/${teamId}/squad/${p.id}`, patch), () => setEditing(null))
                }
              />
            ) : (
              <PlayerRow key={p.id} player={p}>
                <div className="flex shrink-0 gap-2">
                  {/* A linked player edits their own SpoJex profile. */}
                  {p.user_id ? null : (
                    <button type="button" className={buttonClass} disabled={busy} onClick={() => setEditing(p.id)}>
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={busy}
                    onClick={() => change(() => fbDelete(`/teams/${teamId}/players/${p.id}`))}
                  >
                    Remove
                  </button>
                </div>
              </PlayerRow>
            ),
          )}
        </ul>
      ) : null}
    </div>
  );
}

function PlayerRow({ player, children }: { player: FbPlayer; children: React.ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 px-3 py-2">
      <div className="flex min-w-0 items-center gap-3">
        <PlayerPhoto url={player.avatar_url} name={player.name} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-text-primary">{player.name}</p>
          <p className="truncate text-xs text-text-secondary">{detail(player)}</p>
        </div>
      </div>
      {children}
    </li>
  );
}

function PlayerPhoto({ url, name, size = 36 }: { url: string; name: string; size?: number }) {
  const style = { width: size, height: size };
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" loading="lazy" className="shrink-0 rounded-full bg-muted object-cover object-top" style={style} />
  ) : (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-text-secondary"
      style={style}
    >
      {name.trim()[0]?.toUpperCase() ?? "?"}
    </span>
  );
}

/** Edits a typed-in player, photo included. */
function PlayerForm({
  player,
  busy,
  onSave,
  onCancel,
}: {
  player: FbPlayer;
  busy: boolean;
  onSave: (patch: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(player.name);
  const [number, setNumber] = useState(player.jersey_number ? String(player.jersey_number) : "");
  const [position, setPosition] = useState(player.position);
  const [photo, setPhoto] = useState(player.avatar_url);
  const [credit, setCredit] = useState(player.photo_credit ?? "");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const setNewPhoto = (url: string) => {
    setPhoto(url);
    setCredit("");
  };

  const upload = async (picked: File | undefined) => {
    if (!picked) return;
    setUploading(true);
    setError(null);
    try {
      const { image_url } = await uploadAdmin("/api/admin/football/upload", picked);
      if (!image_url) throw new Error("Upload returned no photo");
      setNewPhoto(image_url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not upload the photo");
    } finally {
      setUploading(false);
      if (file.current) file.current.value = "";
    }
  };

  return (
    <li className="space-y-2 bg-muted/30 px-3 py-3">
      <div className="flex items-center gap-3">
        <PlayerPhoto url={photo} name={name} size={56} />
        <input
          ref={file}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          aria-label="Player photo"
          onChange={(e) => void upload(e.target.files?.[0])}
        />
        <button type="button" className={buttonClass} disabled={uploading} onClick={() => file.current?.click()}>
          {uploading ? "Uploading…" : photo ? "Change photo" : "Upload photo"}
        </button>
        {photo ? (
          <button type="button" className={buttonClass} disabled={uploading} onClick={() => setNewPhoto("")}>
            Remove photo
          </button>
        ) : null}
      </div>
      <input
        aria-label="Photo link"
        className={fieldClass}
        value={photo}
        maxLength={1000}
        placeholder="Or paste a photo link (https://…)"
        onChange={(e) => setNewPhoto(e.target.value)}
      />
      {photo ? (
        <input
          aria-label="Photo credit"
          className={fieldClass}
          value={credit}
          maxLength={200}
          placeholder="Photo credit (optional)"
          onChange={(e) => setCredit(e.target.value)}
        />
      ) : null}
      <div className="grid grid-cols-[5rem_1fr_1fr] gap-2">
        <input
          aria-label="Shirt number"
          className={fieldClass}
          value={number}
          inputMode="numeric"
          maxLength={2}
          placeholder="No."
          onChange={(e) => setNumber(e.target.value.replace(/\D/g, ""))}
        />
        <input aria-label="Name" className={fieldClass} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        <input
          aria-label="Position"
          className={fieldClass}
          value={position}
          maxLength={40}
          placeholder="Position"
          onChange={(e) => setPosition(e.target.value)}
        />
      </div>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonClass} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className={primaryButtonClass}
          disabled={busy || uploading || name.trim().length < 2}
          onClick={() =>
            onSave({ name, position, number: Number(number) || null, photo_url: photo.trim(), photo_credit: credit })
          }
        >
          Save player
        </button>
      </div>
    </li>
  );
}
