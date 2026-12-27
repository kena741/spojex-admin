"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ClipboardPaste, Plus, Trash2 } from "lucide-react";
import AdminPageHeader from "@/components/admin-header";
import {
  AdminEmpty,
  AdminErrorAlert,
  AdminLoadingRow,
  AdminModal,
  AdminModalFooter,
  AdminReloadButton,
  AdminTableShell,
} from "@/components/admin-layout";
import { GoalsModal } from "@/components/football/goals-modal";
import { LeagueModal } from "@/components/football/league-modal";
import {
  FbTabs,
  FormBadges,
  TeamLogo,
  buttonClass,
  fbDelete,
  fbGet,
  fbPatch,
  fbPost,
  fieldClass,
  labelClass,
  primaryButtonClass,
} from "@/components/football/shared";
import { SyncTab } from "@/components/football/sync-tab";
import { TeamModal } from "@/components/football/team-modal";
import { StatusBadge } from "@/components/status-badge";
import { adminCacheKey } from "@/lib/admin-session-cache";
import { closeBets, closingResult, etb } from "@/lib/betting";
import {
  fromLocalInput,
  goalLabel,
  isTodayInAddis,
  kickoffLabel,
  matchIsNear,
  matchMinute,
  matchStatusLabel,
  matchStatuses,
  matchTone,
  toLocalInput,
  type FbLeague,
  type FbMatch,
  type FbMatchStatus,
  type FbStanding,
  type FbTeam,
} from "@/lib/football";
import { useAdminPermissions } from "@/lib/use-admin-permissions";
import { useAdminQuery } from "@/lib/use-admin-query";
import { cn } from "@/lib/utils";

type Tab = "fixtures" | "teams" | "table" | "auto";
type FixtureFilter = "all" | "today" | "upcoming" | "results";

type LeagueData = { league: FbLeague; teams: FbTeam[]; matches: FbMatch[]; table: FbStanding[] };

export default function FootballLeaguePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = useAdminPermissions();
  const canWrite = can("football:write");
  const [tab, setTab] = useState<Tab>("fixtures");
  const { data, loading, refreshing, error, refresh } = useAdminQuery<LeagueData>({
    key: adminCacheKey(["football", "league", id]),
    fetcher: async () => {
      const [table, teams, matches] = await Promise.all([
        fbGet<{ league: FbLeague; table: FbStanding[] }>(`/leagues/${id}/table`),
        fbGet<{ teams: FbTeam[] }>(`/teams?league_id=${id}`),
        fbGet<{ matches: FbMatch[] }>(`/leagues/${id}/matches`),
      ]);
      return { league: table.league, table: table.table, teams: teams.teams, matches: matches.matches };
    },
  });
  // Matches start by themselves at kickoff; show that without a reload.
  useEffect(() => {
    if (!data?.matches.some((m) => matchIsNear(m))) return;
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 30000);
    return () => clearInterval(timer);
  }, [data, refresh]);
  const [editingLeague, setEditingLeague] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  const deleteLeague = async () => {
    if (!data) return;
    if (!window.confirm(`Delete ${data.league.name}? This cannot be undone.`)) return;
    setPageError(null);
    try {
      await fbDelete(`/leagues/${id}`);
      router.push("/admin/football");
    } catch (e) {
      setPageError(e instanceof Error ? e.message : "Could not delete the league");
    }
  };

  const league = data?.league;
  const tabs: { id: Tab; label: string }[] = [
    { id: "fixtures", label: `Fixtures & scores${data ? ` (${data.matches.length})` : ""}` },
    { id: "teams", label: `Teams${data ? ` (${data.teams.length})` : ""}` },
    { id: "table", label: "Table" },
    { id: "auto", label: "Automatic updates" },
  ];

  return (
    <div>
      <AdminPageHeader
        title={league ? `${league.name}${league.season ? ` ${league.season}` : ""}` : "League"}
        backHref="/admin/football"
        actions={
          <>
            <AdminReloadButton onClick={refresh} refreshing={refreshing} />
            {canWrite && league ? (
              <>
                <button type="button" className={`${buttonClass} h-10`} onClick={() => setEditingLeague(true)}>
                  Edit league
                </button>
                {data?.matches.length === 0 ? (
                  <button type="button" className={`${buttonClass} h-10`} onClick={deleteLeague} aria-label="Delete league">
                    <Trash2 className="h-4 w-4" />
                  </button>
                ) : null}
              </>
            ) : null}
          </>
        }
      />
      <FbTabs />
      {error ? <AdminErrorAlert message={error} /> : null}
      {pageError ? <AdminErrorAlert message={pageError} /> : null}
      {loading && !data ? (
        <AdminTableShell>
          <AdminLoadingRow label="Loading league…" />
        </AdminTableShell>
      ) : null}
      {data ? (
        <>
          <div className="mb-4 flex gap-1 border-b border-border">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "-mb-px border-b-2 px-3 py-2 text-sm font-medium",
                  tab === t.id ? "border-primary text-text-primary" : "border-transparent text-text-secondary hover:text-text-primary",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          {tab === "fixtures" ? (
            <FixturesTab leagueId={id} data={data} canWrite={canWrite} onChanged={refresh} onGoToTeams={() => setTab("teams")} />
          ) : null}
          {tab === "teams" ? <TeamsTab leagueId={id} data={data} canWrite={canWrite} onChanged={refresh} /> : null}
          {tab === "table" ? <TableTab table={data.table} /> : null}
          {tab === "auto" ? <SyncTab leagueId={id} teams={data.teams} canWrite={canWrite} /> : null}
        </>
      ) : null}
      <LeagueModal
        league={editingLeague && league ? league : null}
        onClose={() => setEditingLeague(false)}
        onSaved={() => {
          setEditingLeague(false);
          refresh();
        }}
      />
    </div>
  );
}

