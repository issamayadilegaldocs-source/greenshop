import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/_authenticated/admin/")({
  component: AdminHome,
});

/** Role-based home: owners land on the dashboard, order agents on their call queue. */
function AdminHome() {
  const { can, loading } = useAuth();
  if (loading) return null;
  return <Navigate to={can("dashboard.view") ? "/admin/dashboard" : "/admin/queue"} replace />;
}
