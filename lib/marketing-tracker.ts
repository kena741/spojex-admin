export type MarketingTrackerColumnType = "text" | "boolean" | "date";
export type MarketingTrackerCellValue = string | boolean | null;

export const MIN_COLUMN_WIDTH_PX = 80;
export const MAX_COLUMN_WIDTH_PX = 800;
export const DEFAULT_COLUMN_WIDTH_PX = 160;
export const DEFAULT_NOTE_COLUMN_WIDTH_PX = 280;

export interface MarketingTrackerSheet {
  id: string;
  name: string;
  position: number;
  created_at: string;
}

export interface MarketingTrackerColumn {
  id: string;
  sheet_id: string;
  key: string;
  label: string;
  column_type: MarketingTrackerColumnType;
  position: number;
  is_system: boolean;
  width_px: number | null;
  created_at: string;
}

export interface MarketingTrackerRow {
  id: string;
  sheet_id: string;
  position: number;
  values: Record<string, MarketingTrackerCellValue>;
  created_at: string;
  updated_at: string;
}

export interface AssigneePerformance {
  assignee: string;
  leads: number;
  contacted: number;
  onboarded: number;
  contactRate: number;
  onboardRate: number;
}

export interface SheetAnalytics {
  total: number;
  hasContacted: boolean;
  hasOnboarded: boolean;
  hasAssignee: boolean;
  contacted: number;
  onboarded: number;
  pendingContact: number;
  unassigned: number;
  contactRate: number;
  onboardRate: number;
  assignees: AssigneePerformance[];
}

export function slugifyColumnLabel(label: string): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug || "column";
}

export function stripColumnKeyFromValues(
  values: Record<string, MarketingTrackerCellValue>,
  key: string,
): Record<string, MarketingTrackerCellValue> {
  const next = { ...values };
  delete next[key];
  return next;
}

export function mergeSavedRowWithLocalValues(
  savedRow: MarketingTrackerRow,
  localRow: MarketingTrackerRow,
): MarketingTrackerRow {
  return {
    ...savedRow,
    values: { ...savedRow.values, ...localRow.values },
  };
}

export function clampColumnWidthPx(width: number): number {
  return Math.min(MAX_COLUMN_WIDTH_PX, Math.max(MIN_COLUMN_WIDTH_PX, Math.round(width)));
}

export function resolveColumnWidthPx(
  column: Pick<MarketingTrackerColumn, "key" | "label" | "width_px">,
): number {
  if (typeof column.width_px === "number" && Number.isFinite(column.width_px)) {
    return clampColumnWidthPx(column.width_px);
  }
  if (/note|comment|remark/i.test(`${column.key} ${column.label}`)) {
    return DEFAULT_NOTE_COLUMN_WIDTH_PX;
  }
  return DEFAULT_COLUMN_WIDTH_PX;
}

function findKey(
  columns: MarketingTrackerColumn[],
  pattern: RegExp,
  type?: MarketingTrackerColumnType,
): string | null {
  const col = columns.find(
    (c) => (!type || c.column_type === type) && pattern.test(`${c.key} ${c.label}`),
  );
  return col?.key ?? null;
}

export function isTruthyFlag(value: MarketingTrackerCellValue | undefined): boolean {
  if (value === true) return true;
  if (typeof value !== "string") return false;
  const normalized = value.trim().toLowerCase();
  return normalized === "yes" || normalized === "y" || normalized === "true" || normalized === "1";
}

export function isContactFlagColumn(
  column: Pick<MarketingTrackerColumn, "key" | "label" | "column_type">,
): boolean {
  return /\b(contacted|reached\s*out|reached_out|outreach)\b/i.test(
    `${column.key} ${column.label}`,
  );
}

export function isLinkColumn(
  column: Pick<MarketingTrackerColumn, "key" | "label">,
): boolean {
  return /\b(link|url|maps?|location\s*link)\b/i.test(`${column.key} ${column.label}`);
}

