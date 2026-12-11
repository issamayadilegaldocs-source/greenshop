import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ArrowRight,
  ExternalLink,
  History,
  Loader2,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import { PageHeader } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { purgeStorefrontCache } from "@/lib/cache/cache.functions";
import {
  APP_SETTING_REGISTRY,
  CONFIG_DOMAINS,
  hydrateAppConfig,
  type AppConfigKey,
  type AppSettingDescriptor,
  type ConfigDomainId,
} from "@/lib/config-center";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/admin/configuration")({
  component: AdminConfigurationCenter,
});

type DbSettingRow = {
  key: string;
  domain: ConfigDomainId;
  value: unknown;
  default_value: unknown;
  is_public: boolean;
  required_permission: string;
  updated_at: string;
};

type AuditRow = {
  id: string;
  setting_key: string;
  domain: string;
  old_value: unknown;
  new_value: unknown;
  changed_by_email: string | null;
  reason: string | null;
  created_at: string;
};

function fmtVal(v: unknown): string {
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.join(", ");
  return JSON.stringify(v);
}

function AdminConfigurationCenter() {
  const { tr, locale } = useI18n();
  const { isAdmin, permissions } = useAuth();
  const qc = useQueryClient();

  const [tab, setTab] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState<Partial<Record<AppConfigKey, unknown>>>({});
  const [preview, setPreview] = useState<{
    desc: AppSettingDescriptor;
    oldValue: unknown;
    newValue: unknown;
    isReset?: boolean;
  } | null>(null);
  const [reason, setReason] = useState("");

  const settingsQ = useQuery({
    queryKey: ["admin", "app-settings"],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("app_settings")
        .select("key, domain, value, default_value, is_public, required_permission, updated_at")
        .order("domain")
        .order("key");
      if (error) throw error;
      const rows = (data ?? []) as DbSettingRow[];
      hydrateAppConfig(rows);
      return rows;
    },
  });

  const auditQ = useQuery({
    queryKey: ["admin", "app-settings-audit"],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("app_settings_audit")
        .select(
          "id, setting_key, domain, old_value, new_value, changed_by_email, reason, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as AuditRow[];
    },
  });

  const byKey = useMemo(() => {
    const map = new Map<string, DbSettingRow>();
    for (const r of settingsQ.data ?? []) map.set(r.key, r);
    return map;
  }, [settingsQ.data]);

  const currentVal = (d: AppSettingDescriptor) =>
    drafts[d.key] !== undefined ? drafts[d.key] : (byKey.get(d.key)?.value ?? d.defaultValue);

  const savedVal = (d: AppSettingDescriptor) => byKey.get(d.key)?.value ?? d.defaultValue;

  const canEdit = (d: AppSettingDescriptor) =>
    isAdmin || permissions.includes(d.requiredPermission);

  const saveMut = useMutation({
    mutationFn: async (input: {
      key: AppConfigKey;
      value: unknown;
      reason: string;
      isReset?: boolean;
    }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sb = supabase as any;
      const { data, error } = input.isReset
        ? await sb.rpc("reset_app_setting", {
            _key: input.key,
            _reason: input.reason.trim() || "Rétablissement valeur par défaut",
          })
        : await sb.rpc("set_app_setting", {
            _key: input.key,
            _value: input.value,
            _reason: input.reason.trim() || null,
          });
      if (error) throw error;
      return data;
    },
    onSuccess: async (_, vars) => {
      await purgeStorefrontCache({ data: { tags: ["settings"] } }).catch(() => undefined);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[vars.key];
        return next;
      });
      setPreview(null);
      setReason("");
      qc.invalidateQueries({ queryKey: ["admin", "app-settings"] });
      qc.invalidateQueries({ queryKey: ["admin", "app-settings-audit"] });
      toast.success(
        vars.isReset
          ? tr(
              "Valeur par défaut rétablie et journalisée.",
              "تمت استعادة القيمة الافتراضية وتسجيلها.",
            )
          : tr("Réglage enregistré et journalisé.", "تم حفظ الإعداد وتسجيله في السجل."),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const filteredSettings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return APP_SETTING_REGISTRY.filter((d) => {
      if (tab !== "all" && tab !== "audit" && d.domain !== tab) return false;
      if (!q) return true;
      return (
        d.key.toLowerCase().includes(q) ||
        d.label_fr.toLowerCase().includes(q) ||
        d.label_ar.toLowerCase().includes(q) ||
        d.description_fr.toLowerCase().includes(q) ||
        d.domain.toLowerCase().includes(q)
      );
    });
  }, [tab, search]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr("Centre de configuration unique", "مركز الإعدادات الموحد")}
        description={tr(
          "Tous les réglages métier regroupés par domaine (§16.1), avec valeurs par défaut, aperçu avant enregistrement et journal des modifications.",
          "جميع إعدادات المتجر موحدة حسب المجال مع القيم الافتراضية، المعاينة قبل الحفظ وسجل التغييرات.",
        )}
      />

      {/* Search bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="ps-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr(
              "Rechercher un réglage (ex. COD, fidélité, panier, marge, 500 DT, polices…)",
              "ابحث عن إعداد (مثال: الولاء، السلة، الهامش، الخطوط…)",
            )}
          />
        </div>
        <Badge variant="outline" className="gap-1.5 py-1.5 text-xs">
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {APP_SETTING_REGISTRY.length} {tr("règles centralisées", "قاعدة موحدة")}
        </Badge>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="all">{tr("Tous (6 domaines)", "الكل (6 مجالات)")}</TabsTrigger>
          {CONFIG_DOMAINS.map((dom) => (
            <TabsTrigger key={dom.id} value={dom.id}>
              {dom.code} {tr(dom.label_fr, dom.label_ar)}
            </TabsTrigger>
          ))}
          <TabsTrigger value="audit" className="gap-1.5">
            <History className="h-3.5 w-3.5" />
            {tr("Journal", "السجل")} ({auditQ.data?.length ?? 0})
          </TabsTrigger>
        </TabsList>

        {tab !== "audit" && (
          <TabsContent value={tab} className="space-y-5">
            {/* Domain quick links to specialized screens */}
            {CONFIG_DOMAINS.filter((d) => tab === "all" || d.id === tab).map((dom) => {
              const items = filteredSettings.filter((s) => s.domain === dom.id);
              if (search.trim() && items.length === 0) return null;
              return (
                <Card key={dom.id}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">
                          {dom.code} · {tr(dom.label_fr, dom.label_ar)}
                        </CardTitle>
                        <CardDescription>
                          {tr(dom.description_fr, dom.description_ar)}
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {dom.legacyModules.map((m) => (
                          <Button
                            key={m.to + m.label_fr}
                            asChild
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs"
                          >
                            <Link to={m.to}>
                              {tr(m.label_fr, m.label_ar)}
                              <ExternalLink className="ms-1 h-3 w-3" />
                            </Link>
                          </Button>
                        ))}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="divide-y">
                    {items.length === 0 ? (
                      <p className="py-3 text-xs text-muted-foreground">
                        {tr("Aucun réglage ne correspond à la recherche.", "لا يوجد إعداد مطابق.")}
                      </p>
                    ) : (
                      items.map((desc) => {
                        const val = currentVal(desc);
                        const saved = savedVal(desc);
                        const dirty = JSON.stringify(val) !== JSON.stringify(saved);
                        const isDefault =
                          JSON.stringify(saved) === JSON.stringify(desc.defaultValue);
                        const editable = canEdit(desc);

                        return (
                          <div key={desc.key} className="space-y-3 py-4 first:pt-1 last:pb-1">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h4 className="text-sm font-semibold">
                                    {tr(desc.label_fr, desc.label_ar)}
                                  </h4>
                                  <code className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                                    {desc.key}
                                  </code>
                                  {!editable && (
                                    <Badge variant="secondary" className="gap-1 text-[10px]">
                                      <ShieldAlert className="h-3 w-3" />
                                      {tr("Lecture seule", "قراءة فقط")}
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-xs text-muted-foreground">
                                  {tr(desc.description_fr, desc.description_ar)}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[11px] text-muted-foreground">
                                  {tr("Défaut :", "الافتراضي:")}{" "}
                                  <strong className="font-mono">{fmtVal(desc.defaultValue)}</strong>
                                </span>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 text-xs"
                                  disabled={!editable || isDefault || saveMut.isPending}
                                  onClick={() =>
                                    setPreview({
                                      desc,
                                      oldValue: saved,
                                      newValue: desc.defaultValue,
                                      isReset: true,
                                    })
                                  }
                                >
                                  <RotateCcw className="me-1 h-3 w-3" />
                                  {tr("Rétablir par défaut", "استعادة الافتراضي")}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  className="h-7 text-xs"
                                  disabled={!editable || !dirty || saveMut.isPending}
                                  onClick={() =>
                                    setPreview({ desc, oldValue: saved, newValue: val })
                                  }
                                >
                                  <Save className="me-1 h-3 w-3" />
                                  {tr("Aperçu & enregistrer", "معاينة وحفظ")}
                                </Button>
                              </div>
                            </div>

                            <SettingEditor
                              desc={desc}
                              value={val}
                              disabled={!editable}
                              onChange={(nextVal) =>
                                setDrafts((prev) => ({ ...prev, [desc.key]: nextVal }))
                              }
                            />
                          </div>
                        );
                      })
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </TabsContent>
        )}

        <TabsContent value="audit">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {tr("Journal des modifications de configuration", "سجل تغييرات الإعدادات")}
              </CardTitle>
              <CardDescription>
                {tr(
                  "Historique immuable : auteur, date, ancienne valeur, nouvelle valeur et motif.",
                  "سجل غير قابل للتعديل: المسؤول، التاريخ، القيمة القديمة والجديدة والسبب.",
                )}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!auditQ.data?.length ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  {tr(
                    "Aucune modification enregistrée pour l'instant.",
                    "لا توجد تغييرات مسجلة بعد.",
                  )}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b text-start text-muted-foreground">
                        <th className="py-2 pe-3 text-start">{tr("Date", "التاريخ")}</th>
                        <th className="py-2 pe-3 text-start">{tr("Réglage", "الإعداد")}</th>
                        <th className="py-2 pe-3 text-start">{tr("Auteur", "المسؤول")}</th>
                        <th className="py-2 pe-3 text-start">{tr("Changement", "التغيير")}</th>
                        <th className="py-2 text-start">{tr("Motif", "السبب")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {auditQ.data.map((row) => (
                        <tr key={row.id}>
                          <td className="py-2 pe-3 whitespace-nowrap">
                            {formatDate(row.created_at, locale)}
                          </td>
                          <td className="py-2 pe-3 font-mono">{row.setting_key}</td>
                          <td className="py-2 pe-3">{row.changed_by_email ?? "—"}</td>
                          <td className="py-2 pe-3 font-mono">
                            <span className="text-muted-foreground">{fmtVal(row.old_value)}</span>{" "}
                            <ArrowRight className="inline h-3 w-3" />{" "}
                            <span className="font-semibold text-primary">
                              {fmtVal(row.new_value)}
                            </span>
                          </td>
                          <td className="py-2 text-muted-foreground">{row.reason ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Aperçu de l'effet avant enregistrement */}
      <Dialog open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {preview?.isReset
                ? tr("Confirmer le rétablissement par défaut", "تأكيد استعادة القيمة الافتراضية")
                : tr("Aperçu de l'effet avant enregistrement", "معاينة الأثر قبل الحفظ")}
            </DialogTitle>
            <DialogDescription>
              {preview ? tr(preview.desc.label_fr, preview.desc.label_ar) : ""}
            </DialogDescription>
          </DialogHeader>
          {preview && (
            <div className="space-y-3 text-sm">
              <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1.5">
                <p>
                  <strong>{tr("Ancienne valeur :", "القيمة القديمة:")}</strong>{" "}
                  <code className="break-all">{fmtVal(preview.oldValue)}</code>
                </p>
                <p>
                  <strong>{tr("Nouvelle valeur :", "القيمة الجديدة:")}</strong>{" "}
                  <code className="break-all font-semibold text-primary">
                    {fmtVal(preview.newValue)}
                  </code>
                </p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <strong>{tr("Effet attendu :", "الأثر المتوقع:")}</strong>{" "}
                {tr(preview.desc.impact_fr, preview.desc.impact_ar)}
              </div>
              <div className="space-y-1">
                <Label className="text-xs">
                  {tr("Motif de la modification (journalisé)", "سبب التعديل (يُسجل في السجل)")}
                </Label>
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={tr("Ex. Ajustement campagne Ramadan", "مثال: تعديل لحملة رمضان")}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreview(null)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={saveMut.isPending || !preview}
              onClick={() =>
                preview &&
                saveMut.mutate({
                  key: preview.desc.key,
                  value: preview.newValue,
                  reason,
                  ...(preview.isReset ? { isReset: true } : {}),
                })
              }
            >
              {saveMut.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}
              {tr("Valider et enregistrer", "تأكيد وحفظ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SettingEditor({
  desc,
  value,
  disabled,
  onChange,
}: {
  desc: AppSettingDescriptor;
  value: unknown;
  disabled: boolean;
  onChange: (next: unknown) => void;
}) {
  const { tr } = useI18n();

  if (typeof desc.defaultValue === "number") {
    return (
      <div className="max-w-xs">
        <Input
          type="number"
          disabled={disabled}
          value={Number(value ?? desc.defaultValue)}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </div>
    );
  }

  if (Array.isArray(desc.defaultValue)) {
    const arr = Array.isArray(value) ? (value as string[]) : (desc.defaultValue as string[]);
    return (
      <div className="space-y-1">
        <Label className="text-xs text-muted-foreground">
          {tr("Liste séparée par des virgules", "قائمة مفصولة بفواصل")}
        </Label>
        <Input
          disabled={disabled}
          value={arr.join(", ")}
          onChange={(e) =>
            onChange(
              e.target.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            )
          }
        />
      </div>
    );
  }

  if (typeof desc.defaultValue === "object" && desc.defaultValue !== null) {
    const obj = {
      ...(desc.defaultValue as Record<string, unknown>),
      ...(typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {}),
    };
    return (
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(obj).map(([k, v]) => (
          <label key={k} className="space-y-1 text-xs">
            <span className="block text-muted-foreground">{k}</span>
            {typeof v === "boolean" ? (
              <div className="flex h-9 items-center gap-2 rounded-md border px-2.5">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={v}
                  onChange={(e) => onChange({ ...obj, [k]: e.target.checked })}
                />
                <span>{v ? tr("Activé", "مفعّل") : tr("Désactivé", "معطّل")}</span>
              </div>
            ) : k === "mode" ? (
              <select
                disabled={disabled}
                className="flex h-9 w-full rounded-md border bg-background px-2 text-xs"
                value={String(v)}
                onChange={(e) => onChange({ ...obj, [k]: e.target.value })}
              >
                <option value="alert">{tr("Alerte seulement", "تنبيه فقط")}</option>
                <option value="block">
                  {tr("Blocage avec validation admin", "منع مع موافقة الإدارة")}
                </option>
              </select>
            ) : k === "badge_format" ? (
              <select
                disabled={disabled}
                className="flex h-9 w-full rounded-md border bg-background px-2 text-xs"
                value={String(v)}
                onChange={(e) => onChange({ ...obj, [k]: e.target.value })}
              >
                <option value="percent">{tr("Pourcentage (-20%)", "نسبة مئوية")}</option>
                <option value="amount">{tr("Montant (-45.000 DT)", "مبلغ بالدينار")}</option>
              </select>
            ) : Array.isArray(v) ? (
              <Input
                disabled={disabled}
                value={v.join(",")}
                onChange={(e) =>
                  onChange({
                    ...obj,
                    [k]: e.target.value
                      .split(",")
                      .map((x) => Number(x.trim()))
                      .filter((n) => Number.isFinite(n)),
                  })
                }
              />
            ) : typeof v === "string" ? (
              <Input
                disabled={disabled}
                value={v}
                onChange={(e) => onChange({ ...obj, [k]: e.target.value })}
              />
            ) : (
              <Input
                type="number"
                step="any"
                disabled={disabled}
                value={Number(v ?? 0)}
                onChange={(e) => onChange({ ...obj, [k]: Number(e.target.value) })}
              />
            )}
          </label>
        ))}
      </div>
    );
  }

  return null;
}
