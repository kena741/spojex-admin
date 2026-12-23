"use client";

import { useEffect, useState } from "react";
import { AdminErrorAlert, AdminModal, AdminModalFooter } from "@/components/admin-layout";
import { fbPatch, fbPost, fieldClass, labelClass } from "@/components/football/shared";
import type { FbLeague } from "@/lib/football";

export function LeagueModal({
  league,
  onClose,
  onSaved,
}: {
  league: FbLeague | "new" | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    name: "",
    name_am: "",
    short_name: "",
    country: "Ethiopia",
    season: "",
    logo_url: "",
    points_win: "3",
    points_draw: "1",
    sort_order: "0",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!league) return;
    setError(null);
    const l = league === "new" ? null : league;
    setForm({
      name: l?.name ?? "",
      name_am: l?.name_am ?? "",
      short_name: l?.short_name ?? "",
      country: l?.country ?? "Ethiopia",
      season: l?.season ?? "",
      logo_url: l?.logo_url ?? "",
      points_win: String(l?.points_win ?? 3),
      points_draw: String(l?.points_draw ?? 1),
      sort_order: String(l?.sort_order ?? 0),
    });
  }, [league]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const body = {
        ...form,
        name: form.name.trim(),
        points_win: Number.parseInt(form.points_win, 10) || 0,
        points_draw: Number.parseInt(form.points_draw, 10) || 0,
        sort_order: Number.parseInt(form.sort_order, 10) || 0,
      };
      if (league === "new") await fbPost("/leagues", body);
      else if (league) await fbPatch(`/leagues/${league.id}`, body);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the league");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminModal
      open={!!league}
      title={league === "new" ? "Add league" : "Edit league"}
      onClose={onClose}
      footer={<AdminModalFooter onCancel={onClose} onSave={save} saving={saving} disabled={form.name.trim().length < 2} />}
    >
      <div className="space-y-3">
        {error ? <AdminErrorAlert message={error} /> : null}
        <div>
          <label className={labelClass}>Name</label>
          <input className={fieldClass} value={form.name} maxLength={120} placeholder="Ethiopian Premier League" onChange={set("name")} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Name (Amharic)</label>
            <input className={fieldClass} value={form.name_am} maxLength={120} onChange={set("name_am")} />
          </div>
          <div>
            <label className={labelClass}>Short name</label>
            <input className={fieldClass} value={form.short_name} maxLength={40} placeholder="EPL" onChange={set("short_name")} />
          </div>
          <div>
            <label className={labelClass}>Season</label>
            <input className={fieldClass} value={form.season} maxLength={20} placeholder="2026/27" onChange={set("season")} />
          </div>
          <div>
            <label className={labelClass}>Country</label>
            <input className={fieldClass} value={form.country} maxLength={80} onChange={set("country")} />
          </div>
          <div>
            <label className={labelClass}>Points for a win</label>
            <input className={fieldClass} type="number" min={0} max={10} value={form.points_win} onChange={set("points_win")} />
          </div>
          <div>
            <label className={labelClass}>Points for a draw</label>
            <input className={fieldClass} type="number" min={0} max={10} value={form.points_draw} onChange={set("points_draw")} />
          </div>
        </div>
        <div>
          <label className={labelClass}>Logo URL</label>
          <input className={fieldClass} value={form.logo_url} maxLength={500} placeholder="https://…" onChange={set("logo_url")} />
        </div>
        <div>
          <label className={labelClass}>Sort order</label>
          <input className={fieldClass} type="number" value={form.sort_order} onChange={set("sort_order")} />
        </div>
      </div>
    </AdminModal>
  );
}
