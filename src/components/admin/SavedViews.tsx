import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;
const tbl = (name: string) => sb.from(name);

type DbViewRow<T> = {
  id: string;
  user_id: string;
  screen_key: string;
  name: string;
  filters: T;
  is_shared?: boolean;
};

/**
 * B12 (F-43): DB-backed saved filter presets per user + optional admin-shared views.
 * Enforced in Postgres by RLS on public.admin_saved_views.
 */
export function SavedViews<T>({
  storageKey,
  current,
  onApply,
}: {
  storageKey: string;
  current: T;
  onApply: (state: T) => void;
}) {
  const { tr } = useI18n();
  const { user, isAdmin } = useAuth();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);

  const q = useQuery({
    queryKey: ["admin", "saved-views", storageKey, user?.id],
    enabled: Boolean(user?.id),
    queryFn: async (): Promise<DbViewRow<T>[]> => {
      const { data, error } = await tbl("admin_saved_views")
        .select("*")
        .eq("screen_key", storageKey)
        .order("created_at", { ascending: true });
      if (error) return [];
      return (data ?? []) as DbViewRow<T>[];
    },
  });

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!name.trim() || !user?.id) return;
      const { error } = await tbl("admin_saved_views").insert({
        user_id: user.id,
        screen_key: storageKey,
        name: name.trim(),
        filters: current,
        is_shared: isAdmin && shared,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setName("");
      setShared(false);
      toast.success(tr("Vue enregistrée", "تم حفظ العرض"));
      void qc.invalidateQueries({ queryKey: ["admin", "saved-views", storageKey] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await tbl("admin_saved_views").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", "saved-views", storageKey] }),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const views = q.data ?? [];

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      {views.map((v) => {
        const canDelete = v.user_id === user?.id || (Boolean(v.is_shared) && isAdmin);
        return (
          <span key={v.id} className="inline-flex items-center gap-0.5">
            <Button
              size="sm"
              variant="outline"
              className="gap-1"
              onClick={() => onApply(v.filters)}
            >
              {v.is_shared ? (
                <Globe className="h-3 w-3 text-muted-foreground" />
              ) : (
                <Lock className="h-3 w-3 text-muted-foreground" />
              )}
              {v.name}
            </Button>
            {canDelete && (
              <Button
                size="sm"
                variant="ghost"
                aria-label={tr(`Supprimer ${v.name}`, `حذف ${v.name}`)}
                onClick={() => delMut.mutate(v.id)}
              >
                ×
              </Button>
            )}
          </span>
        );
      })}
      <Input
        className="h-8 w-40"
        value={name}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        placeholder={tr("Nom de la vue", "اسم العرض")}
        aria-label={tr("Nom de la vue", "اسم العرض")}
      />
      {isAdmin && (
        <label className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
          {tr("Partagée", "مشترك")}
        </label>
      )}
      <Button
        size="sm"
        variant="outline"
        disabled={!name.trim() || saveMut.isPending}
        onClick={() => saveMut.mutate()}
      >
        {tr("Enregistrer cette vue", "حفظ هذا العرض")}
      </Button>
    </div>
  );
}
