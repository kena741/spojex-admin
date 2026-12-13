"use client";

import { useEffect, useState } from "react";
import {
  androidPackage,
  iosAppId,
  linkKindOf,
  type PostLinkKind,
  type PostLinks,
} from "@/lib/post-links";

type Props = {
  links: PostLinks;
  disabled?: boolean;
  onChange: (next: PostLinks) => void;
};

type Listing = {
  name: string;
  icon: string;
  rating: number;
  reviews: number;
  category: string;
  developer: string;
};

const inputClass =
  "h-10 w-full rounded-xl border border-border px-3 text-sm disabled:opacity-60";

function compactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}K`;
  return `${n}`;
}

/** Store details for an app link, as the post's app card will show them. */
function StorePreview({ url, platform }: { url: string; platform: string }) {
  const [state, setState] = useState<
    | { status: "idle" }
    | { status: "loading" }
    | { status: "missing" }
    | { status: "ok"; listing: Listing }
  >({ status: "idle" });

  useEffect(() => {
    const valid = platform === "Android" ? androidPackage(url) : iosAppId(url);
    if (!valid) {
      setState({ status: "idle" });
      return;
    }
    let cancelled = false;
    setState({ status: "loading" });
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/store-listing?url=${encodeURIComponent(url)}`, {
          cache: "no-store",
        });
        const body = (await res.json().catch(() => ({}))) as { listing?: Listing | null };
        if (cancelled) return;
        setState(body.listing ? { status: "ok", listing: body.listing } : { status: "missing" });
      } catch {
        if (!cancelled) setState({ status: "missing" });
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [url, platform]);

  if (state.status === "idle") return null;
  if (state.status === "loading") {
    return <p className="text-xs text-text-hint">Looking up the {platform} store listing…</p>;
  }
  if (state.status === "missing") {
    return (
      <p className="text-xs text-amber-700">
        Couldn&apos;t read this app from the store yet. The link still works; the card
        shows store details once they load.
      </p>
    );
  }
  const { listing } = state;
  const meta = [
    listing.reviews ? `${compactCount(listing.reviews)} reviews` : "",
    listing.category,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-muted p-2">
      {listing.icon ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={listing.icon} alt="" className="h-10 w-10 rounded-lg object-cover" />
      ) : null}
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-text-primary">{listing.name}</p>
        <p className="truncate text-xs text-text-hint">
          {meta || listing.developer} · {platform}
        </p>
      </div>
    </div>
  );
}

/**
 * Instagram / TikTok-style CTA — website, or app (Google Play and/or App
 * Store). Same fields as the mobile composer. The app shows the link for the
 * viewer's device, falling back to the website when that store link is empty.
 */
export function NewsLinkFields({ links, disabled, onChange }: Props) {
  const [kind, setKind] = useState<PostLinkKind>(() => linkKindOf(links));
  // Saved app links arrive after the draft loads: open the App tab for them.
  const savedKind = linkKindOf(links);
  useEffect(() => {
    if (savedKind === "app") setKind("app");
  }, [savedKind]);
  const set = (patch: Partial<PostLinks>) => onChange({ ...links, ...patch });
  const hasAny = Boolean(
    links.link_url.trim() || links.link_android_url.trim() || links.link_ios_url.trim(),
  );

  const choose = (next: PostLinkKind) => {
    setKind(next);
    if (next === "web") set({ link_android_url: "", link_ios_url: "" });
  };

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold text-text-primary">Link</p>
        <p className="mt-0.5 text-xs text-text-hint">
          Shown on the post like Instagram and TikTok ads. Separate from the video file.
        </p>
      </div>

      <div className="inline-flex rounded-xl border border-border p-0.5 text-sm" role="tablist">
        {(["web", "app"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            disabled={disabled}
            onClick={() => choose(k)}
            className={`rounded-lg px-4 py-1.5 font-medium disabled:opacity-60 ${
              kind === k ? "bg-text-primary text-white" : "text-text-secondary"
            }`}
          >
            {k === "web" ? "Website" : "App"}
          </button>
        ))}
      </div>

      {kind === "app" ? (
        <>
          <p className="text-xs text-text-hint">
            Add at least one. Android phones see the Google Play link, iPhones the
            App Store link, with the app&apos;s name, reviews and category.
          </p>
          <label className="block text-sm">
            <span className="mb-1 block text-text-secondary">Android — Google Play</span>
            <input
              type="url"
              inputMode="url"
              disabled={disabled}
              value={links.link_android_url}
              onChange={(e) => set({ link_android_url: e.target.value })}
              placeholder="https://play.google.com/store/apps/details?id=com.example.app"
              className={inputClass}
            />
          </label>
          <StorePreview url={links.link_android_url} platform="Android" />
          <label className="block text-sm">
            <span className="mb-1 block text-text-secondary">iOS — App Store</span>
            <input
              type="url"
              inputMode="url"
              disabled={disabled}
              value={links.link_ios_url}
              onChange={(e) => set({ link_ios_url: e.target.value })}
              placeholder="https://apps.apple.com/app/id123456789"
              className={inputClass}
            />
          </label>
          <StorePreview url={links.link_ios_url} platform="iOS" />
          <label className="block text-sm">
            <span className="mb-1 block text-text-secondary">
              Website <span className="text-text-hint">(optional — for devices without an app link)</span>
            </span>
            <input
              type="url"
              inputMode="url"
              autoComplete="url"
              disabled={disabled}
              value={links.link_url}
              onChange={(e) => set({ link_url: e.target.value })}
              placeholder="https://example.com"
              className={inputClass}
            />
          </label>
        </>
      ) : (
        <label className="block text-sm">
          <span className="mb-1 block text-text-secondary">URL</span>
          <input
            type="url"
            inputMode="url"
            autoComplete="url"
            disabled={disabled}
            value={links.link_url}
            onChange={(e) => set({ link_url: e.target.value })}
            placeholder="https://example.com"
            className={inputClass}
          />
        </label>
      )}

      <label className="block text-sm">
        <span className="mb-1 block text-text-secondary">
          Button label <span className="text-text-hint">(optional)</span>
        </span>
        <input
          type="text"
          disabled={disabled}
          value={links.link_label}
          maxLength={40}
          onChange={(e) => set({ link_label: e.target.value })}
          placeholder={kind === "app" ? "Install now" : "Learn more"}
          className={inputClass}
        />
      </label>
      {hasAny ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() =>
            onChange({ link_url: "", link_android_url: "", link_ios_url: "", link_label: "" })
          }
          className="text-xs font-medium text-rose-600 hover:underline disabled:opacity-60"
        >
          Remove link
        </button>
      ) : null}
    </div>
  );
}