/** Asks before a save that also pays or refunds bets. False: the admin changed their mind. */
function confirmClosing(m: FbMatch, status: FbMatchStatus, home: number | null, away: number | null) {
  const what = `${m.active_bets} ${m.active_bets === 1 ? "challenge" : "challenges"} (${etb(m.active_stakes)})`;
  return window.confirm(
    status === "finished"
      ? `Full time: ${m.home_name} ${home}–${away} ${m.away_name}.\n\nThis also closes ${what} and pays the winners now. It cannot be undone.`
      : `Cancel ${m.home_name} v ${m.away_name}?\n\nThis also refunds ${what} now. It cannot be undone.`,
  );
}

/** Saves a match and, when it ended with bets on it, pays or refunds them. False: not confirmed, nothing saved. */
async function saveMatch(m: FbMatch, body: Record<string, unknown>, canSettle: boolean) {
  const status = body.status as FbMatchStatus;
  const [home, away] = [body.home_score as number | null, body.away_score as number | null];
  const closing = m.active_bets > 0 && canSettle ? closingResult(status) : null;
  if (closing && !confirmClosing(m, status, home, away)) return false;
  await fbPatch(`/matches/${m.id}`, body);
  if (closing) await closeBets(m.id, closing, home, away);
  return true;
}

// ── Fixtures & scores ────────────────────────────────────────────────────────

