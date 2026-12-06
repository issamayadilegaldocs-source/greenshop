import { QuotaCard } from "@/components/admin/QuotaCard";
import { IncidentsAndConnectorsPanel } from "@/components/admin/IncidentsAndConnectorsPanel";
import { IntegrationsStatusCard } from "@/components/admin/IntegrationsStatusCard";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Bell,
  Brain,
  ChevronRight,
  Database,
  FileText,
  Globe,
  Search,
  Shield,
  Sparkles,
  Store,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSystemHealth } from "@/components/admin/system/use-system-health";
import { PANEL, TONE, TONE_DOT, type Tone } from "@/components/admin/ui";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { canAccessAdminPath } from "@/lib/admin-rbac";
import { formatDate, formatAge } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { fetchRbacMatrix } from "@/lib/rbac.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/system")({
  head: () => ({
    meta: [{ title: "Système — Maison Noura" }, { name: "robots", content: "noindex" }],
  }),
  component: SystemPage,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type Card = {
  title: string;
  desc: string;
  icon: LucideIcon;
  to: string;
  tab?: string;
  status?: { label: string; tone: Tone } | undefined;
  /** Extra words the search matches. */
  words: string;
};

type Fix = {
  key: string;
  level: string;
  tone: Tone;
  title: string;
  sub: string;
  to: string;
  tab?: string;
  action: string;
};

const VERBS: Record<string, [string, string]> = {
  insert: ["a ajouté", "أضاف"],
  create: ["a créé", "أنشأ"],
  update: ["a modifié", "عدّل"],
  delete: ["a supprimé", "حذف"],
};

const ENTITIES: Record<string, [string, string]> = {
  orders: ["une commande", "طلبية"],
  products: ["un produit", "منتجاً"],
  product_variants: ["une variante", "متغيراً"],
  categories: ["une catégorie", "قسماً"],
  inventory: ["le stock", "المخزون"],
  purchase_orders: ["un bon de commande", "أمر شراء"],
  suppliers: ["un fournisseur", "مورداً"],
  store_settings: ["les réglages de la boutique", "إعدادات المتجر"],
  user_roles: ["un rôle d'équipe", "دوراً"],
  user_rbac_roles: ["un rôle d'équipe", "دوراً"],
  rbac_role_permissions: ["les permissions d'un rôle", "صلاحيات دور"],
  returns: ["un retour", "إرجاعاً"],
  promotions: ["une promotion", "عرضاً"],
};

/** Readable sentence for trigger-written rows, which carry only an operation and a table. */
function describeAction(action: string, entity: string, tr: (fr: string, ar: string) => string) {
  const verb = VERBS[action];
  const what = ENTITIES[entity];
  return `${verb ? tr(...verb) : action.replace(/[_.]/g, " ")} ${
    what ? tr(...what) : entity.replace(/_/g, " ")
  }`;
}

function useTeam(enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "system-team"],
    enabled,
    queryFn: async () => {
      const [matrix, legacy, logs, recent] = await Promise.all([
        fetchRbacMatrix(),
        supabase.from("user_roles").select("user_id, role"),
        db
          .from("audit_logs")
          .select("id, actor_id, actor_email, action, entity, summary, created_at")
          .order("created_at", { ascending: false })
          .limit(6),
        // ponytail: "last active" = last audited action in the newest 1000 rows
        db
          .from("audit_logs")
          .select("actor_id, created_at")
          .order("created_at", { ascending: false })
          .limit(1000),
      ]);
      if (legacy.error) throw legacy.error;
      const staff = legacy.data.filter((r) => ["admin", "staff"].includes(r.role as string));
      const ids = [...new Set([...matrix.assignments, ...staff].map((r) => r.user_id as string))];
      const profiles = ids.length
        ? ((await supabase.from("profiles").select("id, full_name, email").in("id", ids)).data ??
          [])
        : [];
      const nameOf = (id: string | null) => {
        const p = profiles.find((x) => x.id === id);
        return p?.full_name || p?.email || null;
      };
      const members = ids.map((id) => {
        const codes = matrix.assignments
          .filter((a: { user_id: string }) => a.user_id === id)
          .map((a: { role_code: string }) => a.role_code);
        const legacyRole = staff.find((s) => s.user_id === id)?.role as string | undefined;
        const roles = codes.length ? matrix.roles.filter((r) => codes.includes(r.code)) : [];
        const modules = [
          ...new Set(
            matrix.rolePermissions
              .filter((m) => codes.includes(m.role_code))
              .map((m) => m.permission_code.split(".")[0]!),
          ),
        ];
        const full =
          legacyRole === "admin" || codes.includes("super_admin") || codes.includes("admin");
        const lastSeen = (
          (recent.data ?? []) as { actor_id: string | null; created_at: string }[]
        ).find((l) => l.actor_id === id)?.created_at;
        return {
          id,
          name: nameOf(id) ?? id.slice(0, 8),
          roles,
          legacyRole,
          modules,
          full,
          lastSeen,
        };
      });
      return {
        members,
        roleCount: matrix.roles.length,
        logs: (
          (logs.data ?? []) as {
            id: string;
            actor_id: string | null;
            actor_email: string | null;
            summary: string | null;
            action: string;
            entity: string;
            created_at: string;
          }[]
        ).map((l) => ({ ...l, who: nameOf(l.actor_id) ?? l.actor_email })),
      };
    },
  });
}

