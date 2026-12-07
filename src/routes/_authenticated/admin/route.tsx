import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AdminShell } from "@/components/admin/AdminShell";
import { StagingBanner } from "@/components/StagingBanner";
import { ADMIN_MFA_REQUIRED } from "@/lib/admin-rbac";
import { sessionCheck } from "@/lib/session-check";

type AdminAccess = {
  staff: boolean;
  admin: boolean;
  enrolled?: boolean;
  aal?: string;
  enforce?: boolean;
  mfa_ok?: boolean;
};

// UI gate only — every admin write is also enforced by database policies, which refuse staff
// rights to an AAL1 session once MFA is enrolled (see migration 0067, public.mfa_satisfied).
export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: async ({ context, location }) => {
    const token = (await supabase.auth.getSession()).data.session?.access_token ?? "";
    const access = await sessionCheck(context.queryClient, "admin-access", token, async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("my_admin_access");
      const result = data as AdminAccess | null;
      if (error || !result?.staff) throw error ?? new Error("not staff");
      return result;
    }).catch(() => {
      throw redirect({ to: "/admin-setup" });
    });

    // MFA step-up (enrolled, AAL1 session) or enrolment (strict mode, or any admin in production).
    const needsStepUp = Boolean(access.enrolled) && access.aal !== "aal2";
    const needsEnrolment =
      !access.enrolled &&
      (Boolean(access.enforce) || (ADMIN_MFA_REQUIRED && access.admin && import.meta.env.PROD));
    if ((needsStepUp || needsEnrolment) && !location.pathname.startsWith("/admin/settings")) {
      throw redirect({ to: "/admin/settings", search: { tab: "mfa" } });
    }
  },
  component: () => (
    <AdminShell>
      <StagingBanner />
      <Outlet />
    </AdminShell>
  ),
});
