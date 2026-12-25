"use client";

import { useEffect, useState } from "react";
import { buttonClass, fbDelete, fbGet, fbPost, fieldClass, labelClass } from "@/components/football/shared";
import { useFbSearch } from "@/components/football/use-search";
import type { FbVideo } from "@/lib/football";

/**
 * News videos shown on the team's Videos tab. Uses the same team tags as the
 * news editor, so a video tagged there is listed here too. Saves on click.
 */
export function TeamVideosEditor({ teamId }: { teamId: string }) {
  const [videos, setVideos] = useState<FbVideo[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fbGet<{ videos: FbVideo[] }>(`/teams/${teamId}/videos`)
      .then((d) => live && setVideos(d.videos))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [teamId]);

  const search = useFbSearch<FbVideo>("/videos/search", "videos", q.trim(), picking);

  const change = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await run();
      setVideos((await fbGet<{ videos: FbVideo[] }>(`/teams/${teamId}/videos`)).videos);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update the videos");
    } finally {
      setBusy(false);
    }
  };

  const linked = new Set((videos ?? []).map((v) => v.id));
  const results = search.results?.filter((v) => !linked.has(v.id)) ?? null;
  const shownError = error ?? search.error;

  return (
    <div className="border-t border-border pt-3">
      <label className={labelClass} htmlFor="video-search">
        Videos from news{videos?.length ? ` (${videos.length})` : ""}
      </label>
      <input
        id="video-search"
        className={fieldClass}
        value={q}
        maxLength={80}
        placeholder="Search news videos to add"
        onFocus={() => setPicking(true)}
        onChange={(e) => setQ(e.target.value)}
      />
      {picking && results?.length ? (
        <ul className="mt-1 max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {results.map((v) => (
            <VideoRow key={v.id} video={v}>
              <button
                type="button"
                className={buttonClass}
                disabled={busy}
                onClick={() => change(() => fbPost(`/teams/${teamId}/videos`, { news_id: v.id }))}
              >
                Add
              </button>
            </VideoRow>
          ))}
        </ul>
      ) : picking && results && !search.error ? (
        <p className="mt-1 text-xs text-text-secondary">No other published news video matches.</p>
      ) : null}
      {shownError ? <p className="mt-1 text-xs text-red-600">{shownError}</p> : null}
      {videos?.length ? (
        <ul className="mt-3 max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {videos.map((v) => (
            <VideoRow key={v.id} video={v}>
              <button
                type="button"
                className={buttonClass}
                disabled={busy}
                onClick={() => change(() => fbDelete(`/teams/${teamId}/videos/${v.id}`))}
              >
                Remove
              </button>
            </VideoRow>
          ))}
        </ul>
      ) : videos ? (
        <p className="mt-2 text-xs text-text-secondary">
          No videos yet. You can also tag this team while editing a story in News.
        </p>
      ) : null}
    </div>
  );
}

function VideoRow({ video, children }: { video: FbVideo; children: React.ReactNode }) {
  const date = video.published_at ? new Date(video.published_at).toLocaleDateString() : null;
  return (
    <li className="flex items-center justify-between gap-3 px-3 py-2">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-text-primary">{video.title || "Untitled video"}</p>
        <p className="text-xs text-text-secondary">
          {[date, video.status === "active" ? null : `Not published (${video.status})`].filter(Boolean).join(" · ")}
        </p>
      </div>
      {children}
    </li>
  );
}
