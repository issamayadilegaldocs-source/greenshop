import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  Copy,
  Instagram,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  Wallet,
} from "lucide-react";
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteInfluencerPartner,
  ensureInfluencerPromoCode,
  fetchInfluencersWithStats,
  saveInfluencerPartner,
  type InfluencerPlatform,
  type InfluencerStatsRow,
} from "@/lib/growth/influencers-api";
import { roundTnd } from "@/lib/erp/landed-cost";
import { dbErrorMessage, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/admin/influencers")({
  head: () => ({
    meta: [
      { title: "Influenceurs & Affiliation — Maison Noura" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: InfluencersAdminPage,
});

function InfluencersAdminPage() {
  const { tr } = useI18n();
  const qc = useQueryClient();

  const listQ = useQuery({
    queryKey: ["admin", "influencers"],
    queryFn: fetchInfluencersWithStats,
  });

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<InfluencerStatsRow | null>(null);
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [platform, setPlatform] = useState<InfluencerPlatform>("instagram");
  const [promoCode, setPromoCode] = useState("");
  const [commissionPct, setCommissionPct] = useState("10");
  const [fixedFee, setFixedFee] = useState("0");
  const [paidAmt, setPaidAmt] = useState("0");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [autoPromo, setAutoPromo] = useState(true);

  function openNew() {
    setEditing(null);
    setName("");
    setHandle("");
    setPlatform("instagram");
    setPromoCode("");
    setCommissionPct("10");
    setFixedFee("0");
    setPaidAmt("0");
    setPhone("");
    setNotes("");
    setIsActive(true);
    setAutoPromo(true);
    setOpen(true);
  }

  function openEdit(row: InfluencerStatsRow) {
    setEditing(row);
    setName(row.name);
    setHandle(row.handle);
    setPlatform(row.platform);
    setPromoCode(row.promo_code);
    setCommissionPct(String(row.commission_pct));
    setFixedFee(String(row.fixed_fee_tnd));
    setPaidAmt(String(row.paid_commission_tnd));
    setPhone(row.phone ?? "");
    setNotes(row.notes ?? "");
    setIsActive(row.is_active);
    setAutoPromo(false);
    setOpen(true);
  }

  const saveMut = useMutation({
    mutationFn: async () => {
      await saveInfluencerPartner({
        id: editing?.id,
        source: editing?.source,
        name,
        handle,
        platform,
        promo_code: promoCode,
        commission_pct: Number(commissionPct || 0),
        fixed_fee_tnd: Number(fixedFee || 0),
        paid_commission_tnd: Number(paidAmt || 0),
        phone,
        notes,
        is_active: isActive,
      });
      if (autoPromo && promoCode.trim()) {
        await ensureInfluencerPromoCode({
          code: promoCode.trim(),
          influencerName: name.trim(),
          discountPct: 10,
        });
      }
    },
    onSuccess: () => {
      setOpen(false);
      toast.success(
        editing
          ? tr("Partenaire influenceur mis à jour", "تم تحديث بيانات المؤثر")
          : tr("Influenceur ajouté & code promo lié !", "تمت إضافة المؤثر وربط رمز التخفيض!"),
      );
      qc.invalidateQueries({ queryKey: ["admin", "influencers"] });
      qc.invalidateQueries({ queryKey: ["commerce", "promotions"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delMut = useMutation({
    mutationFn: (row: InfluencerStatsRow) => deleteInfluencerPartner(row.id, row.source),
    onSuccess: () => {
      toast.success(tr("Partenaire supprimé", "تم حذف الشريك"));
      qc.invalidateQueries({ queryKey: ["admin", "influencers"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const payDueMut = useMutation({
    mutationFn: (row: InfluencerStatsRow) =>
      saveInfluencerPartner({
        id: row.id,
        source: row.source,
        name: row.name,
        handle: row.handle,
        platform: row.platform,
        promo_code: row.promo_code,
        commission_pct: row.commission_pct,
        fixed_fee_tnd: row.fixed_fee_tnd,
        paid_commission_tnd: roundTnd(row.commission_earned_tnd),
        phone: row.phone ?? "",
        notes: row.notes ?? "",
        is_active: row.is_active,
      }),
    onSuccess: () => {
      toast.success(tr("Commission marquée comme payée (TND)", "تم تسجيل دفع العمولة"));
      qc.invalidateQueries({ queryKey: ["admin", "influencers"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const rows = listQ.data ?? [];
  const totalRev = roundTnd(rows.reduce((s, r) => s + r.gross_revenue_tnd, 0));
  const totalEarned = roundTnd(rows.reduce((s, r) => s + r.commission_earned_tnd, 0));
  const totalPaid = roundTnd(rows.reduce((s, r) => s + r.paid_commission_tnd, 0));
  const totalDue = roundTnd(rows.reduce((s, r) => s + r.commission_due_tnd, 0));

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Sparkles}
        title={tr(
          "Influenceurs & Affiliation (Instagram / TikTok TN)",
          "المؤثرون والعمولات (تونس)",
        )}
        description={tr(
          "Suivez les ventes générées par chaque créateur via son code promo, calculez les commissions en TND et suivez vos paiements.",
          "تتبع المبيعات عبر رموز المؤثرين واحسب العمولات بالدينار التونسي تلقائياً.",
        )}
        actions={
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" />
            {tr("+ Nouvel influenceur", "+ إضافة مؤثر")}
          </Button>
        }
      />

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border bg-card p-4 shadow-card">
          <p className="text-xs text-muted-foreground">
            {tr("CA attribué (TND)", "المبيعات المنسوبة")}
          </p>
          <p className="mt-1 text-2xl font-bold text-primary">{formatTND(totalRev)}</p>
        </div>
        <div className="rounded-2xl border bg-card p-4 shadow-card">
          <p className="text-xs text-muted-foreground">
            {tr("Commissions totales", "إجمالي العمولات")}
          </p>
          <p className="mt-1 text-2xl font-bold">{formatTND(totalEarned)}</p>
        </div>
        <div className="rounded-2xl border bg-card p-4 shadow-card">
          <p className="text-xs text-muted-foreground">{tr("Déjà versé", "المدفوع")}</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{formatTND(totalPaid)}</p>
        </div>
        <div className="rounded-2xl border bg-card p-4 shadow-card">
          <p className="text-xs text-muted-foreground">{tr("Solde à payer", "المتبقي للدفع")}</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{formatTND(totalDue)}</p>
        </div>
      </div>

      {listQ.error && <ErrorState error={listQ.error} onRetry={() => listQ.refetch()} />}

      {rows.length === 0 ? (
        <EmptyState
          icon={Instagram}
          title={tr("Aucun partenaire influenceur", "لا يوجد مؤثرون بعد")}
          description={tr(
            "Ajoutez vos créateurs Instagram ou TikTok tunisiens avec leur code promo pour suivre leurs ventes et commissions en TND automatiquement.",
            "أضف صناع المحتوى على إنستغرام أو تيك توك مع رموز التخفيض الخاصة بهم.",
          )}
          action={
            <Button onClick={openNew}>
              <Plus className="h-4 w-4" />
              {tr("Ajouter mon premier influenceur", "إضافة أول مؤثر")}
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-4 shadow-card"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{r.name}</p>
                  <span className="text-xs text-muted-foreground">{r.handle}</span>
                  <Badge variant="outline" className="uppercase">
                    {r.platform}
                  </Badge>
                  <Badge className="gap-1 font-mono">
                    <Tag className="h-3 w-3" /> {r.promo_code}
                  </Badge>
                  <Badge variant="secondary">{r.commission_pct}%</Badge>
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                  <span>
                    {tr("Commandes", "الطلبات")}: <strong>{r.orders_count}</strong> (
                    {r.delivered_orders} {tr("livrées", "مسلّمة")})
                  </span>
                  <span>
                    CA:{" "}
                    <strong className="text-foreground">{formatTND(r.gross_revenue_tnd)}</strong>
                  </span>
                  <span>
                    {tr("Gagné", "المستحق")}:{" "}
                    <strong className="text-foreground">
                      {formatTND(r.commission_earned_tnd)}
                    </strong>
                  </span>
                  <span>
                    {tr("Reste à payer", "المتبقي")}:{" "}
                    <strong className="text-amber-600">{formatTND(r.commission_due_tnd)}</strong>
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(r.tracking_url);
                    toast.success(tr("Lien tracké copié !", "تم نسخ رابط التتبع!"));
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  {tr("Lien UTM", "رابط التتبع")}
                </Button>
                {r.commission_due_tnd > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={payDueMut.isPending}
                    onClick={() => payDueMut.mutate(r)}
                  >
                    <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                    {tr("Solder", "تسوية")}
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => openEdit(r)}>
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => delMut.mutate(r)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing
                ? tr("Modifier l'influenceur", "تعديل المؤثر")
                : tr("Nouvel influenceur TN", "مؤثر جديد")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">{tr("Nom complet *", "الاسم *")}</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex. Sarra Lifestyle"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Handle (@compte) *</Label>
                <Input
                  dir="ltr"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  placeholder="@sarra.tn"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">{tr("Plateforme", "المنصة")}</Label>
                <Select
                  value={platform}
                  onValueChange={(v) => setPlatform(v as InfluencerPlatform)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="instagram">Instagram</SelectItem>
                    <SelectItem value="tiktok">TikTok</SelectItem>
                    <SelectItem value="youtube">YouTube</SelectItem>
                    <SelectItem value="facebook">Facebook</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{tr("Code promo attribué *", "رمز التخفيض *")}</Label>
                <Input
                  dir="ltr"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  placeholder="SARRA10"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">{tr("Commission (%)", "العمولة (%)")}</Label>
                <Input
                  type="number"
                  min={0}
                  max={50}
                  value={commissionPct}
                  onChange={(e) => setCommissionPct(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{tr("Forfait fixe (TND)", "مبلغ ثابت")}</Label>
                <Input
                  type="number"
                  min={0}
                  value={fixedFee}
                  onChange={(e) => setFixedFee(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{tr("Déjà payé (TND)", "المدفوع")}</Label>
                <Input
                  type="number"
                  min={0}
                  value={paidAmt}
                  onChange={(e) => setPaidAmt(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{tr("Téléphone WhatsApp", "رقم واتساب")}</Label>
              <Input
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+216 ..."
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{tr("Notes partenariat", "ملاحظات")}</Label>
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            {!editing && (
              <div className="flex items-center justify-between rounded-xl border bg-muted/30 p-3 text-xs">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-primary" />
                  {tr(
                    "Créer automatiquement le code promo (-10%) en boutique",
                    "إنشاء رمز التخفيض (-10%) تلقائياً",
                  )}
                </span>
                <Switch checked={autoPromo} onCheckedChange={setAutoPromo} />
              </div>
            )}
            <div className="flex items-center justify-between text-xs">
              <span>{tr("Partenariat actif", "شراكة نشطة")}</span>
              <Switch checked={isActive} onCheckedChange={setIsActive} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {tr("Annuler", "إلغاء")}
            </Button>
            <Button
              disabled={saveMut.isPending || !name.trim() || !handle.trim() || !promoCode.trim()}
              onClick={() => saveMut.mutate()}
            >
              {saveMut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {tr("Enregistrer", "حفظ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
