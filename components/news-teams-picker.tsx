"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { fbGet, fbPost } from "@/components/football/shared";
import { SearchableSelect } from "@/components/searchable-select";

type TeamOption = { id: string; name: string; short_name?: string; city?: string };

const MAX_TEAMS = 6;

/**
 * Tags a story with the clubs it is about, so it shows on their team pages
 * in the app. Saves on change (its own endpoint), so it works the same on the
 * composer and the edit page. With no story yet, [ensureNewsId] saves a draft.
 */
export function NewsTeamsPicker({
  newsId,
  ensureNewsId,
  disabled,
}: {
  newsId: string | null;
  ensureNewsId?: () => Promise<string | null>;
  disabled?: boolean;
}) {
  const [options, setOptions] = useState<TeamOption[] | null>(null);
  const [value, setValue] = useState<string[]>([]);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const loadedFor = useRef<string | null>(null);

  useEffect(() => {
    fbGet<{ teams: TeamOption[] }>("/news-teams/options")
      .then((d) => setOptions(d.teams))
      .catch(() => setOptions([]));
  }, []);

  useEffect(() => {
    if (!newsId || loadedFor.current === newsId) return;
    loadedFor.current = newsId;
    fbGet<{ teams: TeamOption[] }>(`/news-teams/${newsId}`)
      .then((d) => setValue(d.teams.map((t) => t.id)))
      .catch(() => {
        /* No tags yet, or football not deployed: keep the picker usable. */
      });
  }, [newsId]);

  const selectOptions = useMemo(
    () =>
      (options ?? []).map((t) => ({
        value: t.id,
        label: t.name,
        searchText: [t.name, t.short_name, t.city].filter(Boolean).join(" "),
      })),
    [options],
  );

  const save = async (next: string[]) => {
    if (next.length > MAX_TEAMS) {
      setError(`Tag at most ${MAX_TEAMS} teams.`);
      return;
    }
    const previous = value;
    setValue(next);
    setError(null);
    setState("saving");
    try {
      const id = newsId ?? (await ensureNewsId?.()) ?? null;
      if (!id) throw new Error("Save the post first (choose who you are posting as).");
      loadedFor.current = id;
      const out = await fbPost<{ teams: TeamOption[] }>(`/news-teams/${id}`, { team_ids: next });
      setValue(out.teams.map((t) => t.id));
      setState("saved");
    } catch (e) {
      setValue(previous);
      setState("idle");
      setError(e instanceof Error ? e.message : "Could not save the teams");
    }
  };

  if (options !== null && options.length === 0) {
    return (
      <div className="text-sm">
        <span className="mb-1 block text-text-secondary">Teams</span>
        <p className="text-xs text-text-secondary">
          No teams yet. Add clubs under Football to tag stories with them.
        </p>
      </div>
    );
  }

  return (
    <div className="text-sm">
      <span className="mb-1 block text-text-secondary">Teams</span>
      <SearchableSelect
        multiple
        options={selectOptions}
        value={value}
        onChange={(next) => void save(next)}
        placeholder={options === null ? "Loading teams…" : "Tag clubs in this story"}
        searchPlaceholder="Search teams"
        emptyLabel="No matching teams"
        disabled={disabled || options === null || state === "saving"}
      />
      <span className="mt-1 block text-xs text-text-secondary">
        {error ? (
          <span className="text-red-600">{error}</span>
        ) : state === "saving" ? (
          "Saving…"
        ) : state === "saved" ? (
          "Saved. The story shows on these teams' pages in the app."
        ) : (
          "The story also shows on each tagged team's page in the app."
        )}
      </span>
    </div>
  );
}
