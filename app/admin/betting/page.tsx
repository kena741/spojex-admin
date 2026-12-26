"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import AdminPageHeader from "@/components/admin-header";
import {
  AdminEmpty,
  AdminErrorAlert,
  AdminLoadingRow,
  AdminModal,
  AdminModalFooter,
  AdminReloadButton,
  AdminSelect,
  AdminStatCard,
  AdminTableShell,
} from "@/components/admin-layout";
import { buttonClass, fieldClass, labelClass, primaryButtonClass } from "@/components/football/shared";
import { StatusBadge } from "@/components/status-badge";
import { adminCacheKey } from "@/lib/admin-session-cache";
import {
  betGet,
  betPatch,
  betPost,
  betStatuses,
  etb,
  fullLedger,
  ledgerKinds,
  outcomeLabel,
  outcomeOf,
  resultStatuses,
  toCsv,
  type BetChallenge,
  type BetLedgerEntry,
  type BetMatch,
  type BetOverview,
  type BetResult,
  type BetResultStatus,
  type BetSettings,
} from "@/lib/betting";
import { kickoffLabel, matchStatusLabel, matchTone } from "@/lib/football";
import { useAdminPermissions } from "@/lib/use-admin-permissions";
import { useAdminQuery } from "@/lib/use-admin-query";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "matches", label: "Matches & results" },
  { id: "challenges", label: "Challenges" },
  { id: "settlements", label: "Settlements" },
  { id: "ledger", label: "Audit ledger" },
  { id: "settings", label: "Settings" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const th = "px-4 py-3";
const headClass = "border-b border-border bg-muted/40 text-left text-xs uppercase text-text-secondary";
const rowClass = "border-b border-border align-top last:border-0";
const PAGE = 50;

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export default function BettingPage() {
  const { can } = useAdminPermissions();
  const canWrite = can("betting:write");
  const [tab, setTab] = useState<Tab>("matches");
  // Remounts the tabs, so they load again after a payout or a reload.
  const [version, setVersion] = useState(0);
  const { data, loading, refreshing, error, refresh } = useAdminQuery<BetOverview>({
    key: adminCacheKey(["betting", "overview"]),
    fetcher: () => betGet<BetOverview>("/overview"),
    staleTime: 0,
  });
  const reload = () => {
    void refresh();
    setVersion((v) => v + 1);
  };
  const t = data?.totals;

  return (
    <div>
      <AdminPageHeader title="Betting" actions={<AdminReloadButton onClick={reload} refreshing={refreshing} />} />
      <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        {t?.funds === "real"
          ? "Real money. Stakes leave users' Spojex wallets, and confirming a result pays winners at once. The totals below leave out play money."
          : "Play money only. These balances are not real money and are separate from users' ETB wallets."}
      </p>
      {error ? <AdminErrorAlert message={error} /> : null}
      {data && !data.books.balanced ? (
        <AdminErrorAlert message="The balances and the ledger do not agree. Stop confirming results and check the audit ledger." />
      ) : null}
      {t ? (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <AdminStatCard title="Open" value={String(t.open)} />
          <AdminStatCard title="Sealed" value={String(t.sealed)} />
          <AdminStatCard title="In progress" value={String(t.in_progress)} />
          <AdminStatCard title="Stakes reserved" value={etb(t.held)} />
          <AdminStatCard title="Settled" value={String(t.settled)} />
          <AdminStatCard title="Paid out" value={etb(t.payouts)} />
          <AdminStatCard title="Refunded" value={etb(t.refunds)} />
          <AdminStatCard title="Commission" value={etb(t.commission)} />
        </div>
      ) : null}
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => setTab(x.id)}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium",
              tab === x.id
                ? "border-primary text-text-primary"
                : "border-transparent text-text-secondary hover:text-text-primary",
            )}
          >
            {x.label}
          </button>
        ))}
      </div>
      {tab === "matches" ? (
        loading && !data ? (
          <AdminLoadingRow label="Loading matches…" />
        ) : (
          <MatchesTab matches={data?.matches ?? []} canWrite={canWrite} onChanged={reload} />
        )
      ) : null}
      {tab === "challenges" ? <ChallengesTab key={version} /> : null}
      {tab === "settlements" ? <SettlementsTab key={version} /> : null}
      {tab === "ledger" ? <LedgerTab key={version} /> : null}
      {tab === "settings" ? <SettingsTab key={version} canWrite={canWrite} /> : null}
    </div>
  );
}

