import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AdminShell } from "@/components/admin/AdminShell";

// UI gate only — every admin write is also enforced by database policies.
export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.rpc("is_staff");
    if (error || !data) throw redirect({ to: "/admin-setup" });

    // Enforce MFA (AAL2) for enrolled staff/admins AND require TOTP enrollment for admins in production
    const [{ data: aal }, { data: isAdmin }] = await Promise.all([
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      supabase.rpc("is_admin"),
    ]);
    const needsAal2StepUp = aal?.nextLevel === "aal2" && aal?.currentLevel !== "aal2";
    const needsAdminMfaEnrollment =
      Boolean(isAdmin) && import.meta.env.PROD && aal?.nextLevel !== "aal2";
    if (
      (needsAal2StepUp || needsAdminMfaEnrollment) &&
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
