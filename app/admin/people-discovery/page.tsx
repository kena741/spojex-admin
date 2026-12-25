"use client";

import { useEffect, useState } from "react";
import AdminPageHeader from "@/components/admin-header";
import {
  AdminEmpty,
  AdminErrorAlert,
  AdminLoadingRow,
  AdminModal,
  AdminModalFooter,
  AdminReloadButton,
  AdminSearchInput,
  AdminSelect,
  AdminStatCard,
  AdminTableShell,
} from "@/components/admin-layout";
import { ChartCard, DualLineChart } from "@/components/analytics/charts";
import { buttonClass, fieldClass, labelClass, primaryButtonClass } from "@/components/football/shared";
import { StatusBadge } from "@/components/status-badge";
import { adminCacheKey } from "@/lib/admin-session-cache";
import {
  COMPONENTS,
  FEEDS,
  feedLabel,
  pdDelete,
  pdGet,
  pdPatch,
  pdPost,
  percent,
  readPath,
  toPatch,
  type FeedId,
  type PdConfig,
  type PdFeatured,
  type PdPerformance,
  type PdPerson,
  type PdPreview,
  type PdSettings,
} from "@/lib/people-discovery";
import { useAdminPermissions } from "@/lib/use-admin-permissions";
import { useAdminQuery } from "@/lib/use-admin-query";
import { cn, formatDateTime } from "@/lib/utils";

