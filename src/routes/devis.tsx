import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { FileText, Loader2 } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useCart } from "@/lib/cart";
import { dbErrorMessage, formatTND } from "@/lib/format";
import { buildHreflangLinks } from "@/lib/growth/seo";
import { useI18n } from "@/lib/i18n";
import { getAppConfig } from "@/lib/config-center";

export const Route = createFileRoute("/devis")({
  head: ({ match }) => ({
    meta: [
      { title: "Demande de devis — Maison Noura" },
      {
        name: "description",
        content:
          "Demandez un devis officiel en TND depuis votre panier et convertissez-le en commande en un clic.",
      },
    ],
    links: buildHreflangLinks("/devis", match.search),
  }),
  component: QuoteRequestPage,
});

function QuoteRequestPage() {
  const { tr, locale } = useI18n();
  const cart = useCart();
  const [form, setForm] = useState({
    customer_name: "",
    company_name: "",
    phone: "",
    email: "",
    city: "Tunis",
    address: "",
    notes: "",
  });
  const [result, setResult] = useState<{
    quote_number: string;
    total_tnd: number;
    valid_until: string;
  } | null>(null);

  const reqMut = useMutation({
    mutationFn: async () => {
      if (cart.items.length === 0) {
        throw new Error(
          tr(
            "Ajoutez au moins un article au panier pour générer un devis.",
            "أضف منتجاً واحداً على الأقل للسلة.",
          ),
        );
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("request_customer_quote", {
        _customer_name: form.customer_name,
        _phone: form.phone,
        _email: form.email || null,
        _company_name: form.company_name || null,
        _city: form.city,
        _address: form.address || "À préciser",
        _notes: form.notes || null,
        _items: cart.items.map((i) => ({ variant_id: i.variantId, quantity: i.qty })),
      });
      if (error) throw error;
      return data as { quote_number: string; total_tnd: number; valid_until: string };
    },
    onSuccess: (data) => {
      setResult(data);
      toast.success(
        tr(`Devis ${data.quote_number} enregistré`, `تم تسجيل عرض السعر ${data.quote_number}`),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  if (!getAppConfig("features.quotes").enabled) {
    return (
      <StoreLayout>
        <p className="mx-auto max-w-2xl px-4 py-16 text-center text-sm text-muted-foreground">
          {tr(
            "Les demandes de devis ne sont pas ouvertes pour le moment.",
            "طلبات عروض الأسعار غير متاحة حالياً.",
          )}
        </p>
      </StoreLayout>
    );
  }

  return (
    <StoreLayout>
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-10">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            {tr("Demande de devis", "طلب عرض سعر")}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {tr(
              "Recevez un devis chiffré en TND à partir des articles de votre panier, puis transformez-le en commande en un clic.",
              "احصل على عرض سعر مفصل بالدينار التونسي انطلاقاً من سلتك وحوّله إلى طلبية بنقرة واحدة.",
            )}
          </p>
        </div>

        {result ? (
          <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-sm text-emerald-950">
            <p className="font-semibold">
              {tr("Devis enregistré :", "تم تسجيل عرض السعر:")} {result.quote_number}
            </p>
            <p>
              {tr("Montant estimé :", "المبلغ التقديري:")}{" "}
              <strong>{formatTND(result.total_tnd, locale)}</strong> ·{" "}
              {tr("Valable jusqu'au", "صالح إلى")} {result.valid_until}
            </p>
            <Button asChild size="sm">
              <Link to="/shop">{tr("Retour à la boutique", "العودة للمتجر")}</Link>
            </Button>
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-[1.2fr_1fr]">
            <form
              className="space-y-3 rounded-2xl border bg-card p-6"
              onSubmit={(e) => {
                e.preventDefault();
                reqMut.mutate();
              }}
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <Label className="text-xs">{tr("Nom complet", "الاسم الكامل")}</Label>
                  <Input
                    required
                    value={form.customer_name}
                    onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                  />
                </div>
                <div>
                  <Label className="text-xs">{tr("Société (optionnel)", "الشركة (اختياري)")}</Label>
                  <Input
                    value={form.company_name}
                    onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <Label className="text-xs">{tr("Téléphone", "الهاتف")}</Label>
                  <Input
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </div>
                <div>
                  <Label className="text-xs">{tr("E-mail", "البريد الإلكتروني")}</Label>
                  <Input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <Label className="text-xs">{tr("Gouvernorat / Ville", "الولاية")}</Label>
                  <Input
                    required
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                  />
                </div>
                <div>
                  <Label className="text-xs">{tr("Adresse", "العنوان")}</Label>
                  <Input
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label className="text-xs">
                  {tr("Précisions (délai, quantités, matricule fiscal)", "ملاحظات إضافية")}
                </Label>
                <Textarea
                  rows={3}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>
              <Button
                type="submit"
                disabled={reqMut.isPending || cart.items.length === 0}
                className="w-full"
              >
                {reqMut.isPending ? (
                  <Loader2 className="me-1 h-4 w-4 animate-spin" />
                ) : (
                  <FileText className="me-1 h-4 w-4" />
                )}
                {tr("Envoyer la demande de devis", "إرسال طلب عرض السعر")}
              </Button>
            </form>

            <aside className="space-y-3 rounded-2xl border bg-card p-6 text-sm">
              <h2 className="font-semibold">
                {tr("Articles du panier", "المنتجات في السلة")} ({cart.items.length})
              </h2>
              {cart.items.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {tr(
                    "Votre panier est vide. Ajoutez des articles depuis la boutique.",
                    "سلتك فارغة.",
                  )}
                </p>
              ) : (
                <ul className="divide-y text-xs">
                  {cart.items.map((it) => (
                    <li key={it.variantId} className="flex justify-between py-2">
                      <span>
                        {it.name_fr} × {it.qty}
                      </span>
                      <span className="font-semibold">
                        {formatTND(it.unitPrice * it.qty, locale)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </aside>
          </div>
        )}
      </div>
    </StoreLayout>
  );
}
