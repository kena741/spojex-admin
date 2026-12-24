"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bookmark, Heart, MessageCircle, Star } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import AdminPageHeader from "@/components/admin-header";
import NewsMissingPreviews from "@/components/news-missing-previews";
import {
  AdminEmpty,
  AdminErrorAlert,
  AdminFilterPanel,
  AdminReloadButton,
  AdminRowMenu,
  AdminSearchInput,
  AdminSelect,
  AdminStatCard,
  AdminTableLoading,
  AdminTableShell,
  type AdminRowMenuItem,
} from "@/components/admin-layout";
import { StatusBadge, requestTone } from "@/components/status-badge";
import {
  newsCategories,
  newsSportLabel,
  newsSports,
  newsMediaTypes,
  newsStatusLabel,
  newsStatuses,
  normalizeNewsStatusFilter,
  type NewsDirectoryResponse,
  type NewsDirectoryRow,
} from "@/lib/news";
import { adminCacheKey } from "@/lib/admin-session-cache";
import { adminFetch, deleteAdmin, postAdminResponse } from "@/lib/hooks";
import { useAdminPermissions } from "@/lib/use-admin-permissions";
import { useAdminQuery } from "@/lib/use-admin-query";
import { cn, formatDate } from "@/lib/utils";

export default function NewsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { can } = useAdminPermissions();
  const canWrite = can("news:write");

  const status = normalizeNewsStatusFilter(searchParams.get("status"));
  const query = searchParams.get("q") || "";
  const category = searchParams.get("category") || "all";
  const sport = searchParams.get("sport") || "all";
  const organizationId = searchParams.get("organization_id") || "";
  const launchOrg = searchParams.get("org") || searchParams.get("organization") || "";
  const mediaType = searchParams.get("media_type") || "all";
  const featuredFilter = searchParams.get("featured") || "all";
  const publishedFrom = searchParams.get("published_from") || "";
  const publishedTo = searchParams.get("published_to") || "";
  const page = Math.max(1, Number(searchParams.get("page") || "1") || 1);
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("page_size") || "40") || 40));
  const sort = searchParams.get("sort") || "recency";
  const order = searchParams.get("order") || "desc";

  const [actionError, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);


  const writeParams = useCallback(
    (patch: Record<string, string | null>, opts?: { resetPage?: boolean }) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === "" || v === "all") next.delete(k);
        else next.set(k, v);
      }
      if (opts?.resetPage !== false && !("page" in patch)) next.delete("page");
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  useEffect(() => {
    if (!launchOrg) return;
    router.replace(`/admin/news/new?organization_id=${encodeURIComponent(launchOrg)}`);
  }, [launchOrg, router]);

  const {
    data: listData,
    loading,
    refreshing,
    error: loadError,
    refresh,
  } = useAdminQuery<NewsDirectoryResponse>({
    key: adminCacheKey([
      "news",
      "list",
      page,
      pageSize,
      query.trim(),
      status,
      category,
      sport,
      organizationId,
      mediaType,
      featuredFilter,
      publishedFrom,
      publishedTo,
      sort,
      order,
    ]),
    fetcher: async () => {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (status !== "all") params.set("status", status);
      if (category !== "all") params.set("category", category);
      if (sport !== "all") params.set("sport", sport);
      if (organizationId) params.set("organization_id", organizationId);
      if (mediaType !== "all") params.set("media_type", mediaType);
      if (featuredFilter !== "all") params.set("featured", featuredFilter);
      if (publishedFrom) params.set("published_from", publishedFrom);
      if (publishedTo) params.set("published_to", publishedTo);
      params.set("page", String(page));
      params.set("page_size", String(pageSize));
      params.set("sort", sort);
      params.set("order", order);
      const res = await adminFetch(`/api/admin/news?${params}`);
      const json = (await res.json()) as NewsDirectoryResponse & { error?: string };
      if (!res.ok) throw new Error(json.error || "Failed to load news");
      return json;
    },
  });

  const payload = loadError ? null : listData;
  const error = actionError ?? loadError;

  const rows = payload?.data ?? [];
  const totals = payload?.totals ?? {};
  const filterMeta = payload?.filters;
  const filteredTotal = payload?.filtered_total ?? payload?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(filteredTotal / pageSize));

  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; clear: Record<string, string | null> }> = [];
    if (status !== "all") {
      chips.push({
        key: "status",
        label: `Status: ${newsStatusLabel(status)}`,
        clear: { status: null },
      });
    }
    if (category !== "all") {
      chips.push({ key: "category", label: `Category: ${category}`, clear: { category: null } });
    }
    if (sport !== "all") {
      chips.push({
        key: "sport",
        label: `Sport: ${sport === "untagged" ? "Untagged" : newsSportLabel(sport)}`,
        clear: { sport: null },
      });
    }
    if (organizationId) {
      const name =
        filterMeta?.organizations?.find((o) => o.id === organizationId)?.name || organizationId;
      chips.push({
        key: "org",
        label: `Org: ${name}`,
        clear: { organization_id: null },
      });
    }
    if (mediaType !== "all") {
      const label = newsMediaTypes.find((m) => m.id === mediaType)?.label || mediaType;
      chips.push({
        key: "media",
        label: `Media: ${label}`,
        clear: { media_type: null },
      });
    }
    if (featuredFilter !== "all") {
      chips.push({
        key: "featured",
        label: featuredFilter === "featured" ? "Featured" : "Standard",
        clear: { featured: null },
      });
    }
    if (publishedFrom || publishedTo) {
      chips.push({
        key: "dates",
        label: `Dates: ${publishedFrom || "…"} → ${publishedTo || "…"}`,
        clear: { published_from: null, published_to: null },
      });
    }
    if (query.trim()) {
      chips.push({ key: "q", label: `Search: ${query.trim()}`, clear: { q: null } });
    }
    return chips;
  }, [
    category,
    featuredFilter,
    filterMeta?.organizations,
    mediaType,
    organizationId,
    publishedFrom,
    publishedTo,
    query,
    sport,
    status,
  ]);

  const clearAllFilters = () => {
    writeParams({
      q: null,
      status: null,
      category: null,
      sport: null,
      organization_id: null,
      media_type: null,
      featured: null,
      published_from: null,
      published_to: null,
      page: null,
    });
  };

  const runAction = async (row: NewsDirectoryRow, action: string) => {
    if (!canWrite) return;
    setBusyId(row.id);
    setError(null);
    try {
      await postAdminResponse(`/api/admin/news/${row.id}/actions`, { action });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  const removeHard = async (row: NewsDirectoryRow) => {
    if (!window.confirm(`Permanently delete "${row.title}"? This cannot be undone.`)) return;
    setBusyId(row.id);
    setError(null);
    try {
      await deleteAdmin(`/api/admin/news/${row.id}`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusyId(null);
    }
  };

  const rowMenuItems = (row: NewsDirectoryRow): AdminRowMenuItem[] => {
    const statusLower = String(row.status || "").toLowerCase();
    const items: AdminRowMenuItem[] = [
      { id: "open", label: "Open / Edit", href: row.href || `/admin/news/${row.id}` },
    ];
    if (!canWrite) return items;
    if (statusLower === "draft") {
      items.push({
        id: "publish",
        label: "Publish",
        tone: "success",
        onClick: () => void runAction(row, "publish"),
      });
    }
    if (statusLower === "active" || statusLower === "published") {
      items.push({
        id: row.is_featured ? "unfeature" : "feature",
        label: row.is_featured ? "Remove featured" : "Feature on home",
        onClick: () => void runAction(row, row.is_featured ? "unfeature" : "feature"),
      });
    }
    if (statusLower !== "archived" && statusLower !== "archive" && statusLower !== "hidden") {
      items.push({
        id: "archive",
        label: "Archive",
        onClick: () => void runAction(row, "archive"),
      });
    } else {
      items.push({
        id: "restore",
        label: "Restore to draft",
        onClick: () => void runAction(row, "restore_draft"),
      });
      items.push({
        id: "republish",
        label: "Publish again",
        tone: "success",
        onClick: () => void runAction(row, "publish"),
      });
    }
    items.push({
      id: "delete",
      label: "Delete permanently",
      tone: "danger",
      separatorBefore: true,
      onClick: () => void removeHard(row),
    });
    return items;
  };

  return (
    <>
      <AdminPageHeader
        title="Sport News"
        breadcrumbs={[
          { label: "Content", href: "/admin/content" },
          { label: "Sport News" },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <AdminReloadButton
              loading={loading}
              refreshing={refreshing}
              onClick={() => void refresh()}
            />
            {canWrite ? (
              <Link
                href="/admin/news/new"
                className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
              >
                Add news
              </Link>
            ) : null}
          </div>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {(
          [
            { key: "all", title: "All", value: totals.all, active: status === "all" && featuredFilter === "all", patch: { status: null, featured: null } },
            { key: "published", title: "Published", value: totals.published, active: status === "active", patch: { status: "active", featured: null } },
            { key: "draft", title: "Draft", value: totals.draft, active: status === "draft", patch: { status: "draft", featured: null } },
            { key: "archived", title: "Archived", value: totals.archived, active: status === "archived", patch: { status: "archived", featured: null } },
            { key: "featured", title: "Featured", value: totals.featured, active: featuredFilter === "featured", patch: { featured: "featured", status: null } },
          ] as const
        ).map((card) => (
          <button
            key={card.key}
            type="button"
            aria-pressed={card.active}
            onClick={() => writeParams(card.patch)}
            className={cn(
              "rounded-xl text-left transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              card.active && "ring-2 ring-primary",
            )}
          >
            <AdminStatCard title={card.title} value={`${card.value ?? "-"}`} />
          </button>
        ))}
      </div>

      {error ? (
        <div className="mb-4">
          <AdminErrorAlert message={error} />
          <button
            type="button"
            className="-mt-2 mb-2 text-sm font-medium text-primary hover:underline"
            onClick={() => void refresh()}
          >
            Retry
          </button>
        </div>
      ) : null}

      {canWrite ? <NewsMissingPreviews onChanged={() => void refresh()} /> : null}

      <AdminFilterPanel>
        <div className="grid gap-3 lg:grid-cols-3 xl:grid-cols-6">
          <div className="lg:col-span-2 xl:col-span-2">
            <AdminSearchInput
              value={query}
              onChange={(value) => writeParams({ q: value || null })}
              placeholder="Search headline, category, source"
            />
          </div>
          <AdminSelect
            value={status}
            onChange={(value) => writeParams({ status: value === "all" ? null : value })}
          >
            <option value="all">All statuses</option>
            {newsStatuses.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </AdminSelect>
          <AdminSelect
            value={category}
            onChange={(value) => writeParams({ category: value === "all" ? null : value })}
          >
            <option value="all">All categories</option>
            {(filterMeta?.categories?.length ? filterMeta.categories : [...newsCategories]).map(
              (item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ),
            )}
          </AdminSelect>
          <AdminSelect
            value={sport}
            onChange={(value) => writeParams({ sport: value === "all" ? null : value })}
          >
            <option value="all">All sports</option>
            <option value="untagged">Untagged</option>
            {newsSports.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </AdminSelect>
          <AdminSelect
            value={mediaType}
            onChange={(value) => writeParams({ media_type: value === "all" ? null : value })}
          >
            <option value="all">All media</option>
            {newsMediaTypes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </AdminSelect>
          <AdminSelect
            value={featuredFilter}
            onChange={(value) => writeParams({ featured: value === "all" ? null : value })}
          >
            <option value="all">All placement</option>
            <option value="featured">Featured</option>
            <option value="standard">Standard</option>
          </AdminSelect>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <AdminSelect
            value={organizationId || "all"}
            onChange={(value) =>
              writeParams({ organization_id: value === "all" ? null : value })
            }
          >
            <option value="all">All organizations</option>
            {(filterMeta?.organizations ?? []).map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </AdminSelect>
          <label className="text-xs text-text-secondary">
            From
            <input
              type="date"
              value={publishedFrom}
              onChange={(e) => writeParams({ published_from: e.target.value || null })}
              className="mt-1 h-10 w-full rounded-lg border border-border bg-card px-3 text-sm"
            />
          </label>
          <label className="text-xs text-text-secondary">
            To
            <input
              type="date"
              value={publishedTo}
              onChange={(e) => writeParams({ published_to: e.target.value || null })}
              className="mt-1 h-10 w-full rounded-lg border border-border bg-card px-3 text-sm"
            />
          </label>
          <AdminSelect
            value={`${sort}:${order}`}
            onChange={(value) => {
              const [s, o] = value.split(":");
              writeParams({ sort: s || "recency", order: o || "desc" });
            }}
          >
            <option value="recency:desc">Newest first</option>
            <option value="recency:asc">Oldest first</option>
            <option value="updated:desc">Recently updated</option>
            <option value="title:asc">Title A–Z</option>
            <option value="likes:desc">Most liked</option>
            <option value="comments:desc">Most commented</option>
          </AdminSelect>
        </div>
        {activeChips.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => writeParams(chip.clear)}
                className="rounded-full border border-border bg-muted/60 px-2.5 py-1 text-xs text-text-secondary hover:bg-muted"
              >
                {chip.label} ×
              </button>
            ))}
            <button
              type="button"
              className="text-xs font-medium text-primary hover:underline"
              onClick={clearAllFilters}
            >
              Clear filters
            </button>
          </div>
        ) : null}
      </AdminFilterPanel>

      <AdminTableShell>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-text-secondary">
                <tr>
                  <th className="px-4 py-3 font-semibold">Article</th>
                  <th className="hidden px-4 py-3 font-semibold md:table-cell">Category</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="hidden px-4 py-3 font-semibold lg:table-cell">Engagement</th>
                  <th className="hidden px-4 py-3 font-semibold sm:table-cell">Date</th>
                  <th className="w-12 px-4 py-3 font-semibold">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <AdminTableLoading colSpan={6} label="Loading articles…" />
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-0">
                      <AdminEmpty
                        title={activeChips.length ? "No matching articles" : "No articles yet"}
                        description={
                          activeChips.length
                            ? "Try clearing filters or adjusting the date range, then Reload."
                            : "Create sport news to show on the home feed."
                        }
                      />
                    </td>
                  </tr>
                ) : rows.map((row) => {
                  const thumb = (row.thumbnail || "").trim();
                  const dateLabel = row.display_date?.label || "Date";
                  const dateAt = row.display_date?.at;
                  const href = row.href || `/admin/news/${row.id}`;
                  return (
                    <tr
                      key={row.id}
                      role="link"
                      tabIndex={0}
                      className="cursor-pointer border-b border-border last:border-0 hover:bg-muted/30"
                      onClick={() => router.push(href)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          router.push(href);
                        }
                      }}
                    >
                      <td className="px-4 py-3">
                        <div className="flex min-w-[16rem] max-w-xl items-center gap-3">
                          {thumb ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={thumb}
                              alt=""
                              className="h-14 w-11 shrink-0 rounded-md bg-muted object-cover"
                            />
                          ) : (
                            <div className="grid h-14 w-11 shrink-0 place-items-center rounded-md bg-muted px-1 text-center text-[10px] leading-tight text-text-hint">
                              {row.media_label || row.media_type}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="line-clamp-2 font-medium text-text-primary" title={row.title}>
                              {row.title}
                            </p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-text-secondary">
                              <span className="truncate">
                                {row.organization_name || "No organization"}
                                {row.source?.trim() ? ` · ${row.source.trim()}` : ""}
                              </span>
                              <span className="text-text-hint">·</span>
                              <span>{row.media_label || row.media_type}</span>
                              {row.has_soundtrack ? (
                                <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium">
                                  Soundtrack
                                </span>
                              ) : null}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <div className="text-text-primary">{row.category || "-"}</div>
                        {row.sport ? (
                          <div className="text-xs text-text-secondary">{newsSportLabel(row.sport)}</div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge tone={requestTone(row.status)}>
                            {row.status_label || newsStatusLabel(row.status)}
                          </StatusBadge>
                          {row.is_featured ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                              <Star className="h-3 w-3 fill-current" aria-hidden />
                              Featured
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 lg:table-cell">
                        <div
                          className="flex items-center gap-3 text-xs tabular-nums text-text-secondary"
                          title="Lifetime likes, comments and saves"
                        >
                          <span className="inline-flex items-center gap-1">
                            <Heart className="h-3.5 w-3.5" aria-label="Likes" />
                            {row.engagement?.likes ?? 0}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MessageCircle className="h-3.5 w-3.5" aria-label="Comments" />
                            {row.engagement?.comments ?? 0}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Bookmark className="h-3.5 w-3.5" aria-label="Saves" />
                            {row.engagement?.saves ?? 0}
                          </span>
                        </div>
                      </td>
                      <td className="hidden whitespace-nowrap px-4 py-3 text-xs text-text-secondary sm:table-cell">
                        <div className="font-medium text-text-primary">
                          {dateAt ? formatDate(dateAt) : "-"}
                        </div>
                        <div>{dateLabel}</div>
                        {row.updated_at ? (
                          <div className="text-text-hint">Edited {formatDate(row.updated_at)}</div>
                        ) : null}
                      </td>
                      <td
                        className="px-4 py-3"
                        onClick={(event) => event.stopPropagation()}
                        onKeyDown={(event) => event.stopPropagation()}
                      >
                        <AdminRowMenu
                          items={rowMenuItems(row)}
                          disabled={busyId === row.id}
                          aria-label={`Actions for ${row.title}`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        {!loading && filteredTotal > pageSize ? (
          <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm">
            <p className="text-text-secondary">
              Page {page} of {totalPages} · {filteredTotal} result
              {filteredTotal === 1 ? "" : "s"}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                className="rounded-md border border-border px-3 py-1.5 disabled:opacity-40"
                onClick={() => writeParams({ page: String(page - 1) }, { resetPage: false })}
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                className="rounded-md border border-border px-3 py-1.5 disabled:opacity-40"
                onClick={() => writeParams({ page: String(page + 1) }, { resetPage: false })}
              >
                Next
              </button>
            </div>
          </div>
        ) : null}
      </AdminTableShell>

    </>
  );
}
