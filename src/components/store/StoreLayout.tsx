import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Heart, Menu, MessageCircle, Search, ShoppingBag, Truck } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { useCart } from "@/lib/cart";
import { useWishlist } from "@/lib/wishlist";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  publicCategoriesQuery,
  searchCatalogSuggestions,
  storeSettingsQuery,
  type PublicCategory,
} from "@/lib/catalog.functions";
import { formatTND } from "@/lib/format";
import { buildWhatsappDirectUrl } from "@/lib/commerce/conversion";
import { pickLocale, useI18n } from "@/lib/i18n";
import { Logo } from "./Logo";
import { LanguageToggle } from "./LanguageToggle";
import { AccountMenu } from "./AccountMenu";
import { MetaPixelBridge } from "./MetaPixelBridge";
import { GoogleTrackingBridge } from "./GoogleTrackingBridge";

// Lazy-load the AI Shopping Assistant widget on the client so it stays out of the critical SSR/paint bundle.
const LazyShoppingAssistant = lazy(() =>
  import("./ShoppingAssistant").then((m) => ({ default: m.ShoppingAssistant })),
);

function CategoryMenu({ categories }: { categories: PublicCategory[] }) {
  const { t, locale } = useI18n();
  const roots = categories.filter((c) => !c.parent_id);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-1">
          {t("nav.categories")} <ChevronDown className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {roots.length === 0 && (
          <div className="px-2 py-3 text-sm text-muted-foreground">
            {t("home.categories.empty")}
          </div>
        )}
        {roots.map((c) => (
          <DropdownMenuItem key={c.id} asChild>
            <Link to="/shop" search={{ c: c.slug }}>
              {pickLocale(c, "name", locale)}
            </Link>
          </DropdownMenuItem>
        ))}
        {roots.length > 0 && (
          <DropdownMenuItem asChild>
            <Link to="/categories" className="font-medium text-primary">
              {t("categories.title")} →
            </Link>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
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
          placeholder={t("nav.search")}
          aria-label={t("nav.search")}
          className="h-10 rounded-full border-foreground/80 bg-background ps-9"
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
  const { count, ready } = useCart();
  const { tr } = useI18n();
  return (
    <Button asChild variant="ghost" size="icon" className="relative h-8 w-8 sm:h-9 sm:w-9">
      <Link to="/cart" aria-label={tr("Panier", "السلة")}>
        <ShoppingBag />
        {ready && count > 0 && (
          <span className="absolute -end-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </Link>
    </Button>
  );
}

export function StoreLayout({ children }: { children: ReactNode }) {
  const { t, tr, locale } = useI18n();
  const categoriesQuery = useQuery(publicCategoriesQuery());
  const categories = categoriesQuery.data ?? [];
  const { data: settings } = useQuery(storeSettingsQuery());
  const announcement = settings ? pickLocale(settings, "announcement", locale) : "";
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {announcement && (
        <div className="bg-ink text-ink-foreground">
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-2 px-4 py-2 text-xs font-medium">
            <Truck className="h-3.5 w-3.5" /> {announcement}
          </div>
        </div>
      )}
      {categoriesQuery.isSuccess && categories.length === 0 && (
        <div className="border-b bg-amber-50 px-4 py-2.5 text-center text-xs font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          ⚠️ <strong>Base de données non initialisée</strong> : Exécutez le script{" "}
          <code className="rounded bg-amber-200/60 px-1.5 py-0.5 font-mono text-[11px] dark:bg-amber-900/60">
            supabase/bootstrap.sql
          </code>{" "}
          dans l'éditeur SQL Supabase pour charger le catalogue.
        </div>
      )}
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-3 sm:gap-4 sm:px-4">
          <Sheet>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0 md:hidden"
                aria-label="Menu"
              >
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side={locale === "ar" ? "right" : "left"} className="w-72">
              <SheetHeader>
                <SheetTitle className="text-start">Maison Noura</SheetTitle>
              </SheetHeader>
              <nav className="mt-2 flex flex-col gap-1 px-4">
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
                    <Link
                      key={c.id}
                      to="/shop"
                      search={{ c: c.slug }}
                      className="rounded-md px-4 py-1.5 text-sm text-muted-foreground hover:bg-accent"
                    >
                      {pickLocale(c, "name", locale)}
                    </Link>
                  ))}
              </nav>
            </SheetContent>
          </Sheet>
          <Logo />
          <nav className="ms-4 hidden items-center gap-1 text-[13px] font-semibold uppercase tracking-wide md:flex">
            <Button asChild variant="ghost" size="sm">
              <Link
                to="/"
                activeOptions={{ exact: true }}
                activeProps={{ className: "text-primary" }}
              >
                {t("nav.home")}
              </Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link to="/shop" activeProps={{ className: "text-primary" }}>
                {t("nav.shop")}
              </Link>
            </Button>
            <CategoryMenu categories={categories} />
            <Button asChild variant="ghost" size="sm">
              <Link to="/blog" activeProps={{ className: "text-primary" }}>
                {tr("Blog", "المدونة")}
              </Link>
            </Button>
          </nav>
          <SearchBox className="mx-auto hidden max-w-sm flex-1 lg:block" />
          <div className="ms-auto flex shrink-0 items-center gap-0.5 sm:gap-1.5 lg:ms-0">
            <LanguageToggle />
            <WishlistButton />
            <CartButton />
            <AccountMenu />
          </div>
        </div>
        <div className="border-t px-4 py-2 lg:hidden">
          <SearchBox />
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="mt-16 bg-ink text-ink-foreground [&_.text-muted-foreground]:text-ink-foreground/70 [&_.text-foreground]:text-ink-foreground [&_a:hover]:text-ink-foreground [&_.border-t]:border-ink-foreground/15">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Logo />
            <p className="max-w-xs text-sm text-muted-foreground">{t("brand.tagline")}</p>
            {settings?.support_phone && (
              <p dir="ltr" className="text-start text-sm font-medium text-foreground">
                {settings.support_phone}
              </p>
            )}
            {settings?.support_email && (
              <p dir="ltr" className="text-start text-xs text-muted-foreground">
                {settings.support_email}
              </p>
            )}
          </div>
          <div className="text-sm">
            <p className="font-semibold">{t("nav.categories")}</p>
            <ul className="mt-3 space-y-2 text-muted-foreground">
              {categories
                .filter((c) => !c.parent_id)
                .slice(0, 6)
                .map((c) => (
                  <li key={c.id}>
                    <Link to="/shop" search={{ c: c.slug }} className="hover:text-foreground">
                      {pickLocale(c, "name", locale)}
                    </Link>
                  </li>
                ))}
            </ul>
          </div>
          <div className="text-sm">
            <p className="font-semibold">{tr("Aide & Service client", "المساعدة وخدمة الحرفاء")}</p>
            <ul className="mt-3 space-y-2 text-muted-foreground">
              <li>
                <Link to="/track-order" className="hover:text-foreground">
                  {t("nav.track")}
                </Link>
              </li>
              <li>
                <Link to="/livraison-retours" className="hover:text-foreground">
                  {tr("Livraison, Retours & FAQ", "التوصيل، الإرجاع والأسئلة الشائعة")}
                </Link>
              </li>
              <li>
                <Link to="/blog" className="hover:text-foreground">
                  {tr("Blog & Guides d'achat", "المدونة وأدلة الشراء")}
                </Link>
              </li>
              <li>
                <Link
                  to="/page/$slug"
                  params={{ slug: "guide-tailles" }}
                  className="hover:text-foreground"
                >
                  {tr("Guide des tailles", "دليل المقاسات")}
                </Link>
              </li>
              <li>
                <Link to="/contact" className="hover:text-foreground">
                  {tr("Nous contacter", "اتصل بنا")}
                </Link>
              </li>
              <li>
                <Link to="/my-orders" className="hover:text-foreground">
                  {tr("Mes commandes & Fidélité", "طلبياتي ونقاط الولاء")}
                </Link>
              </li>
            </ul>
          </div>
          <div className="space-y-2 text-sm text-muted-foreground">
            <p className="font-semibold text-foreground">
              {tr("Informations légales", "معلومات قانونية")}
            </p>
            <ul className="mt-3 space-y-2">
              <li>
                <Link
                  to="/page/$slug"
                  params={{ slug: "a-propos" }}
                  className="hover:text-foreground"
                >
                  {tr("À propos", "من نحن")}
                </Link>
              </li>
              <li>
                <Link to="/cgv" className="hover:text-foreground">
                  {tr("Conditions Générales de Vente", "الشروط العامة للبيع")}
                </Link>
              </li>
              <li>
                <Link to="/politique-confidentialite" className="hover:text-foreground">
                  {tr("Politique de confidentialité", "سياسة الخصوصية")}
                </Link>
              </li>
            </ul>
            <p className="pt-2 text-xs">{t("footer.cod")}</p>
          </div>
        </div>
        <div className="border-t py-4 text-center text-xs text-muted-foreground">
          © {new Date().getFullYear()} {settings?.store_name || "Maison Noura"}.{" "}
          {t("footer.rights")}
        </div>
      </footer>
      {hydrated && settings?.support_phone && (
        <a
          href={buildWhatsappDirectUrl({
            supportPhone: settings.support_phone,
            locale,
          })}
          target="_blank"
          rel="noreferrer"
          aria-label={tr("Contacter sur WhatsApp", "التواصل عبر واتساب")}
          className="fixed bottom-5 start-5 z-40 inline-flex h-12 items-center gap-2 rounded-full bg-emerald-600 px-4 text-sm font-semibold text-white shadow-lg transition hover:scale-[1.02] hover:bg-emerald-700"
        >
          <MessageCircle className="h-5 w-5" />
          <span className="hidden sm:inline">WhatsApp</span>
        </a>
      )}
      {hydrated && (
        <Suspense fallback={null}>
          <LazyShoppingAssistant />
        </Suspense>
      )}
      {hydrated && <MetaPixelBridge />}
      {hydrated && <GoogleTrackingBridge />}
    </div>
  );
}
