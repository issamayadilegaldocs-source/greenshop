import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ArrowRight, Package, Plus, ShoppingBag } from "lucide-react";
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
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  navItems: CommandNavEntry[];
  onNewDraftOrder?: (() => void) | undefined;
}) {
  const { tr, locale } = useI18n();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");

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
      if (!term) return { orders: [], products: [] };
      const like = `%${term}%`;
      const [ordersRes, productsRes] = await Promise.all([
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
      ]);
      return {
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
    void navigate({ to: to as never, ...(params ? { params: params as never } : {}) });
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput
        value={search}
        onValueChange={setSearch}
        placeholder={tr(
          "Rechercher une page, commande (réf / tél) ou produit (SKU)…",
          "ابحث عن صفحة أو طلبية (مرجع / هاتف) أو منتج…",
        )}
      />
      <CommandList className="max-h-[420px]">
        <CommandEmpty>{tr("Aucun résultat trouvé.", "لم يتم العثور على نتائج.")}</CommandEmpty>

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
