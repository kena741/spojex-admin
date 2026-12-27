"use client";

import { useEffect, useState } from "react";
import AdminPageHeader from "@/components/admin-header";
import {
  AdminEmpty,
  AdminErrorAlert,
  AdminLoadingRow,
  AdminReloadButton,
  AdminTableShell,
} from "@/components/admin-layout";
import { buttonClass, fieldClass, labelClass, primaryButtonClass } from "@/components/football/shared";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import { adminCacheKey } from "@/lib/admin-session-cache";
import { adminFetch, postAdmin } from "@/lib/hooks";
import { useAdminQuery } from "@/lib/use-admin-query";
import { formatDateTime } from "@/lib/utils";

const API = "/api/admin/youtube-downloads";

type Quality = { height: number; label: string; byte_size: number | null; too_large: boolean };
type Video = {
  video_id: string;
  title: string;
  channel: string;
  duration_seconds: number;
  license: string;
  thumbnail_url: string;
  qualities: Quality[];
};
type Status = "queued" | "downloading" | "processing" | "ready" | "failed" | "expired";
type Download = {
  id: string;
  video_id: string;
  title: string;
  channel: string;
  duration_seconds: number;
  quality: string;
  rights: "own" | "permission";
  rights_note: string;
  status: Status;
  progress: number;
  error: string | null;
  byte_size: number | null;
  created_at: string;
  expires_at: string | null;
  requested_by: string | null;
};
type Listing = {
  downloads: Download[];
  limits: { max_minutes: number; max_bytes: number; keep_hours: number };
};

const STATUS: Record<Status, { label: string; tone: StatusTone }> = {
  queued: { label: "Waiting", tone: "neutral" },
  downloading: { label: "Downloading", tone: "info" },
  processing: { label: "Saving", tone: "info" },
  ready: { label: "Ready", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  expired: { label: "File deleted", tone: "neutral" },
};
const RUNNING: Status[] = ["queued", "downloading", "processing"];

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const megabytes = (n: number) => `${Math.max(1, Math.round(n / 1024 / 1024))} MB`;

function length(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

async function load(): Promise<Listing> {
  const res = await adminFetch(API);
  const payload = (await res.json().catch(() => ({}))) as { data?: Listing; error?: string };
  if (!res.ok || !payload.data) throw new Error(payload.error || "Could not load downloads");
  return payload.data;
}

export default function YoutubeDownloadsPage() {
  const { data, loading, refreshing, error, refresh } = useAdminQuery<Listing>({
    key: adminCacheKey(["youtube-downloads"]),
    fetcher: load,
    staleTime: 0,
  });
  const running = data?.downloads.some((d) => RUNNING.includes(d.status)) ?? false;

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => void refresh(), 3000);
    return () => clearInterval(timer);
  }, [running, refresh]);

  return (
    <div>
      <AdminPageHeader
        title="YouTube Downloader"
        actions={<AdminReloadButton onClick={() => void refresh()} loading={refreshing && !running} />}
      />
      <div className="space-y-6">
        <NewDownload limits={data?.limits} onStarted={() => void refresh()} />
        {error ? <AdminErrorAlert message={error} /> : null}
        {loading && !data ? <AdminLoadingRow label="Loading downloads…" /> : null}
        {data ? <Downloads listing={data} /> : null}
      </div>
    </div>
  );
}

