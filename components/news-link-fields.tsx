"use client";

type Props = {
  linkUrl: string;
  linkLabel: string;
  disabled?: boolean;
  onChange: (next: { linkUrl: string; linkLabel: string }) => void;
};

/** Instagram / TikTok-style CTA — same fields as the mobile composer. */
export function NewsLinkFields({
  linkUrl,
  linkLabel,
  disabled,
  onChange,
}: Props) {
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold text-text-primary">Link</p>
        <p className="mt-0.5 text-xs text-text-hint">
          Shown on the post like Instagram and TikTok ads. Opens in the in-app
          browser. Separate from the video file.
        </p>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block text-text-secondary">URL</span>
        <input
          type="url"
          inputMode="url"
          autoComplete="url"
          disabled={disabled}
          value={linkUrl}
          onChange={(e) => onChange({ linkUrl: e.target.value, linkLabel })}
          placeholder="https://example.com"
          className="h-10 w-full rounded-xl border border-border px-3 text-sm disabled:opacity-60"
        />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-text-secondary">
          Button label <span className="text-text-hint">(optional)</span>
        </span>
        <input
          type="text"
          disabled={disabled}
          value={linkLabel}
          maxLength={40}
          onChange={(e) => onChange({ linkUrl, linkLabel: e.target.value })}
          placeholder="Learn more"
          className="h-10 w-full rounded-xl border border-border px-3 text-sm disabled:opacity-60"
        />
      </label>
      {linkUrl.trim() ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange({ linkUrl: "", linkLabel: "" })}
          className="text-xs font-medium text-rose-600 hover:underline disabled:opacity-60"
        >
          Remove link
        </button>
      ) : null}
    </div>
  );
}
