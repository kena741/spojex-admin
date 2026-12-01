"use client";

import React, { useEffect, useMemo, useState } from "react";
import { MessageCircle, Phone, X } from "lucide-react";
import type {
  MarketingTrackerCellValue,
  MarketingTrackerColumn,
  MarketingTrackerRow,
} from "@/lib/marketing-tracker";
import { draftHasUnsavedValues } from "@/lib/marketing-tracker";
import { cn } from "@/lib/utils";

export type MobileAddLeadMode = "classic" | "cold_call";

export const MOBILE_ADD_LEAD_MODE_OPTIONS: Array<{
  id: MobileAddLeadMode;
  label: string;
  hint: string;
}> = [
  { id: "cold_call", label: "Cold call", hint: "Skip last 2" },
  { id: "classic", label: "Full card", hint: "All fields" },
];

const STORAGE_KEY = "spojex-marketing-tracker-mobile-add-mode";
const DRAFT_STORAGE_PREFIX = "spojex-marketing-tracker-cold-draft:";

type DraftValues = Record<string, MarketingTrackerCellValue>;

function isFilled(value: MarketingTrackerCellValue | undefined): boolean {
  return !(value === null || value === undefined || value === "");
}

function compact(values: DraftValues): DraftValues {
  const next: DraftValues = {};
  for (const [key, value] of Object.entries(values)) {
    if (!isFilled(value) && value !== false) continue;
    next[key] = value;
  }
  return next;
}

export function readMobileAddLeadMode(): MobileAddLeadMode {
  if (typeof window === "undefined") return "cold_call";
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "cold_call" || raw === "classic") return raw;
  } catch {
    // ignore
  }
  return "cold_call";
}

export function writeMobileAddLeadMode(mode: MobileAddLeadMode): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

function draftStorageKey(sheetId: string): string {
  return `${DRAFT_STORAGE_PREFIX}${sheetId}`;
}

