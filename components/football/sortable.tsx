"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpToLine, GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";

const EDGE = 72;
const ROW_ATTR = "data-sort-id";

function move(ids: string[], id: string, to: number) {
  const next = ids.filter((x) => x !== id);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, id);
  return next;
}

function scrollParent(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if ((overflowY === "auto" || overflowY === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return document.documentElement;
}

/**
 * Drag-to-reorder for table rows (mouse, touch and arrow keys).
 * Rows move live while dragging; `onReorder` gets the new ids on drop.
 */
export function useSortableRows<T extends { id: string }>(items: T[], onReorder: (ids: string[]) => void) {
  const [draft, setDraft] = useState<string[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const cleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanup.current?.(), []);

  const ids = items.map((i) => i.id);
  const byId = new Map(items.map((i) => [i.id, i]));
  const rows = draft ? draft.flatMap((id) => byId.get(id) ?? []) : items;

  const start = (id: string, e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || cleanup.current) return;
    const body = e.currentTarget.closest("tbody");
    if (!body) return;
    e.preventDefault();
    e.currentTarget.focus();
    const pointer = e.pointerId;
    const scroller = scrollParent(body);
    let order = ids;
    let y = e.clientY;
    let frame = 0;
    setDraft(order);
    setDragging(id);

    const place = () => {
      const others = [...body.querySelectorAll<HTMLElement>(`tr[${ROW_ATTR}]`)].filter(
        (r) => r.getAttribute(ROW_ATTR) !== id,
      );
      const to = others.filter((r) => {
        const box = r.getBoundingClientRect();
        return y > box.top + box.height / 2;
      }).length;
      const next = move(order, id, to);
      if (next.some((x, i) => x !== order[i])) {
        order = next;
        setDraft(next);
      }
    };
    // Keep scrolling while the pointer rests near the top or bottom edge.
    const tick = () => {
      const speed = y < EDGE ? y - EDGE : y > window.innerHeight - EDGE ? y - (window.innerHeight - EDGE) : 0;
      if (speed) {
        scroller.scrollTop += speed / 4;
        place();
      }
      frame = requestAnimationFrame(tick);
    };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      y = ev.clientY;
      place();
    };
    const finish = (save: boolean) => {
      cleanup.current?.();
      setDragging(null);
      setDraft(null);
      if (save && order.some((x, i) => x !== ids[i])) onReorder(order);
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId === pointer) finish(true);
    };
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId === pointer) finish(false);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") finish(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    frame = requestAnimationFrame(tick);
    cleanup.current = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      cancelAnimationFrame(frame);
      cleanup.current = null;
    };
  };

  const step = (id: string, e: React.KeyboardEvent) => {
    const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (!by || dragging) return;
    e.preventDefault();
    const to = ids.indexOf(id) + by;
    if (to >= 0 && to < ids.length) onReorder(move(ids, id, to));
  };

  return {
    rows,
    rowProps: (id: string) => ({
      [ROW_ATTR]: id,
      className: cn("border-b border-border last:border-0", dragging === id && "relative bg-muted shadow-md"),
    }),
    handleProps: (id: string) => ({
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => start(id, e),
      onKeyDown: (e: React.KeyboardEvent) => step(id, e),
    }),
    toTop: (id: string) => onReorder(move(ids, id, 0)),
  };
}

export function OrderCell({
  position,
  name,
  enabled,
  handleProps,
  onTop,
}: {
  position: number;
  name: string;
  enabled: boolean;
  handleProps: React.ButtonHTMLAttributes<HTMLButtonElement>;
  onTop?: () => void;
}) {
  return (
    <td className="w-px whitespace-nowrap py-3 pl-3 pr-1">
      <div className="flex items-center gap-1 text-text-secondary">
        {enabled ? (
          <button
            type="button"
            aria-label={`Move ${name}. Drag, or press the up and down arrow keys.`}
            title="Drag to reorder"
            className="cursor-grab touch-none rounded p-1.5 hover:bg-muted hover:text-text-primary active:cursor-grabbing"
            {...handleProps}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        ) : null}
        <span className="min-w-6 text-right text-xs tabular-nums">{position}</span>
        {enabled && onTop ? (
          <button
            type="button"
            aria-label={`Move ${name} to the top`}
            title="Move to top"
            disabled={position === 1}
            className="rounded p-1.5 hover:bg-muted hover:text-text-primary disabled:invisible"
            onClick={onTop}
          >
            <ArrowUpToLine className="h-4 w-4" />
          </button>
        ) : null}
      </div>
    </td>
  );
}

/**
 * Saves order changes one after another (fast drags never overtake each
 * other), shows them at once, and reloads the real order if a save fails.
 */
export function useSaveOrder<T extends { id: string }>({
  items,
  show,
  save,
  onFailed,
}: {
  items: T[];
  show: (items: T[]) => void;
  save: (ids: string[]) => Promise<unknown>;
  onFailed: (message: string) => void;
}) {
  const queue = useRef<Promise<void>>(Promise.resolve());
  return (ids: string[]) => {
    const byId = new Map(items.map((i) => [i.id, i]));
    show(ids.flatMap((id) => byId.get(id) ?? []));
    queue.current = queue.current.then(async () => {
      try {
        await save(ids);
      } catch (e) {
        onFailed(e instanceof Error ? e.message : "Could not save the new order");
      }
    });
  };
}
