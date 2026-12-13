/**
 * Post call-to-action links (Sport News + gym clips).
 *
 * A post links to a website (`link_url`), an app (`link_android_url` Google
 * Play and/or `link_ios_url` App Store), or both — the website is then the
 * fallback on a device whose store link is missing. The app shows the link
 * for the viewer's device; app links get an Instagram-style card with the
 * store's name, icon, review count and category.
 *
 * Mirrors app/core/services/post_links.py in the backend.
 */

export type PostLinks = {
  link_url: string;
  link_android_url: string;
  link_ios_url: string;
  link_label: string;
};

export type PostLinkKind = "web" | "app";

const PACKAGE_RE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/;
const IOS_ID_RE = /\/id(\d{5,12})(?:[/?#]|$)/;

function parse(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

function withScheme(raw: unknown): string {
  const value = `${raw ?? ""}`.trim();
  if (value && !value.includes("://") && value.split("/")[0]?.includes(".")) {
    return `https://${value}`;
  }
  return value;
}

/** Package name from a Google Play link, or "". */
export function androidPackage(raw: string): string {
  const u = parse(withScheme(raw));
  if (!u) return "";
  const play =
    (u.protocol === "https:" || u.protocol === "http:") &&
    u.hostname.toLowerCase() === "play.google.com" &&
    (u.pathname.startsWith("/store/apps/details") || u.pathname === "/d");
  if (!play && u.protocol !== "market:") return "";
  const id = (u.searchParams.get("id") ?? "").trim();
  return PACKAGE_RE.test(id) ? id : "";
}

/** Numeric App Store id from an App Store link, or "". */
export function iosAppId(raw: string): string {
  const u = parse(withScheme(raw));
  if (!u) return "";
  const host = u.hostname.toLowerCase();
  const apple =
    u.protocol === "itms-apps:" ||
    ((u.protocol === "https:" || u.protocol === "http:") &&
      (host === "apps.apple.com" || host === "itunes.apple.com"));
  if (!apple) return "";
  const match = IOS_ID_RE.exec(`${u.pathname}/`);
  if (match) return match[1];
  const id = u.searchParams.get("id") ?? "";
  return /^\d{5,12}$/.test(id) ? id : "";
}

export const playUrl = (pkg: string) =>
  `https://play.google.com/store/apps/details?id=${pkg}`;
export const appStoreUrl = (id: string) => `https://apps.apple.com/app/id${id}`;

export function isStoreUrl(raw: string): boolean {
  return Boolean(androidPackage(raw) || iosAppId(raw));
}

/** Which tab the editor opens on for saved links. */
export function linkKindOf(links: Pick<PostLinks, "link_android_url" | "link_ios_url">): PostLinkKind {
  return links.link_android_url.trim() || links.link_ios_url.trim() ? "app" : "web";
}

export type CleanResult =
  | { ok: true; links: Partial<PostLinks> }
  | { ok: false; error: string };

/**
 * Validates and canonicalizes the link keys present in `input`. A store
 * listing typed as the website moves to its platform, so iPhones never land
 * on Google Play. The label is cleared when no link is left.
 */
export function cleanPostLinks(
  input: Partial<Record<keyof PostLinks, unknown>>,
): CleanResult {
  const out: Partial<PostLinks> = {};
  if ("link_android_url" in input) {
    const raw = withScheme(input.link_android_url);
    const pkg = raw ? androidPackage(raw) : "";
    if (raw && !pkg) {
      return {
        ok: false,
        error:
          "Android link must be a Google Play app link, like https://play.google.com/store/apps/details?id=com.example.app",
      };
    }
    out.link_android_url = pkg ? playUrl(pkg) : "";
  }
  if ("link_ios_url" in input) {
    const raw = withScheme(input.link_ios_url);
    const id = raw ? iosAppId(raw) : "";
    if (raw && !id) {
      return {
        ok: false,
        error: "iOS link must be an App Store app link, like https://apps.apple.com/app/id123456789",
      };
    }
    out.link_ios_url = id ? appStoreUrl(id) : "";
  }
  if ("link_url" in input) {
    let raw = withScheme(input.link_url);
    if (raw.length > 2048) return { ok: false, error: "That link is too long." };
    if (raw) {
      const u = parse(raw);
      if (!u || (u.protocol !== "http:" && u.protocol !== "https:")) {
        return { ok: false, error: "Website link must start with http:// or https://" };
      }
      const pkg = androidPackage(raw);
      const id = iosAppId(raw);
      if (pkg && !out.link_android_url) out.link_android_url = playUrl(pkg);
      if (id && !out.link_ios_url) out.link_ios_url = appStoreUrl(id);
      if (pkg || id) raw = "";
      else raw = u.toString();
    }
    out.link_url = raw;
  }
  if ("link_label" in input) {
    out.link_label = `${input.link_label ?? ""}`.trim().slice(0, 40);
  }
  const all = ["link_url", "link_android_url", "link_ios_url"] as const;
  if (all.every((k) => k in out) && all.every((k) => !out[k])) {
    out.link_label = "";
  }
  return { ok: true, links: out };
}
