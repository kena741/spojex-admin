/** Per-organization category / source preferences for the news composer. */

const KEY = "spojex.admin.newsComposerPrefs";
const RECENT_ORGS_KEY = "spojex.admin.newsRecentOrgs";
const MAX_RECENT_ORGS = 6;

type OrgPrefs = {
  category?: string;
  source?: string;
};

type PrefsMap = Record<string, OrgPrefs>;

function readPrefs(): PrefsMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as PrefsMap) : {};
  } catch {
    return {};
  }
}

function writePrefs(map: PrefsMap) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function loadOrgComposerPrefs(orgId: string): OrgPrefs {
  if (!orgId) return {};
  return readPrefs()[orgId] ?? {};
}

export function saveOrgComposerPrefs(orgId: string, patch: OrgPrefs) {
  if (!orgId) return;
  const map = readPrefs();
  map[orgId] = { ...map[orgId], ...patch };
  writePrefs(map);
}

/**
 * A recently used "Posting as" organization. `verified` / `is_platform` are
 * optional because entries saved by older builds only stored id/name/logo;
 * the picker must treat a missing value as "unknown", not "unverified", and
 * refresh it from live org data via `syncRecentOrgs`.
 */
export type RecentOrg = {
  id: string;
  name: string;
  logo_url?: string | null;
  public_id?: string | null;
  verified?: boolean;
  is_platform?: boolean;
};

function normalizeRecentOrg(value: unknown): RecentOrg | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== "string" || !item.id) return null;
  return {
    id: item.id,
    name: typeof item.name === "string" ? item.name : "",
    logo_url: typeof item.logo_url === "string" ? item.logo_url : null,
    public_id: typeof item.public_id === "string" ? item.public_id : null,
    ...(typeof item.verified === "boolean" ? { verified: item.verified } : {}),
    ...(typeof item.is_platform === "boolean" ? { is_platform: item.is_platform } : {}),
  };
}

function writeRecentOrgs(list: RecentOrg[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(RECENT_ORGS_KEY, JSON.stringify(list.slice(0, MAX_RECENT_ORGS)));
  } catch {
    // ignore
  }
}

export function loadRecentOrgs(): RecentOrg[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(RECENT_ORGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeRecentOrg)
      .filter((item): item is RecentOrg => item !== null)
      .slice(0, MAX_RECENT_ORGS);
  } catch {
    return [];
  }
}

export function rememberRecentOrg(org: RecentOrg) {
  const entry = normalizeRecentOrg(org);
  if (!entry) return;
  writeRecentOrgs([entry, ...loadRecentOrgs().filter((item) => item.id !== entry.id)]);
}

/**
 * Replace stored recent entries with the live org rows (name, logo, verified,
 * platform), dropping orgs that no longer exist / are archived. Returns the
 * refreshed list, in the stored recency order.
 */
export function syncRecentOrgs(liveOrgs: RecentOrg[]): RecentOrg[] {
  const byId = new Map(liveOrgs.map((item) => [item.id, item]));
  const next: RecentOrg[] = [];
  for (const item of loadRecentOrgs()) {
    const live = byId.get(item.id);
    if (!live) continue;
    const entry = normalizeRecentOrg(live);
    if (entry) next.push(entry);
  }
  writeRecentOrgs(next);
  return next;
}

export function clearRecentOrgs() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(RECENT_ORGS_KEY);
  } catch {
    // ignore
  }
}

/** Draft session key so refresh can restore an in-progress composer draft id. */
const DRAFT_SESSION_KEY = "spojex.admin.newsComposerDraft";

export function rememberComposerDraftId(id: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (!id) sessionStorage.removeItem(DRAFT_SESSION_KEY);
    else sessionStorage.setItem(DRAFT_SESSION_KEY, id);
  } catch {
    // ignore
  }
}

export function loadComposerDraftId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return sessionStorage.getItem(DRAFT_SESSION_KEY);
  } catch {
    return null;
  }
}
