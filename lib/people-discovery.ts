/** People discovery admin: ranking settings, scores and performance. All rules live in the backend. */

import { adminFetch, deleteAdmin, patchAdmin, postAdmin } from "@/lib/hooks";

const API = "/api/admin/people-discovery";

export const FEEDS = [
  { id: "for_you", label: "For You" },
  { id: "may_know", label: "People You May Know" },
  { id: "nearby", label: "People Nearby" },
  { id: "trending", label: "Trending People" },
  { id: "featured", label: "Featured Profiles" },
] as const;
export type FeedId = (typeof FEEDS)[number]["id"];

export const feedLabel = (id: string | null) => FEEDS.find((f) => f.id === id)?.label ?? id ?? "Elsewhere";

export const COMPONENTS = [
  { id: "location", label: "Location" },
  { id: "interests", label: "Shared interests" },
  { id: "completeness", label: "Profile completeness" },
  { id: "popularity", label: "Popularity" },
  { id: "activity", label: "Recent activity" },
  { id: "mutual", label: "Mutual connections" },
  { id: "trust", label: "Trust and verification" },
  { id: "trending", label: "Trending growth" },
] as const;

export type PdRates = {
  impressions: number;
  people_shown: number;
  viewers: number;
  profiles: number;
  visits: number;
  follows: number;
  engagements: number;
  negatives: number;
  /** Percent of people shown; null when nobody was shown. */
  visit_rate: number | null;
  follow_rate: number | null;
  engagement_rate: number | null;
  negative_rate: number | null;
};

export type PdPerformance = {
  totals: PdRates;
  feeds: (PdRates & { feed: string | null })[];
  days: (PdRates & { day: string })[];
  health: {
    members: number;
    scored: number;
    waiting: number;
    oldest_wait_seconds: number | null;
    last_scored_at: string | null;
    hidden: number;
    restricted: number;
    sharing_location: number;
    unknown_age: number;
    average_completeness: number | null;
  };
};

export type PdPerson = {
  id: string;
  display_name: string;
  username: string | null;
  avatar_url: string | null;
  role: string;
  city: string;
  verified: boolean;
  category: string;
  completeness: number;
  quality: number;
  verification: number;
  trust: number;
  popularity: number;
  trending: number;
  suspicion: number;
  follower_count: number;
  last_active_at: string | null;
  scored_at: string | null;
  discoverable: boolean;
  restricted_at: string | null;
  restricted_reason: string;
  featured: boolean;
};

export type PdFeatured = {
  id: string;
  display_name: string;
  username: string | null;
  avatar_url: string | null;
  role: string;
  verified: boolean;
  sort_order: number;
  note: string;
  starts_at: string;
  ends_at: string | null;
  live: boolean;
};

export type PdPreview = {
  feed: string;
  notice: string | null;
  people: {
    id: string;
    display_name: string;
    avatar_url: string | null;
    score: number;
    components: Record<string, number>;
    sources: string[];
    reason_text: string;
  }[];
};

export type PdValue = number | boolean | string | { [key: string]: PdValue };
export type PdConfig = { [key: string]: PdValue };
export type PdSettings = { settings: PdConfig; defaults: PdConfig; queued?: number };

export async function pdGet<T>(path: string): Promise<T> {
  const res = await adminFetch(`${API}${path}`);
  const payload = (await res.json().catch(() => ({}))) as { data?: T; error?: string };
  if (!res.ok) throw new Error(payload.error || "Could not load people discovery");
  return payload.data as T;
}

export const pdPost = (path: string, body: Record<string, unknown>) => postAdmin(`${API}${path}`, body);
export const pdPatch = (path: string, body: Record<string, unknown>) => patchAdmin(`${API}${path}`, body);
export const pdDelete = (path: string) => deleteAdmin(`${API}${path}`);

/** `readPath(cfg, "radius_km.city")` */
export function readPath(cfg: PdConfig, path: string): PdValue | undefined {
  return path
    .split(".")
    .reduce<PdValue | undefined>((node, key) => (node && typeof node === "object" ? node[key] : undefined), cfg);
}

/** Dotted edits back to the nested patch the API takes. Text is a number still being typed. */
export function toPatch(edits: Record<string, string | boolean>, textPaths: string[] = []): PdConfig {
  const out: PdConfig = {};
  for (const [path, value] of Object.entries(edits)) {
    const keys = path.split(".");
    const last = keys.pop() as string;
    let node = out;
    for (const key of keys) node = (node[key] ??= {}) as PdConfig;
    node[last] = typeof value === "boolean" || textPaths.includes(path) ? value : Number(value);
  }
  return out;
}

export const percent = (n: number | null) => (n == null ? "—" : `${n}%`);
