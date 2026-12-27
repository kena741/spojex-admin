/** Football admin: leagues, teams, fixtures and scores. Tables are computed by the backend. */

export const FB_API = "/api/admin/football";

export type FbLeague = {
  id: string;
  name: string;
  name_am: string;
  short_name: string;
  country: string;
  season: string;
  logo_url: string;
  points_win: number;
  points_draw: number;
  sort_order: number;
  is_active: boolean;
  /** Fixtures and scores come from SportScore. */
  auto?: boolean;
  team_count?: number;
  match_count?: number;
  finished_count?: number;
};

export type FbTeam = {
  id: string;
  name: string;
  name_am: string;
  short_name: string;
  logo_url: string;
  city: string;
  organization_id: string | null;
  organization_name?: string | null;
  is_active: boolean;
};

/** A squad player: a linked SpoJex athlete profile, or a typed-in name (no `user_id`). */
export type FbPlayer = {
  id: string;
  user_id: string | null;
  name: string;
  username: string;
  avatar_url: string;
  photo_credit?: string;
  position: string;
  jersey_number: number | null;
  group: string;
};

/** A news story with a video, tagged with a team. */
export type FbVideo = {
  id: string;
  title: string;
  image_url: string;
  status: string;
  published_at: string | null;
};

export type FbMatchStatus = "scheduled" | "live" | "finished" | "postponed" | "cancelled";

export type FbGoalKind = "goal" | "penalty" | "own_goal";

export type FbGoal = {
  id: string;
  /** The team it counts for: an own goal is on the other team's side. */
  side: "home" | "away";
  name: string;
  minute: number | null;
  kind: FbGoalKind;
};

export type FbMatch = {
  id: string;
  league_id: string;
  home_team_id: string;
  away_team_id: string;
  home_name: string;
  away_name: string;
  home_short_name: string;
  away_short_name: string;
  home_logo_url: string;
  away_logo_url: string;
  kickoff_at: string | null;
  venue: string;
  round: string;
  status: FbMatchStatus;
  home_score: number | null;
  away_score: number | null;
  /** Challenges still waiting for the result, and what is staked in them. */
  active_bets: number;
  active_stakes: number;
  goals: FbGoal[];
  /** Updated by SportScore; false: stopped because an admin changed it; null: never was. */
  auto?: boolean | null;
};

/** How a league is connected to SportScore. */
export type FbSync = {
  slug: string;
  enabled: boolean;
  /** Their teams; no `team_id`: not paired with one of ours yet. */
  teams: { slug: string; name: string; team_id: string | null }[];
  requests: number;
  daily_limit: number;
  last_ok_at: string | null;
  last_error: string;
  error_at: string | null;
};

export type FbStanding = {
  position: number;
  team_id: string;
  name: string;
  short_name: string;
  logo_url: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  goal_difference: number;
  points: number;
  form: ("W" | "D" | "L")[];
};

export const matchStatuses: { id: FbMatchStatus; label: string }[] = [
  { id: "scheduled", label: "Scheduled" },
  { id: "live", label: "Live" },
  { id: "finished", label: "Full time" },
  { id: "postponed", label: "Postponed" },
  { id: "cancelled", label: "Cancelled" },
];

export function matchStatusLabel(status: string) {
  return matchStatuses.find((s) => s.id === status)?.label ?? status;
}

/** Minutes since kickoff that a match stays "being played". */
const PLAY_MINUTES = 130;

/** Estimated from the kickoff time: 3 min added to the first half and a 15 min break. Same as the app. */
export function matchMinute(kickoff: string | null, now = Date.now()): string {
  const gone = kickoff ? Math.floor((now - new Date(kickoff).getTime()) / 60000) : -1;
  if (!(gone >= 0 && gone < PLAY_MINUTES)) return "";
  if (gone < 45) return `${gone + 1}'`;
  if (gone < 48) return "45+'";
  if (gone < 63) return "HT";
  return gone < 108 ? `${gone - 17}'` : "90+'";
}

/** A match is on, or starts soon: worth reloading by itself. */
export function matchIsNear(m: FbMatch, now = Date.now()) {
  if (m.status === "live") return true;
  const left = m.kickoff_at ? new Date(m.kickoff_at).getTime() - now : NaN;
  return m.status === "scheduled" && left < 10 * 60000 && left > -10 * 60000;
}

export function goalLabel(g: FbGoal) {
  return `${g.name}${g.minute ? ` ${g.minute}'` : ""}${g.kind === "penalty" ? " (P)" : g.kind === "own_goal" ? " (OG)" : ""}`;
}

export function matchTone(status: string): "success" | "warning" | "danger" | "info" | "neutral" {
  if (status === "finished") return "success";
  if (status === "live") return "danger";
  if (status === "postponed") return "warning";
  if (status === "cancelled") return "neutral";
  return "info";
}

/** Kickoff shown in Addis Ababa time, matching how admins enter it. */
export function kickoffLabel(iso: string | null) {
  if (!iso) return "Date TBC";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Date TBC";
  return d.toLocaleString("en-GB", {
    timeZone: "Africa/Addis_Ababa",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** ISO string → value for <input type="datetime-local"> in Addis Ababa time (UTC+3, no DST). */
export function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const local = new Date(d.getTime() + 3 * 60 * 60 * 1000);
  return local.toISOString().slice(0, 16);
}

/** <input type="datetime-local"> value (Addis Ababa) → ISO with +03:00 offset. */
export function fromLocalInput(value: string) {
  return value ? `${value}:00+03:00` : null;
}

/** Same calendar day in Addis Ababa. */
export function isTodayInAddis(iso: string | null) {
  if (!iso) return false;
  const fmt = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Africa/Addis_Ababa" });
  return fmt(new Date(iso)) === fmt(new Date());
}

export function fbPermissionFor(method: string, path: string[] = []): string[] {
  // News composer tags stories with teams; news editors may not hold football permissions.
  if (path[0] === "news-teams") {
    if (method === "GET") return ["news:read", "news:write", "football:read", "football:write"];
    return ["news:write", "football:write"];
  }
  if (method === "GET") return ["football:read", "football:write"];
  return ["football:write"];
}
