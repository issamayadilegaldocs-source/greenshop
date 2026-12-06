import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";

/**
 * B4 (F-14): Validates ?preview=<token> against validate_cms_preview_token.
 * When valid, shows an "Aperçu, non publié" banner and sets <meta name="robots" content="noindex">.
 */
export function CmsPreviewBanner() {
  const { tr } = useI18n();
  const token =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("preview")
      : null;

  const q = useQuery({
    queryKey: ["public", "cms-preview", token],
    enabled: Boolean(token),
    staleTime: 60_000,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("validate_cms_preview_token", {
        _token: token,
      });
      if (error || !data) return null;
      return data as { target_path: string; expires_at: string };
    },
  });

  useEffect(() => {
    if (!q.data) return;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "robots";
      document.head.appendChild(meta);
    }
    const prev = meta.content;
    meta.content = "noindex, nofollow";
    return () => {
      if (meta) meta.content = prev;
    };
  }, [q.data]);

  if (!q.data) return null;

  return (
    <div className="flex items-center justify-center gap-2 bg-amber-500 px-4 py-1.5 text-xs font-semibold text-white">
      <Eye className="h-3.5 w-3.5" />
      {tr("Aperçu, non publié — ce lien est temporaire.", "معاينة غير منشورة — هذا الرابط مؤقت.")}
    </div>
  );
}
