import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export type HomeDraft = { section_id: string; patch: Record<string, unknown> };

/** Row level security returns rows to home page editors only. */
export async function fetchHomeDrafts(): Promise<HomeDraft[]> {
  const { data, error } = await supabase.from("homepage_drafts").select("section_id, patch");
  if (error) throw error;
  return data as HomeDraft[];
}

export async function saveHomeDraft(sectionId: string, patch: object) {
  const { error } = await supabase.from("homepage_drafts").upsert({
    section_id: sectionId,
    patch: patch as NonNullable<Json>,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

export async function deleteHomeDraft(sectionId: string) {
  const { error } = await supabase.from("homepage_drafts").delete().eq("section_id", sectionId);
  if (error) throw error;
}

export function withDrafts<T extends { id: string }>(
  sections: readonly T[],
  drafts: readonly HomeDraft[] | undefined,
): T[] {
  const byId = new Map((drafts ?? []).map((d) => [d.section_id, d.patch]));
  return sections.map((s) => ({ ...s, ...byId.get(s.id) }));
}
