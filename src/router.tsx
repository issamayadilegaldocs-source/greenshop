import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Keep fetched data fresh for 60s on the client to prevent redundant Supabase refetches
        // during SPA navigation, back/forward transitions, and admin tab switches.
        staleTime: 60_000,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: false,
        retry: 1,
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Preload route bundles & loaders automatically on link hover/focus for instant transitions.
    defaultPreload: "intent",
    defaultPreloadDelay: 80,
    // Avoid re-running loaders for recently preloaded routes while Query manages fine freshness.
    defaultPreloadStaleTime: 30_000,
  });

  return router;
};
