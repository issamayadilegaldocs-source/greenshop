import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";

type View<T> = { name: string; state: T };

/** Named filter presets kept in this browser (cahier des charges V2 §16.2). */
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
  const [views, setViews] = useState<View<T>[]>(() => {
    try {
      const raw = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]");
      return Array.isArray(raw) ? (raw as View<T>[]) : [];
    } catch {
      return [];
    }
  });
  const [name, setName] = useState("");
  const persist = (next: View<T>[]) => {
    setViews(next);
    window.localStorage.setItem(storageKey, JSON.stringify(next));
  };
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      {views.map((v) => (
        <span key={v.name} className="inline-flex items-center gap-1">
          <Button size="sm" variant="outline" onClick={() => onApply(v.state)}>
            {v.name}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={tr(`Supprimer ${v.name}`, `حذف ${v.name}`)}
            onClick={() => persist(views.filter((x) => x.name !== v.name))}
          >
            ×
          </Button>
        </span>
      ))}
      <Input
        className="h-8 w-40"
        value={name}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        placeholder={tr("Nom de la vue", "اسم العرض")}
        aria-label={tr("Nom de la vue", "اسم العرض")}
      />
      <Button
        size="sm"
        variant="outline"
        disabled={!name.trim()}
        onClick={() => {
          persist([
            ...views.filter((x) => x.name !== name.trim()),
            { name: name.trim(), state: current },
          ]);
          setName("");
        }}
      >
        {tr("Enregistrer la vue", "حفظ العرض")}
      </Button>
    </div>
  );
}
