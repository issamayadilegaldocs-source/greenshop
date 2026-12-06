import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Building2, CreditCard, FileText, Loader2, MapPin, Wrench } from "lucide-react";
import { PageHeader } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { B2bPriceGridPanel, type B2bAccountRow } from "@/components/admin/B2bPriceGridPanel";
import { QuoteEditorRow, type EditableQuoteLine } from "@/components/admin/QuoteEditorRow";
import { Lot8OpsPanel } from "@/components/admin/Lot8OpsPanel";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/admin/reference-hub")({
  component: AdminReferenceHub,
});

function AdminReferenceHub() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;

  const [partnerName, setPartnerName] = useState("");
  const [partnerRate, setPartnerRate] = useState("0");
  const [partnerMin, setPartnerMin] = useState("200");

  const [onlyOverdueQuotes, setOnlyOverdueQuotes] = useState(false);
  const overdueQuotesQ = useQuery({
    queryKey: ["admin", "overdue-quotes"],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("get_overdue_quotes");
      if (error || !Array.isArray(data)) return new Set<string>();
      return new Set<string>((data as Array<{ id: string }>).map((r) => r.id));
    },
  });

  const quotesQ = useQuery({
    queryKey: ["admin", "customer-quotes"],
    queryFn: async () => {
      const { data, error } = await sb
        .from("customer_quotes")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as Array<{
        id: string;
        quote_number: string;
        customer_name: string;
        company_name: string | null;
        phone: string;
        total_tnd: number;
        status: string;
        valid_until: string;
        created_at: string;
      }>;
    },
  });

  const savQ = useQuery({
    queryKey: ["admin", "sav-repairs"],
    queryFn: async () => {
      const { data, error } = await sb
        .from("sav_repairs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as Array<{
        id: string;
        ticket_number: string;
        customer_name: string;
        product_name: string;
        status: string;
        target_date: string;
      }>;
    },
  });

  const b2bQ = useQuery({
    queryKey: ["admin", "b2b-accounts"],
    queryFn: async () => {
      const { data, error } = await sb
        .from("b2b_accounts")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as Array<{
        id: string;
        company_name: string;
        tax_id: string;
        status: string;
        discount_pct: number;
        credit_limit_tnd: number;
        payment_terms_days: number;
      }>;
    },
  });

  const partnersQ = useQuery({
    queryKey: ["admin", "installment-partners"],
    queryFn: async () => {
      const { data, error } = await sb.from("installment_partners").select("*").order("name");
      if (error) throw error;
      return data as Array<{
        id: string;
        name: string;
        annual_rate_pct: number;
        min_amount_tnd: number;
        has_signed_convention: boolean;
        is_active: boolean;
      }>;
    },
  });

  const storesQ = useQuery({
    queryKey: ["admin", "warehouses-stores"],
    queryFn: async () => {
      const { data, error } = await sb.from("warehouses").select("*").order("name_fr");
      if (error) throw error;
      return data as Array<{
        id: string;
        name_fr: string;
        name_ar: string | null;
        city: string;
        address: string | null;
        phone: string | null;
        sav_phone: string | null;
        b2b_phone: string | null;
        is_public_store: boolean;
        allow_click_collect: boolean;
        opening_hours: Record<string, string> | null;
      }>;
    },
  });

  const updateStoreMut = useMutation({
    mutationFn: async (patch: {
      id: string;
      is_public_store?: boolean;
      allow_click_collect?: boolean;
      opening_hours?: Record<string, string>;
    }) => {
      const { id, ...rest } = patch;
      const { error } = await sb.from("warehouses").update(rest).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Point de vente mis à jour", "تم تحديث نقطة البيع"));
      qc.invalidateQueries({ queryKey: ["admin", "warehouses-stores"] });
      qc.invalidateQueries({ queryKey: ["public", "store-locator"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const convertQuoteMut = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await sb.rpc("convert_quote_to_order", { _quote_id: id });
      if (error) throw error;
      return data as { reference: string };
    },
    onSuccess: (res) => {
      toast.success(
        tr(
          `Devis converti en commande ${res.reference}`,
          `تم تحويل العرض إلى طلبية ${res.reference}`,
        ),
      );
      qc.invalidateQueries({ queryKey: ["admin", "customer-quotes"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const updateSavMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await sb
        .from("sav_repairs")
        .update({ status, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Statut SAV mis à jour", "تم تحديث حالة الصيانة"));
      qc.invalidateQueries({ queryKey: ["admin", "sav-repairs"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const approveB2bMut = useMutation({
    mutationFn: async ({
      id,
      status,
      discount,
      limit,
    }: {
      id: string;
      status: string;
      discount: number;
      limit: number;
    }) => {
      const { error } = await sb
        .from("b2b_accounts")
        .update({
          status,
          discount_pct: discount,
          credit_limit_tnd: limit,
          approved_at: status === "approved" ? new Date().toISOString() : null,
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Compte B2B mis à jour", "تم تحديث حساب الشركة"));
      qc.invalidateQueries({ queryKey: ["admin", "b2b-accounts"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const addPartnerMut = useMutation({
    mutationFn: async () => {
      const { error } = await sb.from("installment_partners").insert({
        name: partnerName.trim(),
        annual_rate_pct: Number(partnerRate) || 0,
        min_amount_tnd: Number(partnerMin) || 200,
        has_signed_convention: false,
        is_active: false,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setPartnerName("");
      toast.success(
        tr(
          "Partenaire ajouté (masqué tant que la convention n'est pas signée).",
          "تمت إضافة الشريك.",
        ),
      );
      qc.invalidateQueries({ queryKey: ["admin", "installment-partners"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr(
          "Services commerciaux (Devis, SAV, B2B, Facilités)",
          "الخدمات التجارية (العروض، الصيانة، الشركات، التقسيط)",
        )}
        description={tr(
          "Gestion centralisée des devis, réparations SAV, comptes entreprise et partenaires paiement en plusieurs fois.",
          "إدارة عروض الأسعار، الصيانة، حسابات الشركات وشركاء الدفع بالتقسيط.",
        )}
      />

      <Tabs defaultValue="quotes" className="space-y-4">
        <TabsList className="flex flex-wrap">
          <TabsTrigger value="quotes" className="gap-1.5">
            <FileText className="h-3.5 w-3.5" /> {tr("Devis", "عروض الأسعار")} (
            {quotesQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="sav" className="gap-1.5">
            <Wrench className="h-3.5 w-3.5" /> {tr("SAV", "الصيانة")} ({savQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="b2b" className="gap-1.5">
            <Building2 className="h-3.5 w-3.5" /> {tr("Entreprises B2B", "الشركات")} (
            {b2bQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="installments" className="gap-1.5">
            <CreditCard className="h-3.5 w-3.5" /> {tr("Paiement plusieurs fois", "التقسيط")}
          </TabsTrigger>
          <TabsTrigger value="stores" className="gap-1.5">
            <MapPin className="h-3.5 w-3.5" /> {tr("Points de vente", "نقاط البيع")} (
            {storesQ.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="ops" className="gap-1.5">
            {tr("Partenaires & Approbations", "الشركاء والموافقات")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="quotes">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-base">{tr("Devis clients", "عروض الأسعار")}</CardTitle>
              <Button
                size="sm"
                variant={onlyOverdueQuotes ? "destructive" : "outline"}
                onClick={() => setOnlyOverdueQuotes((v) => !v)}
              >
                {tr("En retard", "متأخرة")} ({overdueQuotesQ.data?.size ?? 0})
              </Button>
            </CardHeader>
            <CardContent className="divide-y text-sm">
              {!quotesQ.data?.length ? (
                <p className="py-4 text-xs text-muted-foreground">
                  {tr("Aucun devis.", "لا توجد عروض.")}
                </p>
              ) : (
                quotesQ.data
                  .filter((q) => !onlyOverdueQuotes || overdueQuotesQ.data?.has(q.id))
                  .map((q) => (
                    <div key={q.id} className="py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold">
                            {q.quote_number} · {q.customer_name}{" "}
                            {q.company_name ? `(${q.company_name})` : ""}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {q.phone} · {formatTND(Number(q.total_tnd), locale)} ·{" "}
                            {tr("Valide jusqu'au", "صالح إلى")} {formatDate(q.valid_until, locale)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline">{q.status}</Badge>
                          {q.status !== "converted" && (
                            <Button
                              size="sm"
                              disabled={convertQuoteMut.isPending}
                              onClick={() => convertQuoteMut.mutate(q.id)}
                            >
                              {convertQuoteMut.isPending && (
                                <Loader2 className="me-1 h-3.5 w-3.5 animate-spin" />
                              )}
                              {tr("Convertir en commande", "تحويل إلى طلبية")}
                            </Button>
                          )}
                        </div>
                      </div>
                      {q.status !== "converted" && (
                        <QuoteEditorRow
                          quoteId={q.id}
                          initialItems={(q as { items?: EditableQuoteLine[] }).items ?? []}
                          initialDiscount={Number(
                            (q as { discount_tnd?: number }).discount_tnd ?? 0,
                          )}
                          initialValidUntil={q.valid_until}
                        />
                      )}
                    </div>
                  ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sav">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {tr("Dossiers SAV & réparations", "ملفات الصيانة")}
              </CardTitle>
            </CardHeader>
            <CardContent className="divide-y text-sm">
              {!savQ.data?.length ? (
                <p className="py-4 text-xs text-muted-foreground">
                  {tr("Aucun dossier SAV.", "لا توجد ملفات صيانة.")}
                </p>
              ) : (
                savQ.data.map((s) => {
                  const overdue =
                    Boolean(
                      s.target_date && s.target_date < new Date().toISOString().slice(0, 10),
                    ) && !["returned_to_customer", "cancelled"].includes(s.status);
                  return (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div>
                        <p className="flex items-center gap-2 font-semibold">
                          <span>
                            {s.ticket_number} · {s.product_name}
                          </span>
                          {overdue && (
                            <Badge variant="destructive" className="text-[10px]">
                              {tr("En retard", "متأخر")}
                            </Badge>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {s.customer_name} · {tr("Cible :", "التاريخ المتوقع:")}{" "}
                          {formatDate(s.target_date, locale)}
                        </p>
                      </div>
                      <select
                        className="h-8 rounded-md border bg-background px-2 text-xs"
                        value={s.status}
                        onChange={(e) => updateSavMut.mutate({ id: s.id, status: e.target.value })}
                      >
                        {[
                          "received",
                          "diagnosing",
                          "waiting_parts",
                          "repairing",
                          "ready",
                          "returned_to_customer",
                          "cancelled",
                        ].map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="b2b">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {tr("Comptes entreprise B2B", "حسابات الشركات")}
              </CardTitle>
            </CardHeader>
            <CardContent className="divide-y text-sm">
              {!b2bQ.data?.length ? (
                <p className="py-4 text-xs text-muted-foreground">
                  {tr("Aucun compte B2B.", "لا توجد حسابات شركات.")}
                </p>
              ) : (
                b2bQ.data.map((b) => (
                  <div key={b.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold">
                          {b.company_name} ({b.tax_id})
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {tr("Remise", "تخفيض")} {b.discount_pct}% · {tr("Plafond", "السقف")}{" "}
                          {formatTND(Number(b.credit_limit_tnd), locale)} ·{" "}
                          {tr("Utilisé", "المستخدم")}{" "}
                          {formatTND(
                            Number((b as { credit_used_tnd?: number }).credit_used_tnd ?? 0),
                            locale,
                          )}{" "}
                          · {b.payment_terms_days}j
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">{b.status}</Badge>
                        {b.status !== "approved" && (
                          <Button
                            size="sm"
                            onClick={() =>
                              approveB2bMut.mutate({
                                id: b.id,
                                status: "approved",
                                discount: 10,
                                limit: 5000,
                              })
                            }
                          >
                            {tr("Approuver (10 % · 5 000 DT)", "مصادقة")}
                          </Button>
                        )}
                      </div>
                    </div>
                    <B2bPriceGridPanel account={b as unknown as B2bAccountRow} />
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="installments">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {tr(
                  "Partenaires paiement en plusieurs fois (convention signée requise)",
                  "شركاء التقسيط",
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (partnerName.trim()) addPartnerMut.mutate();
                }}
              >
                <Input
                  className="max-w-xs"
                  placeholder={tr("Nom banque / organisme", "اسم البنك أو المؤسسة")}
                  value={partnerName}
                  onChange={(e) => setPartnerName(e.target.value)}
                />
                <Input
                  type="number"
                  className="max-w-28"
                  placeholder="Taux %"
                  value={partnerRate}
                  onChange={(e) => setPartnerRate(e.target.value)}
                />
                <Input
                  type="number"
                  className="max-w-28"
                  placeholder="Min DT"
                  value={partnerMin}
                  onChange={(e) => setPartnerMin(e.target.value)}
                />
                <Button type="submit" size="sm" disabled={addPartnerMut.isPending}>
                  {tr("Ajouter", "إضافة")}
                </Button>
              </form>
              <div className="divide-y">
                {(partnersQ.data ?? []).map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div>
                      <p className="font-semibold">{p.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {p.annual_rate_pct}% · min {formatTND(Number(p.min_amount_tnd), locale)}
                      </p>
                    </div>
                    <Badge
                      variant={p.has_signed_convention && p.is_active ? "default" : "secondary"}
                    >
                      {p.has_signed_convention && p.is_active
                        ? tr("Affiché en boutique (convention signée)", "ظاهر في المتجر")
                        : tr("Masqué (convention requise)", "مخفي (يتطلب اتفاقية)")}
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="stores">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {tr("Points de vente & horaires", "نقاط البيع وأوقات العمل")}
              </CardTitle>
            </CardHeader>
            <CardContent className="divide-y text-sm">
              {(storesQ.data ?? []).map((st) => (
                <div key={st.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold">
                      {st.name_fr} ({st.city})
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {st.address ?? "—"} · {st.phone ?? "—"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant={st.is_public_store ? "default" : "outline"}
                      onClick={() =>
                        updateStoreMut.mutate({ id: st.id, is_public_store: !st.is_public_store })
                      }
                    >
                      {st.is_public_store
                        ? tr("Visible sur /points-de-vente", "ظاهر في نقاط البيع")
                        : tr("Masqué (entrepôt interne)", "مخفي (مستودع داخلي)")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        updateStoreMut.mutate({
                          id: st.id,
                          opening_hours: {
                            "Lun-Ven": "09h00 - 18h30",
                            Samedi: "09h00 - 14h00",
                            Dimanche: "Fermé",
                          },
                        })
                      }
                    >
                      {tr("Appliquer horaires standard", "تطبيق أوقات العمل القياسية")}
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="ops">
          <Lot8OpsPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}
