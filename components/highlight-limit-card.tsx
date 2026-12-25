"use client";

import { useEffect, useState } from "react";
import { adminFetch, putAdmin } from "@/lib/hooks";
import { useAdminPermissions } from "@/lib/use-admin-permissions";

const ENDPOINT = "/api/admin/profile-media/highlight-limit";
const MAX_LIMIT = 50;

/** Sets how many highlight videos each user can add to their profile. */
export default function HighlightLimitCard() {
  const { can } = useAdminPermissions();
  const canWrite = can("users:write") || can("settings:write");
  const [saved, setSaved] = useState<number | null>(null);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await adminFetch(ENDPOINT);
        const payload = (await res.json().catch(() => ({}))) as {
          max_highlights?: number;
          error?: string;
        };
        if (!res.ok || payload.max_highlights == null) {
          throw new Error(payload.error || "Could not load the limit");
        }
        if (cancelled) return;
        setSaved(payload.max_highlights);
        setValue(String(payload.max_highlights));
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Could not load the limit");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const next = Number(value);
  const valid =
    value.trim() !== "" && Number.isInteger(next) && next >= 1 && next <= MAX_LIMIT;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    setError(null);
    setDone(false);
    try {
      await putAdmin(ENDPOINT, { max_highlights: next });
      setSaved(next);
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the limit");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={save}
      className="mb-5 rounded-xl border border-border bg-card p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <label
            htmlFor="highlight-limit"
            className="text-sm font-semibold text-text-primary"
          >
            Highlights per user
          </label>
          <p className="mt-1 text-xs leading-snug text-text-secondary">
            How many highlight videos each user can add to their profile (1 to{" "}
            {MAX_LIMIT}). Lowering it keeps the videos people already have.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            id="highlight-limit"
            type="number"
            min={1}
            max={MAX_LIMIT}
            step={1}
            value={value}
            disabled={!canWrite || saved === null || saving}
            onChange={(e) => {
              setValue(e.target.value);
              setDone(false);
            }}
            className="h-10 w-20 rounded-lg border border-border bg-transparent px-3 text-sm disabled:opacity-50"
          />
          {canWrite ? (
            <button
              type="submit"
              disabled={!valid || saving || next === saved}
              className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          ) : null}
        </div>
      </div>
      {error ? <p className="mt-2 text-xs text-red-600">{error}</p> : null}
      {done ? (
        <p className="mt-2 text-xs font-medium text-emerald-600">
          Saved. The app picks it up within a few minutes.
        </p>
      ) : null}
    </form>
  );
}
