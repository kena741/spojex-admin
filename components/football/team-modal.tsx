"use client";

import { useEffect, useState } from "react";
import { AdminErrorAlert, AdminModal, AdminModalFooter } from "@/components/admin-layout";
import { SquadEditor } from "@/components/football/squad-editor";
import { TeamVideosEditor } from "@/components/football/team-videos-editor";
import { OrgSelect, fbPatch, fbPost, fieldClass, labelClass } from "@/components/football/shared";
import type { FbTeam } from "@/lib/football";

export function TeamModal({
  team,
  onClose,
  onSaved,
}: {
  team: FbTeam | "new" | null;
  onClose: () => void;
  onSaved: (team: FbTeam) => void;
}) {
  const [form, setForm] = useState({ name: "", name_am: "", short_name: "", city: "", logo_url: "", organization_id: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!team) return;
    setError(null);
    const t = team === "new" ? null : team;
    setForm({
      name: t?.name ?? "",
      name_am: t?.name_am ?? "",
      short_name: t?.short_name ?? "",
      city: t?.city ?? "",
      logo_url: t?.logo_url ?? "",
      organization_id: t?.organization_id ?? "",
    });
  }, [team]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const body = { ...form, name: form.name.trim(), organization_id: form.organization_id || null };
      const saved =
        team === "new"
          ? await fbPost<FbTeam>("/teams", body)
          : await fbPatch<FbTeam>(`/teams/${(team as FbTeam).id}`, body);
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the team");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminModal
      open={!!team}
      title={team === "new" ? "Add team" : "Edit team"}
      onClose={onClose}
      stacked
      footer={<AdminModalFooter onCancel={onClose} onSave={save} saving={saving} disabled={form.name.trim().length < 2} />}
    >
      <div className="space-y-3">
        {error ? <AdminErrorAlert message={error} /> : null}
        <div>
          <label className={labelClass}>Name</label>
          <input className={fieldClass} value={form.name} maxLength={120} placeholder="Saint George" onChange={set("name")} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Name (Amharic)</label>
            <input className={fieldClass} value={form.name_am} maxLength={120} onChange={set("name_am")} />
          </div>
          <div>
            <label className={labelClass}>Short name</label>
            <input className={fieldClass} value={form.short_name} maxLength={40} placeholder="SGE" onChange={set("short_name")} />
          </div>
        </div>
        <div>
          <label className={labelClass}>City</label>
          <input className={fieldClass} value={form.city} maxLength={80} onChange={set("city")} />
        </div>
        <div>
          <label className={labelClass}>Logo URL</label>
          <input className={fieldClass} value={form.logo_url} maxLength={500} placeholder="https://…" onChange={set("logo_url")} />
        </div>
        <div>
          <label className={labelClass}>SpoJex organization page</label>
          <OrgSelect value={form.organization_id} onChange={(id) => setForm((f) => ({ ...f, organization_id: id }))} />
          <p className="mt-1 text-xs text-text-secondary">
            Gives the team followers, and shows the page&apos;s posts and videos on the team in the app.
          </p>
        </div>
        {team && team !== "new" ? (
          <>
            <SquadEditor key={`squad-${team.id}`} teamId={team.id} hasPage={!!team.organization_name} />
            <TeamVideosEditor key={`videos-${team.id}`} teamId={team.id} />
          </>
        ) : (
          <p className="text-xs text-text-secondary">Save the team first, then edit it to add its squad and videos.</p>
        )}
      </div>
    </AdminModal>
  );
}
