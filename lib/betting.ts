/** Betting admin: match challenges on play money or the real wallet. All rules and payouts live in the backend. */

import { adminFetch, patchAdmin, postAdmin } from "@/lib/hooks";

const API = "/api/admin/betting";

export type BetOutcome = "home" | "draw" | "away";
export type BetResultStatus = "COMPLETED" | "CANCELLED" | "POSTPONED" | "NO_CONTEST";
export type BetStatus = "OPEN" | "SEALED" | "IN_PROGRESS" | "SETTLED" | "REFUNDED" | "EXPIRED" | "CANCELLED";

export type BetMatch = {
  id: string;
  home_name: string;
  away_name: string;
  league_name: string;
  kickoff_at: string | null;
  status: string;
  home_score: number | null;
  away_score: number | null;
  started: boolean;
  challenges: number;
  sealed: number;
  in_progress: number;
  pool: number;
  result_id: string | null;
  result_status: BetResultStatus | null;
  result_home_score: number | null;
  result_away_score: number | null;
  winning_outcome: BetOutcome | null;
  result_note: string | null;
  submitted_at: string | null;
  confirmed_at: string | null;
};

export type BetOverview = {
  totals: {
    challenges: number;
    open: number;
    sealed: number;
    in_progress: number;
    settled: number;
    returned: number;
    payouts: number;
    refunds: number;
    commission: number;
    held: number;
    /** Which money these totals count. Play money is never mixed with real money. */
    funds: "play" | "real";
  };
  books: { balanced: boolean; wallet_total: number; ledger_total: number; granted: number; open_stakes: number };
  matches: BetMatch[];
};

export type BetChallenge = {
  id: string;
  funds: "play" | "real";
  kind: string;
  status: BetStatus;
  stake: number;
  pool: number;
  payout: number;
  refunded: number;
  commission: number;
  commission_percent: number;
  home_name: string;
  away_name: string;
  kickoff_at: string | null;
  created_at: string;
  sealed_at: string | null;
  max_participants: number;
  creator_id: string;
  winning_outcome: BetOutcome | null;
  participants: {
    user_id: string;
    name: string;
    outcome: BetOutcome;
    stake: number;
    result: "won" | "lost" | "refunded" | null;
    credited: number;
  }[];
};

export type BetResult = {
  id: string;
  home_name: string;
  away_name: string;
  status: BetResultStatus;
  winning_outcome: BetOutcome | null;
  home_score: number | null;
  away_score: number | null;
  note: string;
  confirmed_by: string;
  confirmed_by_email: string;
  confirmed_at: string;
  settled: number;
  returned: number;
  payouts: number;
  refunds: number;
  commission: number;
};

export type BetLedgerEntry = {
  id: number;
  idempotency_key: string;
  funds: "play" | "real";
  user_id: string | null;
  user_name: string | null;
  challenge_id: string | null;
  kind: string;
  amount: number;
  available_delta: number;
  reserved_delta: number;
  withdrawable_delta: number;
  available_after: number | null;
  reserved_after: number | null;
  withdrawable_after: number | null;
  created_at: string;
};

export type BetSettings = {
  enabled: boolean;
  commission_percent: number;
  min_stake: number;
  max_stake: number;
  starting_balance: number;
  real_money: boolean;
};

export async function betGet<T>(path: string): Promise<T> {
  const res = await adminFetch(`${API}${path}`);
  const payload = (await res.json().catch(() => ({}))) as { data?: T; error?: string };
  if (!res.ok) throw new Error(payload.error || "Could not load betting data");
  return payload.data as T;
}

export const betPost = (path: string, body: Record<string, unknown>) => postAdmin(`${API}${path}`, body);
export const betPatch = (path: string, body: Record<string, unknown>) => patchAdmin(`${API}${path}`, body);

/** What a football status means for the bets on the match; null when they stay as they are. */
export const closingResult = (status: string): BetResultStatus | null =>
  status === "finished" ? "COMPLETED" : status === "cancelled" ? "CANCELLED" : null;

/** Makes the result official: pays the winners, or refunds everyone when cancelled. Safe to repeat. */
export async function closeBets(matchId: string, status: BetResultStatus, home: number | null, away: number | null) {
  const completed = status === "COMPLETED";
  const result = (await betPost(`/matches/${matchId}/result`, {
    status,
    home_score: completed ? home : null,
    away_score: completed ? away : null,
  })) as { id: string };
  const out = (await betPost(`/matches/${matchId}/confirm`, { result_id: result.id })) as { challenges_left: number };
  if (out.challenges_left) {
    throw new Error(`${out.challenges_left} challenges could not be paid yet. Open Betting to check them.`);
  }
}

export const betStatuses: { id: BetStatus; label: string; tone: "success" | "warning" | "info" | "neutral" }[] = [
  { id: "OPEN", label: "Open", tone: "info" },
  { id: "SEALED", label: "Sealed", tone: "warning" },
  { id: "IN_PROGRESS", label: "In progress", tone: "warning" },
  { id: "SETTLED", label: "Settled", tone: "success" },
  { id: "REFUNDED", label: "Refunded", tone: "neutral" },
  { id: "EXPIRED", label: "Expired", tone: "neutral" },
  { id: "CANCELLED", label: "Cancelled", tone: "neutral" },
];

export const resultStatuses: { id: BetResultStatus; label: string; effect: string }[] = [
  { id: "COMPLETED", label: "Completed", effect: "Pays the winners. If nobody was right, everyone is refunded." },
  { id: "CANCELLED", label: "Cancelled", effect: "Refunds every stake." },
  { id: "NO_CONTEST", label: "No contest", effect: "Refunds every stake." },
  { id: "POSTPONED", label: "Postponed", effect: "Keeps stakes reserved until the match is played or cancelled." },
];

export const ledgerKinds: Record<string, string> = {
  grant: "Starting balance",
  reserve: "Stake reserved",
  release: "Stake returned",
  stake_lost: "Stake lost",
  payout: "Payout",
  refund: "Refund",
  commission: "Commission",
};

export const etb = (n: number | null | undefined) =>
  `${(n ?? 0).toLocaleString("en-US", { maximumFractionDigits: 2 })} ETB`;

export function outcomeLabel(o: BetOutcome | null, m: { home_name: string; away_name: string }) {
  if (!o) return "—";
  return o === "draw" ? "Draw" : o === "home" ? m.home_name : m.away_name;
}

export const outcomeOf = (home: number, away: number): BetOutcome =>
  home > away ? "home" : away > home ? "away" : "draw";

/** Quotes every cell, and stops a name such as `=cmd()` running as a spreadsheet formula. */
export function toCsv(rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? "" : typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
    return `"${s.replaceAll('"', '""')}"`;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

/** The whole ledger, newest first, page by page. */
export async function fullLedger(kind: string): Promise<BetLedgerEntry[]> {
  const all: BetLedgerEntry[] = [];
  let before: number | null = null;
  do {
    const page: { entries: BetLedgerEntry[]; next_before: number | null } = await betGet(
      `/ledger?limit=1000${kind ? `&kind=${kind}` : ""}${before ? `&before=${before}` : ""}`,
    );
    all.push(...page.entries);
    before = page.next_before;
  } while (before);
  return all;
}