function FixturesTab({
  leagueId,
  data,
  canWrite,
  onChanged,
  onGoToTeams,
}: {
  leagueId: string;
  data: LeagueData;
  canWrite: boolean;
  onChanged: () => void;
  onGoToTeams: () => void;
}) {
  const [filter, setFilter] = useState<FixtureFilter>("all");
  const [round, setRound] = useState("all");
  const [editing, setEditing] = useState<FbMatch | "new" | null>(null);
  const [goalsFor, setGoalsFor] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);

  const rounds = useMemo(
    () => Array.from(new Set(data.matches.map((m) => m.round).filter(Boolean))),
    [data.matches],
  );
  // Fixed at mount: "Upcoming" is relative to when the page opened.
  const [now] = useState(() => Date.now());
  const visible = data.matches.filter((m) => {
    if (round !== "all" && m.round !== round) return false;
    if (filter === "today") return isTodayInAddis(m.kickoff_at) || m.status === "live";
    if (filter === "upcoming") return m.status === "scheduled" && (!m.kickoff_at || new Date(m.kickoff_at).getTime() >= now);
    if (filter === "results") return m.status === "finished";
    return true;
  });
  const ordered = filter === "results" ? [...visible].reverse() : visible;

  if (data.teams.length < 2) {
    return (
      <AdminTableShell>
        <AdminEmpty title="Add teams first" description="A league needs at least two teams before you can add fixtures." />
        <div className="flex justify-center pb-6">
          <button type="button" className={primaryButtonClass} onClick={onGoToTeams}>
            Go to Teams
          </button>
        </div>
      </AdminTableShell>
    );
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {(["all", "today", "upcoming", "results"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={cn(buttonClass, filter === f && "border-primary bg-primary/10 text-text-primary")}
          >
            {f === "all" ? "All" : f === "today" ? "Today" : f === "upcoming" ? "Upcoming" : "Results"}
          </button>
        ))}
        {rounds.length ? (
          <select className={`${fieldClass} h-9 w-auto`} value={round} onChange={(e) => setRound(e.target.value)}>
            <option value="all">All rounds</option>
            {rounds.map((r) => (
              <option key={r} value={r}>
                Round {r}
              </option>
            ))}
          </select>
        ) : null}
        <div className="ml-auto flex gap-2">
          {canWrite ? (
            <>
              <button type="button" className={buttonClass} onClick={() => setBulkOpen(true)}>
                <ClipboardPaste className="h-4 w-4" /> Paste fixtures
              </button>
              <button type="button" className={primaryButtonClass} onClick={() => setEditing("new")}>
                <Plus className="h-4 w-4" /> Add fixture
              </button>
            </>
          ) : null}
        </div>
      </div>
      {rowError ? <AdminErrorAlert message={rowError} /> : null}
      <AdminTableShell>
        {ordered.length === 0 ? (
          <AdminEmpty
            title={data.matches.length ? "No matches here" : "No fixtures yet"}
            description={data.matches.length ? "Try another filter." : "Add fixtures one at a time, or paste a whole round."}
          />
        ) : (
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase text-text-secondary">
              <tr>
                <th className="px-4 py-3">Kickoff</th>
                <th className="px-4 py-3">Round</th>
                <th className="px-4 py-3 text-right">Home</th>
                <th className="px-4 py-3 text-center">Score</th>
                <th className="px-4 py-3">Away</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {ordered.map((m) => (
                <ScoreRow
                  key={`${m.id}-${m.status}-${m.home_score}-${m.away_score}`}
                  match={m}
                  canWrite={canWrite}
                  onEdit={() => setEditing(m)}
                  onGoals={() => setGoalsFor(m.id)}
                  onError={setRowError}
                  onSaved={onChanged}
                />
              ))}
            </tbody>
          </table>
        )}
      </AdminTableShell>
      {data.matches.filter((m) => m.id === goalsFor).map((m) => (
        <GoalsModal key={m.id} match={m} onClose={() => setGoalsFor(null)} onChanged={onChanged} />
      ))}
      <MatchModal
        leagueId={leagueId}
        teams={data.teams}
        match={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          onChanged();
        }}
      />
      <BulkModal
        leagueId={leagueId}
        teams={data.teams}
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        onSaved={() => {
          setBulkOpen(false);
          onChanged();
        }}
      />
    </div>
  );
}