export function isPhoneColumn(
  column: Pick<MarketingTrackerColumn, "key" | "label">,
): boolean {
  return /\b(phone|mobile|tel|whatsapp)\b/i.test(`${column.key} ${column.label}`);
}

export function isNameColumn(
  column: Pick<MarketingTrackerColumn, "key" | "label">,
  index: number,
): boolean {
  if (index === 0) return true;
  return /\b(name|gym|lead|business|title)\b/i.test(`${column.key} ${column.label}`);
}

export function looksLikeHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

export function mapLinkLabel(url: string): string {
  try {
    const host = new URL(url.trim()).hostname.replace(/^www\./, "");
    if (host.includes("google.") || host.includes("maps.")) return "Open map";
    return host || "Open link";
  } catch {
    return "Open link";
  }
}

export function computeSheetAnalytics(
  columns: MarketingTrackerColumn[],
  rows: MarketingTrackerRow[],
): SheetAnalytics {
  const contactedKey =
    findKey(columns, /\b(contacted|reached\s*out|reached_out|outreach)\b/i) ??
    findKey(columns, /\bcontacted\b/i, "boolean");
  const onboardedKey =
    findKey(columns, /\bonboarded\b/i) ?? findKey(columns, /\bonboarded\b/i, "boolean");
  const assigneeKey = findKey(columns, /\b(assignee|owner)\b/i);

  let contacted = 0;
  let onboarded = 0;
  let unassigned = 0;
  const assigneeMap = new Map<string, { leads: number; contacted: number; onboarded: number }>();

  for (const row of rows) {
    const values = row.values;
    const isContacted = Boolean(contactedKey && isTruthyFlag(values[contactedKey]));
    const isOnboarded = Boolean(onboardedKey && isTruthyFlag(values[onboardedKey]));
    if (isContacted) contacted += 1;
    if (isOnboarded) onboarded += 1;

    if (assigneeKey) {
      const raw = values[assigneeKey];
      const assignee = typeof raw === "string" && raw.trim() ? raw.trim() : "Unassigned";
      if (assignee === "Unassigned") unassigned += 1;
      const entry = assigneeMap.get(assignee) ?? { leads: 0, contacted: 0, onboarded: 0 };
      entry.leads += 1;
      if (isContacted) entry.contacted += 1;
      if (isOnboarded) entry.onboarded += 1;
      assigneeMap.set(assignee, entry);
    }
  }

  const total = rows.length;
  const assignees = [...assigneeMap.entries()]
    .map(([assignee, stats]) => ({
      assignee,
      leads: stats.leads,
      contacted: stats.contacted,
      onboarded: stats.onboarded,
      contactRate: stats.leads > 0 ? Math.round((stats.contacted / stats.leads) * 100) : 0,
      onboardRate: stats.leads > 0 ? Math.round((stats.onboarded / stats.leads) * 100) : 0,
    }))
    .sort((left, right) => right.leads - left.leads || left.assignee.localeCompare(right.assignee));

  return {
    total,
    hasContacted: contactedKey !== null,
    hasOnboarded: onboardedKey !== null,
    hasAssignee: assigneeKey !== null,
    contacted,
    onboarded,
    pendingContact: total - contacted,
    unassigned,
    contactRate: total > 0 ? Math.round((contacted / total) * 100) : 0,
    onboardRate: total > 0 ? Math.round((onboarded / total) * 100) : 0,
    assignees,
  };
}

export function createLocalId(): string {
  return `local-${crypto.randomUUID()}`;
}

export function isLocalId(id: string): boolean {
  return id.startsWith("local-");
}

export const PHANTOM_ROW_ID = "phantom-row";

export function isPhantomRowId(id: string): boolean {
  return id === PHANTOM_ROW_ID;
}

export function cellSaveTimerKey(rowId: string, columnKey: string): string {
  return `${rowId}:${columnKey}`;
}

export function draftHasUnsavedValues(
  values: Record<string, MarketingTrackerCellValue>,
): boolean {
  for (const value of Object.values(values)) {
    if (value === false) return true;
    if (value === null || value === undefined || value === "") continue;
    return true;
  }
  return false;
}
