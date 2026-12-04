import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ArrowRight, Loader2, Package, Plus, ShoppingBag, Sparkles } from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { OrderStatusBadge } from "@/components/store/OrderStatus";
import { supabase } from "@/integrations/supabase/client";
import { askAdminCopilot, type AdminCopilotResponse } from "@/lib/ai/copilot.functions";
import { useI18n } from "@/lib/i18n";
import { formatTND } from "@/lib/format";
import type { OrderStatus } from "@/lib/orders";
import type { LucideIcon } from "lucide-react";

export type CommandNavEntry = {
  to: string;
  fr: string;
  ar: string;
  groupFr: string;
  groupAr: string;
  icon: LucideIcon;
};

export function AdminCommandPalette({
  open,
  onOpenChange,
  navItems,
  onNewDraftOrder,
  currentPath = "/admin/dashboard",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  navItems: CommandNavEntry[];
  onNewDraftOrder?: (() => void) | undefined;
  currentPath?: string | undefined;
}) {
  const { tr, locale } = useI18n();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [copilotRes, setCopilotRes] = useState<AdminCopilotResponse | null>(null);

  const copilotMut = useMutation({
    mutationFn: (query: string) =>
      askAdminCopilot({
        data: { query, currentPath, locale: locale === "ar" ? "ar" : "fr" },
      }),
    onSuccess: (res) => setCopilotRes(res),
  });

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [open, onOpenChange]);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 200);
    return () => clearTimeout(t);
  }, [search]);

  const liveSearch = useQuery({
    queryKey: ["admin", "cmd-search", debounced],
    enabled: open && debounced.length >= 2,
    queryFn: async () => {
      const term = debounced.replace(/[%,()]/g, " ").trim();
      if (!term) return { orders: [], products: [], customers: [], suppliers: [] };
      const like = `%${term}%`;
      // The database rules decide which of these lists a role may read.
      const [ordersRes, productsRes, customersRes, suppliersRes] = await Promise.all([
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (supabase as any)
          .from("orders")
          .select("id, reference, customer_name, phone, status, total")
          .is("archived_at", null)
          .or(`reference.ilike.${like},customer_name.ilike.${like},phone.ilike.${like}`)
          .order("created_at", { ascending: false })
          .limit(6),
        supabase
          .from("products")
          .select("id, name_fr, name_ar, sku, price, status")
          .or(`name_fr.ilike.${like},sku.ilike.${like}`)
          .order("updated_at", { ascending: false })
          .limit(6),
        supabase
          .from("profiles")
          .select("id, full_name, phone, email")
          .or(`full_name.ilike.${like},phone.ilike.${like},email.ilike.${like}`)
          .limit(5),
        supabase.from("suppliers").select("id, name").ilike("name", like).limit(5),
      ]);
      return {
        customers: customersRes.data ?? [],
        suppliers: suppliersRes.data ?? [],
        orders: (ordersRes.data ?? []) as {
          id: string;
          reference: string;
          customer_name: string;
          phone: string;
          status: OrderStatus;
          total: number;
        }[],
        products: (productsRes.data ?? []) as {
          id: string;
          name_fr: string;
          name_ar: string | null;
          sku: string;
          price: number;
          status: string;
        }[],
      };
    },
  });

  function go(to: string, params?: Record<string, string>) {
    onOpenChange(false);
    setSearch("");
    setCopilotRes(null);
    void navigate({ to: to as never, ...(params ? { params: params as never } : {}) });
  }

  const trimmedSearch = search.trim();
  const canAskCopilot = trimmedSearch.length >= 3;

  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setCopilotRes(null);
        onOpenChange(next);
      }}
    >
      <CommandInput
        value={search}
        onValueChange={(v) => {
          setSearch(v);
          if (!v.trim()) setCopilotRes(null);
        }}
        placeholder={tr(
          "Page, commande, produit ou question Copilote IA…",
          "صفحة، طلبية، منتج أو سؤال للمساعد الذكي…",
        )}
      />
      <CommandList className="max-h-[440px]">
        <CommandEmpty>
          {canAskCopilot ? (
            <button
              type="button"
              onClick={() => copilotMut.mutate(trimmedSearch)}
              className="mx-auto inline-flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/10"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {tr(
                `Demander au Copilote IA : « ${trimmedSearch} »`,
                `اسأل المساعد الذكي: «${trimmedSearch}»`,
              )}
            </button>
          ) : (
            tr("Aucun résultat trouvé.", "لم يتم العثور على نتائج.")
          )}
        </CommandEmpty>

        {canAskCopilot && (
          <CommandGroup
            heading={tr("Copilote IA (page & droits RBAC)", "المساعد الذكي حسب الصلاحيات")}
          >
            <CommandItem
              value={`copilot ai ${trimmedSearch}`}
              onSelect={() => copilotMut.mutate(trimmedSearch)}
            >
              {copilotMut.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
              ) : (
                <Sparkles className="h-4 w-4 text-primary" />
              )}
              <span className="font-medium">
                {copilotMut.isPending
                  ? tr("Analyse en cours…", "جاري التحليل…")
                  : tr(
                      `Demander au Copilote IA : « ${trimmedSearch} »`,
                      `اسأل المساعد: «${trimmedSearch}»`,
                    )}
              </span>
            </CommandItem>
          </CommandGroup>
        )}

        {copilotRes && (
          <div className="mx-2 my-2 space-y-2 rounded-xl border border-primary/20 bg-primary-soft/25 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5" />
                {tr("Réponse Copilote", "إجابة المساعد")}
              </span>
              <span className="text-[10px] text-muted-foreground">
                {copilotRes.mode === "openai" ? "OpenAI + SQL" : "SQL"}
              </span>
            </div>
            <pre className="whitespace-pre-wrap font-sans leading-relaxed text-foreground">
              {copilotRes.answer}
            </pre>
            {copilotRes.links.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {copilotRes.links.map((lnk) => (
                  <button
                    key={`${lnk.to}-${lnk.label}`}
                    type="button"
                    onClick={() => go(lnk.to, lnk.params)}
                    className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-[11px] font-medium hover:border-primary hover:text-primary"
                  >
                    {lnk.label}
                    <ArrowRight className="h-3 w-3 rtl:rotate-180" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {onNewDraftOrder && (
          <CommandGroup heading={tr("Actions rapides", "إجراءات سريعة")}>
            <CommandItem
              value="nouvelle commande whatsapp telephone creer draft order"
              onSelect={() => {
                onOpenChange(false);
                onNewDraftOrder();
              }}
            >
              <Plus className="h-4 w-4 text-primary" />
              <span className="font-medium">
                {tr("Nouvelle commande (WhatsApp / Téléphone)", "طلبية جديدة (واتساب / هاتف)")}
              </span>
            </CommandItem>
            <CommandItem
              value="nouveau produit ajouter catalogue"
              onSelect={() => go("/admin/products/$productId", { productId: "new" })}
            >
              <Package className="h-4 w-4 text-primary" />
              <span>{tr("Ajouter un nouveau produit", "إضافة منتج جديد")}</span>
            </CommandItem>
          </CommandGroup>
        )}

        {(liveSearch.data?.orders.length ?? 0) > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading={tr("Commandes trouvées", "الطلبات المطابقة")}>
              {liveSearch.data!.orders.map((o) => (
                <CommandItem
                  key={o.id}
                  value={`order ${o.reference} ${o.customer_name} ${o.phone}`}
                  onSelect={() => go("/admin/orders/$orderId", { orderId: o.id })}
                  className="flex items-center justify-between gap-2"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <ShoppingBag className="h-4 w-4 shrink-0 text-primary" />
                    <span className="font-mono font-semibold">{o.reference}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {o.customer_name} · {o.phone}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <OrderStatusBadge status={o.status} />
                    <span className="text-xs font-semibold tabular-nums">
                      {formatTND(o.total, locale)}
                    </span>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {(liveSearch.data?.products.length ?? 0) > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading={tr("Produits trouvés", "المنتجات المطابقة")}>
              {liveSearch.data!.products.map((p) => (
                <CommandItem
                  key={p.id}
                  value={`product ${p.name_fr} ${p.name_ar ?? ""} ${p.sku}`}
                  onSelect={() => go("/admin/products/$productId", { productId: p.id })}
                  className="flex items-center justify-between gap-2"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Package className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="truncate font-medium">
                      {locale === "ar" && p.name_ar ? p.name_ar : p.name_fr}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">{p.sku}</span>
                  </div>
                  <span className="shrink-0 text-xs font-semibold tabular-nums">
                    {formatTND(p.price, locale)}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {(liveSearch.data?.customers.length ?? 0) > 0 && (
          <CommandGroup heading={tr("Clients trouvés", "الحرفاء المطابقون")}>
            {liveSearch.data!.customers.map((c) => (
              <CommandItem
                key={c.id}
                value={`customer ${c.full_name ?? ""} ${c.phone ?? ""} ${c.email ?? ""} ${debounced}`}
                onSelect={() => {
                  onOpenChange(false);
                  setSearch("");
                  void navigate({
                    to: "/admin/customers",
                    search: { q: c.phone || c.email || c.full_name || "" } as never,
                  });
                }}
              >
                <span className="truncate font-medium">{c.full_name ?? c.email}</span>
                <span className="text-xs text-muted-foreground" dir="ltr">
                  {c.phone}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {(liveSearch.data?.suppliers.length ?? 0) > 0 && (
          <CommandGroup heading={tr("Fournisseurs trouvés", "المزودون المطابقون")}>
            {liveSearch.data!.suppliers.map((s) => (
              <CommandItem
                key={s.id}
                value={`supplier ${s.name} ${debounced}`}
                onSelect={() => go("/admin/suppliers")}
              >
                {s.name}
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        <CommandSeparator />
        <CommandGroup heading={tr("Navigation Admin", "التنقل في الإدارة")}>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <CommandItem
                key={item.to}
                value={`${item.fr} ${item.ar} ${item.groupFr} ${item.groupAr} ${item.to}`}
                onSelect={() => go(item.to)}
                className="flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 text-muted-foreground" />
                  <span>{tr(item.fr, item.ar)}</span>
                </div>
                <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  {tr(item.groupFr, item.groupAr)}
                  <ArrowRight className="h-3 w-3" />
                </span>
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