function ScoreRow({
  match: m,
  canWrite,
  onEdit,
  onGoals,
  onError,
  onSaved,
}: {
  match: FbMatch;
  canWrite: boolean;
  onEdit: () => void;
  onGoals: () => void;
  onError: (message: string | null) => void;
  onSaved: () => void;
}) {
  const [home, setHome] = useState(m.home_score == null ? "" : String(m.home_score));
  const [away, setAway] = useState(m.away_score == null ? "" : String(m.away_score));
  const [busy, setBusy] = useState(false);
  const canSettle = useAdminPermissions().can("betting:write");
  const editable = canWrite && m.status !== "cancelled" && m.status !== "postponed";
  const bothScores = home !== "" && away !== "";
  const changed = home !== (m.home_score == null ? "" : String(m.home_score)) || away !== (m.away_score == null ? "" : String(m.away_score));

  const save = async (status: FbMatchStatus) => {
    setBusy(true);
    onError(null);
    try {
      const saved = await saveMatch(
        m,
        {
          status,
          home_score: home === "" ? null : Number.parseInt(home, 10),
          away_score: away === "" ? null : Number.parseInt(away, 10),
        },
        canSettle,
      );
      if (saved) onSaved();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Could not save the score");
      onSaved(); // the score may be saved although the bets are not paid
    } finally {
      setBusy(false);
    }
  };

  const resume = async () => {
    setBusy(true);
    onError(null);
    try {
      await fbPatch(`/matches/${m.id}/auto`, { on: true });
      onSaved();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Could not turn automatic updates on");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete ${m.home_name} v ${m.away_name}?`)) return;
    onError(null);
    try {
      await fbDelete(`/matches/${m.id}`);
      onSaved();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Could not delete the match");
    }
  };

  const scoreInput = (value: string, set: (v: string) => void, label: string) => (
    <input
      aria-label={label}
      inputMode="numeric"
      className="h-9 w-12 rounded-lg border border-border bg-background text-center text-sm font-semibold tabular-nums outline-none focus:border-primary disabled:opacity-60"
      value={value}
      disabled={!editable || busy}
      onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, 2))}
    />
  );

  return (
    <tr className={cn("border-b border-border last:border-0", m.status === "live" && "bg-red-50/50")}>
      <td className="whitespace-nowrap px-4 py-3">
        <p>{kickoffLabel(m.kickoff_at)}</p>
        {m.venue ? <p className="text-xs text-text-secondary">{m.venue}</p> : null}
      </td>
      <td className="px-4 py-3 text-text-secondary">{m.round || "—"}</td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-end gap-2 text-right font-medium">
          {m.home_name}
          <TeamLogo url={m.home_logo_url} name={m.home_name} size={24} />
        </div>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-center gap-1.5">
          {scoreInput(home, setHome, `${m.home_name} score`)}
          <span className="text-text-secondary">–</span>
          {scoreInput(away, setAway, `${m.away_name} score`)}
        </div>
        {m.goals.length ? (
          <p className="mx-auto mt-1 max-w-56 text-center text-xs text-text-secondary">
            {(["home", "away"] as const).map((s) => m.goals.filter((g) => g.side === s).map(goalLabel).join(", ") || "–").join(" | ")}
          </p>
        ) : null}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2 font-medium">
          <TeamLogo url={m.away_logo_url} name={m.away_name} size={24} />
          {m.away_name}
        </div>
      </td>
      <td className="px-4 py-3">
        <StatusBadge tone={matchTone(m.status)}>
          {matchStatusLabel(m.status)}
          {m.status === "live" ? ` ${matchMinute(m.kickoff_at)}` : ""}
        </StatusBadge>
        {m.auto != null ? (
          <p className="mt-1 text-xs text-text-secondary">
            {m.auto ? "Automatic" : "Changed by hand"}
            {!m.auto && canWrite ? (
              <button type="button" className="ml-1.5 underline" disabled={busy} onClick={resume}>
                Make automatic
              </button>
            ) : null}
          </p>
        ) : null}
        {m.active_bets > 0 ? (
          <p className={cn("mt-1 text-xs", closingResult(m.status) ? "font-medium text-red-600" : "text-text-secondary")}>
            {closingResult(m.status) ? (
              <Link href="/admin/betting" className="underline">
                {m.active_bets} {m.active_bets === 1 ? "bet" : "bets"} not paid yet
              </Link>
            ) : (
              `${m.active_bets} ${m.active_bets === 1 ? "challenge" : "challenges"} · ${etb(m.active_stakes)}`
            )}
          </p>
        ) : null}
      </td>
      <td className="px-4 py-3">
        {canWrite ? (
          <div className="flex justify-end gap-2">
            {editable && (m.status !== "finished" || changed) ? (
              <>
                {m.status !== "finished" ? (
                  <button type="button" className={buttonClass} disabled={busy} onClick={() => save("live")}>
                    {m.status === "live" ? "Update live" : "Live"}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={primaryButtonClass}
                  disabled={busy || !bothScores}
                  title={bothScores ? undefined : "Enter both scores"}
                  onClick={() => save("finished")}
                >
                  {m.status === "finished" ? "Save result" : "Full time"}
                </button>
              </>
            ) : null}
            {m.status === "live" || m.status === "finished" ? (
              <button type="button" className={buttonClass} onClick={onGoals}>
                Goals
              </button>
            ) : null}
            <button type="button" className={buttonClass} onClick={onEdit}>
              Edit
            </button>
            <button type="button" className={buttonClass} onClick={remove} aria-label="Delete match">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ) : null}
      </td>
    </tr>
  );
}

function MatchModal({
  leagueId,
  teams,
  match,
  onClose,
  onSaved,
}: {
  leagueId: string;
  teams: FbTeam[];
  match: FbMatch | "new" | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    home_team_id: "",
    away_team_id: "",
    kickoff: "",
    venue: "",
    round: "",
    status: "scheduled" as FbMatchStatus,
    home_score: "",
    away_score: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSettle = useAdminPermissions().can("betting:write");

  useEffect(() => {
    if (!match) return;
    setError(null);
    const m = match === "new" ? null : match;
    setForm({
      home_team_id: m?.home_team_id ?? "",
      away_team_id: m?.away_team_id ?? "",
      kickoff: toLocalInput(m?.kickoff_at ?? null),
      venue: m?.venue ?? "",
      round: m?.round ?? "",
      status: m?.status ?? "scheduled",
      home_score: m?.home_score == null ? "" : String(m.home_score),
      away_score: m?.away_score == null ? "" : String(m.away_score),
    });
  }, [match]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const valid =
    form.home_team_id &&
    form.away_team_id &&
    form.home_team_id !== form.away_team_id &&
    (form.status !== "finished" || (form.home_score !== "" && form.away_score !== ""));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const body = {
        home_team_id: form.home_team_id,
        away_team_id: form.away_team_id,
        kickoff_at: fromLocalInput(form.kickoff),
        venue: form.venue.trim(),
        round: form.round.trim(),
        status: form.status,
        home_score: form.home_score === "" ? null : Number.parseInt(form.home_score, 10),
        away_score: form.away_score === "" ? null : Number.parseInt(form.away_score, 10),
      };
      if (match === "new") await fbPost(`/leagues/${leagueId}/matches`, body);
      else if (match && !(await saveMatch(match, body, canSettle))) return;
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the match");
    } finally {
      setSaving(false);
    }
  };

  const teamSelect = (k: "home_team_id" | "away_team_id") => (
    <select className={fieldClass} value={form[k]} onChange={set(k)}>
      <option value="">Choose team…</option>
      {teams.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </select>
  );

  return (
    <AdminModal
      open={!!match}
      title={match === "new" ? "Add fixture" : "Edit match"}
      onClose={onClose}
      footer={<AdminModalFooter onCancel={onClose} onSave={save} saving={saving} disabled={!valid} />}
    >
      <div className="space-y-3">
        {error ? <AdminErrorAlert message={error} /> : null}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Home team</label>
            {teamSelect("home_team_id")}
          </div>
          <div>
            <label className={labelClass}>Away team</label>
            {teamSelect("away_team_id")}
          </div>
        </div>
        {form.home_team_id && form.home_team_id === form.away_team_id ? (
          <p className="text-xs text-red-600">A team cannot play itself.</p>
        ) : null}
        <div>
          <label className={labelClass}>Kickoff (Addis Ababa time)</label>
          <input className={fieldClass} type="datetime-local" value={form.kickoff} onChange={set("kickoff")} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Venue</label>
            <input className={fieldClass} value={form.venue} maxLength={120} onChange={set("venue")} />
          </div>
          <div>
            <label className={labelClass}>Round</label>
            <input className={fieldClass} value={form.round} maxLength={40} placeholder="1" onChange={set("round")} />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className={labelClass}>Status</label>
            <select className={fieldClass} value={form.status} onChange={set("status")}>
              {matchStatuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Home score</label>
            <input className={fieldClass} inputMode="numeric" value={form.home_score} onChange={set("home_score")} />
          </div>
          <div>
            <label className={labelClass}>Away score</label>
            <input className={fieldClass} inputMode="numeric" value={form.away_score} onChange={set("away_score")} />
          </div>
        </div>
        {form.status === "finished" && (form.home_score === "" || form.away_score === "") ? (
          <p className="text-xs text-text-secondary">Enter both scores to mark the match as full time.</p>
        ) : null}
      </div>
    </AdminModal>
  );
}

function BulkModal({
  leagueId,
  teams,
  open,
  onClose,
  onSaved,
}: {
  leagueId: string;
  teams: FbTeam[];
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [lines, setLines] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lineErrors, setLineErrors] = useState<{ line: number; error: string }[]>([]);

  useEffect(() => {
    if (open) {
      setError(null);
      setLineErrors([]);
    }
  }, [open]);

  const save = async () => {
    setSaving(true);
    setError(null);
    setLineErrors([]);
    try {
      const out = await fbPost<{ created: number; errors: { line: number; error: string }[] }>(
        `/leagues/${leagueId}/matches/bulk`,
        { lines },
      );
      if (out.errors.length) {
        setLineErrors(out.errors);
        return;
      }
      setLines("");
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add the fixtures");
    } finally {
      setSaving(false);
    }
  };

  const example = teams.length >= 2 ? `${teams[0].name}, ${teams[1].name}, 2027-01-10, 16:00, Addis Ababa Stadium, 1` : "";

  return (
    <AdminModal
      open={open}
      title="Paste fixtures"
      onClose={onClose}
      className="max-w-2xl"
      footer={<AdminModalFooter onCancel={onClose} onSave={save} saving={saving} disabled={lines.trim().length < 3} saveLabel="Add fixtures" />}
    >
      <div className="space-y-3">
        {error ? <AdminErrorAlert message={error} /> : null}
        <p className="text-sm text-text-secondary">
          One match per line: <span className="font-mono text-xs">home, away, date, time, venue, round</span>. Only home and away
          are required. Dates are <span className="font-mono text-xs">YYYY-MM-DD</span>, times are Addis Ababa time (default
          15:00). You can paste straight from a spreadsheet. Team names must match this league&apos;s teams (full or short name).
          If any line has a problem, nothing is added.
        </p>
        <textarea
          className="min-h-[220px] w-full rounded-lg border border-border bg-background p-3 font-mono text-xs outline-none focus:border-primary"
          value={lines}
          placeholder={example}
          onChange={(e) => setLines(e.target.value)}
        />
        {lineErrors.length ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <p className="mb-1 font-medium">Nothing was added. Fix these lines and try again:</p>
            <ul className="list-disc pl-5">
              {lineErrors.map((e) => (
                <li key={`${e.line}-${e.error}`}>
                  {e.line ? `Line ${e.line}: ` : ""}
                  {e.error}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </AdminModal>
  );
}

// ── Teams ────────────────────────────────────────────────────────────────────

function TeamsTab({
  leagueId,
  data,
  canWrite,
  onChanged,
}: {
  leagueId: string;
  data: LeagueData;
  canWrite: boolean;
  onChanged: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<FbTeam | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  const remove = async (t: FbTeam) => {
    if (!window.confirm(`Remove ${t.name} from this league?`)) return;
    setRowError(null);
    try {
      await fbDelete(`/leagues/${leagueId}/teams/${t.id}`);
      onChanged();
    } catch (e) {
      setRowError(e instanceof Error ? e.message : "Could not remove the team");
    }
  };

  return (
    <div>
      {canWrite ? (
        <div className="mb-3 flex justify-end">
          <button type="button" className={primaryButtonClass} onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" /> Add teams
          </button>
        </div>
      ) : null}
      {rowError ? <AdminErrorAlert message={rowError} /> : null}
      <AdminTableShell>
        {data.teams.length === 0 ? (
          <AdminEmpty title="No teams in this league" description="Add the clubs that play this season." />
        ) : (
          <table className="w-full min-w-[520px] text-sm">
            <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase text-text-secondary">
              <tr>
                <th className="px-4 py-3">Team</th>
                <th className="px-4 py-3">City</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {data.teams.map((t) => (
                <tr key={t.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <TeamLogo url={t.logo_url} name={t.name} />
                      <span className="font-medium text-text-primary">{t.name}</span>
                      {t.short_name ? <span className="text-xs text-text-secondary">{t.short_name}</span> : null}
                    </div>
                  </td>
                  <td className="px-4 py-3">{t.city || "—"}</td>
                  <td className="px-4 py-3 text-right">
                    {canWrite ? (
                      <div className="flex justify-end gap-2">
                        <button type="button" className={buttonClass} onClick={() => setEditing(t)}>
                          Edit
                        </button>
                        <button type="button" className={buttonClass} onClick={() => remove(t)}>
                          Remove
                        </button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </AdminTableShell>
      <TeamModal
        team={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          onChanged();
        }}
      />
      <AddTeamsModal
        open={adding}
        leagueId={leagueId}
        existing={data.teams}
        onClose={() => setAdding(false)}
        onSaved={() => {
          setAdding(false);
          onChanged();
        }}
      />
    </div>
  );
}

function AddTeamsModal({
  open,
  leagueId,
  existing,
  onClose,
  onSaved,
}: {
  open: boolean;
  leagueId: string;
  existing: FbTeam[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [all, setAll] = useState<FbTeam[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPicked(new Set());
    setError(null);
    fbGet<{ teams: FbTeam[] }>("/teams")
      .then((d) => setAll(d.teams))
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load teams"));
  }, [open]);

  const inLeague = new Set(existing.map((t) => t.id));
  const available = (all ?? []).filter((t) => !inLeague.has(t.id) && t.is_active);

  const toggle = (id: string) =>
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await fbPost(`/leagues/${leagueId}/teams`, { team_ids: [...picked] });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add the teams");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <AdminModal
        open={open}
        title="Add teams to league"
        onClose={onClose}
        footer={
          <AdminModalFooter
            onCancel={onClose}
            onSave={save}
            saving={saving}
            disabled={picked.size === 0}
            saveLabel={picked.size ? `Add ${picked.size} team${picked.size === 1 ? "" : "s"}` : "Add teams"}
          />
        }
      >
        <div className="space-y-3">
          {error ? <AdminErrorAlert message={error} /> : null}
          <button type="button" className={buttonClass} onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> Create a new team
          </button>
          {all === null ? <AdminLoadingRow label="Loading teams…" /> : null}
          {all !== null && available.length === 0 ? (
            <p className="text-sm text-text-secondary">Every team is already in this league. Create a new one above.</p>
          ) : null}
          <ul className="max-h-[50vh] divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {available.map((t) => (
              <li key={t.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/50">
                  <input type="checkbox" checked={picked.has(t.id)} onChange={() => toggle(t.id)} />
                  <TeamLogo url={t.logo_url} name={t.name} size={24} />
                  <span className="text-sm font-medium">{t.name}</span>
                  {t.city ? <span className="text-xs text-text-secondary">{t.city}</span> : null}
                </label>
              </li>
            ))}
          </ul>
        </div>
      </AdminModal>
      <TeamModal
        team={creating ? "new" : null}
        onClose={() => setCreating(false)}
        onSaved={(team) => {
          setCreating(false);
          setAll((a) => [...(a ?? []), team]);
          setPicked((p) => new Set(p).add(team.id));
        }}
      />
    </>
  );
}

// ── Table ────────────────────────────────────────────────────────────────────

function TableTab({ table }: { table: FbStanding[] }) {
  return (
    <div>
      <p className="mb-3 text-sm text-text-secondary">
        Worked out from finished matches: points, then goal difference, then goals scored. Form shows the last five results
        (latest on the right).
      </p>
      <AdminTableShell>
        {table.length === 0 ? (
          <AdminEmpty title="No teams yet" description="Add teams to see the table." />
        ) : (
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-text-secondary">
              <tr>
                <th className="px-3 py-3 text-left">#</th>
                <th className="px-3 py-3 text-left">Team</th>
                <th className="px-3 py-3 text-right">P</th>
                <th className="px-3 py-3 text-right">W</th>
                <th className="px-3 py-3 text-right">D</th>
                <th className="px-3 py-3 text-right">L</th>
                <th className="px-3 py-3 text-right">GF</th>
                <th className="px-3 py-3 text-right">GA</th>
                <th className="px-3 py-3 text-right">GD</th>
                <th className="px-3 py-3 text-right">Pts</th>
                <th className="px-3 py-3 text-left">Form</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {table.map((r) => (
                <tr key={r.team_id} className="border-b border-border last:border-0">
                  <td className="px-3 py-2.5 text-text-secondary">{r.position}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2 font-medium">
                      <TeamLogo url={r.logo_url} name={r.name} size={22} />
                      {r.name}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right">{r.played}</td>
                  <td className="px-3 py-2.5 text-right">{r.won}</td>
                  <td className="px-3 py-2.5 text-right">{r.drawn}</td>
                  <td className="px-3 py-2.5 text-right">{r.lost}</td>
                  <td className="px-3 py-2.5 text-right">{r.goals_for}</td>
                  <td className="px-3 py-2.5 text-right">{r.goals_against}</td>
                  <td className="px-3 py-2.5 text-right">{r.goal_difference > 0 ? `+${r.goal_difference}` : r.goal_difference}</td>
                  <td className="px-3 py-2.5 text-right font-semibold">{r.points}</td>
                  <td className="px-3 py-2.5">
                    <FormBadges form={r.form} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </AdminTableShell>
    </div>
  );
}