export function readColdCallDraft(sheetId: string | null | undefined): DraftValues {
  if (typeof window === "undefined" || !sheetId) return {};
  try {
    const raw = window.localStorage.getItem(draftStorageKey(sheetId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as DraftValues;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function writeColdCallDraft(
  sheetId: string | null | undefined,
  values: DraftValues,
): void {
  if (typeof window === "undefined" || !sheetId) return;
  try {
    const compactValues = compact(values);
    if (!draftHasUnsavedValues(compactValues)) {
      window.localStorage.removeItem(draftStorageKey(sheetId));
      return;
    }
    window.localStorage.setItem(draftStorageKey(sheetId), JSON.stringify(compactValues));
  } catch {
    // ignore
  }
}

export function clearColdCallDraft(sheetId: string | null | undefined): void {
  if (typeof window === "undefined" || !sheetId) return;
  try {
    window.localStorage.removeItem(draftStorageKey(sheetId));
  } catch {
    // ignore
  }
}

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function haystack(column: MarketingTrackerColumn): string {
  return `${column.key} ${column.label}`.toLowerCase();
}

function orderedColumns(columns: MarketingTrackerColumn[]): MarketingTrackerColumn[] {
  return [...columns].sort((left, right) => left.position - right.position);
}

export function coldCallColumns(columns: MarketingTrackerColumn[]): MarketingTrackerColumn[] {
  const ordered = orderedColumns(columns);
  if (ordered.length <= 2) return ordered;
  return ordered.slice(0, -2);
}

function findColumn(
  columns: MarketingTrackerColumn[],
  patterns: RegExp[],
  type?: MarketingTrackerColumn["column_type"],
): MarketingTrackerColumn | undefined {
  return columns.find((column) => {
    if (type && column.column_type !== type) return false;
    return patterns.some((pattern) => pattern.test(haystack(column)));
  });
}

function suggestValues(rows: MarketingTrackerRow[], columnKey: string, limit = 8): string[] {
  const seen = new Set<string>();
  const values: string[] = [];
  for (const row of rows) {
    const raw = row.values[columnKey];
    if (typeof raw !== "string") continue;
    const value = raw.trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    values.push(value);
    if (values.length >= limit) break;
  }
  return values;
}

function digitsOnly(phone: string): string {
  return phone.replace(/\D/g, "");
}

function whatsappHref(phone: string): string | null {
  const digits = digitsOnly(phone);
  if (digits.length < 8) return null;
  return `https://wa.me/${digits}`;
}

function looksLikePhone(column: MarketingTrackerColumn): boolean {
  return /phone|mobile|whatsapp|\btel\b|ስልክ/i.test(haystack(column));
}

function looksLikeLongText(column: MarketingTrackerColumn): boolean {
  return /note|comment|remark|address|ማስታወሻ|አድራሻ/i.test(haystack(column));
}

function looksLikeChipText(column: MarketingTrackerColumn): boolean {
  return /type|category|industry|assignee|owner|አይነት/i.test(haystack(column));
}

export function MobileAddLeadModePicker({
  mode,
  onChange,
}: {
  mode: MobileAddLeadMode;
  onChange: (mode: MobileAddLeadMode) => void;
}) {
  return (
    <div className="md:hidden">
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
        Add row
      </p>
      <div
        className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/40 p-1"
        role="radiogroup"
        aria-label="Add row experience"
      >
        {MOBILE_ADD_LEAD_MODE_OPTIONS.map((option) => {
          const selected = mode === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option.id)}
              className={cn(
                "min-h-11 rounded-lg px-2 py-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                selected
                  ? "bg-card text-text-primary shadow-sm"
                  : "text-text-secondary hover:text-text-primary",
              )}
            >
              <span className="block text-xs font-semibold leading-tight">{option.label}</span>
              <span className="mt-0.5 block text-[10px] leading-tight opacity-80">
                {option.hint}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-text-secondary">{label}</label>
      {children}
    </div>
  );
}

function ColumnField({
  column,
  value,
  onChange,
  suggestions,
  autoFocus,
  disabled,
}: {
  column: MarketingTrackerColumn;
  value: MarketingTrackerCellValue | undefined;
  onChange: (value: MarketingTrackerCellValue) => void;
  suggestions?: string[];
  autoFocus?: boolean;
  disabled?: boolean;
}) {
  if (column.column_type === "boolean") {
    const checked = value === true;
    return (
      <div className="flex min-h-11 items-center justify-between rounded-lg border border-border px-3 py-2">
        <span className="text-sm font-medium text-text-primary">{column.label}</span>
        <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
          {[
            { label: "Yes", val: true },
            { label: "No", val: false },
          ].map((opt) => (
            <button
              key={opt.label}
              type="button"
              disabled={disabled}
              onClick={() => onChange(opt.val)}
              className={cn(
                "min-h-8 min-w-12 rounded-md px-2.5 text-xs font-medium transition-colors",
                checked === opt.val
                  ? "bg-primary text-white"
                  : "text-text-secondary hover:text-text-primary",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (column.column_type === "date") {
    return (
      <Field label={column.label}>
        <input
          type="date"
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="h-11 w-full rounded-lg border border-border bg-background px-3 text-base text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
      </Field>
    );
  }

  const textValue = typeof value === "string" ? value : "";
  const isPhone = looksLikePhone(column);
  const isLong = looksLikeLongText(column);

  return (
    <Field label={column.label}>
      {isLong ? (
        <textarea
          value={textValue}
          onChange={(e) => onChange(e.target.value)}
          rows={3}
          disabled={disabled}
          autoFocus={autoFocus}
          placeholder={`Enter ${column.label.toLowerCase()}…`}
          className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-base text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
      ) : (
        <input
          type={isPhone ? "tel" : "text"}
          inputMode={isPhone ? "tel" : undefined}
          value={textValue}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          autoFocus={autoFocus}
          placeholder={`Enter ${column.label.toLowerCase()}…`}
          className="h-11 w-full rounded-lg border border-border bg-background px-3 text-base text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
      )}
      {suggestions && suggestions.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {suggestions.map((item) => {
            const active = textValue.trim().toLowerCase() === item.toLowerCase();
            return (
              <button
                key={item}
                type="button"
                disabled={disabled}
                onClick={() => onChange(item)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-white"
                    : "border-border bg-muted/40 text-text-secondary hover:bg-muted",
                )}
              >
                {item}
              </button>
            );
          })}
        </div>
      ) : null}
    </Field>
  );
}

export function MobileColdCallLeadFlow({
  open,
  sheetId,
  columns,
  rows,
  saving,
  onClose,
  onSave,
}: {
  open: boolean;
  sheetId: string | null;
  columns: MarketingTrackerColumn[];
  rows: MarketingTrackerRow[];
  saving: boolean;
  onClose: () => void;
  onSave: (values: DraftValues) => Promise<boolean>;
}) {
  const fields = useMemo(() => coldCallColumns(columns), [columns]);
  const phoneColumn = useMemo(
    () => findColumn(fields, [/phone|mobile|whatsapp|\btel\b|ስልክ/i], "text"),
    [fields],
  );
  const contactDateColumn = useMemo(
    () => findColumn(fields, [/contact.?date/i], "date"),
    [fields],
  );
  const contactedColumn = useMemo(
    () => findColumn(fields, [/\bcontacted\b/i], "boolean"),
    [fields],
  );

  const [values, setValues] = useState<DraftValues>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const savedDraft = readColdCallDraft(sheetId);
    const initial: DraftValues = { ...savedDraft };
    if (contactDateColumn && !isFilled(initial[contactDateColumn.key])) {
      initial[contactDateColumn.key] = todayDate();
    }
    if (contactedColumn && initial[contactedColumn.key] === undefined) {
      initial[contactedColumn.key] = true;
    }
    setValues(initial);
    setError(null);
  }, [open, sheetId, contactDateColumn, contactedColumn]);

  const setField = (key: string, value: MarketingTrackerCellValue) => {
    setValues((prev) => {
      const next = { ...prev, [key]: value };
      writeColdCallDraft(sheetId, next);
      return next;
    });
  };

  const hasContent = draftHasUnsavedValues(compact(values));
  const phoneText =
    phoneColumn && typeof values[phoneColumn.key] === "string"
      ? (values[phoneColumn.key] as string).trim()
      : "";
  const waUrl = phoneText ? whatsappHref(phoneText) : null;
  const telUrl = digitsOnly(phoneText).length >= 6 ? `tel:${phoneText}` : null;

  const handleClose = () => {
    if (saving) return;
    if (hasContent && !window.confirm("Discard unsaved draft?")) return;
    clearColdCallDraft(sheetId);
    onClose();
  };

  const handleSave = async (afterUrl?: string | null) => {
    const cleaned = compact(values);
    if (!draftHasUnsavedValues(cleaned)) {
      setError("Enter at least one field before saving.");
      return;
    }
    setError(null);
    const ok = await onSave(cleaned);
    if (!ok) {
      setError("Could not save row. Please try again.");
      return;
    }
    clearColdCallDraft(sheetId);
    onClose();
    if (afterUrl) {
      window.open(afterUrl, afterUrl.startsWith("tel:") ? "_self" : "_blank", "noopener,noreferrer");
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:hidden">
      <button
        type="button"
        aria-label="Close drawer"
        onClick={handleClose}
        className="absolute inset-0 bg-black/40"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add row"
        className="relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl border border-border bg-card shadow-xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3.5">
          <div>
            <h2 className="font-heading text-base font-semibold text-text-primary">
              Quick add row
            </h2>
            {fields.length < columns.length ? (
              <p className="text-xs text-text-secondary">
                Showing first {fields.length} of {columns.length} columns
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-text-secondary hover:bg-muted"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          ) : null}

          {fields.map((column, index) => (
            <ColumnField
              key={column.id}
              column={column}
              value={values[column.key]}
              onChange={(val) => setField(column.key, val)}
              suggestions={
                looksLikeChipText(column) ? suggestValues(rows, column.key) : undefined
              }
              autoFocus={index === 0}
              disabled={saving}
            />
          ))}
        </div>

        <div className="shrink-0 space-y-2 border-t border-border bg-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {telUrl || waUrl ? (
            <div className="grid grid-cols-2 gap-2">
              {telUrl ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave(telUrl)}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-text-primary hover:bg-muted disabled:opacity-50"
                >
                  <Phone className="h-3.5 w-3.5" />
                  Save &amp; Call
                </button>
              ) : null}
              {waUrl ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave(waUrl)}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Save &amp; WhatsApp
                </button>
              ) : null}
            </div>
          ) : null}
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave(null)}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save row"}
          </button>
        </div>
      </div>
    </div>
  );
}
