import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/desinscription")({
  head: () => ({
    meta: [{ title: "Désinscription — Maison Noura" }, { name: "robots", content: "noindex" }],
  }),
  component: UnsubscribePage,
});

function UnsubscribePage() {
  const { tr } = useI18n();
  const [email, setEmail] = useState("");
  const run = useMutation({
    mutationFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase as any).rpc("unsubscribe_newsletter", { _email: email });
      if (error) throw error;
    },
  });
  return (
    <StoreLayout>
      <div className="mx-auto max-w-md space-y-4 px-4 py-12">
        <h1 className="text-2xl font-bold">
          {tr("Se désinscrire de la newsletter", "إلغاء الاشتراك")}
        </h1>
        {run.isSuccess ? (
          <p role="status">
            {tr(
              "Si cette adresse était inscrite, elle ne recevra plus la newsletter.",
              "إذا كان هذا العنوان مسجلاً فلن يتلقى النشرة بعد الآن.",
            )}
          </p>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              run.mutate();
            }}
          >
            <Input
              type="email"
              required
              maxLength={100}
              dir="ltr"
              autoComplete="email"
              aria-label={tr("Adresse e-mail", "البريد الإلكتروني")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Button type="submit" disabled={run.isPending}>
              {tr("Me désinscrire", "إلغاء اشتراكي")}
            </Button>
            {run.error && (
              <p role="alert" className="text-sm text-destructive">
                {dbErrorMessage(run.error)}
              </p>
            )}
          </form>
        )}
      </div>
    </StoreLayout>
  );
}