function SystemPage() {
  const { tr, locale } = useI18n();
  const auth = useAuth();
  const [search, setSearch] = useState("");
  const health = useSystemHealth();
  const team = useTeam(auth.isAdmin);
  const h = health.data;
  const members = team.data?.members ?? [];
  const mfaOf = (id: string) => h?.mfa?.find((m) => m.user_id === id)?.enrolled;
  const withoutMfa = members.filter((m) => mfaOf(m.id) === false);
  const failed = h?.failedAutomations ?? [];

  const fixes: Fix[] = [
    ...withoutMfa.slice(0, 2).map((m) => ({
      key: m.id,
      level: tr("Sécurité", "الأمان"),
      tone: "err" as const,
      title: tr(
        `${m.name} n'a pas activé la double authentification`,
        `${m.name} لم يفعّل المصادقة الثنائية`,
      ),
      sub: tr("Ce compte accède à l'administration.", "هذا الحساب يدخل إلى الإدارة."),
      to: "/admin/settings",
      tab: "mfa",
      action: tr("Voir la sécurité", "عرض الأمان"),
    })),
    ...(failed[0]
      ? [
          {
            key: "automation",
            level: tr("Échec", "فشل"),
            tone: "err" as const,
            title: tr(
              `Automatisation « ${failed[0].workflow_name} » en échec`,
              `فشل الأتمتة « ${failed[0].workflow_name} »`,
            ),
            sub: failed[0].error_message ?? "",
            to: "/admin/automations",
            action: tr("Voir l'erreur", "عرض الخطأ"),
          },
        ]
      : []),
    ...(h?.backup?.status === "failed"
      ? [
          {
            key: "backup",
            level: tr("Échec", "فشل"),
            tone: "err" as const,
            title: tr("La dernière sauvegarde a échoué", "فشلت آخر نسخة احتياطية"),
            sub: formatDate(h.backup.created_at, locale, true),
            to: "/admin/audit-total",
            action: tr("Voir l'audit", "عرض التدقيق"),
          },
        ]
      : []),
    ...(h?.findings ?? []).map((f) => ({
      key: f.id,
      level: f.severity === "critique" ? tr("Critique", "حرج") : tr("Majeur", "هام"),
      tone: (f.severity === "critique" ? "err" : "warn") as Tone,
      title: tr(f.title_fr, f.title_ar),
      sub: f.recommended_action ?? "",
      to: "/admin/audit-total",
      action: tr("Corriger", "تصحيح"),
    })),
  ].slice(0, 3);

  const mfaOn = h?.mfa?.filter((m) => m.enrolled).length ?? 0;
  const cards: Card[] = [
    {
      title: tr("Boutique", "المتجر"),
      desc: tr(
        "Nom, coordonnées, zones et frais de livraison, retours.",
        "الاسم والاتصال والتوصيل والإرجاع.",
      ),
      icon: Store,
      to: "/admin/settings",
      tab: "store",
      words: "tva taxe devise livraison adresse",
    },
    {
      title: tr("Équipe & rôles", "الفريق والأدوار"),
      desc: tr("Membres, rôles et permissions par page.", "الأعضاء والأدوار والصلاحيات."),
      icon: Users,
      to: "/admin/settings",
      tab: "rbac",
      status: team.data
        ? {
            label: tr(
              `${members.length} membres · ${team.data.roleCount} rôles`,
              `${members.length} أعضاء · ${team.data.roleCount} أدوار`,
            ),
            tone: "ok",
          }
        : undefined,
      words: "utilisateur permission rbac staff",
    },
    {
      title: tr("Sécurité & connexion", "الأمان والدخول"),
      desc: tr(
        "Double authentification et règles de connexion.",
        "المصادقة الثنائية وقواعد الدخول.",
      ),
      icon: Shield,
      to: "/admin/settings",
      tab: "mfa",
      status: h?.mfa
        ? mfaOn === h.mfa.length
          ? { label: tr("2FA activée partout", "المصادقة مفعّلة للجميع"), tone: "ok" }
          : {
              label: tr(
                `${h.mfa.length - mfaOn} membre(s) sans 2FA`,
                `${h.mfa.length - mfaOn} بدون مصادقة ثنائية`,
              ),
              tone: "warn",
            }
        : undefined,
      words: "2fa mfa totp mot de passe session",
    },
    {
      title: tr("IA & clés API", "الذكاء الاصطناعي"),
      desc: tr("Clés, modèles utilisés et budget.", "المفاتيح والنماذج والميزانية."),
      icon: Sparkles,
      to: "/admin/settings",
      tab: "ai",
      status:
        h?.aiConfigured == null
          ? undefined
          : h.aiConfigured
            ? { label: tr("Clé active", "المفتاح مفعّل"), tone: "ok" }
            : { label: tr("Aucune clé", "لا يوجد مفتاح"), tone: "warn" },
      words: "openai gpt description modèle",
    },
    {
      title: tr("Centre IA & approbations", "مركز الذكاء والموافقات"),
      desc: tr("Propositions de l'IA à valider.", "اقتراحات الذكاء للمصادقة."),
      icon: Brain,
      to: "/admin/ai-center",
      words: "ia approbation",
    },
    {
      title: tr("Automatisations", "الأتمتة"),
      desc: tr("Relances, alertes stock, confirmations.", "التذكيرات وتنبيهات المخزون."),
      icon: Zap,
      to: "/admin/automations",
      status:
        h?.failedAutomations == null
          ? undefined
          : failed.length
            ? {
                label: tr(
                  `${failed.length} échec(s) sur 48 h`,
                  `${failed.length} فشل خلال 48 ساعة`,
                ),
                tone: "err",
              }
            : { label: tr("Aucun échec sur 48 h", "لا فشل خلال 48 ساعة"), tone: "ok" },
      words: "workflow règle relance",
    },
    {
      title: tr("Notifications & SMS", "الإشعارات والرسائل"),
      desc: tr("Messages envoyés aux clients et à l'équipe.", "الرسائل للحرفاء والفريق."),
      icon: Bell,
      to: "/admin/notifications",
      words: "sms twilio email message whatsapp",
    },
    {
      title: tr("Contenu du site", "محتوى الموقع"),
      desc: tr("Sections de la page d'accueil.", "أقسام الصفحة الرئيسية."),
      icon: Globe,
      to: "/admin/settings",
      tab: "cms",
      words: "cms page accueil bannière",
    },
    {
      title: tr("Audit & journal", "التدقيق والسجل"),
      desc: tr("Score de contrôle et points à corriger.", "نتيجة المراقبة والنقاط للتصحيح."),
      icon: FileText,
      to: "/admin/audit-total",
      status:
        h?.score != null
          ? { label: `Score ${h.score} / 100`, tone: h.score >= 65 ? "ok" : "warn" }
          : undefined,
      words: "audit log historique contrôle",
    },
    {
      title: tr("Journal d'activité", "سجل النشاط"),
      desc: tr("Historique des actions sensibles.", "تاريخ العمليات الحساسة."),
      icon: Database,
      to: "/admin/settings",
      tab: "audit",
      status: h?.backup
        ? {
            label: tr(
              `Sauvegarde : ${formatDate(h.backup.created_at, "fr")}`,
              `النسخة: ${formatDate(h.backup.created_at, "ar")}`,
            ),
            tone: h.backup.status === "success" ? "ok" : "err",
          }
        : undefined,
      words: "journal sauvegarde backup données",
    },
  ];

  // Settings tabs other than the store one are admin-only.
  const term = search.trim().toLowerCase();
  const visible = cards
    .filter((c) => canAccessAdminPath(c.to, auth))
    .filter((c) => !c.tab || c.tab === "store" || auth.isAdmin)
    .filter((c) => !term || `${c.title} ${c.desc} ${c.words}`.toLowerCase().includes(term));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-[28px] font-extrabold tracking-tight">{tr("Système", "النظام")}</h1>
          <p className="text-[15px] text-muted-foreground">
            {tr(
              "Réglages, équipe, sécurité et contrôle : tout ce qui fait tourner la boutique.",
              "الإعدادات والفريق والأمان والمراقبة.",
            )}
          </p>
        </div>
        <label className="flex h-11 w-full max-w-sm items-center gap-2.5 rounded-lg border border-input bg-card px-3.5">
          <Search className="h-[18px] w-[18px] text-muted-foreground" />
          <span className="sr-only">{tr("Chercher un réglage", "البحث عن إعداد")}</span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr("Chercher un réglage (ex. SMS, 2FA)", "ابحث عن إعداد (مثال: SMS)")}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </label>
      </div>

      {(h?.score != null || fixes.length > 0) && (
        <section className={cn(PANEL, "flex flex-wrap gap-5 p-5")}>
          {h?.score != null && (
            <div className="flex flex-[0_0_200px] flex-col justify-center gap-2 border-e pe-5">
              <span className="text-[13px] font-semibold text-muted-foreground">
                {tr("Score d'audit", "نتيجة التدقيق")}
              </span>
              <span className="text-4xl font-extrabold tracking-tight">
                {h.score}
                <span className="text-lg text-muted-foreground"> / 100</span>
              </span>
              <span className="h-1.5 overflow-hidden rounded bg-muted">
                <span className="block h-1.5 bg-success" style={{ width: `${h.score}%` }} />
              </span>
              <Link to="/admin/audit-total" className="text-[13px] font-semibold hover:underline">
                {tr("Voir l'audit complet", "عرض التدقيق الكامل")}
              </Link>
            </div>
          )}
          <div className="min-w-0 flex-[1_1_360px]">
            <h2 className="mb-1.5 text-[17px] font-bold">
              {fixes.length
                ? tr(`${fixes.length} point(s) à régler`, `${fixes.length} نقاط للمعالجة`)
                : tr("Aucun point urgent", "لا توجد نقاط عاجلة")}
            </h2>
            {fixes.map((f) => (
              <div key={f.key} className="flex flex-wrap items-center gap-3 border-b py-2.5">
                <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", TONE[f.tone])}>
                  {f.level}
                </span>
                <span className="min-w-0 flex-[1_1_240px]">
                  <span className="block font-semibold">{f.title}</span>
                  <span className="block text-[13px] text-muted-foreground">{f.sub}</span>
                </span>
                <Button asChild size="sm" className="h-9 font-bold">
                  <Link to={f.to} search={(f.tab ? { tab: f.tab } : {}) as never}>
                    {f.action}
                  </Link>
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-[17px] font-bold">{tr("Tous les réglages", "كل الإعدادات")}</h2>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3.5">
          {visible.map((c) => (
            <Link
              key={c.title}
              to={c.to}
              search={(c.tab ? { tab: c.tab } : {}) as never}
              className={cn(PANEL, "flex flex-col gap-2.5 p-4 hover:border-input")}
            >
              <span className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-lg bg-muted">
                  <c.icon className="h-5 w-5" />
                </span>
                <span className="flex-1 text-[15px] font-bold">{c.title}</span>
                <ChevronRight className="h-[18px] w-[18px] text-muted-foreground rtl:rotate-180" />
              </span>
              <span className="text-[13px] leading-snug text-muted-foreground">{c.desc}</span>
              {c.status && (
                <span className="mt-auto flex items-center gap-2 text-[13px] font-semibold">
                  <span
                    aria-hidden="true"
                    className={cn("h-2 w-2 rounded-full", TONE_DOT[c.status.tone])}
                  />
                  {c.status.label}
                </span>
              )}
            </Link>
          ))}
        </div>
        {visible.length === 0 && (
          <p className="rounded-xl border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">
            {tr(
              `Aucun réglage ne correspond à « ${search} ».`,
              `لا يوجد إعداد يطابق « ${search} ».`,
            )}
          </p>
        )}
      </section>

      {auth.isAdmin && team.data && (
        <div className="flex flex-wrap items-start gap-5">
          <section className={cn(PANEL, "min-w-0 flex-[2_1_560px] overflow-hidden")}>
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-4">
              <div>
                <h2 className="text-[17px] font-bold">{tr("Équipe & rôles", "الفريق والأدوار")}</h2>
                <p className="text-[13px] text-muted-foreground">
                  {tr(
                    "Chaque rôle n'ouvre que les pages dont il a besoin.",
                    "كل دور يفتح الصفحات التي يحتاجها فقط.",
                  )}
                </p>
              </div>
              <Button asChild className="h-10 font-bold">
                <Link to="/admin/settings" search={{ tab: "rbac" } as never}>
                  {tr("Inviter un membre", "دعوة عضو")}
                </Link>
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="border-b text-xs text-muted-foreground">
                  <tr>
                    {[
                      tr("Membre", "العضو"),
                      tr("Rôle", "الدور"),
                      tr("Accès", "الصلاحيات"),
                      "2FA",
                      tr("Action", "إجراء"),
                    ].map((label, i) => (
                      <th
                        key={i}
                        className="px-3 py-2.5 text-start font-semibold first:ps-5 last:pe-5 last:text-end"
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {members.map((m) => {
                    const mfa = mfaOf(m.id);
                    return (
                      <tr key={m.id}>
                        <td className="px-3 py-3 ps-5 font-semibold">
                          <span className="flex items-center gap-2.5">
                            <span
                              aria-hidden="true"
                              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-bold uppercase"
                            >
                              {String(m.name)
                                .split(/\s+/)
                                .map((w) => w[0])
                                .slice(0, 2)
                                .join("")}
                            </span>
                            <span className="flex flex-col gap-0.5">
                              {m.name}
                              <span className="text-xs font-normal text-muted-foreground">
                                {m.id === auth.user?.id
                                  ? tr("Actif maintenant", "نشط الآن")
                                  : m.lastSeen
                                    ? tr(
                                        `Actif il y a ${formatAge(m.lastSeen)}`,
                                        `نشط منذ ${formatAge(m.lastSeen, "ar")}`,
                                      )
                                    : "—"}
                              </span>
                            </span>
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold">
                            {m.roles.length
                              ? m.roles.map((r) => tr(r.name_fr, r.name_ar)).join(", ")
                              : (m.legacyRole ?? "—")}
                          </span>
                        </td>
                        <td className="max-w-64 px-3 py-3 text-[13px] text-muted-foreground">
                          {m.full ? tr("Tout", "الكل") : m.modules.join(", ") || "—"}
                        </td>
                        <td
                          className={cn(
                            "px-3 py-3 text-[13px] font-bold",
                            mfa === false && "text-destructive",
                            mfa === true && "text-success",
                          )}
                        >
                          {mfa == null
                            ? "—"
                            : mfa
                              ? tr("Activée", "مفعّلة")
                              : tr("Non activée", "غير مفعّلة")}
                        </td>
                        <td className="px-5 py-2 text-end">
                          <Button asChild variant="outline" size="sm" className="font-bold">
                            <Link to="/admin/settings" search={{ tab: "rbac" } as never}>
                              {tr("Modifier", "تعديل")}
                            </Link>
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className={cn(PANEL, "min-w-0 flex-[1_1_300px] px-5 py-4")}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3">
              <h2 className="text-[17px] font-bold">{tr("Journal d'activité", "سجل النشاط")}</h2>
              <Link
                to="/admin/settings"
                search={{ tab: "audit" } as never}
                className="text-[13px] font-semibold hover:underline"
              >
                {tr("Tout voir", "عرض الكل")}
              </Link>
            </div>
            {team.data.logs.length === 0 && (
              <p className="py-2 text-[13px] text-muted-foreground">
                {tr("Aucune activité.", "لا يوجد نشاط.")}
              </p>
            )}
            {team.data.logs.map((l) => (
              <div key={l.id} className="border-b py-2.5">
                <p className="text-sm">
                  <strong>{l.who ?? tr("Système", "النظام")}</strong>{" "}
                  {l.action === "login"
                    ? tr("s'est connecté au back-office", "سجّل الدخول إلى الإدارة")
                    : l.summary || describeAction(l.action, l.entity, tr)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatDate(l.created_at, locale, true)}
                </p>
              </div>
            ))}
          </section>
        </div>
      )}
      <IncidentsAndConnectorsPanel />
      <QuotaCard />
      <IntegrationsStatusCard />
    </div>
  );
}
