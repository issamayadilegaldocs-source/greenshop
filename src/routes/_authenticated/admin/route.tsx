import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AdminShell } from "@/components/admin/AdminShell";

// UI gate only — every admin write is also enforced by database policies.
export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.rpc("is_staff");
    if (error || !data) throw redirect({ to: "/admin-setup" });

    // Enforce MFA (AAL2) when the staff/admin account already has a verified TOTP factor
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (
      aal?.nextLevel === "aal2" &&
      aal?.currentLevel !== "aal2" &&
      !location.pathname.startsWith("/admin/settings")
    ) {
      throw redirect({ to: "/admin/settings" });
    }
  },
  component: () => (
    <AdminShell>
      <Outlet />
    </AdminShell>
  ),
});
