"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ImageOff, Loader2 } from "lucide-react";
import { extractNewsVideoPoster, uploadNewsFile } from "@/components/news-media-fields";
import { captureVideoCoverFile } from "@/lib/news-media";
import { adminFetch, patchAdmin } from "@/lib/hooks";
import type { MissingPreviewRow } from "@/app/api/admin/news/missing-previews/route";

type ItemState = "idle" | "working" | "done" | "failed";

/**
 * Sport News videos with no preview image (the app shows a blank card).
 * "Add previews" grabs an early frame of each video, the same way the editor
 * does on upload, and saves it as the story's cover.
 */
export default function NewsMissingPreviews({ onChanged }: { onChanged?: () => void }) {
  const [rows, setRows] = useState<MissingPreviewRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [state, setState] = useState<Record<string, ItemState>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await adminFetch("/api/admin/news/missing-previews");
      const json = (await res.json()) as { data?: MissingPreviewRow[]; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not check video previews.");
      setRows(json.data ?? []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not check video previews.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const addPreview = useCallback(async (row: MissingPreviewRow) => {
    setState((s) => ({ ...s, [row.id]: "working" }));
    setErrors((e) => {
      const next = { ...e };
      delete next[row.id];
      return next;
    });
    try {
      let url: string;
      try {
        url = await extractNewsVideoPoster(row.id, row.video_url);
      } catch (serverErr) {
        // The server extract downloads the whole clip and stops at 28 MB.
        // The browser only needs the start of the video, so grab it here.
        let frame: File;
        try {
          frame = await captureVideoCoverFile(row.video_url);
        } catch {
          throw serverErr;
        }
        url = await uploadNewsFile(row.id, frame, "image");
      }
      await patchAdmin(`/api/admin/news/${row.id}`, { image_url: url });
      setState((s) => ({ ...s, [row.id]: "done" }));
      return true;
    } catch (err) {
      setState((s) => ({ ...s, [row.id]: "failed" }));
      setErrors((e) => ({
        ...e,
        [row.id]: err instanceof Error ? err.message : "Could not add a preview.",
      }));
      return false;
    }
  }, []);

  const addAll = useCallback(async () => {
    if (!rows) return;
    setRunning(true);
    let changed = false;
    // One at a time: each one downloads a video and runs ffmpeg on the API.
    for (const row of rows) {
      if (state[row.id] === "done") continue;
      if (await addPreview(row)) changed = true;
    }
    setRunning(false);
    if (changed) onChanged?.();
  }, [addPreview, onChanged, rows, state]);

  if (loadError) {
    return (
      <div className="mb-4 rounded-lg border border-border bg-card px-4 py-3 text-sm text-text-secondary">
        {loadError}{" "}
        <button type="button" className="font-medium text-primary hover:underline" onClick={() => void load()}>
          Try again
        </button>
      </div>
    );
  }
  if (!rows || rows.length === 0) return null;

  const pending = rows.filter((r) => state[r.id] !== "done");
  const doneCount = rows.length - pending.length;

  return (
    <div className="mb-4 rounded-lg border border-amber-300/60 bg-amber-50 px-4 py-3 dark:border-amber-500/30 dark:bg-amber-500/10">
      <div className="flex flex-wrap items-center gap-3">
        <ImageOff className="h-4 w-4 text-amber-700 dark:text-amber-300" aria-hidden />
        <p className="flex-1 text-sm text-foreground">
          {pending.length > 0 ? (
            <>
              <span className="font-semibold">
                {pending.length} video{pending.length === 1 ? "" : "s"}
              </span>{" "}
              {pending.length === 1 ? "has" : "have"} no preview image, so the app shows a blank card.
            </>
          ) : (
            <>All {doneCount} previews added.</>
          )}
        </p>
        {pending.length > 0 ? (
          <button
            type="button"
            onClick={() => void addAll()}
            disabled={running}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground disabled:opacity-60"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
            {running ? `Adding previews… ${doneCount}/${rows.length}` : "Add previews"}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setState({});
              void load();
            }}
            className="text-xs font-medium text-primary hover:underline"
          >
            Check again
          </button>
        )}
      </div>
      <ul className="mt-3 space-y-1.5">
        {rows.map((row) => {
          const s = state[row.id] ?? "idle";
          return (
            <li key={row.id} className="flex items-center gap-2 text-xs">
              <span
                className={
                  s === "done"
                    ? "text-emerald-700 dark:text-emerald-300"
                    : s === "failed"
                      ? "text-red-600 dark:text-red-400"
                      : "text-text-secondary"
                }
              >
                {s === "working" ? "Adding…" : s === "done" ? "Added" : s === "failed" ? "Failed" : row.status || "—"}
              </span>
              <Link href={`/admin/news/${row.id}`} className="min-w-0 flex-1 truncate text-foreground hover:underline">
                {row.title || "Untitled"}
              </Link>
              {s === "failed" ? (
                <>
                  <span className="max-w-[40%] truncate text-red-600 dark:text-red-400" title={errors[row.id]}>
                    {errors[row.id]}
                  </span>
                  <button
                    type="button"
                    disabled={running}
                    onClick={() => void addPreview(row).then((ok) => ok && onChanged?.())}
                    className="font-medium text-primary hover:underline disabled:opacity-50"
                  >
                    Retry
                  </button>
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