function NewDownload({ limits, onStarted }: { limits?: Listing["limits"]; onStarted: () => void }) {
  const [url, setUrl] = useState("");
  const [video, setVideo] = useState<Video | null>(null);
  const [height, setHeight] = useState<number | null>(null);
  const [rights, setRights] = useState<"own" | "permission" | null>(null);
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState<"check" | "download" | null>(null);
  const [error, setError] = useState<string | null>(null);

  function clearVideo() {
    setVideo(null);
    setHeight(null);
    setRights(null);
    setNote("");
    setConfirmed(false);
    setError(null);
  }

  async function check() {
    clearVideo();
    setBusy("check");
    try {
      const found = (await postAdmin(`${API}/lookup`, { url })) as Video;
      setVideo(found);
      setHeight(found.qualities.find((q) => !q.too_large)?.height ?? null);
    } catch (e) {
      setError(message(e, "Could not check this link"));
    } finally {
      setBusy(null);
    }
  }

  async function download() {
    if (!video || height == null || !rights) return;
    setBusy("download");
    setError(null);
    try {
      await postAdmin(API, {
        url: `https://www.youtube.com/watch?v=${video.video_id}`,
        height,
        rights,
        rights_note: rights === "permission" ? note : "",
        confirmed,
      });
      clearVideo();
      setUrl("");
    } catch (e) {
      setError(message(e, "Could not start the download"));
    } finally {
      setBusy(null);
      onStarted();
    }
  }

  const canDownload = height != null && confirmed && (rights === "own" || (rights === "permission" && note.trim().length >= 3));

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void check();
        }}
      >
        <label htmlFor="youtube-url" className={labelClass}>
          YouTube link
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="youtube-url"
            className={fieldClass}
            value={url}
            maxLength={500}
            disabled={busy != null}
            placeholder="https://www.youtube.com/watch?v=…"
            onChange={(e) => {
              setUrl(e.target.value);
              clearVideo();
            }}
          />
          <button type="submit" className={`${buttonClass} h-10 shrink-0`} disabled={!url.trim() || busy != null}>
            {busy === "check" ? "Checking…" : "Check link"}
          </button>
        </div>
        {limits ? (
          <p className="mt-1.5 text-xs text-text-secondary">
            One public video, up to {limits.max_minutes} minutes and {megabytes(limits.max_bytes)}.
          </p>
        ) : null}
      </form>

      {error ? <AdminErrorAlert message={error} /> : null}

      {video ? (
        <div className="space-y-4 border-t border-border pt-4">
          <div className="flex flex-col gap-4 sm:flex-row">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={video.thumbnail_url}
              alt=""
              referrerPolicy="no-referrer"
              className="aspect-video w-full rounded-lg bg-muted object-cover sm:w-56"
            />
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <p className="break-words font-semibold text-text-primary">{video.title}</p>
                <p className="text-sm text-text-secondary">
                  {[video.channel, length(video.duration_seconds), video.license].filter(Boolean).join(" · ")}
                </p>
              </div>
              <fieldset>
                <legend className={labelClass}>Quality</legend>
                <div className="flex flex-wrap gap-2">
                  {video.qualities.map((q) => (
                    <label
                      key={q.height}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm has-checked:border-primary has-disabled:cursor-not-allowed has-disabled:opacity-50"
                    >
                      <input
                        type="radio"
                        name="quality"
                        checked={height === q.height}
                        disabled={q.too_large}
                        onChange={() => setHeight(q.height)}
                      />
                      {q.label}
                      <span className="text-text-secondary">
                        {q.too_large ? "too large" : q.byte_size ? megabytes(q.byte_size) : ""}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className={labelClass}>Why may Spojex use this video?</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="rights" checked={rights === "own"} onChange={() => setRights("own")} />
              Spojex owns it
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="rights"
                checked={rights === "permission"}
                onChange={() => setRights("permission")}
              />
              The owner or its license allows it
            </label>
            {rights === "permission" ? (
              <input
                className={fieldClass}
                value={note}
                maxLength={500}
                aria-label="Who gave permission, or which license"
                placeholder="Who gave permission, or which license"
                onChange={(e) => setNote(e.target.value)}
              />
            ) : null}
            <label className="flex items-start gap-2 pt-1 text-sm">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              I confirm this is true. YouTube does not allow downloads without the owner&apos;s permission, and my answer
              is saved in the activity log.
            </label>
          </fieldset>

          <button
            type="button"
            className={primaryButtonClass}
            disabled={!canDownload || busy != null}
            onClick={() => void download()}
          >
            {busy === "download" ? "Starting…" : "Download"}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function Downloads({ listing }: { listing: Listing }) {
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function saveFile(id: string) {
    setSaving(id);
    setError(null);
    try {
      const { url } = (await postAdmin(`${API}/${id}/file`, {})) as { url: string };
      window.location.assign(url);
    } catch (e) {
      setError(message(e, "Could not get the file"));
    } finally {
      setSaving(null);
    }
  }

  if (!listing.downloads.length) {
    return <AdminEmpty title="No downloads yet" description="Paste a YouTube link above to start." />;
  }
  return (
    <div className="space-y-3">
      {error ? <AdminErrorAlert message={error} /> : null}
      <AdminTableShell>
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase text-text-secondary">
            <tr>
              <th className="px-4 py-3">Video</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Permission</th>
              <th className="px-4 py-3">Asked by</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {listing.downloads.map((d) => (
              <tr key={d.id} className="border-b border-border align-top last:border-0">
                <td className="max-w-xs px-4 py-3">
                  <a
                    href={`https://www.youtube.com/watch?v=${d.video_id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="break-words font-medium text-text-primary hover:underline"
                  >
                    {d.title}
                  </a>
                  <p className="text-xs text-text-secondary">
                    {[d.quality, length(d.duration_seconds), d.byte_size ? megabytes(d.byte_size) : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </td>
                <td className="max-w-xs px-4 py-3">
                  <StatusBadge tone={STATUS[d.status].tone}>
                    {STATUS[d.status].label}
                    {d.status === "downloading" ? ` ${d.progress}%` : ""}
                  </StatusBadge>
                  {d.error ? <p className="mt-1 text-xs text-red-700">{d.error}</p> : null}
                  {d.status === "ready" && d.expires_at ? (
                    <p className="mt-1 text-xs text-text-secondary">File kept until {formatDateTime(d.expires_at)}</p>
                  ) : null}
                </td>
                <td className="max-w-[14rem] break-words px-4 py-3">
                  {d.rights === "own" ? "Spojex owns it" : d.rights_note}
                </td>
                <td className="px-4 py-3">
                  {d.requested_by ?? "—"}
                  <p className="text-xs text-text-secondary">{formatDateTime(d.created_at)}</p>
                </td>
                <td className="px-4 py-3 text-right">
                  {d.status === "ready" ? (
                    <button
                      type="button"
                      className={`${buttonClass} whitespace-nowrap`}
                      disabled={saving != null}
                      onClick={() => void saveFile(d.id)}
                    >
                      {saving === d.id ? "Getting file…" : "Save file"}
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </AdminTableShell>
    </div>
  );
}
