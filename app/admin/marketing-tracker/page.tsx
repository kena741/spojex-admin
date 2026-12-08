"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ExternalLink, Pencil, Phone, Plus, Table2, Trash2 } from "lucide-react";
import AdminPageHeader from "@/components/admin-header";
import {
  AdminErrorAlert,
  AdminLoadingRow,
  AdminModal,
  AdminModalFooter,
  AdminSearchInput,
} from "@/components/admin-layout";
import { adminFetch } from "@/lib/hooks";
import {
  type AssigneePerformance,
  type MarketingTrackerCellValue,
  type MarketingTrackerColumn,
  type MarketingTrackerColumnType,
  type MarketingTrackerRow,
  type MarketingTrackerSheet,
  PHANTOM_ROW_ID,
  cellSaveTimerKey,
  clampColumnWidthPx,
  computeSheetAnalytics,
  createLocalId,
  isContactFlagColumn,
  isLinkColumn,
  isLocalId,
  isNameColumn,
  isPhantomRowId,
  isPhoneColumn,
  isTruthyFlag,
  looksLikeHttpUrl,
  mapLinkLabel,
  mergeSavedRowWithLocalValues,
  resolveColumnWidthPx,
  stripColumnKeyFromValues,
} from "@/lib/marketing-tracker";
import { useAdminPermissions } from "@/lib/use-admin-permissions";
import { cn } from "@/lib/utils";
import {
  MobileAddLeadModePicker,
  MobileColdCallLeadFlow,
  type MobileAddLeadMode,
  clearColdCallDraft,
  readColdCallDraft,
  readMobileAddLeadMode,
  writeMobileAddLeadMode,
} from "./mobile-add-lead";

const COLUMN_TYPE_OPTIONS: Array<{ value: MarketingTrackerColumnType; label: string }> = [
  { value: "text", label: "Text" },
  { value: "boolean", label: "Yes / No" },
  { value: "date", label: "Date" },
];

type PendingDelete =
  | { kind: "row"; id: string }
  | { kind: "column"; id: string; label: string }
  | { kind: "sheet"; id: string; name: string };

function cellDisplayValue(
  column: MarketingTrackerColumn,
  value: MarketingTrackerCellValue | undefined,
): string {
  if (value === null || value === undefined) return "";
  if (column.column_type === "boolean") {
    return value === true ? "Yes" : value === false ? "No" : "";
  }
  return String(value);
}

function isNoteColumn(column: MarketingTrackerColumn): boolean {
  return /note|comment|remark/i.test(`${column.key} ${column.label}`);
}

function ContactFlagControl({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: MarketingTrackerCellValue | undefined;
  disabled: boolean;
  onChange: (next: MarketingTrackerCellValue) => void;
}) {
  const checked = isTruthyFlag(value);
  return (
    <div className="flex h-full min-h-11 items-center px-2.5 md:min-h-9">
      <button
        type="button"
        disabled={disabled}
        aria-pressed={checked}
        aria-label={label}
        onClick={() => {
          if (disabled) return;
          onChange(checked ? "" : "yes");
        }}
        className={cn(
          "inline-flex min-h-7 items-center rounded-full px-2.5 text-[11px] font-semibold transition-colors",
          checked
            ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
            : "bg-muted text-text-secondary ring-1 ring-border hover:bg-background",
          disabled && "cursor-default opacity-80",
        )}
      >
        {checked ? "Reached" : "Pending"}
      </button>
    </div>
  );
}

type CellNav = {
  rowId: string;
  columnKey: string;
  onNavigate: (direction: "next" | "prev" | "down" | "up") => void;
};

function cellNavProps(nav: CellNav | undefined, onBlur?: () => void) {
  if (!nav) return { onBlur };
  return {
    "data-mt-cell": `${nav.rowId}:${nav.columnKey}`,
    onBlur,
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
      if (event.key === "Enter" && !(event.target instanceof HTMLTextAreaElement)) {
        event.preventDefault();
        nav.onNavigate("down");
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        (event.target as HTMLElement).blur();
        return;
      }
      if (event.key === "Tab") {
        event.preventDefault();
        nav.onNavigate(event.shiftKey ? "prev" : "next");
      }
    },
  };
}

function TrackerCellEditor({
  column,
  value,
  disabled,
  autoFocus,
  dirty,
  nav,
  onChange,
  onBlur,
}: {
  column: MarketingTrackerColumn;
  value: MarketingTrackerCellValue | undefined;
  disabled: boolean;
  autoFocus?: boolean;
  dirty?: boolean;
  nav?: CellNav;
  onChange: (next: MarketingTrackerCellValue) => void;
  onBlur?: () => void;
}) {
  const [editing, setEditing] = useState(Boolean(autoFocus));
  const navHandlers = cellNavProps(nav, () => {
    setEditing(false);
    onBlur?.();
  });

  useEffect(() => {
    if (autoFocus) setEditing(true);
  }, [autoFocus]);

  const dirtyDot = dirty ? (
    <span
      className="pointer-events-none absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-500"
      title="Saving…"
      aria-hidden
    />
  ) : null;

  if (column.column_type === "boolean" || isContactFlagColumn(column)) {
    if (column.column_type !== "boolean" && isContactFlagColumn(column)) {
      return (
        <div className="relative">
          <ContactFlagControl
            label={column.label}
            value={value}
            disabled={disabled}
            onChange={onChange}
          />
          {dirtyDot}
        </div>
      );
    }
    const checked = value === true;
    return (
      <div className="relative flex h-full min-h-11 items-center px-2.5 md:min-h-9">
        <button
          type="button"
          disabled={disabled}
          aria-pressed={checked}
          aria-label={column.label}
          onClick={() => {
            if (disabled) return;
            onChange(!checked);
          }}
          className={cn(
            "inline-flex min-h-7 items-center rounded-full px-2.5 text-[11px] font-semibold transition-colors",
            checked
              ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
              : "bg-muted text-text-secondary ring-1 ring-border hover:bg-background",
            disabled && "cursor-default opacity-80",
          )}
        >
          {checked ? "Yes" : "No"}
        </button>
        {dirtyDot}
      </div>
    );
  }

  if (column.column_type === "date") {
    return (
      <div className="relative">
        <input
          type="date"
          value={typeof value === "string" ? value : ""}
          disabled={disabled}
          autoFocus={autoFocus}
          aria-label={column.label}
          onChange={(e) => onChange(e.target.value)}
          {...navHandlers}
          className="h-11 w-full bg-transparent px-2.5 text-base text-text-primary focus:bg-primary/5 focus:outline-none disabled:cursor-not-allowed md:h-9 md:text-sm"
        />
        {dirtyDot}
      </div>
    );
  }

  const textValue = typeof value === "string" ? value : "";
  if (isNoteColumn(column)) {
    if (!editing && textValue && !disabled) {
      return (
        <div className="relative">
          <button
            type="button"
            title={textValue}
            onClick={() => setEditing(true)}
            className="flex min-h-11 w-full items-start px-2.5 py-2 text-left text-sm leading-snug text-text-primary hover:bg-primary/5 md:min-h-9 md:text-[13px]"
          >
            <span className="line-clamp-2 whitespace-pre-wrap break-words">{textValue}</span>
          </button>
          {dirtyDot}
        </div>
      );
    }
    return (
      <div className="relative">
        <textarea
          value={textValue}
          disabled={disabled}
          autoFocus={editing || autoFocus}
          rows={2}
          aria-label={column.label}
          onChange={(e) => onChange(e.target.value)}
          {...navHandlers}
          className="block min-h-11 w-full resize-y bg-transparent px-2.5 py-2 text-sm leading-snug text-text-primary focus:bg-primary/5 focus:outline-none disabled:cursor-not-allowed md:min-h-9 md:text-[13px]"
        />
        {dirtyDot}
      </div>
    );
  }

  const isLink = isLinkColumn(column) && looksLikeHttpUrl(textValue);
  const isPhone = isPhoneColumn(column) && textValue.trim().length > 0;

  if (isLink && !editing && !disabled) {
    return (
      <div className="relative flex h-full min-h-11 items-center gap-1.5 px-2.5 md:min-h-9">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="min-w-0 flex-1 truncate text-left text-sm font-medium text-primary hover:underline"
        >
          {mapLinkLabel(textValue)}
        </button>
        <a
          href={textValue.trim()}
          target="_blank"
          rel="noreferrer"
          title="Open in new tab"
          aria-label={`Open ${column.label}`}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-primary hover:bg-primary/10"
          onClick={(e) => e.stopPropagation()}
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
        {dirtyDot}
      </div>
    );
  }

  return (
    <div className="relative flex h-full min-h-11 items-stretch md:min-h-9">
      <input
        type={isPhone ? "tel" : "text"}
        value={textValue}
        disabled={disabled}
        autoFocus={editing || autoFocus}
        aria-label={column.label}
        onChange={(e) => onChange(e.target.value)}
        {...navHandlers}
        className={cn(
          "h-11 w-full bg-transparent px-2.5 text-base text-text-primary focus:bg-primary/5 focus:outline-none disabled:cursor-not-allowed md:h-9 md:text-sm",
          isPhone && "pr-9 font-medium tabular-nums",
        )}
      />
      {isPhone ? (
        <a
          href={`tel:${textValue.replace(/[^\d+]/g, "")}`}
          title="Call"
          aria-label={`Call ${textValue}`}
          className="absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-primary hover:bg-primary/10"
          onClick={(e) => e.stopPropagation()}
        >
          <Phone className="h-3.5 w-3.5" />
        </a>
      ) : null}
      {dirtyDot}
    </div>
  );
}

