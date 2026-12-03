import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { sessionCheck } from "@/lib/session-check";

// Session lives in browser storage, so this gate runs client-side only.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  pendingMs: 150,
  pendingComponent: () => (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Loader2 className="h-6 w-6 animate-spin text-primary" />
    </div>
  ),
  beforeLoad: async ({ context, location }) => {
    const toSignIn = () => redirect({ to: "/auth", search: { redirect: location.href } });
    // Local read; the server only confirms the user once a minute per token.
    const token = (await supabase.auth.getSession()).data.session?.access_token;
    if (!token) throw toSignIn();
    const user = await sessionCheck(context.queryClient, "user", token, async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) throw error ?? new Error("signed out");
      return data.user;
    }).catch(() => {
      throw toSignIn();
    });
    return { user };
  },
  component: () => <Outlet />,
});