// ── Matches & results ────────────────────────────────────────────────────────

function resultText(m: BetMatch) {
  if (!m.result_status) return "—";
  const label = resultStatuses.find((s) => s.id === m.result_status)?.label ?? m.result_status;
  return m.result_status === "COMPLETED"
    ? `${m.result_home_score}–${m.result_away_score}, ${outcomeLabel(m.winning_outcome, m)}`
    : label;
}

function MatchesTab({ matches, canWrite, onChanged }: { matches: BetMatch[]; canWrite: boolean; onChanged: () => void }) {
  const [entering, setEntering] = useState<BetMatch | null>(null);
  const [confirming, setConfirming] = useState<BetMatch | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    if (!confirming) return;
    setSaving(true);
    setError(null);
    try {
      await betPost(`/matches/${confirming.id}/confirm`, { result_id: confirming.result_id });
      setConfirming(null);
    } catch (e) {
      setError(message(e, "Could not confirm the result"));
    } finally {
      setSaving(false);
      onChanged();
    }
  };

  return (
    <>
      <AdminTableShell>
        {matches.length === 0 ? (
          <AdminEmpty title="Nothing waiting" description="Matches with open, sealed or running challenges show here." />
        ) : (
          <table className="w-full min-w-[860px] text-sm">
            <thead className={headClass}>
              <tr>
                <th className={th}>Match</th>
                <th className={th}>Status</th>
                <th className={th}>Challenges</th>
                <th className={th}>Pool</th>
                <th className={th}>Result</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {matches.map((m) => {
                const pending = m.result_id && !m.confirmed_at;
                return (
                  <tr key={m.id} className={rowClass}>
                    <td className={th}>
                      <p className="font-medium">
                        {m.home_name} v {m.away_name}
                      </p>
                      <p className="text-xs text-text-secondary">
                        {m.league_name} · {kickoffLabel(m.kickoff_at)}
                      </p>
                    </td>
                    <td className={th}>
                      <StatusBadge tone={m.started && m.status === "scheduled" ? "danger" : matchTone(m.status)}>
                        {m.started && m.status === "scheduled" ? "Started" : matchStatusLabel(m.status)}
                      </StatusBadge>
                    </td>
                    <td className={th}>
                      {m.challenges}
                      <p className="text-xs text-text-secondary">
                        {m.sealed} sealed · {m.in_progress} running
                      </p>
                    </td>
                    <td className={`${th} tabular-nums`}>{etb(m.pool)}</td>
                    <td className={th}>
                      {resultText(m)}
                      {pending ? <p className="text-xs text-amber-700">Waiting for confirmation</p> : null}
                    </td>
                    <td className={th}>
                      {canWrite ? (
                        <div className="flex justify-end gap-2">
                          <button type="button" className={buttonClass} onClick={() => setEntering(m)}>
                            {pending ? "Change" : "Enter result"}
                          </button>
                          {pending ? (
                            <button
                              type="button"
                              className={primaryButtonClass}
                              onClick={() => {
                                setError(null);
                                setConfirming(m);
                              }}
                            >
                              Confirm
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </AdminTableShell>
      {entering ? (
        <ResultModal
          key={entering.id}
          match={entering}
          onClose={() => setEntering(null)}
          onSaved={() => {
            setEntering(null);
            onChanged();
          }}
        />
      ) : null}
      <AdminModal
        open={confirming != null}
        title="Confirm the official result"
        onClose={() => setConfirming(null)}
        error={error}
        footer={
          <AdminModalFooter
            onCancel={() => setConfirming(null)}
            onSave={confirm}
            saving={saving}
            saveLabel={confirming?.result_status === "POSTPONED" ? "Confirm" : "Confirm and settle"}
          />
        }
      >
        {confirming ? (
          <div className="space-y-2 text-sm">
            <p className="font-medium">
              {confirming.home_name} v {confirming.away_name}
            </p>
            <p>Result: {resultText(confirming)}</p>
            <p>
              {confirming.challenges} challenges, {etb(confirming.pool)} in stakes.
            </p>
            <p className="text-text-secondary">
              {resultStatuses.find((s) => s.id === confirming.result_status)?.effect}
              {confirming.result_status === "POSTPONED" ? "" : " This cannot be undone."}
            </p>
          </div>
        ) : null}
      </AdminModal>
    </>
  );
}

function ResultModal({ match, onClose, onSaved }: { match: BetMatch; onClose: () => void; onSaved: () => void }) {
  const [status, setStatus] = useState<BetResultStatus>(
    match.result_id && !match.confirmed_at && match.result_status
      ? match.result_status
      : match.started && match.status !== "cancelled"
        ? "COMPLETED"
        : "CANCELLED",
  );
  // Starts from the score on the Football page.
  const [home, setHome] = useState(String(match.result_home_score ?? match.home_score ?? ""));
  const [away, setAway] = useState(String(match.result_away_score ?? match.away_score ?? ""));
  const [note, setNote] = useState(match.result_note ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const completed = status === "COMPLETED";
  const ready = !completed || (home !== "" && away !== "");

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await betPost(`/matches/${match.id}/result`, {
        status,
        home_score: completed ? Number(home) : null,
        away_score: completed ? Number(away) : null,
        note,
      });
      onSaved();
    } catch (e) {
      setError(message(e, "Could not save the result"));
      setSaving(false);
    }
  };

  const score = (label: string, value: string, set: (v: string) => void) => (
    <label className="min-w-0 flex-1">
      <span className={`${labelClass} truncate`}>{label}</span>
      <input
        className={fieldClass}
        inputMode="numeric"
        value={value}
        onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, 2))}
      />
    </label>
  );

  return (
    <AdminModal
      open
      title={`${match.home_name} v ${match.away_name}`}
      onClose={onClose}
      error={error}
      footer={
        <AdminModalFooter onCancel={onClose} onSave={save} saving={saving} disabled={!ready} saveLabel="Save for confirmation" />
      }
    >
      <div className="space-y-4">
        <label className="block">
          <span className={labelClass}>What happened</span>
          <select className={fieldClass} value={status} onChange={(e) => setStatus(e.target.value as BetResultStatus)}>
            {resultStatuses.map((s) => (
              <option key={s.id} value={s.id} disabled={s.id === "COMPLETED" && !match.started}>
                {s.label}
              </option>
            ))}
          </select>
          <span className="mt-1.5 block text-xs text-text-secondary">
            {resultStatuses.find((s) => s.id === status)?.effect}
          </span>
        </label>
        {completed ? (
          <>
            <div className="flex gap-3">
              {score(match.home_name, home, setHome)}
              {score(match.away_name, away, setAway)}
            </div>
            {ready ? (
              <p className="text-sm">
                Winning prediction: <b>{outcomeLabel(outcomeOf(Number(home), Number(away)), match)}</b>
              </p>
            ) : null}
          </>
        ) : null}
        <label className="block">
          <span className={labelClass}>Note (optional)</span>
          <input className={fieldClass} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <p className="text-xs text-text-secondary">Nothing is paid until the result is confirmed in the next step.</p>
      </div>
    </AdminModal>
  );
}

// ── Challenges ───────────────────────────────────────────────────────────────

function ChallengesTab() {
  const [status, setStatus] = useState("SEALED,IN_PROGRESS");
  const [offset, setOffset] = useState(0);
  const { data, loading, error } = useAdminQuery<{ total: number; challenges: BetChallenge[] }>({
    key: adminCacheKey(["betting", "challenges", status, String(offset)]),
    fetcher: () => betGet(`/challenges?limit=${PAGE}&offset=${offset}${status ? `&status=${status}` : ""}`),
    staleTime: 0,
  });
  const rows = data?.challenges ?? [];
  return (
    <>
      <div className="mb-3 max-w-xs">
        <AdminSelect
          value={status}
          onChange={(v) => {
            setStatus(v);
            setOffset(0);
          }}
        >
          <option value="SEALED,IN_PROGRESS">Sealed and in progress</option>
          <option value="">All challenges</option>
          {betStatuses.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </AdminSelect>
      </div>
      {error ? <AdminErrorAlert message={error} /> : null}
      <AdminTableShell>
        {loading && !data ? (
          <AdminLoadingRow label="Loading challenges…" />
        ) : rows.length === 0 ? (
          <AdminEmpty title="No challenges here" description="Try another status." />
        ) : (
          <table className="w-full min-w-[960px] text-sm">
            <thead className={headClass}>
              <tr>
                <th className={th}>Match</th>
                <th className={th}>Status</th>
                <th className={th}>Participants</th>
                <th className={th}>Stake</th>
                <th className={th}>Pool</th>
                <th className={th}>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const s = betStatuses.find((x) => x.id === c.status);
                return (
                  <tr key={c.id} className={rowClass}>
                    <td className={th}>
                      <p className="font-medium">
                        {c.home_name} v {c.away_name}
                      </p>
                      <p className="text-xs text-text-secondary">{kickoffLabel(c.kickoff_at)}</p>
                      <p className="font-mono text-[11px] text-text-secondary">{c.id}</p>
                    </td>
                    <td className={th}>
                      <StatusBadge tone={s?.tone}>{s?.label ?? c.status}</StatusBadge>
                      <p className="mt-1 text-xs text-text-secondary">
                        {c.sealed_at ? `Sealed ${kickoffLabel(c.sealed_at)}` : `Made ${kickoffLabel(c.created_at)}`}
                      </p>
                    </td>
                    <td className={th}>
                      <p className="text-xs text-text-secondary">
                        {c.kind} · {c.participants.length} of {c.max_participants}
                      </p>
                      {c.participants.map((p) => (
                        <p key={p.user_id}>
                          {p.name}
                          {p.user_id === c.creator_id ? " (creator)" : ""}: {outcomeLabel(p.outcome, c)}
                          {p.result ? (
                            <span className={p.result === "won" ? "font-semibold text-emerald-700" : "text-text-secondary"}>
                              {" "}
                              · {p.result}
                              {p.credited ? ` ${etb(p.credited)}` : ""}
                            </span>
                          ) : null}
                        </p>
                      ))}
                    </td>
                    <td className={`${th} tabular-nums`}>
                      {etb(c.stake)}
                      <p className="text-[11px] text-text-secondary">{c.funds === "real" ? "Real money" : "Play money"}</p>
                    </td>
                    <td className={`${th} tabular-nums`}>{etb(c.pool)}</td>
                    <td className={`${th} tabular-nums`}>
                      {c.status === "SETTLED" ? (
                        <>
                          <p>Paid {etb(c.payout)}</p>
                          <p className="text-xs text-text-secondary">
                            Commission {etb(c.commission)} ({c.commission_percent}%)
                          </p>
                        </>
                      ) : c.refunded ? (
                        <p>Returned {etb(c.refunded)}</p>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </AdminTableShell>
      {data && data.total > PAGE ? (
        <div className="mt-3 flex items-center justify-end gap-3 text-sm">
          <span className="text-text-secondary">
            {offset + 1}–{Math.min(offset + PAGE, data.total)} of {data.total}
          </span>
          <button type="button" className={buttonClass} disabled={!offset} onClick={() => setOffset(offset - PAGE)}>
            Newer
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={offset + PAGE >= data.total}
            onClick={() => setOffset(offset + PAGE)}
          >
            Older
          </button>
        </div>
      ) : null}
    </>
  );
}

// ── Settlements ──────────────────────────────────────────────────────────────

function SettlementsTab() {
  const { data, loading, error } = useAdminQuery<{ results: BetResult[] }>({
    key: adminCacheKey(["betting", "results"]),
    fetcher: () => betGet("/results"),
    staleTime: 0,
  });
  const rows = data?.results ?? [];
  return (
    <>
      {error ? <AdminErrorAlert message={error} /> : null}
      <AdminTableShell>
        {loading && !data ? (
          <AdminLoadingRow label="Loading settlements…" />
        ) : rows.length === 0 ? (
          <AdminEmpty title="No confirmed results yet" description="Each confirmed result shows here with what it paid." />
        ) : (
          <table className="w-full min-w-[900px] text-sm">
            <thead className={headClass}>
              <tr>
                <th className={th}>Match</th>
                <th className={th}>Result</th>
                <th className={th}>Confirmed</th>
                <th className={th}>Challenges</th>
                <th className={th}>Paid out</th>
                <th className={th}>Refunded</th>
                <th className={th}>Commission</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={rowClass}>
                  <td className={`${th} font-medium`}>
                    {r.home_name} v {r.away_name}
                  </td>
                  <td className={th}>
                    {r.status === "COMPLETED"
                      ? `${r.home_score}–${r.away_score}, ${outcomeLabel(r.winning_outcome, r)}`
                      : resultStatuses.find((s) => s.id === r.status)?.label}
                    {r.note ? <p className="text-xs text-text-secondary">{r.note}</p> : null}
                  </td>
                  <td className={th}>
                    {kickoffLabel(r.confirmed_at)}
                    <p className="text-xs text-text-secondary">{r.confirmed_by_email || r.confirmed_by}</p>
                  </td>
                  <td className={th}>
                    {r.settled} paid · {r.returned} refunded
                  </td>
                  <td className={`${th} tabular-nums`}>{etb(r.payouts)}</td>
                  <td className={`${th} tabular-nums`}>{etb(r.refunds)}</td>
                  <td className={`${th} tabular-nums`}>{etb(r.commission)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </AdminTableShell>
    </>
  );
}

// ── Audit ledger ─────────────────────────────────────────────────────────────

const signed = (n: number) => (n ? `${n > 0 ? "+" : "−"}${etb(Math.abs(n))}` : "—");

function LedgerTab() {
  const [kind, setKind] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const { data, loading, error } = useAdminQuery<{ entries: BetLedgerEntry[]; next_before: number | null }>({
    key: adminCacheKey(["betting", "ledger", kind]),
    fetcher: () => betGet(`/ledger?limit=100${kind ? `&kind=${kind}` : ""}`),
    staleTime: 0,
  });
  const rows = data?.entries ?? [];

  const download = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const all = await fullLedger(kind);
      const csv = toCsv([
        ["id", "time", "type", "user", "user id", "challenge id", "amount", "available change", "reserved change",
          "withdrawable change", "available after", "reserved after", "withdrawable after", "idempotency key"],
        ...all.map((e) => [
          e.id, e.created_at, ledgerKinds[e.kind] ?? e.kind, e.user_name ?? "Platform", e.user_id, e.challenge_id,
          e.amount, e.available_delta, e.reserved_delta, e.withdrawable_delta, e.available_after, e.reserved_after,
          e.withdrawable_after, e.idempotency_key,
        ]),
      ]);
      const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `betting-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setExportError(message(e, "Could not export the ledger"));
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <AdminSelect value={kind} onChange={setKind}>
          <option value="">All entries</option>
          {Object.entries(ledgerKinds).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </AdminSelect>
        <button type="button" className={`${buttonClass} h-10`} disabled={exporting} onClick={download}>
          <Download className="h-4 w-4" /> {exporting ? "Exporting…" : "Download CSV"}
        </button>
        <span className="text-xs text-text-secondary">Entries can never be edited or deleted.</span>
      </div>
      {error || exportError ? <AdminErrorAlert message={(error || exportError)!} /> : null}
      <AdminTableShell>
        {loading && !data ? (
          <AdminLoadingRow label="Loading ledger…" />
        ) : rows.length === 0 ? (
          <AdminEmpty title="No entries" description="Every balance change is written here." />
        ) : (
          <table className="w-full min-w-[960px] text-sm">
            <thead className={headClass}>
              <tr>
                <th className={th}>Time</th>
                <th className={th}>Type</th>
                <th className={th}>User</th>
                <th className={th}>Amount</th>
                <th className={th}>Available</th>
                <th className={th}>Reserved</th>
                <th className={th}>Withdrawable</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className={rowClass}>
                  <td className={`${th} whitespace-nowrap`}>{kickoffLabel(e.created_at)}</td>
                  <td className={th}>
                    {ledgerKinds[e.kind] ?? e.kind}
                    {e.challenge_id ? (
                      <p className="font-mono text-[11px] text-text-secondary">{e.challenge_id}</p>
                    ) : null}
                  </td>
                  <td className={th}>{e.user_name ?? "Platform"}</td>
                  <td className={`${th} tabular-nums`}>
                    {etb(e.amount)}
                    <p className="text-[11px] text-text-secondary">{e.funds === "real" ? "Real money" : "Play money"}</p>
                  </td>
                  <td className={`${th} tabular-nums`}>{signed(e.available_delta)}</td>
                  <td className={`${th} tabular-nums`}>{signed(e.reserved_delta)}</td>
                  <td className={`${th} tabular-nums`}>{signed(e.withdrawable_delta)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </AdminTableShell>
      {data?.next_before ? (
        <p className="mt-3 text-sm text-text-secondary">Showing the latest 100. Download the CSV for all entries.</p>
      ) : null}
    </>
  );
}

// ── Settings ─────────────────────────────────────────────────────────────────

const REAL_MONEY_WARNING =
  "Users will stake, win and lose real ETB. Only turn this on if you have a betting licence and Chapa has approved it. Turn on real money?";

const SETTING_FIELDS = [
  ["commission_percent", "Commission (%)", "Taken from winning pools only. Applies to new challenges."],
  ["min_stake", "Lowest stake (ETB)", ""],
  ["max_stake", "Highest stake (ETB)", ""],
  ["starting_balance", "Starting play money (ETB)", "Given once, when a user first opens betting."],
] as const;

function SettingsTab({ canWrite }: { canWrite: boolean }) {
  const { data, loading, error } = useAdminQuery<BetSettings>({
    key: adminCacheKey(["betting", "settings"]),
    fetcher: () => betGet("/settings"),
    staleTime: 0,
  });
  const [edits, setEdits] = useState<Record<string, string | boolean>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  if (error) return <AdminErrorAlert message={error} />;
  if (loading || !data) return <AdminLoadingRow label="Loading settings…" />;

  const save = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await betPatch("/settings", edits);
      setNotice({ ok: true, text: "Saved" });
    } catch (e) {
      setNotice({ ok: false, text: message(e, "Could not save") });
    } finally {
      setSaving(false);
    }
  };
  const blank = Object.values(edits).some((v) => v === "");

  return (
    <div className="max-w-md space-y-4 rounded-xl border border-border bg-card p-5 shadow-sm">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          disabled={!canWrite}
          checked={(edits.enabled as boolean | undefined) ?? data.enabled}
          onChange={(e) => setEdits({ ...edits, enabled: e.target.checked })}
        />
        Users can create and join challenges
      </label>
      <div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            disabled={!canWrite}
            checked={(edits.real_money as boolean | undefined) ?? data.real_money}
            onChange={(e) => {
              if (e.target.checked && !window.confirm(REAL_MONEY_WARNING)) return;
              setEdits({ ...edits, real_money: e.target.checked });
            }}
          />
          Use real money (Spojex wallet, topped up with Chapa)
        </label>
        <p className="mt-1 text-xs text-text-secondary">
          Off: play money. Challenges already made keep the money they started with. Turning this off stops new
          real-money bets; open ones still pay out.
        </p>
      </div>
      {SETTING_FIELDS.map(([key, label, hint]) => (
        <label key={key} className="block">
          <span className={labelClass}>{label}</span>
          <input
            className={fieldClass}
            inputMode="decimal"
            disabled={!canWrite}
            value={(edits[key] as string | undefined) ?? String(data[key])}
            onChange={(e) => setEdits({ ...edits, [key]: e.target.value.replace(/[^\d.]/g, "") })}
          />
          {hint ? <span className="mt-1 block text-xs text-text-secondary">{hint}</span> : null}
        </label>
      ))}
      {canWrite ? (
        <div className="flex items-center gap-3">
          <button
            type="button"
            className={primaryButtonClass}
            disabled={saving || blank || Object.keys(edits).length === 0}
            onClick={save}
          >
            {saving ? "Saving…" : "Save settings"}
          </button>
          {notice ? <span className={cn("text-sm", notice.ok ? "text-emerald-700" : "text-red-600")}>{notice.text}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
