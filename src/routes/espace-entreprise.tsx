import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Building2, CheckCircle2, Loader2 } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatTND } from "@/lib/format";
import { buildHreflangLinks } from "@/lib/growth/seo";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/espace-entreprise")({
  head: ({ match }) => ({
    meta: [
      { title: "Espace Entreprise (B2B) — Maison Noura" },
      {
        name: "description",
        content:
          "Compte professionnel, remises dédiées, plafond de crédit et paiement à terme en Tunisie.",
      },
    ],
    links: buildHreflangLinks("/espace-entreprise", match.search),
  }),
  component: B2bPortalPage,
});

type B2bAccount = {
  id: string;
  company_name: string;
  tax_id: string;
  status: "pending" | "approved" | "suspended";
  discount_pct: number;
  credit_limit_tnd: number;
  credit_used_tnd: number;
  payment_terms_days: number;
};

function B2bPortalPage() {
  const { tr, locale } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [form, setForm] = useState({
    company_name: "",
    tax_id: "",
    contact_name: "",
    phone: "",
    email: "",
  });

  const accQ = useQuery({
    queryKey: ["b2b", "my-account", user?.id],
    enabled: !!user,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("b2b_accounts")
        .select("*")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return (data ?? null) as B2bAccount | null;
    },
  });

  const requestMut = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Connexion requise");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase as any).from("b2b_accounts").insert({
        user_id: user.id,
        company_name: form.company_name.trim(),
        tax_id: form.tax_id.trim(),
        contact_name: form.contact_name.trim(),
        phone: form.phone.trim(),
        email: (form.email || user.email || "").trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(
        tr(
          "Demande de compte entreprise envoyée pour validation.",
          "تم إرسال طلب حساب الشركة للمراجعة.",
        ),
      );
      qc.invalidateQueries({ queryKey: ["b2b", "my-account"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <StoreLayout>
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-10">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
            <Building2 className="h-7 w-7 text-primary" />
            {tr("Espace Entreprise (B2B)", "فضاء الشركات")}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {tr(
              "Tarifs professionnels, remises dédiées, plafond de crédit maîtrisé et paiement à terme après validation de votre compte.",
              "أسعار مهنية، تخفيضات مخصصة، سقف ائتمان مضبوط ودفع مؤجل بعد المصادقة على حسابكم.",
            )}
          </p>
        </div>

        {!user ? (
          <div className="space-y-3 rounded-2xl border bg-card p-6 text-sm">
            <p>
              {tr(
                "Connectez-vous pour ouvrir ou consulter votre compte professionnel.",
                "سجّل الدخول لفتح أو متابعة حساب شركتك.",
              )}
            </p>
            <Button asChild>
              <Link to="/auth" search={{ redirect: "/espace-entreprise" }}>
                {tr("Se connecter", "تسجيل الدخول")}
              </Link>
            </Button>
          </div>
        ) : accQ.data ? (
          <div className="space-y-4 rounded-2xl border bg-card p-6 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">{accQ.data.company_name}</h2>
                <p className="text-xs text-muted-foreground">
                  {tr("Matricule fiscal :", "المعرف الجبائي:")} {accQ.data.tax_id}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {accQ.data.status === "approved"
                  ? tr("Compte validé", "حساب مصادق عليه")
                  : accQ.data.status === "pending"
                    ? tr("En attente de validation", "في انتظار المصادقة")
                    : tr("Suspendu", "معلّق")}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border p-3">
                <p className="text-xs text-muted-foreground">
                  {tr("Remise pro", "التخفيض المهني")}
                </p>
                <p className="text-xl font-bold">{accQ.data.discount_pct} %</p>
              </div>
              <div className="rounded-xl border p-3">
                <p className="text-xs text-muted-foreground">
                  {tr("Crédit disponible", "الائتمان المتاح")}
                </p>
                <p className="text-xl font-bold">
                  {formatTND(
                    Math.max(
                      0,
                      Number(accQ.data.credit_limit_tnd) - Number(accQ.data.credit_used_tnd),
                    ),
                    locale,
                  )}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {tr("Plafond :", "السقف:")}{" "}
                  {formatTND(Number(accQ.data.credit_limit_tnd), locale)}
                </p>
              </div>
              <div className="rounded-xl border p-3">
                <p className="text-xs text-muted-foreground">
                  {tr("Délai de paiement", "أجل الدفع")}
                </p>
                <p className="text-xl font-bold">{accQ.data.payment_terms_days} j</p>
              </div>
            </div>
          </div>
        ) : (
          <form
            className="space-y-3 rounded-2xl border bg-card p-6"
            onSubmit={(e) => {
              e.preventDefault();
              requestMut.mutate();
            }}
          >
            <h2 className="text-base font-semibold">
              {tr("Ouvrir un compte entreprise", "فتح حساب شركة")}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label className="text-xs">{tr("Raison sociale", "اسم الشركة")}</Label>
                <Input
                  required
                  value={form.company_name}
                  onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                />
              </div>
              <div>
                <Label className="text-xs">{tr("Matricule fiscal", "المعرف الجبائي")}</Label>
                <Input
                  required
                  value={form.tax_id}
                  onChange={(e) => setForm({ ...form, tax_id: e.target.value })}
                />
              </div>
              <div>
                <Label className="text-xs">{tr("Responsable", "المسؤول")}</Label>
                <Input
                  required
                  value={form.contact_name}
                  onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
                />
              </div>
              <div>
                <Label className="text-xs">{tr("Téléphone", "الهاتف")}</Label>
                <Input
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
            </div>
            <Button type="submit" disabled={requestMut.isPending}>
              {requestMut.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}
              {tr("Soumettre la demande", "تقديم الطلب")}
            </Button>
          </form>
        )}
      </div>
    </StoreLayout>
  );
}
