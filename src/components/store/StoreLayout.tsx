import { useVisitBeacon } from "@/lib/marketing/visits";
import { StagingBanner } from "@/components/StagingBanner";
import { CmsPreviewBanner } from "./CmsPreviewBanner";
import { getAppConfig } from "@/lib/config-center";
import { parseFooterConfig } from "@/lib/home-config";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Banknote,
  CheckCircle2,
  Grid2x2,
  Heart,
  Home,
  Loader2,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  PackageSearch,
  Phone,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  Tags,
  User,
} from "lucide-react";
import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Input } from "@/components/ui/input";
import { useCart } from "@/lib/cart";
import { useWishlist } from "@/lib/wishlist";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  publicCategoriesQuery,
  searchCatalogSuggestions,
  subscribeNewsletter,
  navLinksQuery,
  storeSettingsQuery,
  type PublicCategory,
} from "@/lib/catalog.functions";
import { publicCmsPagesQuery } from "@/lib/growth/cms-blog.functions";
import { SitePopups } from "@/components/store/SitePopups";
import { ThemeStyle } from "@/components/store/ThemeStyle";
import { dbErrorMessage, formatTND } from "@/lib/format";
import { buildWhatsappDirectUrl } from "@/lib/commerce/conversion";
import { pickLocale, useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { rememberCampaign } from "@/lib/marketing/attribution";
import { Logo } from "./Logo";
import { LanguageToggle } from "./LanguageToggle";
import { AccountMenu } from "./AccountMenu";
import { MetaPixelBridge } from "./MetaPixelBridge";
import { TrackingConsentBanner } from "./TrackingConsent";
import { GoogleTrackingBridge } from "./GoogleTrackingBridge";
import { CompareDialog } from "./CompareBar";

// Lazy-load the AI Shopping Assistant widget on the client so it stays out of the critical SSR/paint bundle.
const LazyShoppingAssistant = lazy(() =>
  import("./ShoppingAssistant").then((m) => ({ default: m.ShoppingAssistant })),
);

/** Root category with its sub-categories in a hover / keyboard-focus panel (no click needed on desktop). */
function CategoryNavItem({
  category,
  children,
}: {
  category: PublicCategory;
  children: PublicCategory[];
}) {
  const { tr, locale } = useI18n();
  const name = pickLocale(category, "name", locale);
  return (
    <div className="group relative">
      <Link
        to="/shop"
        search={{ c: category.slug }}
        className="relative inline-flex h-10 items-center whitespace-nowrap px-1.5 text-[13px] font-medium xl:px-2.5 xl:text-[14px] text-[#222222] transition hover:text-black after:absolute after:inset-x-2.5 after:bottom-1 after:h-[2px] after:origin-center after:scale-x-0 after:bg-black after:transition-transform group-hover:after:scale-x-100 2xl:px-3 2xl:text-[15px]"
      >
        {name}
      </Link>
      {children.length > 0 && (
        <div className="invisible absolute start-0 top-full z-50 w-[520px] translate-y-1 border bg-popover opacity-0 shadow-xl transition duration-200 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100">
          <div className="grid grid-cols-[1fr_190px]">
            <div className="p-3">
              <Link
                to="/shop"
                search={{ c: category.slug }}
                className="block px-3 py-2 text-sm font-semibold hover:bg-accent"
              >
                {tr("Voir tout", "عرض الكل")} — {name}
              </Link>
              <ul className="max-h-[60vh] overflow-y-auto">
                {children.map((c) => (
                  <li key={c.id}>
                    <Link
                      to="/shop"
                      search={{ c: c.slug }}
                      className="block px-3 py-1.5 text-sm tracking-normal text-muted-foreground transition hover:bg-accent hover:text-foreground"
                    >
                      {pickLocale(c, "name", locale)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <Link
              to="/shop"
              search={{ c: category.slug }}
              className="relative block overflow-hidden bg-muted"
              aria-hidden
              tabIndex={-1}
            >
              {category.image_url ? (
                <img
                  src={category.image_url.replace("w=900", "w=400")}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : null}
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-3 text-sm font-bold uppercase text-white">
                {name}
              </span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

function FooterNewsletter() {
  const { tr, locale } = useI18n();
  const [email, setEmail] = useState("");
  const [accepted, setAccepted] = useState(true);
  const sub = useMutation({
    mutationFn: () => subscribeNewsletter({ data: { email, locale } }),
    onSuccess: () => {
      setEmail("");
      toast.success(tr("Inscription confirmée !", "تم الاشتراك بنجاح!"));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!accepted) {
          toast.error(
            tr(
              "Veuillez accepter la politique de confidentialité.",
              "يرجى الموافقة على سياسة الخصوصية.",
            ),
          );
          return;
        }
        if (email.trim()) sub.mutate();
      }}
      className="space-y-3"
    >
      <p className="text-sm font-bold uppercase tracking-widest text-white">
        {tr("Inscrivez-vous à notre newsletter", "اشترك في نشرتنا البريدية")}
      </p>
      <p className="text-xs leading-relaxed text-white/70">
        {tr(
          "Inscrivez-vous à notre newsletter et recevez des infos sur les dernières tendances, nos nouveautés, et des offres exclusives. Vous pouvez vous désabonner à tout moment.",
          "اشترك في نشرتنا البريدية واحصل على آخر صيحات الموضة ومنتجاتنا الجديدة وعروضنا الحصرية. يمكنك إلغاء الاشتراك في أي وقت.",
        )}
      </p>
      <div className="flex gap-2">
        <Input
          id="footer-newsletter"
          type="email"
          required
          dir="ltr"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={tr("votreadresse@mail.com", "بريدك الإلكتروني")}
          className="h-11 rounded-full border-white/20 bg-[#1a1a1a] px-4 text-white placeholder:text-white/50"
        />
        <Button
          type="submit"
          disabled={sub.isPending}
          className="h-11 w-11 shrink-0 rounded-full bg-[#1a1a1a] text-white hover:bg-white hover:text-black"
        >
          {sub.isPending ? <Loader2 className="animate-spin" /> : "→"}
        </Button>
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-white/70">
        <input
          type="checkbox"
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
          className="h-3.5 w-3.5 accent-white"
        />
        <span>
          {tr("J'ai lu et j'accepte la ", "قرأت وأوافق على ")}
          <Link to="/politique-confidentialite" className="underline hover:text-white">
            {tr("Politique de confidentialité", "سياسة الخصوصية")}
          </Link>
          .
        </span>
      </label>
    </form>
  );
}

function SearchBox({ className }: { className?: string }) {
  const { t, tr, locale } = useI18n();
  const navigate = useNavigate();
  const current = useRouterState({
    select: (st) =>
      st.location.pathname === "/shop" ? ((st.location.search as { q?: string }).q ?? "") : "",
  });
  const [value, setValue] = useState(current);
  const [debounced, setDebounced] = useState("");
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLFormElement>(null);

  useEffect(() => setValue(current), [current]);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value.trim()), 200);
    return () => clearTimeout(timer);
  }, [value]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const suggestions = useQuery({
    queryKey: ["public", "search-suggestions", debounced],
    enabled: debounced.length >= 2,
    staleTime: 30_000,
    queryFn: () => searchCatalogSuggestions({ data: { q: debounced } }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const q = value.trim();
    setOpen(false);
    navigate({ to: "/shop", search: q ? { q } : {} });
  }

  const list = suggestions.data ?? [];

  return (
    <form ref={boxRef} onSubmit={submit} className={className} role="search">
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={value}
          maxLength={120}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
          }}
          placeholder={tr("que cherchez-vous ?", "عمّ تبحث؟")}
          aria-label={t("nav.search")}
          className="h-9 rounded-none border-[#e5e5e5] bg-white ps-9 text-[13px] shadow-none placeholder:text-[#666666]"
        />
        {open && debounced.length >= 2 && list.length > 0 && (
          <div className="absolute inset-x-0 top-full z-50 mt-1.5 overflow-hidden rounded-2xl border bg-card shadow-xl">
            <ul className="divide-y">
              {list.map((item) => (
                <li key={item.id}>
                  <Link
                    to="/product/$slug"
                    params={{ slug: item.slug }}
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 text-sm transition hover:bg-muted/60"
                  >
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-muted">
                      {item.image && (
                        <img src={item.image} alt="" className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{pickLocale(item, "name", locale)}</p>
                      <p className="text-xs font-semibold text-primary">
                        {formatTND(item.promo_price ?? item.price)}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
            <button
              type="submit"
              className="block w-full border-t bg-muted/30 px-3 py-2 text-center text-xs font-medium text-primary hover:bg-muted/60"
            >
              {tr(
                `Voir tous les résultats pour « ${debounced} »`,
                `عرض كل النتائج لـ « ${debounced} »`,
              )}
            </button>
          </div>
        )}
      </div>
    </form>
  );
}

function WishlistButton() {
  const { count } = useWishlist();
  const { tr } = useI18n();
  return (
    <Button asChild variant="ghost" size="icon" className="relative h-8 w-8 sm:h-9 sm:w-9">
      <Link to="/wishlist" aria-label={tr("Favoris", "المفضلة")}>
        <Heart />
        {count > 0 && (
          <span className="absolute -end-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </Link>
    </Button>
  );
}

function CartButton() {
  const {
    items,
    count,
    subtotal,
    ready,
    setQty,
    setBundleQty,
    remove,
    removeBundle,
    drawerOpen,
    setDrawerOpen,
  } = useCart();
  const { tr, locale } = useI18n();
  const { data: settings } = useQuery(storeSettingsQuery());
  const freeThreshold = settings?.free_delivery_threshold
    ? Number(settings.free_delivery_threshold)
    : 0;
  const remainingFree = freeThreshold > 0 ? Math.max(0, freeThreshold - subtotal) : 0;
  const freePct = freeThreshold > 0 ? Math.min(100, (subtotal / freeThreshold) * 100) : 0;
  const close = () => setDrawerOpen(false);
  return (
    <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-8 w-8 sm:h-9 sm:w-9"
          aria-label={tr("Panier", "السلة")}
        >
          <ShoppingCart />
          {ready && count > 0 && (
            <span
              key={count}
              className="absolute -end-0.5 -top-0.5 grid h-5 min-w-5 animate-in zoom-in-50 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground duration-300"
            >
              {count > 99 ? "99+" : count}
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent
        side={locale === "ar" ? "left" : "right"}
        className="flex w-full flex-col gap-0 p-0 sm:max-w-[420px]"
      >
        <SheetHeader className="border-b p-5 text-start">
          <SheetTitle className="text-sm font-semibold uppercase tracking-[0.12em]">
            {tr("Mon panier", "سلتي")}{" "}
            <span className="font-normal text-muted-foreground">({count})</span>
          </SheetTitle>
        </SheetHeader>
        {items.length > 0 && freeThreshold > 0 && (
          <div className="border-b bg-[#f6f8f7] px-5 py-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-[#111111]">
              {remainingFree > 0 ? (
                <>
                  <Truck className="h-3.5 w-3.5 shrink-0 text-[#154734]" />
                  <span>
                    {tr(
                      `Plus que ${formatTND(remainingFree, locale)} pour la livraison offerte !`,
                      `أضف ${formatTND(remainingFree, locale)} للحصول على توصيل مجاني!`,
                    )}
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#154734]" />
                  <span className="font-semibold text-[#154734]">
                    {tr("Bravo ! Livraison offerte débloquée", "مبروك! التوصيل المجاني متاح لك")}
                  </span>
                </>
              )}
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#e2e8e5]">
              <div
                className="h-full rounded-full bg-[#154734] transition-all duration-500"
                style={{ width: `${freePct}%` }}
              />
            </div>
          </div>
        )}
        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
            <span className="grid h-20 w-20 place-items-center rounded-full bg-muted">
              <ShoppingCart className="h-7 w-7 text-muted-foreground" />
            </span>
            <p className="text-xs font-semibold uppercase tracking-[0.12em]">
              {tr("Votre panier est vide", "سلتك فارغة")}
            </p>
            <p className="text-xs text-muted-foreground">
              {tr(
                "Ajoutez vos articles préférés pour les retrouver ici.",
                "أضف منتجاتك المفضلة لتجدها هنا.",
              )}
            </p>
            <Button
              asChild
              className="mt-2 rounded-none text-xs font-semibold uppercase"
              onClick={close}
            >
              <Link to="/shop">{tr("Continuer mes achats", "متابعة التسوق")}</Link>
            </Button>
          </div>
        ) : (
          <>
            <ul className="flex-1 divide-y overflow-y-auto">
              {items.map((it) => {
                const isBundle = Boolean(it.bundleGroupId);
                const compQty = Math.max(1, it.bundleComponentQty ?? 1);
                const packQty = isBundle ? Math.max(1, Math.round(it.qty / compQty)) : it.qty;
                return (
                  <li
                    key={`${it.bundleGroupId ?? "std"}:${it.variantId}`}
                    className="flex gap-3 p-4"
                  >
                    <Link
                      to="/product/$slug"
                      params={{ slug: it.slug }}
                      onClick={close}
                      className="h-24 w-20 shrink-0 overflow-hidden bg-muted"
                    >
                      {it.image && (
                        <img
                          src={it.image.replace("w=900", "w=200")}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      )}
                    </Link>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to="/product/$slug"
                          params={{ slug: it.slug }}
                          onClick={close}
                          className="line-clamp-2 text-[13px] font-medium hover:underline"
                        >
                          {locale === "ar" && it.name_ar ? it.name_ar : it.name_fr}
                        </Link>
                        <button
                          type="button"
                          onClick={() =>
                            isBundle && it.bundleGroupId
                              ? removeBundle(it.bundleGroupId)
                              : remove(it.variantId)
                          }
                          aria-label={tr("Retirer", "إزالة")}
                          className="shrink-0 p-1 text-muted-foreground transition hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {isBundle ? `${tr("Pack", "باقة")} · ` : ""}
                        {locale === "ar" ? it.label_ar : it.label_fr}
                      </p>
                      <div className="mt-auto flex items-center justify-between pt-2">
                        <div className="flex items-center rounded-full border text-sm">
                          <button
                            type="button"
                            className="h-7 w-7"
                            aria-label="-"
                            onClick={() =>
                              isBundle && it.bundleGroupId
                                ? packQty <= 1
                                  ? removeBundle(it.bundleGroupId)
                                  : setBundleQty(it.bundleGroupId, packQty - 1)
                                : it.qty <= 1
                                  ? remove(it.variantId)
                                  : setQty(it.variantId, it.qty - 1)
                            }
                          >
                            −
                          </button>
                          <span className="w-6 text-center text-xs tabular-nums">{it.qty}</span>
                          <button
                            type="button"
                            className="h-7 w-7"
                            aria-label="+"
                            onClick={() =>
                              isBundle && it.bundleGroupId
                                ? setBundleQty(it.bundleGroupId, packQty + 1)
                                : setQty(it.variantId, it.qty + 1)
                            }
                          >
                            +
                          </button>
                        </div>
                        <span className="text-sm font-semibold tabular-nums">
                          {formatTND(it.unitPrice * it.qty, locale)}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="space-y-2.5 border-t bg-white p-5">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">{tr("Sous-total", "المجموع الفرعي")}</span>
                <span className="text-base font-bold tabular-nums">
                  {formatTND(subtotal, locale)}
                </span>
              </div>
              <p className="flex items-center gap-1.5 text-[11px] text-[#154734]">
                <Banknote className="h-3.5 w-3.5 shrink-0" />
                {tr(
                  "Paiement espèces à la réception · Livraison 24–72h",
                  "الدفع نقداً عند الاستلام · توصيل 24–72 ساعة",
                )}
              </p>
              <Button
                asChild
                className="w-full rounded-none bg-black text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#1a1a1a]"
                onClick={close}
              >
                <Link to="/cart" search={{ step: "checkout" }}>
                  {tr("Commander maintenant", "إتمام الطلب الآن")} →
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="w-full rounded-none text-xs font-semibold uppercase"
                onClick={close}
              >
                <Link to="/cart">{tr("Voir le panier complet", "عرض السلة الكاملة")}</Link>
              </Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function MobileBottomNav() {
  const { tr } = useI18n();
  const { count: wishCount } = useWishlist();
  const pathname = useRouterState({ select: (st) => st.location.pathname });
  const hash = useRouterState({ select: (st) => st.location.hash });

  const items = [
    { to: "/" as const, label: tr("Accueil", "الرئيسية"), icon: Home, badge: 0 },
    { to: "/categories" as const, label: tr("Catégories", "الأقسام"), icon: Grid2x2, badge: 0 },
    { to: "/" as const, hash: "marques", label: tr("Marques", "العلامات"), icon: Tags, badge: 0 },
    { to: "/wishlist" as const, label: tr("Favoris", "المفضلة"), icon: Heart, badge: wishCount },
    { to: "/my-account" as const, label: tr("Compte", "حسابي"), icon: User, badge: 0 },
  ];

  return (
    <nav
      aria-label={tr("Navigation mobile", "التنقل عبر الجوال")}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#e5e5e5] bg-white pb-[env(safe-area-inset-bottom,0px)] lg:hidden"
    >
      <ul className="grid grid-cols-5">
        {items.map((item) => {
          const Icon = item.icon;
          const anchor = "hash" in item ? item.hash : undefined;
          const active =
            item.to === "/"
              ? pathname === "/" && (hash === "marques") === Boolean(anchor)
              : pathname.startsWith(item.to);
          return (
            <li key={item.label}>
              <Link
                to={item.to}
                {...(anchor ? { hash: anchor } : {})}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition",
                  active ? "font-semibold text-black" : "text-[#666666]",
                )}
              >
                <span className="relative">
                  <Icon className="h-5 w-5" />
                  {item.badge > 0 && (
                    <span className="absolute -end-2 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-black px-1 text-[9px] font-bold text-white">
                      {item.badge > 99 ? "99+" : item.badge}
                    </span>
                  )}
                </span>
                <span className="truncate">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function StoreLayout({ children }: { children: ReactNode }) {
  useEffect(rememberCampaign, []);
  useVisitBeacon();
  const { t, tr, locale } = useI18n();
  const categoriesQuery = useQuery(publicCategoriesQuery());
  const { data: cmsPages } = useQuery(publicCmsPagesQuery());
  const { data: navLinks } = useQuery(navLinksQuery());
  const extraLinks = (location: string, className: string) =>
    navLinks
      ?.filter((x) => x.location === location)
      .map((x) => (
        <a key={x.id} href={x.href} className={className}>
          {pickLocale(x, "label", locale)}
        </a>
      ));
  const categories = categoriesQuery.data ?? [];
  const { data: settings } = useQuery(storeSettingsQuery());
  const announcement = settings ? pickLocale(settings, "announcement", locale) : "";
  const [hydrated, setHydrated] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [bannerIdx, setBannerIdx] = useState(0);
  const pathname = useRouterState({ select: (st) => st.location.pathname });
  // Top nav = the Femme / Homme / Enfants / Beauté / Maison roots when they exist (reference layout).
  const roots = categories.filter((c) => !c.parent_id);
  const drestRoots = roots.filter((c) =>
    ["femme", "homme", "enfants", "beaute", "maison"].includes(c.slug),
  );
  const navRoots = (drestRoots.length >= 3 ? drestRoots : roots)
    .filter((c) => c.show_in_menu !== false)
    .slice(0, 6);

  const returnDays = settings?.return_window_days ?? 14;
  const bannerMessages = useMemo(
    () =>
      [
        settings?.support_phone
          ? `${tr("Commandez au", "اطلب على")} ${settings.support_phone} (${tr("Lun–Sam", "الإثنين–السبت")})`
          : announcement,
        tr(
          "Livraison 24–72h partout en Tunisie · Paiement à la réception",
          "توصيل 24–72 ساعة لكامل تونس · الدفع عند الاستلام",
        ),
        tr(`Retours & échanges sous ${returnDays} jours`, `إرجاع واستبدال خلال ${returnDays} يوماً`),
      ].filter(Boolean),
    [settings?.support_phone, returnDays, announcement, tr],
  );

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (bannerMessages.length <= 1) return;
    const id = setInterval(() => setBannerIdx((i) => (i + 1) % bannerMessages.length), 4500);
    return () => clearInterval(id);
  }, [bannerMessages.length]);

  const activeBanner = bannerMessages[bannerIdx % Math.max(1, bannerMessages.length)] ?? "";

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <div className="bg-[#222] text-ink-foreground">
        <div className="grid grid-cols-[1fr_auto] items-center gap-2 px-[2%] py-2 text-[12px] font-medium md:grid-cols-[1fr_auto_1fr] sm:text-[13px]">
          <div className="hidden items-center gap-3 md:flex">
            <Link
              to="/track-order"
              className="inline-flex items-center gap-1.5 text-xs text-white/80 transition hover:text-white"
            >
              <PackageSearch className="h-3.5 w-3.5 text-emerald-400" />
              {t("nav.track")}
            </Link>
          </div>
          <span key={activeBanner} className="animate-fade-slide truncate text-center">
            {activeBanner}
          </span>
          <span className="flex justify-end">
            <LanguageToggle className="h-7 text-[#aaaaaa] hover:bg-white/10 hover:text-white" />
          </span>
        </div>
      </div>
      {categoriesQuery.isSuccess && categories.length === 0 && (
        <div className="border-b bg-amber-50 px-4 py-2.5 text-center text-xs font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          ⚠️ <strong>Base de données non initialisée</strong> : Exécutez le script{" "}
          <code className="rounded bg-amber-200/60 px-1.5 py-0.5 font-mono text-[11px] dark:bg-amber-900/60">
            supabase/bootstrap.sql
          </code>{" "}
          dans l'éditeur SQL Supabase pour charger le catalogue.
        </div>
      )}
      <header className="sticky top-0 z-40 border-b border-[#e5e5e5] bg-white">
        <div className="flex h-[68px] items-center justify-between gap-2 px-3 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:gap-4 lg:px-[1.8%]">
          <div className="flex items-center gap-1">
            <Sheet>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0 lg:hidden"
                  aria-label="Menu"
                >
                  <Menu />
                </Button>
              </SheetTrigger>
              <SheetContent
                side={locale === "ar" ? "right" : "left"}
                className="w-72 overflow-y-auto"
              >
                <SheetHeader>
                  <SheetTitle className="text-start">
                    {settings?.store_name || "Maison Noura"}
                  </SheetTitle>
                </SheetHeader>
                <nav className="mt-2 flex flex-col gap-1 px-4 pb-6">
                  {extraLinks("header", "rounded-md px-2 py-2 text-sm font-medium hover:bg-accent")}
                  <Link to="/" className="rounded-md px-2 py-2 text-sm font-medium hover:bg-accent">
                    {t("nav.home")}
                  </Link>
                  <Link
                    to="/shop"
                    className="rounded-md px-2 py-2 text-sm font-medium hover:bg-accent"
                  >
                    {t("nav.shop")}
                  </Link>
                  <Link
                    to="/categories"
                    className="rounded-md px-2 py-2 text-sm font-medium hover:bg-accent"
                  >
                    {t("nav.categories")}
                  </Link>
                  <Link
                    to="/blog"
                    className="rounded-md px-2 py-2 text-sm font-medium hover:bg-accent"
                  >
                    {tr("Blog & Guides", "المدونة والأدلة")}
                  </Link>
                  <Link
                    to="/track-order"
                    className="rounded-md px-2 py-2 text-sm font-medium hover:bg-accent"
                  >
                    {t("nav.track")}
                  </Link>
                  <Link
                    to="/my-orders"
                    className="rounded-md px-2 py-2 text-sm font-medium hover:bg-accent"
                  >
                    {t("account.orders")}
                  </Link>
                  <Link
                    to="/my-returns"
                    className="rounded-md px-2 py-2 text-sm font-medium hover:bg-accent"
                  >
                    {tr("Mes retours", "مرتجعاتي")}
                  </Link>
                  <Link
                    to="/contact"
                    className="rounded-md px-2 py-2 text-sm font-medium hover:bg-accent"
                  >
                    {tr("Contact", "اتصل بنا")}
                  </Link>
                  {categories
                    .filter((c) => !c.parent_id)
                    .map((c) => (
                      <div key={c.id}>
                        <Link
                          to="/shop"
                          search={{ c: c.slug }}
                          className="block rounded-md px-4 py-1.5 text-sm font-semibold hover:bg-accent"
                        >
                          {pickLocale(c, "name", locale)}
                        </Link>
                        {categories
                          .filter((x) => x.parent_id === c.id)
                          .map((x) => (
                            <Link
                              key={x.id}
                              to="/shop"
                              search={{ c: x.slug }}
                              className="block rounded-md py-1 ps-8 pe-2 text-sm text-muted-foreground hover:bg-accent"
                            >
                              {pickLocale(x, "name", locale)}
                            </Link>
                          ))}
                      </div>
                    ))}
                </nav>
              </SheetContent>
            </Sheet>
            <nav className="hidden items-center lg:flex">
              <Link
                to="/"
                activeOptions={{ exact: true }}
                activeProps={{ className: "text-black font-semibold" }}
                className="inline-flex h-10 items-center whitespace-nowrap px-1.5 text-[13px] font-medium xl:px-2.5 xl:text-[14px] text-[#222222] transition hover:text-black 2xl:px-3 2xl:text-[15px]"
              >
                {t("nav.home")}
              </Link>
              {navRoots.map((c) => (
                <CategoryNavItem
                  key={c.id}
                  category={c}
                  children={categories.filter((x) => x.parent_id === c.id)}
                />
              ))}
              {extraLinks(
                "header",
                "inline-flex h-10 items-center whitespace-nowrap px-1.5 text-[13px] font-medium text-[#222222] transition hover:text-black xl:px-2.5 xl:text-[14px]",
              )}
            </nav>
          </div>
          <div className="flex justify-center">
            <Logo label={settings?.store_name || "Maison Noura"} />
          </div>
          <div className="flex shrink-0 items-center justify-end gap-0.5 sm:gap-1.5">
            <SearchBox className="me-2 hidden w-48 lg:block xl:w-56" />
            <AccountMenu />
            <WishlistButton />
            <CartButton />
          </div>
        </div>
        {pathname === "/" && drestRoots.length >= 3 && (
          <nav
            aria-label={tr("Univers", "الأقسام")}
            className="grid grid-cols-3 border-t border-[#e5e5e5] lg:hidden"
          >
            {["femme", "homme", "enfants"].map((slug) => {
              const c = drestRoots.find((x) => x.slug === slug);
              return (
                c && (
                  <Link
                    key={slug}
                    to="/shop"
                    search={{ c: slug }}
                    className="flex h-11 items-center justify-center text-sm font-medium text-[#666666]"
                    activeProps={{
                      className: "!font-extrabold !text-black shadow-[inset_0_-2px_0_#000]",
                    }}
                  >
                    {pickLocale(c, "name", locale)}
                  </Link>
                )
              );
            })}
          </nav>
        )}
        <div className="border-t border-[#e5e5e5] px-4 py-2 lg:hidden">
          <SearchBox />
        </div>
      </header>
      <StagingBanner />
      <CmsPreviewBanner />
      <main key={pathname} className="flex-1 animate-in fade-in overflow-x-clip duration-300">
        <ThemeStyle />
        <SitePopups />
        {settings?.maintenance_mode && (
          <p
            role="status"
            className="bg-destructive px-4 py-3 text-center text-sm font-semibold text-white"
          >
            {pickLocale(settings, "maintenance_message", locale) ||
              tr(
                "Boutique en maintenance : les commandes reprendront bientôt.",
                "المتجر في صيانة: ستعود الطلبات قريباً.",
              )}
          </p>
        )}
        {children}
      </main>
      <footer className="mt-16 bg-black pb-16 text-white lg:pb-0">
        {(() => {
          const fc = parseFooterConfig(
            (settings as { footer_config?: unknown } | undefined)?.footer_config,
          );
          return (
            <div className="mx-auto grid max-w-[1400px] gap-10 px-6 py-12 md:grid-cols-[1.6fr_1fr_1fr_1.2fr]">
              <div className="space-y-5">
                <Logo inverted label={settings?.store_name || "Maison Noura"} />
                {fc.show_newsletter && <FooterNewsletter />}
              </div>
              {fc.show_account_col && (
                <div className="text-[13px]">
                  <p className="text-sm font-bold uppercase tracking-widest text-white">
                    {tr(fc.col1_title_fr, fc.col1_title_ar)}
                  </p>
                  <ul className="mt-4 space-y-2.5 text-white/75">
                    <li>
                      <Link
                        to="/auth"
                        search={{ redirect: undefined }}
                        className="hover:text-white"
                      >
                        {tr("Connexion", "تسجيل الدخول")}
                      </Link>
                    </li>
                    <li>
                      <Link to="/my-account" className="hover:text-white">
                        {tr("Créer un compte", "إنشاء حساب")}
                      </Link>
                    </li>
                    <li>
                      <Link to="/track-order" className="hover:text-white">
                        {t("nav.track")}
                      </Link>
                    </li>
                    <li>
                      <Link to="/cart" className="hover:text-white">
                        {tr("Mon panier", "سلتي")}
                      </Link>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => setCompareOpen(true)}
                        className="hover:text-white"
                      >
                        {tr("Comparateur", "المقارنة")}
                      </button>
                    </li>
                  </ul>
                </div>
              )}
              {fc.show_links_col && (
                <div className="text-[13px]">
                  <p className="text-sm font-bold uppercase tracking-widest text-white">
                    {tr(fc.col2_title_fr, fc.col2_title_ar)}
                  </p>
                  <ul className="mt-4 space-y-2.5 text-white/75">
                    {navLinks
                      ?.filter((x) => x.location === "footer")
                      .map((x) => (
                        <li key={x.id}>
                          <a href={x.href} className="hover:text-white">
                            {pickLocale(x, "label", locale)}
                          </a>
                        </li>
                      ))}
                    {cmsPages
                      ?.filter((p) => p.show_in_footer)
                      .map((p) => (
                        <li key={p.slug}>
                          <Link
                            to="/page/$slug"
                            params={{ slug: p.slug }}
                            className="hover:text-white"
                          >
                            {pickLocale(p, "title", locale)}
                          </Link>
                        </li>
                      ))}
                    {getAppConfig("features.store_locator").enabled && (
                      <li>
                        <Link to="/points-de-vente" className="hover:text-white">
                          {tr("Nos points de vente", "نقاط البيع")}
                        </Link>
                      </li>
                    )}
                    {getAppConfig("features.sav_warranty").enabled && (
                      <li>
                        <Link to="/sav" className="hover:text-white">
                          {tr("SAV & Garantie", "خدمة ما بعد البيع والضمان")}
                        </Link>
                      </li>
                    )}
                    {getAppConfig("features.quotes").enabled && (
                      <li>
                        <Link to="/devis" className="hover:text-white">
                          {tr("Demander un devis", "طلب عرض سعر")}
                        </Link>
                      </li>
                    )}
                    {getAppConfig("features.b2b_portal").enabled && (
                      <li>
                        <Link to="/espace-entreprise" className="hover:text-white">
                          {tr("Espace Entreprise (B2B)", "فضاء الشركات")}
                        </Link>
                      </li>
                    )}
                  </ul>
                </div>
              )}
              {fc.show_contact_col && (
                <div className="text-[13px]">
                  <p className="text-sm font-bold uppercase tracking-widest text-white">
                    {tr(fc.col3_title_fr, fc.col3_title_ar)}
                  </p>
                  <ul className="mt-4 space-y-2.5 text-white/75">
                    <li className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 shrink-0" /> {tr(fc.address_fr, fc.address_ar)}
                    </li>
                    {(fc.hours_fr || fc.hours_ar) && (
                      <li className="text-xs text-white/65">{tr(fc.hours_fr, fc.hours_ar)}</li>
                    )}
                    {settings?.support_phone && (
                      <li className="flex items-center gap-2" dir="ltr">
                        <Phone className="h-4 w-4 shrink-0" /> {settings.support_phone}
                      </li>
                    )}
                    {settings?.support_email && (
                      <li className="flex items-center gap-2" dir="ltr">
                        <Mail className="h-4 w-4 shrink-0" /> {settings.support_email}
                      </li>
                    )}
                  </ul>
                </div>
              )}
            </div>
          );
        })()}
        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-6 py-4 text-[11px] text-white/80">
            <span>
              © {new Date().getFullYear()} {settings?.store_name || "Maison Noura"}.{" "}
              {t("footer.rights")}
            </span>
            <span className="flex gap-5 uppercase">
              <Link to="/livraison-retours" className="hover:text-white">
                FAQs
              </Link>
              <Link to="/contact" className="hover:text-white">
                {tr("Contactez-nous", "اتصل بنا")}
              </Link>
              <Link to="/politique-confidentialite" className="hover:text-white">
                {tr("Politique de confidentialité", "سياسة الخصوصية")}
              </Link>
            </span>
          </div>
        </div>
      </footer>
      <MobileBottomNav />
      {hydrated && <CompareDialog open={compareOpen} onOpenChange={setCompareOpen} />}
      {hydrated && settings?.support_phone && (
        <a
          href={buildWhatsappDirectUrl({
            supportPhone: settings.support_phone,
            locale,
          })}
          target="_blank"
          rel="noreferrer"
          aria-label={tr("Contacter sur WhatsApp", "التواصل عبر واتساب")}
          className={cn(
            "fixed bottom-20 start-4 z-40 inline-flex h-11 items-center gap-2 rounded-full bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-lg transition hover:scale-[1.02] hover:bg-emerald-700 lg:bottom-5 lg:start-5",
            pathname.startsWith("/product/") && "hidden lg:inline-flex",
          )}
        >
          <MessageCircle className="h-4 w-4" />
          <span className="hidden sm:inline">WhatsApp</span>
        </a>
      )}
      {hydrated && (
        <Suspense fallback={null}>
          <LazyShoppingAssistant />
        </Suspense>
      )}
      {hydrated && <TrackingConsentBanner />}
      {hydrated && <MetaPixelBridge />}
      {hydrated && <GoogleTrackingBridge />}
    </div>
  );
}