function ColumnHeader({
  column,
  widthPx,
  sticky,
  stickyLeft = 40,
  canWrite,
  onResize,
  onRename,
  onDelete,
}: {
  column: MarketingTrackerColumn;
  widthPx: number;
  sticky: boolean;
  stickyLeft?: number;
  canWrite: boolean;
  onResize: (columnId: string, nextWidth: number) => void;
  onRename: (columnId: string, nextLabel: string) => void;
  onDelete: (column: MarketingTrackerColumn) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draftLabel, setDraftLabel] = useState(column.label);

  useEffect(() => {
    setDraftLabel(column.label);
  }, [column.label]);

  const startResize = (event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startWidth = widthPx;
    const onMove = (moveEvent: MouseEvent) => {
      onResize(column.id, clampColumnWidthPx(startWidth + (moveEvent.clientX - startX)));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const commitRename = () => {
    const trimmed = draftLabel.trim();
    setEditing(false);
    if (trimmed && trimmed !== column.label) {
      onRename(column.id, trimmed);
    } else {
      setDraftLabel(column.label);
    }
  };

  return (
    <th
      style={{
        width: widthPx,
        minWidth: widthPx,
        maxWidth: widthPx,
        ...(sticky ? { left: stickyLeft } : null),
      }}
      className={cn(
        "group relative border-b border-r border-border bg-muted px-2.5 py-2.5 text-left text-xs font-semibold text-text-secondary select-none",
        sticky && "md:sticky md:z-20 md:bg-muted md:shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]",
      )}
    >
      <div className="flex items-center justify-between gap-1">
        {editing && canWrite ? (
          <input
            type="text"
            value={draftLabel}
            autoFocus
            onChange={(e) => setDraftLabel(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitRename();
              if (e.key === "Escape") {
                setDraftLabel(column.label);
                setEditing(false);
              }
            }}
            className="h-7 w-full rounded border border-primary bg-card px-1.5 text-base font-semibold text-text-primary focus:outline-none md:h-6 md:text-xs"
          />
        ) : (
          <span
            onDoubleClick={() => {
              if (canWrite) setEditing(true);
            }}
            title={canWrite ? `${column.label} (double-click to rename)` : column.label}
            className="truncate font-semibold text-text-primary"
          >
            {column.label}
          </span>
        )}
        {canWrite && !editing ? (
          <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100">
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={`Rename ${column.label}`}
              className="inline-flex h-7 w-7 items-center justify-center rounded text-text-secondary hover:bg-background hover:text-text-primary md:h-5 md:w-5"
            >
              <Pencil className="h-3.5 w-3.5 md:h-3 md:w-3" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(column)}
              aria-label={`Delete ${column.label}`}
              className="inline-flex h-7 w-7 items-center justify-center rounded text-text-secondary hover:bg-red-50 hover:text-red-600 md:h-5 md:w-5"
            >
              <Trash2 className="h-3.5 w-3.5 md:h-3 md:w-3" />
            </button>
          </div>
        ) : null}
      </div>
      {canWrite ? (
        <div
          onMouseDown={startResize}
          role="separator"
          aria-orientation="vertical"
          aria-label={`Resize ${column.label}`}
          className="absolute right-0 top-0 hidden h-full w-1.5 cursor-col-resize hover:bg-primary/40 md:block"
        />
      ) : null}
    </th>
  );
}

function AssigneeBreakdownPanel({ assignees }: { assignees: AssigneePerformance[] }) {
  const [open, setOpen] = useState(false);
  if (assignees.length === 0) return null;

  return (
    <div className="rounded-xl border border-border bg-card">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-text-primary hover:bg-muted/30"
      >
        <span>Assignee breakdown ({assignees.length})</span>
        <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div className="grid grid-cols-1 gap-3 border-t border-border p-4 sm:grid-cols-2 lg:grid-cols-3">
          {assignees.map((item) => (
            <div key={item.assignee} className="rounded-lg border border-border bg-muted/20 p-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="truncate text-sm font-semibold text-text-primary">{item.assignee}</p>
                <span className="text-xs text-text-secondary">{item.leads} rows</span>
              </div>
              <div className="mt-2.5 space-y-2 text-xs">
                <div>
                  <div className="mb-1 flex justify-between text-text-secondary">
                    <span>Contacted</span>
                    <span className="tabular-nums">
                      {item.contacted} ({item.contactRate}%)
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${item.contactRate}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-text-secondary">
                    <span>Onboarded</span>
                    <span className="tabular-nums">
                      {item.onboarded} ({item.onboardRate}%)
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${item.onboardRate}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function MobileLeadCards({
  columns,
  rows,
  canWrite,
  expandedRowId,
  onToggleExpand,
  onCellChange,
  onDeleteRow,
}: {
  columns: MarketingTrackerColumn[];
  rows: MarketingTrackerRow[];
  canWrite: boolean;
  expandedRowId: string | null;
  onToggleExpand: (rowId: string) => void;
  onCellChange: (rowId: string, columnKey: string, value: MarketingTrackerCellValue) => void;
  onDeleteRow: (rowId: string) => void;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-text-secondary md:hidden">
        No rows yet. Tap &ldquo;Add row&rdquo; to create one.
      </div>
    );
  }

  const titleCol = columns[0];
  const previewCols = columns.slice(1, 4).filter((col) => !isContactFlagColumn(col));
  const contactCol = columns.find((col) => isContactFlagColumn(col));

  return (
    <div className="space-y-2.5 md:hidden">
      {rows.map((row, index) => {
        const expanded = expandedRowId === row.id;
        const titleText = titleCol ? cellDisplayValue(titleCol, row.values[titleCol.key]) : "";
        const reached = contactCol ? isTruthyFlag(row.values[contactCol.key]) : null;
        return (
          <div key={row.id} className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            <button
              type="button"
              onClick={() => onToggleExpand(row.id)}
              aria-expanded={expanded}
              className="flex min-h-14 w-full items-center justify-between gap-3 p-3.5 text-left transition-colors active:bg-muted/50"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-semibold text-text-primary">
                    {titleText || `Row #${index + 1}`}
                  </p>
                  {reached !== null ? (
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                        reached
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-amber-50 text-amber-800",
                      )}
                    >
                      {reached ? "Reached" : "Pending"}
                    </span>
                  ) : null}
                </div>
                {previewCols.length > 0 ? (
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-text-secondary">
                    {previewCols.map((col) => {
                      const text = cellDisplayValue(col, row.values[col.key]);
                      if (!text) return null;
                      if (isLinkColumn(col) && looksLikeHttpUrl(text)) {
                        return (
                          <span key={col.id} className="truncate font-medium text-primary">
                            Map link
                          </span>
                        );
                      }
                      return (
                        <span key={col.id} className="truncate">
                          <span className="font-medium">{col.label}:</span> {text}
                        </span>
                      );
                    })}
                  </div>
                ) : null}
              </div>
              <span className="inline-flex min-h-9 shrink-0 items-center rounded-lg border border-border bg-background px-3 text-xs font-medium text-text-primary">
                {expanded ? "Done" : canWrite ? "Edit" : "View"}
              </span>
            </button>
            {expanded ? (
              <div className="space-y-3 border-t border-border px-3.5 py-3.5">
                {columns.map((column) => (
                  <div key={column.id} className="space-y-1">
                    <label className="block text-xs font-medium text-text-secondary">
                      {column.label}
                    </label>
                    <div className="rounded-lg border border-border bg-background">
                      <TrackerCellEditor
                        column={column}
                        value={row.values[column.key]}
                        disabled={!canWrite}
                        onChange={(val) => onCellChange(row.id, column.key, val)}
                      />
                    </div>
                  </div>
                ))}
                {canWrite ? (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => onDeleteRow(row.id)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete row
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export default function MarketingTrackerPage() {
  const { can, loading: permsLoading } = useAdminPermissions();
  const canRead = can("marketing_tracker:read");
  const canWrite = can("marketing_tracker:write");

  const [sheets, setSheets] = useState<MarketingTrackerSheet[]>([]);
  const [activeSheetId, setActiveSheetId] = useState<string | null>(null);
  const [columns, setColumns] = useState<MarketingTrackerColumn[]>([]);
  const [rows, setRows] = useState<MarketingTrackerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [contactFilter, setContactFilter] = useState<"all" | "reached" | "pending">("all");
  const [unsavedCount, setUnsavedCount] = useState(0);
  const [dirtyKeys, setDirtyKeys] = useState<Set<string>>(() => new Set());

  const [columnWidths, setColumnWidths] = useState<Record<string, number>>({});
  const [focusRowId, setFocusRowId] = useState<string | null>(null);

  const [addColOpen, setAddColOpen] = useState(false);
  const [newColLabel, setNewColLabel] = useState("");
  const [newColType, setNewColType] = useState<MarketingTrackerColumnType>("text");
  const [savingCol, setSavingCol] = useState(false);

  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [newSheetName, setNewSheetName] = useState("");
  const [savingSheet, setSavingSheet] = useState(false);

  const [renamingSheetId, setRenamingSheetId] = useState<string | null>(null);
  const [renameSheetDraft, setRenameSheetDraft] = useState("");

  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [mobileMode, setMobileMode] = useState<MobileAddLeadMode>("cold_call");
  const [mobileView, setMobileView] = useState<"sheet" | "cards">("sheet");
  const [coldCallOpen, setColdCallOpen] = useState(false);
  const [coldCallSaving, setColdCallSaving] = useState(false);
  const [expandedMobileRowId, setExpandedMobileRowId] = useState<string | null>(null);

  const rowClientKeysRef = useRef<Map<string, string>>(new Map());
  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const pendingPatchesRef = useRef<Map<string, Record<string, MarketingTrackerCellValue>>>(
    new Map(),
  );
  const rowPatchChainsRef = useRef<Map<string, Promise<void>>>(new Map());
  const widthTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const rowsRef = useRef<MarketingTrackerRow[]>([]);

  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  useEffect(() => {
    setMobileMode(readMobileAddLeadMode());
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setMobileView("cards");
    }
  }, []);

  const getRowClientKey = (rowId: string): string => {
    const existing = rowClientKeysRef.current.get(rowId);
    if (existing) return existing;
    rowClientKeysRef.current.set(rowId, rowId);
    return rowId;
  };

  const syncUnsavedCount = useCallback(() => {
    const next = new Set<string>();
    for (const key of saveTimersRef.current.keys()) next.add(key);
    for (const [rowId, patch] of pendingPatchesRef.current.entries()) {
      for (const columnKey of Object.keys(patch)) next.add(cellSaveTimerKey(rowId, columnKey));
    }
    setDirtyKeys(next);
    setUnsavedCount(next.size);
  }, []);

  const enqueueRowPatch = useCallback(
    (rowId: string, patch: Record<string, MarketingTrackerCellValue>) => {
      if (isLocalId(rowId) || isPhantomRowId(rowId)) return Promise.resolve();
      const prev = rowPatchChainsRef.current.get(rowId) ?? Promise.resolve();
      const next = prev
        .catch(() => undefined)
        .then(async () => {
          const res = await adminFetch(`/api/admin/marketing-tracker/rows/${rowId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ values: patch }),
          });
          if (!res.ok) {
            const payload = (await res.json().catch(() => ({}))) as { error?: string };
            setError(payload.error || "Failed to save cell change");
            return;
          }
          const payload = (await res.json()) as { row?: MarketingTrackerRow };
          if (payload.row) {
            const saved = payload.row;
            setRows((curr) =>
              curr.map((r) => (r.id === rowId ? mergeSavedRowWithLocalValues(saved, r) : r)),
            );
          }
        })
        .finally(() => {
          if (rowPatchChainsRef.current.get(rowId) === next) {
            rowPatchChainsRef.current.delete(rowId);
          }
          syncUnsavedCount();
        });
      rowPatchChainsRef.current.set(rowId, next);
      return next;
    },
    [syncUnsavedCount],
  );

  const flushPendingSaves = useCallback(async () => {
    for (const timer of saveTimersRef.current.values()) {
      clearTimeout(timer);
    }
    saveTimersRef.current.clear();

    const entries = [...pendingPatchesRef.current.entries()];
    pendingPatchesRef.current.clear();
    syncUnsavedCount();

    await Promise.all(entries.map(([rowId, patch]) => enqueueRowPatch(rowId, patch)));
    await Promise.all([...rowPatchChainsRef.current.values()]);
  }, [enqueueRowPatch, syncUnsavedCount]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (saveTimersRef.current.size > 0 || pendingPatchesRef.current.size > 0) {
        void flushPendingSaves();
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") {
        void flushPendingSaves();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [flushPendingSaves]);

  const loadWorkspace = useCallback(async (sheetId?: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const qs = sheetId ? `?sheet_id=${encodeURIComponent(sheetId)}` : "";
      const res = await adminFetch(`/api/admin/marketing-tracker${qs}`);
      const payload = (await res.json()) as {
        sheets?: MarketingTrackerSheet[];
        active_sheet_id?: string;
        columns?: MarketingTrackerColumn[];
        rows?: MarketingTrackerRow[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || "Failed to load marketing tracker");
      }
      setSheets(payload.sheets ?? []);
      setActiveSheetId(payload.active_sheet_id ?? null);
      const nextCols = payload.columns ?? [];
      setColumns(nextCols);
      setRows(payload.rows ?? []);
      const widthMap: Record<string, number> = {};
      for (const col of nextCols) {
        widthMap[col.id] = resolveColumnWidthPx(col);
      }
      setColumnWidths(widthMap);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load marketing tracker");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!permsLoading && canRead) {
      void loadWorkspace();
    }
  }, [permsLoading, canRead, loadWorkspace]);

  const scheduleCellSave = useCallback(
    (rowId: string, columnKey: string, value: MarketingTrackerCellValue) => {
      const existingPatch = pendingPatchesRef.current.get(rowId) ?? {};
      pendingPatchesRef.current.set(rowId, { ...existingPatch, [columnKey]: value });

      const timerKey = cellSaveTimerKey(rowId, columnKey);
      const prevTimer = saveTimersRef.current.get(timerKey);
      if (prevTimer) clearTimeout(prevTimer);

      const timer = setTimeout(() => {
        saveTimersRef.current.delete(timerKey);
        const batch = pendingPatchesRef.current.get(rowId);
        if (!batch) {
          syncUnsavedCount();
          return;
        }
        pendingPatchesRef.current.delete(rowId);
        syncUnsavedCount();
        void enqueueRowPatch(rowId, batch);
      }, 400);

      saveTimersRef.current.set(timerKey, timer);
      syncUnsavedCount();
    },
    [enqueueRowPatch, syncUnsavedCount],
  );

  const promotePhantomRow = useCallback(
    async (columnKey: string, value: MarketingTrackerCellValue) => {
      if (!activeSheetId || !canWrite) return;
      if (value === "" || value === null || value === false) return;

      const localId = createLocalId();
      const now = new Date().toISOString();
      const optimistic: MarketingTrackerRow = {
        id: localId,
        sheet_id: activeSheetId,
        position: rowsRef.current.length + 1,
        values: { [columnKey]: value },
        created_at: now,
        updated_at: now,
      };
      rowClientKeysRef.current.set(localId, localId);
      setRows((prev) => [...prev, optimistic]);

      try {
        const createRes = await adminFetch("/api/admin/marketing-tracker/rows", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sheet_id: activeSheetId }),
        });
        const createPayload = (await createRes.json()) as {
          row?: MarketingTrackerRow;
          error?: string;
        };
        if (!createRes.ok || !createPayload.row) {
          throw new Error(createPayload.error || "Failed to add row");
        }
        const savedRow = createPayload.row;
        rowClientKeysRef.current.set(savedRow.id, localId);

        const localSnapshot = rowsRef.current.find((r) => r.id === localId);
        const valuesToPersist = localSnapshot ? localSnapshot.values : { [columnKey]: value };

        setRows((prev) =>
          prev.map((r) =>
            r.id === localId ? mergeSavedRowWithLocalValues(savedRow, r) : r,
          ),
        );
        await enqueueRowPatch(savedRow.id, valuesToPersist);
      } catch (err: unknown) {
        setRows((prev) => prev.filter((r) => r.id !== localId));
        setError(err instanceof Error ? err.message : "Failed to add row");
      }
    },
    [activeSheetId, canWrite, enqueueRowPatch],
  );

  const handleCellChange = useCallback(
    (rowId: string, columnKey: string, value: MarketingTrackerCellValue) => {
      if (!canWrite) return;
      if (isPhantomRowId(rowId)) {
        void promotePhantomRow(columnKey, value);
        return;
      }
      setRows((prev) =>
        prev.map((row) =>
          row.id === rowId ? { ...row, values: { ...row.values, [columnKey]: value } } : row,
        ),
      );
      if (!isLocalId(rowId)) {
        scheduleCellSave(rowId, columnKey, value);
      }
    },
    [canWrite, promotePhantomRow, scheduleCellSave],
  );

  const handleInsertRow = useCallback(
    async (opts?: { afterRowId?: string; atStart?: boolean; expandOnMobile?: boolean }) => {
      if (!activeSheetId || !canWrite) return;
      setError(null);
      try {
        const res = await adminFetch("/api/admin/marketing-tracker/rows", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sheet_id: activeSheetId,
            after_row_id: opts?.afterRowId ?? null,
            at_start: Boolean(opts?.atStart),
          }),
        });
        const payload = (await res.json()) as { row?: MarketingTrackerRow; error?: string };
        if (!res.ok || !payload.row) {
          throw new Error(payload.error || "Failed to add row");
        }
        const created = payload.row;
        setRows((prev) => {
          if (opts?.atStart) {
            return [created, ...prev.map((r) => ({ ...r, position: r.position + 1 }))];
          }
          if (opts?.afterRowId) {
            const idx = prev.findIndex((r) => r.id === opts.afterRowId);
            if (idx >= 0) {
              const next = [...prev];
              next.splice(idx + 1, 0, created);
              return next;
            }
          }
          return [...prev, created];
        });
        setFocusRowId(created.id);
        if (opts?.expandOnMobile) {
          setExpandedMobileRowId(created.id);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Failed to add row");
      }
    },
    [activeSheetId, canWrite],
  );

  const handleColdCallSave = useCallback(
    async (values: Record<string, MarketingTrackerCellValue>): Promise<boolean> => {
      if (!activeSheetId || !canWrite) return false;
      setColdCallSaving(true);
      setError(null);
      try {
        const createRes = await adminFetch("/api/admin/marketing-tracker/rows", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sheet_id: activeSheetId, at_start: true }),
        });
        const createPayload = (await createRes.json()) as {
          row?: MarketingTrackerRow;
          error?: string;
        };
        if (!createRes.ok || !createPayload.row) {
          throw new Error(createPayload.error || "Failed to create row");
        }
        const created = createPayload.row;
        const patchRes = await adminFetch(`/api/admin/marketing-tracker/rows/${created.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ values }),
        });
        const patchPayload = (await patchRes.json()) as {
          row?: MarketingTrackerRow;
          error?: string;
        };
        if (!patchRes.ok || !patchPayload.row) {
          throw new Error(patchPayload.error || "Failed to save row values");
        }
        const saved = patchPayload.row;
        setRows((prev) => [saved, ...prev.map((r) => ({ ...r, position: r.position + 1 }))]);
        return true;
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Failed to save row");
        return false;
      } finally {
        setColdCallSaving(false);
      }
    },
    [activeSheetId, canWrite],
  );

  const handleColumnResize = useCallback((columnId: string, nextWidth: number) => {
    setColumnWidths((prev) => ({ ...prev, [columnId]: nextWidth }));
    const prevTimer = widthTimersRef.current.get(columnId);
    if (prevTimer) clearTimeout(prevTimer);
    const timer = setTimeout(() => {
      widthTimersRef.current.delete(columnId);
      void adminFetch(`/api/admin/marketing-tracker/columns/${columnId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ width_px: nextWidth }),
      });
    }, 300);
    widthTimersRef.current.set(columnId, timer);
  }, []);

  const handleColumnRename = useCallback(async (columnId: string, nextLabel: string) => {
    setColumns((prev) => prev.map((c) => (c.id === columnId ? { ...c, label: nextLabel } : c)));
    const res = await adminFetch(`/api/admin/marketing-tracker/columns/${columnId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: nextLabel }),
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      setError(payload.error || "Failed to rename column");
    }
  }, []);

  const handleAddColumn = async () => {
    const label = newColLabel.trim();
    if (!label || !activeSheetId) return;
    setSavingCol(true);
    setError(null);
    try {
      const res = await adminFetch("/api/admin/marketing-tracker/columns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sheet_id: activeSheetId,
          label,
          column_type: newColType,
        }),
      });
      const payload = (await res.json()) as {
        column?: MarketingTrackerColumn;
        error?: string;
      };
      if (!res.ok || !payload.column) {
        throw new Error(payload.error || "Failed to add column");
      }
      const created = payload.column;
      setColumns((prev) => [...prev, created]);
      setColumnWidths((prev) => ({ ...prev, [created.id]: resolveColumnWidthPx(created) }));
      setNewColLabel("");
      setNewColType("text");
      setAddColOpen(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to add column");
    } finally {
      setSavingCol(false);
    }
  };

  const handleAddSheet = async () => {
    setSavingSheet(true);
    setError(null);
    try {
      await flushPendingSaves();
      const res = await adminFetch("/api/admin/marketing-tracker/sheets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newSheetName.trim() || undefined }),
      });
      const payload = (await res.json()) as {
        sheet?: MarketingTrackerSheet;
        columns?: MarketingTrackerColumn[];
        rows?: MarketingTrackerRow[];
        error?: string;
      };
      if (!res.ok || !payload.sheet) {
        throw new Error(payload.error || "Failed to create sheet");
      }
      const created = payload.sheet;
      const nextCols = payload.columns ?? [];
      const nextRows = payload.rows ?? [];
      const widthMap: Record<string, number> = {};
      for (const col of nextCols) {
        widthMap[col.id] = resolveColumnWidthPx(col);
      }
      setSheets((prev) => [...prev, created]);
      setActiveSheetId(created.id);
      setColumns(nextCols);
      setRows(nextRows);
      setColumnWidths(widthMap);
      setSearch("");
      setNewSheetName("");
      setAddSheetOpen(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to create sheet");
    } finally {
      setSavingSheet(false);
    }
  };

  const handleSwitchSheet = async (sheetId: string) => {
    if (sheetId === activeSheetId) return;
    const draft = readColdCallDraft(activeSheetId);
    if (Object.keys(draft).length > 0 && !window.confirm("Switch sheet and discard mobile draft?")) {
      return;
    }
    clearColdCallDraft(activeSheetId);
    await flushPendingSaves();
    setSearch("");
    setExpandedMobileRowId(null);
    await loadWorkspace(sheetId);
  };

  const handleCommitSheetRename = async (sheetId: string) => {
    const trimmed = renameSheetDraft.trim();
    setRenamingSheetId(null);
    const current = sheets.find((s) => s.id === sheetId);
    if (!trimmed || !current || trimmed === current.name) return;

    setSheets((prev) => prev.map((s) => (s.id === sheetId ? { ...s, name: trimmed } : s)));
    const res = await adminFetch(`/api/admin/marketing-tracker/sheets/${sheetId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: trimmed }),
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      setError(payload.error || "Failed to rename sheet");
      setSheets((prev) => prev.map((s) => (s.id === sheetId ? current : s)));
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setError(null);
    try {
      if (pendingDelete.kind === "row") {
        const res = await adminFetch(`/api/admin/marketing-tracker/rows/${pendingDelete.id}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || "Failed to delete row");
        }
        setRows((prev) => prev.filter((r) => r.id !== pendingDelete.id));
        if (expandedMobileRowId === pendingDelete.id) setExpandedMobileRowId(null);
      } else if (pendingDelete.kind === "column") {
        const col = columns.find((c) => c.id === pendingDelete.id);
        const res = await adminFetch(`/api/admin/marketing-tracker/columns/${pendingDelete.id}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || "Failed to delete column");
        }
        setColumns((prev) => prev.filter((c) => c.id !== pendingDelete.id));
        if (col) {
          setRows((prev) =>
            prev.map((r) => ({ ...r, values: stripColumnKeyFromValues(r.values, col.key) })),
          );
        }
      } else if (pendingDelete.kind === "sheet") {
        const res = await adminFetch(`/api/admin/marketing-tracker/sheets/${pendingDelete.id}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || "Failed to delete sheet");
        }
        const remaining = sheets.filter((s) => s.id !== pendingDelete.id);
        setSheets(remaining);
        if (activeSheetId === pendingDelete.id && remaining[0]) {
          await loadWorkspace(remaining[0].id);
        }
      }
      setPendingDelete(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  };

  const analytics = useMemo(() => computeSheetAnalytics(columns, rows), [columns, rows]);

  const contactColumnKey = useMemo(() => {
    const col = columns.find((c) => isContactFlagColumn(c));
    return col?.key ?? null;
  }, [columns]);

  const phoneColumnIndex = useMemo(
    () => columns.findIndex((column) => isPhoneColumn(column)),
    [columns],
  );

  const stickyOffsets = useMemo(() => {
    const offsets: Record<string, number> = {};
    let left = 40;
    columns.forEach((column, index) => {
      const sticky =
        isNameColumn(column, index) || (phoneColumnIndex >= 0 && index === phoneColumnIndex);
      if (!sticky) return;
      offsets[column.id] = left;
      left += columnWidths[column.id] ?? resolveColumnWidthPx(column);
    });
    return offsets;
  }, [columns, columnWidths, phoneColumnIndex]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (contactFilter !== "all" && contactColumnKey) {
        const reached = isTruthyFlag(row.values[contactColumnKey]);
        if (contactFilter === "reached" && !reached) return false;
        if (contactFilter === "pending" && reached) return false;
      }
      if (!q) return true;
      return columns.some((col) =>
        cellDisplayValue(col, row.values[col.key]).toLowerCase().includes(q),
      );
    });
  }, [rows, columns, search, contactFilter, contactColumnKey]);

  const navigateCell = useCallback(
    (rowId: string, columnKey: string, direction: "next" | "prev" | "down" | "up") => {
      const rowIndex = filteredRows.findIndex((row) => row.id === rowId);
      const colIndex = columns.findIndex((column) => column.key === columnKey);
      if (rowIndex < 0 || colIndex < 0) return;

      let nextRow = rowIndex;
      let nextCol = colIndex;
      if (direction === "next") {
        nextCol += 1;
        if (nextCol >= columns.length) {
          nextCol = 0;
          nextRow += 1;
        }
      } else if (direction === "prev") {
        nextCol -= 1;
        if (nextCol < 0) {
          nextCol = columns.length - 1;
          nextRow -= 1;
        }
      } else if (direction === "down") {
        nextRow += 1;
      } else {
        nextRow -= 1;
      }

      const targetRow = filteredRows[nextRow];
      const targetCol = columns[nextCol];
      if (!targetRow || !targetCol) return;
      const selector = `[data-mt-cell="${targetRow.id}:${targetCol.key}"]`;
      const el = document.querySelector<HTMLElement>(selector);
      if (el) {
        el.focus();
        return;
      }
      setFocusRowId(targetRow.id);
      window.setTimeout(() => {
        document.querySelector<HTMLElement>(selector)?.focus();
      }, 0);
    },
    [columns, filteredRows],
  );

  if (!permsLoading && !canRead) {
    return (
      <>
        <AdminPageHeader title="Marketing Tracker" />
        <AdminErrorAlert message="You need marketing_tracker:read permission to view this page." />
      </>
    );
  }

  return (
    <>
      <AdminPageHeader
        title="Marketing Tracker"
        description="Call next lead, mark reached, capture the follow-up."
        actions={
          canWrite ? (
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
              <button
                type="button"
                onClick={() => setAddColOpen(true)}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-text-primary hover:bg-muted sm:min-h-9"
              >
                <Plus className="h-3.5 w-3.5" />
                Column
              </button>
              <button
                type="button"
                disabled={columns.length === 0}
                onClick={() => {
                  if (typeof window !== "undefined" && window.innerWidth < 768 && mobileMode === "cold_call") {
                    setColdCallOpen(true);
                  } else {
                    void handleInsertRow({
                      atStart: typeof window !== "undefined" && window.innerWidth < 768,
                      expandOnMobile: true,
                    });
                  }
                }}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9"
              >
                <Plus className="h-3.5 w-3.5" />
                Add lead
              </button>
            </div>
          ) : null
        }
      />

      <div className="space-y-3 pb-24 sm:pb-20">
        {error ? <AdminErrorAlert message={error} /> : null}

        {unsavedCount > 0 ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
            Saving changes ({unsavedCount} pending)… keep this tab open until done.
          </div>
        ) : null}

        {!loading && columns.length > 0 ? (
          <div className="rounded-xl border border-border bg-card p-3 shadow-sm sm:p-3.5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex min-w-0 flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="w-full sm:max-w-sm">
                  <AdminSearchInput
                    value={search}
                    onChange={setSearch}
                    placeholder="Search leads, phones, notes…"
                  />
                </div>
                {analytics.hasContacted ? (
                  <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
                    {(
                      [
                        { id: "all", label: "All" },
                        { id: "reached", label: "Reached" },
                        { id: "pending", label: "Pending" },
                      ] as const
                    ).map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setContactFilter(option.id)}
                        className={cn(
                          "min-h-8 rounded-md px-2.5 text-xs font-semibold transition-colors",
                          contactFilter === option.id
                            ? "bg-card text-text-primary shadow-sm"
                            : "text-text-secondary hover:text-text-primary",
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setContactFilter("all")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium transition-colors",
                    contactFilter === "all"
                      ? "bg-muted text-text-primary ring-1 ring-border"
                      : "bg-muted/70 text-text-secondary hover:bg-muted",
                  )}
                >
                  <span className="tabular-nums text-text-primary">{analytics.total}</span> leads
                </button>
                {analytics.hasContacted ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setContactFilter("reached")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium transition-colors",
                        contactFilter === "reached"
                          ? "bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300"
                          : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100",
                      )}
                    >
                      <span className="tabular-nums">{analytics.contacted}</span>
                      reached ({analytics.contactRate}%)
                    </button>
                    <button
                      type="button"
                      onClick={() => setContactFilter("pending")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium transition-colors",
                        contactFilter === "pending"
                          ? "bg-amber-100 text-amber-900 ring-1 ring-amber-300"
                          : "bg-amber-50 text-amber-800 hover:bg-amber-100",
                      )}
                    >
                      <span className="tabular-nums">{analytics.pendingContact}</span> to call
                    </button>
                  </>
                ) : null}
                {analytics.hasOnboarded ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary">
                    <span className="tabular-nums">{analytics.onboarded}</span>
                    onboarded ({analytics.onboardRate}%)
                  </span>
                ) : null}
                {analytics.hasAssignee && analytics.unassigned > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 font-medium text-text-secondary">
                    <span className="tabular-nums text-text-primary">{analytics.unassigned}</span>
                    unassigned
                  </span>
                ) : null}
                {search.trim() || contactFilter !== "all" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 font-medium text-text-secondary">
                    Showing <span className="tabular-nums text-text-primary">{filteredRows.length}</span>
                  </span>
                ) : null}
              </div>
            </div>
            <div className="mt-3 flex flex-col gap-2.5 md:hidden">
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/40 p-1">
                {(["sheet", "cards"] as const).map((view) => (
                  <button
                    key={view}
                    type="button"
                    onClick={() => setMobileView(view)}
                    className={cn(
                      "min-h-10 rounded-lg px-3 py-2 text-xs font-semibold capitalize transition-colors",
                      mobileView === view
                        ? "bg-card text-text-primary shadow-sm"
                        : "text-text-secondary hover:text-text-primary",
                    )}
                  >
                    {view}
                  </button>
                ))}
              </div>
              {canWrite && mobileView === "cards" ? (
                <MobileAddLeadModePicker
                  mode={mobileMode}
                  onChange={(next) => {
                    setMobileMode(next);
                    writeMobileAddLeadMode(next);
                  }}
                />
              ) : null}
            </div>
          </div>
        ) : null}

        {!loading && analytics.hasAssignee && analytics.assignees.length > 0 ? (
          <AssigneeBreakdownPanel assignees={analytics.assignees} />
        ) : null}

        {loading ? (
          <AdminLoadingRow label="Loading sheet…" />
        ) : columns.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-muted text-text-secondary">
              <Table2 className="h-5 w-5" />
            </div>
            <h2 className="font-heading text-base font-semibold text-text-primary">
              Set up this sheet
            </h2>
            <p className="mt-1 max-w-sm text-sm text-text-secondary">
              Start with Name, Phone, Location, and Reached Out — then add leads as you call.
            </p>
            {canWrite ? (
              <button
                type="button"
                onClick={() => setAddColOpen(true)}
                className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-medium text-white hover:bg-primary/90"
              >
                <Plus className="h-3.5 w-3.5" />
                Add column
              </button>
            ) : null}
          </div>
        ) : (
          <>
            <div
              className={cn(
                "overflow-hidden rounded-xl border border-border bg-card shadow-sm",
                mobileView === "cards" ? "hidden md:block" : "block",
              )}
            >
              <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/30 px-3 py-2">
                <p className="text-xs font-medium text-text-secondary">
                  {filteredRows.length === 0
                    ? "No matching leads"
                    : `${filteredRows.length} lead${filteredRows.length === 1 ? "" : "s"}`}
                </p>
                {canWrite ? (
                  <p className="hidden text-[11px] text-text-hint sm:block">
                    Tab / Enter moves · Esc exits · amber dot = saving
                  </p>
                ) : null}
              </div>
              <div className="max-h-[65dvh] overflow-auto overscroll-x-contain md:max-h-[calc(100vh-15rem)]">
                <table className="w-max min-w-full table-fixed border-collapse">
                  <thead className="sticky top-0 z-20">
                    <tr>
                      <th className="sticky left-0 z-30 w-10 min-w-10 border-b border-r border-border bg-muted px-1 py-2.5 text-center text-[11px] font-semibold text-text-secondary">
                        #
                      </th>
                      {columns.map((column, colIndex) => (
                        <ColumnHeader
                          key={column.id}
                          column={column}
                          widthPx={columnWidths[column.id] ?? resolveColumnWidthPx(column)}
                          sticky={column.id in stickyOffsets}
                          stickyLeft={stickyOffsets[column.id]}
                          canWrite={canWrite}
                          onResize={handleColumnResize}
                          onRename={(id, label) => void handleColumnRename(id, label)}
                          onDelete={(c) =>
                            setPendingDelete({ kind: "column", id: c.id, label: c.label })
                          }
                        />
                      ))}
                      {canWrite ? (
                        <th className="w-11 min-w-11 border-b border-border bg-muted/60 px-1 py-2 text-center md:w-10 md:min-w-10">
                          <button
                            type="button"
                            onClick={() => setAddColOpen(true)}
                            title="Add column"
                            aria-label="Add column"
                            className="inline-flex h-8 w-8 items-center justify-center rounded text-text-secondary hover:bg-background hover:text-text-primary md:h-6 md:w-6"
                          >
                            <Plus className="h-4 w-4 md:h-3.5 md:w-3.5" />
                          </button>
                        </th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={columns.length + (canWrite ? 2 : 1)}
                          className="px-4 py-12 text-center text-sm text-text-secondary"
                        >
                          No leads match this search or filter.
                        </td>
                      </tr>
                    ) : null}
                    {filteredRows.map((row, rowIndex) => (
                      <tr
                        key={getRowClientKey(row.id)}
                        className="group border-b border-border last:border-b-0 odd:bg-card even:bg-muted/15 hover:bg-primary/[0.04]"
                      >
                        <td
                          className={cn(
                            "sticky left-0 z-10 w-10 border-r border-border px-1 text-center text-xs tabular-nums text-text-secondary",
                            rowIndex % 2 === 0 ? "bg-card" : "bg-muted/15",
                            "group-hover:bg-primary/[0.04]",
                          )}
                        >
                          <div className="relative flex h-11 items-center justify-center md:h-9">
                            <span className={cn(canWrite && "md:group-hover:hidden")}>
                              {rowIndex + 1}
                            </span>
                            {canWrite ? (
                              <button
                                type="button"
                                onClick={() => void handleInsertRow({ afterRowId: row.id })}
                                title="Insert row below"
                                aria-label="Insert row below"
                                className="hidden h-6 w-6 items-center justify-center rounded text-primary hover:bg-primary/10 md:group-hover:inline-flex"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </td>
                        {columns.map((column, colIndex) => {
                          const widthPx = columnWidths[column.id] ?? resolveColumnWidthPx(column);
                          const stickyLeft = stickyOffsets[column.id];
                          const isSticky = stickyLeft !== undefined;
                          return (
                            <td
                              key={column.id}
                              style={{
                                width: widthPx,
                                minWidth: widthPx,
                                maxWidth: widthPx,
                                ...(isSticky ? { left: stickyLeft } : null),
                              }}
                              className={cn(
                                "border-r border-border p-0 align-top",
                                isSticky &&
                                  cn(
                                    "md:sticky md:z-10 md:shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]",
                                    rowIndex % 2 === 0 ? "md:bg-card" : "md:bg-muted/15",
                                    "md:group-hover:bg-primary/[0.04]",
                                  ),
                              )}
                            >
                              <TrackerCellEditor
                                column={column}
                                value={row.values[column.key]}
                                disabled={!canWrite}
                                autoFocus={focusRowId === row.id && colIndex === 0}
                                dirty={dirtyKeys.has(cellSaveTimerKey(row.id, column.key))}
                                nav={
                                  canWrite
                                    ? {
                                        rowId: row.id,
                                        columnKey: column.key,
                                        onNavigate: (direction) =>
                                          navigateCell(row.id, column.key, direction),
                                      }
                                    : undefined
                                }
                                onChange={(val) => handleCellChange(row.id, column.key, val)}
                                onBlur={() => {
                                  if (focusRowId === row.id) setFocusRowId(null);
                                }}
                              />
                            </td>
                          );
                        })}
                        {canWrite ? (
                          <td className="w-11 px-1 text-center align-middle md:w-10">
                            <button
                              type="button"
                              onClick={() => setPendingDelete({ kind: "row", id: row.id })}
                              aria-label="Delete row"
                              className="inline-flex h-9 w-9 items-center justify-center rounded text-text-secondary opacity-100 transition-opacity hover:bg-red-50 hover:text-red-600 md:h-7 md:w-7 md:opacity-0 md:group-hover:opacity-100"
                            >
                              <Trash2 className="h-4 w-4 md:h-3.5 md:w-3.5" />
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    ))}

                    {canWrite && !search.trim() && contactFilter === "all" ? (
                      <tr className="bg-muted/20">
                        <td className="sticky left-0 z-10 w-10 border-r border-border bg-muted/20 px-1 text-center text-xs text-text-secondary">
                          +
                        </td>
                        {columns.map((column, colIndex) => {
                          const widthPx = columnWidths[column.id] ?? resolveColumnWidthPx(column);
                          return (
                            <td
                              key={column.id}
                              style={{ width: widthPx, minWidth: widthPx, maxWidth: widthPx }}
                              className={cn(
                                "border-r border-border p-0 align-top",
                                colIndex === 0 &&
                                  "md:sticky md:left-10 md:z-10 md:bg-muted/20 md:shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]",
                              )}
                            >
                              <TrackerCellEditor
                                column={column}
                                value={undefined}
                                disabled={!canWrite}
                                onChange={(val) => handleCellChange(PHANTOM_ROW_ID, column.key, val)}
                              />
                            </td>
                          );
                        })}
                        <td className="w-11 md:w-10" />
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>

            {mobileView === "cards" ? (
              <MobileLeadCards
                columns={columns}
                rows={filteredRows}
                canWrite={canWrite}
                expandedRowId={expandedMobileRowId}
                onToggleExpand={(rowId) =>
                  setExpandedMobileRowId((prev) => (prev === rowId ? null : rowId))
                }
                onCellChange={handleCellChange}
                onDeleteRow={(rowId) => setPendingDelete({ kind: "row", id: rowId })}
              />
            ) : null}
          </>
        )}
      </div>

      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-card/95 px-3 py-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(0,0,0,0.04)] backdrop-blur sm:px-4 lg:left-[var(--admin-sidebar-width,16rem)]">
        <div className="flex items-center gap-1 overflow-x-auto">
          {sheets.map((sheet) => {
            const active = sheet.id === activeSheetId;
            const renaming = renamingSheetId === sheet.id;
            return (
              <div
                key={sheet.id}
                className={cn(
                  "group inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition-colors md:min-h-7 md:px-2.5",
                  active
                    ? "border-primary bg-primary text-white shadow-sm"
                    : "border-border bg-background text-text-secondary hover:bg-muted hover:text-text-primary",
                )}
              >
                {renaming ? (
                  <input
                    type="text"
                    value={renameSheetDraft}
                    autoFocus
                    onChange={(e) => setRenameSheetDraft(e.target.value)}
                    onBlur={() => void handleCommitSheetRename(sheet.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleCommitSheetRename(sheet.id);
                      if (e.key === "Escape") setRenamingSheetId(null);
                    }}
                    className="w-28 rounded border border-primary bg-card px-1.5 py-0.5 text-base text-text-primary focus:outline-none md:text-xs"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSwitchSheet(sheet.id)}
                    onDoubleClick={() => {
                      if (!canWrite) return;
                      setRenamingSheetId(sheet.id);
                      setRenameSheetDraft(sheet.name);
                    }}
                    className="max-w-36 truncate py-0.5"
                  >
                    {sheet.name}
                  </button>
                )}
                {canWrite && !renaming ? (
                  <div className={cn("items-center gap-0.5", active ? "flex" : "hidden md:flex")}>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingSheetId(sheet.id);
                        setRenameSheetDraft(sheet.name);
                      }}
                      aria-label={`Rename ${sheet.name}`}
                      className={cn(
                        "inline-flex h-7 w-7 items-center justify-center rounded opacity-80 hover:opacity-100 md:h-5 md:w-5",
                        active ? "hover:bg-white/15" : "hover:bg-background",
                      )}
                    >
                      <Pencil className="h-3.5 w-3.5 md:h-3 md:w-3" />
                    </button>
                    {sheets.length > 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({ kind: "sheet", id: sheet.id, name: sheet.name })
                        }
                        aria-label={`Delete ${sheet.name}`}
                        className={cn(
                          "inline-flex h-7 w-7 items-center justify-center rounded opacity-80 hover:opacity-100 md:h-5 md:w-5",
                          active
                            ? "hover:bg-white/15"
                            : "hover:bg-red-50 hover:text-red-600",
                        )}
                      >
                        <Trash2 className="h-3.5 w-3.5 md:h-3 md:w-3" />
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
          {canWrite ? (
            <button
              type="button"
              onClick={() => {
                setNewSheetName(`Sheet ${sheets.length + 1}`);
                setAddSheetOpen(true);
              }}
              aria-label="Add sheet"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-dashed border-border text-text-secondary hover:bg-muted hover:text-text-primary md:h-8 md:w-8"
            >
              <Plus className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Add column modal */}
      <AdminModal
        open={addColOpen}
        title="Add column"
        onClose={() => setAddColOpen(false)}
        footer={
          <AdminModalFooter
            onCancel={() => setAddColOpen(false)}
            onSave={() => void handleAddColumn()}
            saving={savingCol}
            disabled={!newColLabel.trim()}
            saveLabel="Add column"
          />
        }
      >
        <div className="space-y-4">
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-text-primary">Column name</span>
            <input
              type="text"
              value={newColLabel}
              autoFocus
              placeholder="e.g. Gym Name, Phone, Contacted"
              onChange={(e) => setNewColLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newColLabel.trim()) void handleAddColumn();
              }}
              className="h-11 w-full rounded-lg border border-border bg-background px-3 text-base text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/40 sm:h-10 sm:text-sm"
            />
          </label>
          <div className="space-y-1.5 text-sm">
            <span className="block font-medium text-text-primary">Type</span>
            <div className="grid grid-cols-3 gap-2">
              {COLUMN_TYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setNewColType(opt.value)}
                  className={cn(
                    "h-11 rounded-lg border text-xs font-medium transition-colors sm:h-10",
                    newColType === opt.value
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background text-text-secondary hover:bg-muted",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </AdminModal>

      {/* Add sheet modal */}
      <AdminModal
        open={addSheetOpen}
        title="New sheet"
        onClose={() => setAddSheetOpen(false)}
        footer={
          <AdminModalFooter
            onCancel={() => setAddSheetOpen(false)}
            onSave={() => void handleAddSheet()}
            saving={savingSheet}
            saveLabel="Create sheet"
          />
        }
      >
        <label className="block space-y-1.5 text-sm">
          <span className="font-medium text-text-primary">Sheet name</span>
          <input
            type="text"
            value={newSheetName}
            autoFocus
            placeholder={`Sheet ${sheets.length + 1}`}
            onChange={(e) => setNewSheetName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleAddSheet();
            }}
            className="h-11 w-full rounded-lg border border-border bg-background px-3 text-base text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/40 sm:h-10 sm:text-sm"
          />
        </label>
      </AdminModal>

      {/* Delete confirmation modal */}
      <AdminModal
        open={pendingDelete !== null}
        title={
          pendingDelete?.kind === "sheet"
            ? "Delete sheet"
            : pendingDelete?.kind === "column"
              ? "Delete column"
              : "Delete row"
        }
        onClose={() => setPendingDelete(null)}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setPendingDelete(null)}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-border bg-card px-4 text-sm font-medium hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
              className="inline-flex h-10 items-center justify-center rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {deleting ? "Deleting…" : "Delete"}
            </button>
          </div>
        }
      >
        <p className="text-sm text-text-secondary">
          {pendingDelete?.kind === "sheet"
            ? `Delete sheet "${pendingDelete.name}" and all of its columns and rows? This cannot be undone.`
            : pendingDelete?.kind === "column"
              ? `Delete column "${pendingDelete.label}" and remove its values from all rows in this sheet?`
              : "Delete this row? This cannot be undone."}
        </p>
      </AdminModal>

      <MobileColdCallLeadFlow
        open={coldCallOpen}
        sheetId={activeSheetId}
        columns={columns}
        rows={rows}
        saving={coldCallSaving}
        onClose={() => setColdCallOpen(false)}
        onSave={handleColdCallSave}
      />
    </>
  );
}
