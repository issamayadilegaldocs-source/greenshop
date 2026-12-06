import { errorId } from "@/lib/ops/error-id";
import { reportBrowserError, watchBrowserErrors } from "@/lib/ops/report-browser-error";
import { recoverFromStaleAssets } from "@/lib/ops/stale-assets";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { supabase } from "@/integrations/supabase/client";
import { hydrateAppConfig } from "@/lib/config-center";
import { searchLocale } from "@/lib/growth/seo";
import { I18nProvider } from "@/lib/i18n";
import { AuthProvider } from "@/hooks/use-auth";
import { CartProvider } from "@/lib/cart";
import { Toaster } from "@/components/ui/sonner";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page introuvable</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          La page que vous cherchez n'existe pas ou a été déplacée.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Retour à l'accueil
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  useEffect(() => {
    reportBrowserError(error);
    void recoverFromStaleAssets(error);
  }, [error]);
  const router = useRouter();
  const msg = error instanceof Error ? error.message : String(error);
  const isSchemaError =
    msg.includes("schema cache") ||
    msg.includes("PGRST205") ||
    msg.includes("relation") ||
    msg.includes("does not exist");

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-lg text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {isSchemaError ? "Base de données non initialisée" : "Cette page n'a pas pu se charger"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {isSchemaError
            ? "Les tables de la base de données Supabase ne sont pas encore créées. Veuillez exécuter 'supabase/bootstrap.sql' dans l'éditeur SQL de votre tableau de bord Supabase."
            : "Un problème est survenu. Réessayez ou revenez à l'accueil."}
        </p>
        <div className="mt-4 rounded border bg-muted/60 p-3 text-start font-mono text-xs text-muted-foreground break-all">
          Référence à communiquer au support : {errorId(error)}
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Réessayer
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Accueil
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Maison Noura — Mode, Audio, Électroménager & Maison" },
      {
        name: "description",
        content:
          "Maison Noura : mode, audio, petit électroménager et déco, livrés partout en Tunisie.",
      },
      { name: "author", content: "Maison Noura" },
      { property: "og:title", content: "Maison Noura" },
      {
        property: "og:description",
        content: "Mode, audio, électroménager et maison en Tunisie, avec paiement à la livraison.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "theme-color", content: "#154734" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "Maison Noura" },
    ],
    links: [
      {
        rel: "preconnect",
        href: "https://msjlwxjsmijwnyywhknf.supabase.co",
        crossOrigin: "anonymous",
      },
      { rel: "dns-prefetch", href: "https://msjlwxjsmijwnyywhknf.supabase.co" },
      { rel: "preconnect", href: "https://images.pexels.com" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&family=Montserrat:wght@300;400;500;600;700;800&family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&display=swap",
      },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  // ?lang=ar is rendered in Arabic by the server too, so the hreflang alternate is a real Arabic page.
  const lang = useRouterState({ select: (s) => searchLocale(s.location.searchStr) });
  return (
    <html lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const initialLocale = useRouterState({ select: (s) => searchLocale(s.location.searchStr) });
  useEffect(watchBrowserErrors, []);

  useEffect(() => {
    // Hydrate F-50 centralized settings (public keys for shoppers, all keys for staff)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    void (supabase as any)
      .from("app_settings")
      .select("key, value")
      .then(({ data }: { data: { key: string; value: unknown }[] | null }) => {
        hydrateAppConfig(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale={initialLocale}>
        <AuthProvider>
          <CartProvider>
            <Outlet />
            <Toaster richColors position="top-center" />
          </CartProvider>
        </AuthProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}
