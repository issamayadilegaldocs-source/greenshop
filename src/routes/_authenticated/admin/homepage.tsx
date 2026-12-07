import { createFileRoute } from "@tanstack/react-router";
import { VisualHomepageBuilder } from "@/components/admin/homepage-builder/VisualHomepageBuilder";

export const Route = createFileRoute("/_authenticated/admin/homepage")({
  component: HomepageAdmin,
});

function HomepageAdmin() {
  return (
    <div className="h-[calc(100vh-4.25rem-3.5rem)] lg:h-screen">
      <VisualHomepageBuilder />
    </div>
  );
}