const TABS = [
  { id: "performance", label: "Performance" },
  { id: "ranking", label: "Ranking" },
  { id: "rules", label: "Scores & rules" },
  { id: "featured", label: "Featured" },
  { id: "members", label: "Members" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const cell = "px-4 py-3";
const headClass = "border-b border-border bg-muted/40 text-left text-xs uppercase text-text-secondary";
const rowClass = "border-b border-border align-top last:border-0";
const PAGE = 50;

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export default function PeopleDiscoveryPage() {
  const { can } = useAdminPermissions();
  const canWrite = can("people_discovery:write");
  const [tab, setTab] = useState<Tab>("performance");
  // Remounts the open tab, so it loads again.
  const [version, setVersion] = useState(0);

  return (
    <div>
      <AdminPageHeader
        title="People Discovery"
        actions={<AdminReloadButton onClick={() => setVersion((v) => v + 1)} />}
      />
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
      {tab === "performance" ? <PerformanceTab key={version} /> : null}
      {tab === "ranking" ? <RankingTab key={version} canWrite={canWrite} /> : null}
      {tab === "rules" ? <RulesTab key={version} canWrite={canWrite} /> : null}
      {tab === "featured" ? <FeaturedTab key={version} canWrite={canWrite} /> : null}
      {tab === "members" ? <MembersTab key={version} canWrite={canWrite} /> : null}
    </div>
  );
}

// ── Performance ──────────────────────────────────────────────────────────────

function PerformanceTab() {
  const [range, setRange] = useState("30d");
  const { data, loading, error } = useAdminQuery<PdPerformance>({
    key: adminCacheKey(["people-discovery", "performance", range]),
    fetcher: () => pdGet(`/performance?range=${range}`),
    staleTime: 0,
  });
  const t = data?.totals;
  const h = data?.health;
  const lag = h?.oldest_wait_seconds ?? 0;

  return (
    <div className="space-y-6">
      <AdminSelect value={range} onChange={setRange}>
        <option value="today">Today</option>
        <option value="7d">Last 7 days</option>
        <option value="30d">Last 30 days</option>
        <option value="90d">Last 90 days</option>
      </AdminSelect>
      {error ? <AdminErrorAlert message={error} /> : null}
      {h && h.waiting > 0 && lag > 3600 ? (
        <AdminErrorAlert
          message={`${h.waiting} members have waited up to ${Math.round(lag / 3600)} h for new scores. Check that the feed worker is running.`}
        />
      ) : null}
      {loading && !data ? <AdminLoadingRow label="Loading performance…" /> : null}
      {t && h ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <AdminStatCard title="Impressions" value={t.impressions.toLocaleString()} />
            <AdminStatCard title="Profile visits" value={percent(t.visit_rate)} />
            <AdminStatCard title="Follow conversion" value={percent(t.follow_rate)} />
            <AdminStatCard title="Negative feedback" value={percent(t.negative_rate)} />
          </div>
          <p className="text-xs text-text-secondary">
            Rates are the share of people shown who got the action from the same viewer within 7 days. Negative feedback
            is Not interested, unfollow, block or report.
          </p>
          <ChartCard title="Visits and follows by day" empty={data.days.length === 0}>
            <DualLineChart
              data={data.days.map((d) => ({ date: d.day, visits: d.visits, follows: d.follows }))}
              aKey="visits"
              bKey="follows"
              aName="Visits"
              bName="Follows"
            />
          </ChartCard>
          <AdminTableShell>
            {data.feeds.length === 0 ? (
              <AdminEmpty title="Nothing shown yet" description="Numbers appear once members open a people feed." />
            ) : (
              <table className="w-full min-w-[820px] text-sm">
                <thead className={headClass}>
                  <tr>
                    {["Feed", "Impressions", "Viewers", "People shown", "Visits", "Follows", "Engagement", "Negative"].map(
                      (x) => (
                        <th key={x} className={cell}>
                          {x}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {data.feeds.map((f) => (
                    <tr key={f.feed ?? "none"} className={rowClass}>
                      <td className={`${cell} font-medium`}>{feedLabel(f.feed)}</td>
                      <td className={`${cell} tabular-nums`}>{f.impressions.toLocaleString()}</td>
                      <td className={`${cell} tabular-nums`}>{f.viewers.toLocaleString()}</td>
                      <td className={`${cell} tabular-nums`}>{f.profiles.toLocaleString()}</td>
                      <td className={`${cell} tabular-nums`}>{percent(f.visit_rate)}</td>
                      <td className={`${cell} tabular-nums`}>{percent(f.follow_rate)}</td>
                      <td className={`${cell} tabular-nums`}>{percent(f.engagement_rate)}</td>
                      <td className={`${cell} tabular-nums`}>{percent(f.negative_rate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </AdminTableShell>
          <div>
            <h2 className="mb-3 font-heading text-base font-semibold">Members</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <AdminStatCard title="Scored" value={`${h.scored.toLocaleString()} of ${h.members.toLocaleString()}`} />
              <AdminStatCard title="Waiting for a new score" value={h.waiting.toLocaleString()} />
              <AdminStatCard title="Average completeness" value={percent(h.average_completeness)} />
              <AdminStatCard title="Sharing location" value={h.sharing_location.toLocaleString()} />
              <AdminStatCard title="Hid themselves" value={h.hidden.toLocaleString()} />
              <AdminStatCard title="Not recommended" value={h.restricted.toLocaleString()} />
              <AdminStatCard title="Age unknown" value={h.unknown_age.toLocaleString()} />
              <AdminStatCard title="Last scored" value={formatDateTime(h.last_scored_at)} />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

// ── Settings (shared by Ranking and Scores & rules) ──────────────────────────

type Edits = Record<string, string | boolean>;
type Field = { path: string; label: string; hint?: string };

function useSettings() {
  const { data, loading, error, replace } = useAdminQuery<PdSettings>({
    key: adminCacheKey(["people-discovery", "settings"]),
    fetcher: () => pdGet("/settings"),
    staleTime: 0,
  });
  const [edits, setEdits] = useState<Edits>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async () => {
    if (!data) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = (await pdPatch("/settings", toPatch(edits, ["radius_km.default_scope"]))) as PdSettings;
      replace(res);
      setEdits({});
      const queued = res.queued ?? 0;
      setNotice({
        ok: true,
        text: queued ? `Saved. ${queued.toLocaleString()} members will be scored again.` : "Saved",
      });
    } catch (e) {
      setNotice({ ok: false, text: message(e, "Could not save") });
    } finally {
      setSaving(false);
    }
  };

  const edit = (path: string, value: string | boolean) => {
    setNotice(null);
    setEdits((prev) => ({ ...prev, [path]: value }));
  };
  const text = (cfg: PdConfig, path: string) => (edits[path] as string | undefined) ?? String(readPath(cfg, path) ?? "");
  const invalid = Object.values(edits).some((v) => typeof v === "string" && v.trim() === "");
  return { data, loading, error, edits, edit, text, save, saving, notice, invalid };
}
type Settings = ReturnType<typeof useSettings>;

function NumberField({ s, cfg, field, disabled }: { s: Settings; cfg: PdConfig; field: Field; disabled: boolean }) {
  const standard = s.data ? readPath(s.data.defaults, field.path) : undefined;
  return (
    <label className="block">
      <span className={labelClass}>{field.label}</span>
      <input
        className={fieldClass}
        inputMode="decimal"
        disabled={disabled}
        value={s.text(cfg, field.path)}
        onChange={(e) => s.edit(field.path, e.target.value.replace(/[^\d.-]/g, ""))}
      />
      <span className="mt-1 block text-xs text-text-secondary">
        {field.hint ? `${field.hint} ` : ""}Default: {String(standard)}
      </span>
    </label>
  );
}

/** Weights have to add up to 100, so show the running total. */
function Total({ s, cfg, paths }: { s: Settings; cfg: PdConfig; paths: string[] }) {
  const total = paths.reduce((sum, p) => sum + (Number(s.text(cfg, p)) || 0), 0);
  const ok = Math.abs(total - 100) < 0.01;
  return (
    <p className={cn("text-sm font-medium", ok ? "text-emerald-700" : "text-red-600")}>
      Total {Math.round(total * 100) / 100} of 100
    </p>
  );
}

function SaveBar({ s, canWrite }: { s: Settings; canWrite: boolean }) {
  if (!canWrite) return null;
  const dirty = Object.keys(s.edits).length > 0;
  return (
    <div className="sticky bottom-0 flex items-center gap-3 border-t border-border bg-background py-3">
      <button type="button" className={primaryButtonClass} disabled={s.saving || s.invalid || !dirty} onClick={s.save}>
        {s.saving ? "Saving…" : "Save"}
      </button>
      {s.notice ? (
        <span role="status" className={cn("text-sm", s.notice.ok ? "text-emerald-700" : "text-red-600")}>
          {s.notice.text}
        </span>
      ) : null}
    </div>
  );
}

const cardClass = "space-y-4 rounded-xl border border-border bg-card p-5 shadow-sm";
const gridClass = "grid gap-4 sm:grid-cols-2 lg:grid-cols-4";

function RankingTab({ canWrite }: { canWrite: boolean }) {
  const s = useSettings();
  const [feed, setFeed] = useState<FeedId>("for_you");
  if (s.error) return <AdminErrorAlert message={s.error} />;
  if (s.loading || !s.data) return <AdminLoadingRow label="Loading settings…" />;
  const cfg = s.data.settings;
  const at = (key: string) => `feeds.${feed}.${key}`;

  return (
    <div className="space-y-4">
      <AdminSelect value={feed} onChange={(v) => setFeed(v as FeedId)}>
        {FEEDS.map((f) => (
          <option key={f.id} value={f.id}>
            {f.label}
          </option>
        ))}
      </AdminSelect>
      <section className={cardClass}>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            disabled={!canWrite}
            checked={(s.edits[at("enabled")] as boolean | undefined) ?? readPath(cfg, at("enabled")) === true}
            onChange={(e) => s.edit(at("enabled"), e.target.checked)}
          />
          Show {feedLabel(feed)} in the app
        </label>
        <div>
          <h2 className="font-heading text-base font-semibold">Weights</h2>
          <p className="text-xs text-text-secondary">
            Each part scores 0 to 100.
            {feed === "featured" ? " Featured members keep the order you set; weights only explain the score." : ""}
          </p>
        </div>
        <div className={gridClass}>
          {COMPONENTS.map((c) => (
            <NumberField
              key={c.id}
              s={s}
              cfg={cfg}
              disabled={!canWrite}
              field={{ path: at(`weights.${c.id}`), label: c.label }}
            />
          ))}
        </div>
        <Total s={s} cfg={cfg} paths={COMPONENTS.map((c) => at(`weights.${c.id}`))} />
        <div className={gridClass}>
          <NumberField
            s={s}
            cfg={cfg}
            disabled={!canWrite}
            field={{ path: at("min_completeness"), label: "Minimum completeness", hint: "0 to 100." }}
          />
          <NumberField
            s={s}
            cfg={cfg}
            disabled={!canWrite}
            field={{ path: at("new_account_share"), label: "Share for new accounts", hint: "0.15 is 15% of places." }}
          />
        </div>
      </section>
      <SaveBar s={s} canWrite={canWrite} />
    </div>
  );
}

const GROUPS: { title: string; note?: string; total?: string; fields: Field[] }[] = [
  {
    title: "Discovery radius (km)",
    fields: [
      { path: "radius_km.neighborhood", label: "Neighborhood" },
      { path: "radius_km.city", label: "City" },
      { path: "radius_km.region", label: "Region" },
      { path: "radius_km.max", label: "Furthest a member can choose" },
      { path: "location_max_age_days", label: "Forget a location after (days)" },
    ],
  },
  {
    title: "Profile completeness",
    note: "Points for each part a member filled in.",
    total: "completeness",
    fields: [
      { path: "completeness.photo", label: "Profile photo" },
      { path: "completeness.name", label: "Display name" },
      { path: "completeness.bio", label: "Bio" },
      { path: "completeness.location", label: "Location" },
      { path: "completeness.interests", label: "Interests" },
      { path: "completeness.profession", label: "Profession" },
      { path: "completeness.photos", label: "Photos" },
      { path: "completeness.links", label: "Social links" },
    ],
  },
  {
    title: "Popularity",
    total: "popularity.weights",
    fields: [
      { path: "popularity.weights.followers", label: "Followers weight" },
      { path: "popularity.weights.views", label: "Profile visits weight" },
      { path: "popularity.weights.engagement", label: "Engagement weight" },
      { path: "popularity.weights.shares", label: "Shares weight" },
      { path: "popularity.weights.quality", label: "Interaction quality weight" },
      { path: "popularity.weights.growth", label: "Recent growth weight" },
      { path: "popularity.follower_cap", label: "Followers for a full score" },
      { path: "popularity.half_life_days", label: "Activity loses half its value in (days)" },
    ],
  },
  {
    title: "Trending",
    fields: [
      { path: "trending.window_days", label: "Compare with the previous (days)" },
      { path: "trending.min_points", label: "Fewest activity points" },
      { path: "trending.min_people", label: "Fewest different people" },
      { path: "trending.min_score", label: "Lowest trending score shown" },
      { path: "trending.growth_cap", label: "Growth for a full score", hint: "4 is five times as much." },
    ],
  },
  {
    title: "Suspicious engagement",
    note: "Suspicion lowers popularity. At the limit, a member leaves the trending and popular lists and their actions stop counting.",
    fields: [
      { path: "suspicion.exclude_at", label: "Limit (0 to 100)" },
      { path: "suspicion.follow_burst_per_day", label: "New followers a day that look odd" },
      { path: "suspicion.mass_follow_per_day", label: "Follows a day that look automated" },
      { path: "suspicion.weak_follower_share", label: "Share of empty followers", hint: "0.6 is 60%." },
    ],
  },
  {
    title: "Learning and repetition",
    fields: [
      { path: "learning.strength", label: "Most points taste can add or take" },
      { path: "learning.half_life_days", label: "Taste loses half its value in (days)" },
      { path: "repetition.max_impressions", label: "Move to the end after (times shown)" },
      { path: "repetition.window_days", label: "Counted over (days)" },
      { path: "repetition.penalty_per_impression", label: "Points lost each time shown" },
      { path: "repetition.not_interested_days", label: "Hide after Not interested (days)" },
      { path: "repetition.unfollowed_days", label: "Hide after unfollow (days)" },
      { path: "diversity.max_same_category_run", label: "Same profession in a row, at most" },
    ],
  },
  {
    title: "Who can be recommended",
    note: "Adults and minors are never shown to each other, except that minors may see verified accounts.",
    fields: [
      { path: "eligibility.min_account_age_hours", label: "Account age (hours)" },
      { path: "eligibility.min_age", label: "Youngest age shown" },
      { path: "eligibility.adult_age", label: "Adult from age" },
      { path: "diversity.new_account_days", label: "An account is new for (days)" },
    ],
  },
];

function RulesTab({ canWrite }: { canWrite: boolean }) {
  const s = useSettings();
  if (s.error) return <AdminErrorAlert message={s.error} />;
  if (s.loading || !s.data) return <AdminLoadingRow label="Loading settings…" />;
  const cfg = s.data.settings;
  return (
    <div className="space-y-4">
      {GROUPS.map((g) => (
        <section key={g.title} className={cardClass}>
          <div>
            <h2 className="font-heading text-base font-semibold">{g.title}</h2>
            {g.note ? <p className="text-xs text-text-secondary">{g.note}</p> : null}
          </div>
          <div className={gridClass}>
            {g.fields.map((f) => (
              <NumberField key={f.path} s={s} cfg={cfg} field={f} disabled={!canWrite} />
            ))}
            {g.fields[0].path.startsWith("radius_km") ? (
              <label className="block">
                <span className={labelClass}>Starts on</span>
                <AdminSelect
                  value={s.text(cfg, "radius_km.default_scope")}
                  onChange={(v) => s.edit("radius_km.default_scope", v)}
                  disabled={!canWrite}
                  className="sm:w-full"
                >
                  <option value="neighborhood">Neighborhood</option>
                  <option value="city">City</option>
                  <option value="region">Region</option>
                </AdminSelect>
              </label>
            ) : null}
          </div>
          {g.total ? (
            <Total s={s} cfg={cfg} paths={g.fields.map((f) => f.path).filter((p) => p.startsWith(`${g.total}.`))} />
          ) : null}
        </section>
      ))}
      <SaveBar s={s} canWrite={canWrite} />
    </div>
  );
}

// ── Members ──────────────────────────────────────────────────────────────────

const SHOW = [
  ["all", "Everybody"],
  ["trending", "Trending"],
  ["suspicious", "Suspicious"],
  ["restricted", "Not recommended"],
  ["hidden", "Hid themselves"],
  ["incomplete", "Incomplete profiles"],
] as const;
const SORT = [
  ["popularity", "Most popular"],
  ["trending", "Most trending"],
  ["completeness", "Most complete"],
  ["quality", "Best quality"],
  ["suspicion", "Most suspicious"],
  ["newest", "Newest"],
] as const;

/** Typing should not send a request per letter. */
function useDebounced(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 300);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

function Person({ p }: { p: { display_name: string; username: string | null; verified: boolean; role: string } }) {
  return (
    <>
      <p className="font-medium">
        {p.display_name} {p.verified ? <StatusBadge tone="info">Verified</StatusBadge> : null}
      </p>
      <p className="text-xs text-text-secondary">{[p.username ? `@${p.username}` : "", p.role].filter(Boolean).join(" · ")}</p>
    </>
  );
}

function MembersTab({ canWrite }: { canWrite: boolean }) {
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [show, setShow] = useState("all");
  const [sort, setSort] = useState("popularity");
  const [page, setPage] = useState(0);
  const [restricting, setRestricting] = useState<PdPerson | null>(null);
  const [previewing, setPreviewing] = useState<PdPerson | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const query = new URLSearchParams({ q, show, sort, limit: String(PAGE), offset: String(page * PAGE) }).toString();
  const { data, loading, error, refresh } = useAdminQuery<{ people: PdPerson[]; has_more: boolean }>({
    key: adminCacheKey(["people-discovery", "people", query]),
    fetcher: () => pdGet(`/people?${query}`),
    staleTime: 0,
  });

  const restrict = async (person: PdPerson, restricted: boolean) => {
    setSaving(true);
    setFailure(null);
    try {
      await pdPatch(`/people/${person.id}/eligibility`, { restricted, reason });
      setRestricting(null);
      await refresh();
    } catch (e) {
      setFailure(message(e, "Could not save"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <AdminSearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(0);
          }}
          placeholder="Search by name or username"
        />
        <AdminSelect
          value={show}
          onChange={(v) => {
            setShow(v);
            setPage(0);
          }}
        >
          {SHOW.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </AdminSelect>
        <AdminSelect
          value={sort}
          onChange={(v) => {
            setSort(v);
            setPage(0);
          }}
        >
          {SORT.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </AdminSelect>
      </div>
      {error ? <AdminErrorAlert message={error} /> : null}
      {failure && !restricting ? <AdminErrorAlert message={failure} /> : null}
      <AdminTableShell>
        {loading && !data ? (
          <AdminLoadingRow label="Loading members…" />
        ) : !data?.people.length ? (
          <AdminEmpty title="Nobody found" description="Try another search or filter." />
        ) : (
          <table className="w-full min-w-[1000px] text-sm">
            <thead className={headClass}>
              <tr>
                {["Member", "Complete", "Quality", "Trust", "Popularity", "Trending", "Suspicion", "Status", ""].map((x) => (
                  <th key={x} className={cell}>
                    {x}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.people.map((p) => (
                <tr key={p.id} className={rowClass}>
                  <td className={cell}>
                    <Person p={p} />
                    <p className="text-xs text-text-secondary">{p.follower_count.toLocaleString()} followers</p>
                  </td>
                  {[p.completeness, p.quality, p.trust, p.popularity, p.trending, p.suspicion].map((n, i) => (
                    <td key={i} className={`${cell} tabular-nums`}>
                      {p.scored_at ? Math.round(n) : "—"}
                    </td>
                  ))}
                  <td className={cell}>
                    {p.restricted_at ? (
                      <>
                        <StatusBadge tone="danger">Not recommended</StatusBadge>
                        <p className="mt-1 max-w-48 text-xs text-text-secondary">{p.restricted_reason}</p>
                      </>
                    ) : !p.discoverable ? (
                      <StatusBadge>Hid themselves</StatusBadge>
                    ) : !p.scored_at ? (
                      <StatusBadge tone="warning">Waiting for a score</StatusBadge>
                    ) : (
                      <StatusBadge tone="success">{p.featured ? "Featured" : "Recommended"}</StatusBadge>
                    )}
                  </td>
                  <td className={cell}>
                    <div className="flex justify-end gap-2">
                      <button type="button" className={buttonClass} onClick={() => setPreviewing(p)}>
                        Their feed
                      </button>
                      {canWrite ? (
                        <button
                          type="button"
                          className={buttonClass}
                          disabled={saving}
                          onClick={() => {
                            setFailure(null);
                            setReason("");
                            if (p.restricted_at) void restrict(p, false);
                            else setRestricting(p);
                          }}
                        >
                          {p.restricted_at ? "Allow" : "Stop recommending"}
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </AdminTableShell>
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonClass} disabled={page === 0} onClick={() => setPage(page - 1)}>
          Previous
        </button>
        <button type="button" className={buttonClass} disabled={!data?.has_more} onClick={() => setPage(page + 1)}>
          Next
        </button>
      </div>
      <AdminModal
        open={restricting != null}
        title={`Stop recommending ${restricting?.display_name ?? ""}`}
        onClose={() => setRestricting(null)}
        error={failure}
        footer={
          <AdminModalFooter
            onCancel={() => setRestricting(null)}
            onSave={() => restricting && void restrict(restricting, true)}
            saving={saving}
            disabled={reason.trim().length < 3}
            saveLabel="Stop recommending"
          />
        }
      >
        <p className="mb-4 text-sm text-text-secondary">
          They stay a normal member and can still be found by search. They just stop appearing in people suggestions.
        </p>
        <label className="block">
          <span className={labelClass}>Reason (only admins see this)</span>
          <input className={fieldClass} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
      </AdminModal>
      {previewing ? <PreviewModal person={previewing} onClose={() => setPreviewing(null)} /> : null}
    </div>
  );
}

function PreviewModal({ person, onClose }: { person: PdPerson; onClose: () => void }) {
  const [feed, setFeed] = useState<FeedId>("for_you");
  const { data, loading, error } = useAdminQuery<PdPreview>({
    key: adminCacheKey(["people-discovery", "preview", person.id, feed]),
    fetcher: () => pdGet(`/people/${person.id}/preview?feed=${feed}`),
    staleTime: 0,
  });
  return (
    <AdminModal open title={`What ${person.display_name} sees`} onClose={onClose} error={error} className="max-w-3xl">
      <div className="space-y-4">
        <AdminSelect value={feed} onChange={(v) => setFeed(v as FeedId)}>
          {FEEDS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </AdminSelect>
        {loading && !data ? <AdminLoadingRow label="Ranking…" compact /> : null}
        {data && !data.people.length ? (
          <AdminEmpty title="Nobody to show" description={data.notice ?? "No eligible member matches this feed yet."} />
        ) : null}
        <ol className="space-y-3">
          {data?.people.map((p, i) => (
            <li key={p.id} className="rounded-lg border border-border p-3 text-sm">
              <div className="flex justify-between gap-3">
                <span className="font-medium">
                  {i + 1}. {p.display_name}
                </span>
                <span className="tabular-nums font-semibold">{p.score}</span>
              </div>
              <p className="text-xs text-text-secondary">
                {p.reason_text} · found by {p.sources.join(", ")}
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                {COMPONENTS.map((c) => `${c.label} ${Math.round(p.components[c.id] ?? 0)}`).join(" · ")}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </AdminModal>
  );
}

// ── Featured ─────────────────────────────────────────────────────────────────

/** ISO → the value of a `datetime-local` input, in the admin's own time zone. */
function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

type Draft = { id: string; name: string; sort: string; note: string; starts: string; ends: string };

function FeaturedTab({ canWrite }: { canWrite: boolean }) {
  const { data, loading, error, refresh } = useAdminQuery<{ featured: PdFeatured[] }>({
    key: adminCacheKey(["people-discovery", "featured"]),
    fetcher: () => pdGet("/featured"),
    staleTime: 0,
  });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const rows = data?.featured ?? [];

  const act = async (work: () => Promise<unknown>) => {
    setSaving(true);
    setFailure(null);
    try {
      await work();
      setDraft(null);
      await refresh();
    } catch (e) {
      setFailure(message(e, "Could not save"));
    } finally {
      setSaving(false);
    }
  };
  const open = (d: Draft) => {
    setFailure(null);
    setDraft(d);
  };

  return (
    <div className="space-y-4">
      {canWrite ? (
        <button
          type="button"
          className={primaryButtonClass}
          onClick={() =>
            open({ id: "", name: "", sort: String((rows.at(-1)?.sort_order ?? 0) + 1), note: "", starts: "", ends: "" })
          }
        >
          Feature a member
        </button>
      ) : null}
      {error ? <AdminErrorAlert message={error} /> : null}
      {failure && !draft ? <AdminErrorAlert message={failure} /> : null}
      <AdminTableShell>
        {loading && !data ? (
          <AdminLoadingRow label="Loading featured members…" />
        ) : rows.length === 0 ? (
          <AdminEmpty title="Nobody is featured" description="Featured members appear first in Featured Profiles." />
        ) : (
          <table className="w-full min-w-[720px] text-sm">
            <thead className={headClass}>
              <tr>
                {["Order", "Member", "Status", "From", "Until", ""].map((x) => (
                  <th key={x} className={cell}>
                    {x}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <tr key={f.id} className={rowClass}>
                  <td className={`${cell} tabular-nums`}>{f.sort_order}</td>
                  <td className={cell}>
                    <Person p={f} />
                    {f.note ? <p className="text-xs text-text-secondary">{f.note}</p> : null}
                  </td>
                  <td className={cell}>
                    <StatusBadge tone={f.live ? "success" : "neutral"}>
                      {f.live ? "Showing" : f.ends_at && new Date(f.ends_at) <= new Date() ? "Ended" : "Scheduled"}
                    </StatusBadge>
                  </td>
                  <td className={cell}>{formatDateTime(f.starts_at)}</td>
                  <td className={cell}>{f.ends_at ? formatDateTime(f.ends_at) : "No end"}</td>
                  <td className={cell}>
                    {canWrite ? (
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          className={buttonClass}
                          onClick={() =>
                            open({
                              id: f.id,
                              name: f.display_name,
                              sort: String(f.sort_order),
                              note: f.note,
                              starts: toLocalInput(f.starts_at),
                              ends: toLocalInput(f.ends_at),
                            })
                          }
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className={buttonClass}
                          disabled={saving}
                          onClick={() => void act(() => pdDelete(`/featured/${f.id}`))}
                        >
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
      <AdminModal
        open={draft != null}
        title={draft?.id && draft.name ? `Feature ${draft.name}` : "Feature a member"}
        onClose={() => setDraft(null)}
        error={failure}
        footer={
          <AdminModalFooter
            onCancel={() => setDraft(null)}
            onSave={() =>
              draft &&
              void act(() =>
                pdPost("/featured", {
                  user_id: draft.id,
                  sort_order: Number(draft.sort) || 0,
                  note: draft.note,
                  starts_at: draft.starts ? new Date(draft.starts).toISOString() : null,
                  ends_at: draft.ends ? new Date(draft.ends).toISOString() : null,
                }),
              )
            }
            saving={saving}
            disabled={!draft?.id}
          />
        }
      >
        {draft ? (
          <div className="space-y-4">
            {draft.id ? null : <MemberPicker onPick={(p) => setDraft({ ...draft, id: p.id, name: p.display_name })} />}
            <label className="block">
              <span className={labelClass}>Order (lowest first)</span>
              <input
                className={fieldClass}
                inputMode="numeric"
                value={draft.sort}
                onChange={(e) => setDraft({ ...draft, sort: e.target.value.replace(/\D/g, "").slice(0, 4) })}
              />
            </label>
            <label className="block">
              <span className={labelClass}>Note (only admins see this)</span>
              <input
                className={fieldClass}
                maxLength={200}
                value={draft.note}
                onChange={(e) => setDraft({ ...draft, note: e.target.value })}
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={labelClass}>From</span>
                <input
                  type="datetime-local"
                  className={fieldClass}
                  value={draft.starts}
                  onChange={(e) => setDraft({ ...draft, starts: e.target.value })}
                />
                <span className="mt-1 block text-xs text-text-secondary">Empty: now</span>
              </label>
              <label className="block">
                <span className={labelClass}>Until</span>
                <input
                  type="datetime-local"
                  className={fieldClass}
                  value={draft.ends}
                  onChange={(e) => setDraft({ ...draft, ends: e.target.value })}
                />
                <span className="mt-1 block text-xs text-text-secondary">Empty: no end</span>
              </label>
            </div>
          </div>
        ) : null}
      </AdminModal>
    </div>
  );
}

function MemberPicker({ onPick }: { onPick: (p: PdPerson) => void }) {
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const query = new URLSearchParams({ q, limit: "8" }).toString();
  const { data, loading, error } = useAdminQuery<{ people: PdPerson[] }>({
    key: q.length > 1 ? adminCacheKey(["people-discovery", "pick", query]) : null,
    fetcher: () => pdGet(`/people?${query}`),
    staleTime: 0,
  });
  return (
    <div>
      <AdminSearchInput value={search} onChange={setSearch} placeholder="Find a member by name or username" />
      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
      {q.length > 1 ? (
        <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
          {(data?.people ?? []).map((p) => (
            <li key={p.id}>
              <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => onPick(p)}>
                <Person p={p} />
              </button>
            </li>
          ))}
          {!loading && !data?.people.length ? <li className="px-3 py-2 text-sm text-text-secondary">Nobody found</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
