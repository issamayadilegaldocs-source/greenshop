import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { StoreLayout } from "@/components/store/StoreLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/avis-service")({
  head: () => ({
    meta: [{ title: "Votre avis sur notre service" }, { name: "robots", content: "noindex" }],
  }),
  component: ServiceRatingPage,
});

function ServiceRatingPage() {
  const { tr } = useI18n();
  const [reference, setReference] = useState("");
  const [phone, setPhone] = useState("");
  const [rating, setRating] = useState(0);
  const [state, setState] = useState<"form" | "sending" | "done">("form");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const { data, error } = await supabase.rpc("rate_support_ticket", {
      _reference: reference,
      _phone: phone,
      _rating: rating,
    });
    if (error || !data) {
      setState("form");
      toast.error(
        error
          ? dbErrorMessage(error)
          : tr(
              "Demande introuvable, encore ouverte ou déjà notée.",
              "الطلب غير موجود أو ما زال مفتوحاً أو سبق تقييمه.",
            ),
      );
      return;
    }
    setState("done");
  }

  return (
    <StoreLayout>
      <div className="mx-auto max-w-md space-y-4 px-4 py-10">
        <h1 className="text-2xl font-bold">
          {tr("Votre avis sur notre service", "رأيك في خدمتنا")}
        </h1>
        {state === "done" ? (
          <p role="status">{tr("Merci pour votre avis.", "شكراً على تقييمك.")}</p>
        ) : (
          <form onSubmit={send} className="space-y-3">
            <Input
              required
              dir="ltr"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder={tr("Référence de la demande", "مرجع الطلب")}
              aria-label={tr("Référence de la demande", "مرجع الطلب")}
            />
            <Input
              required
              type="tel"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={tr("Téléphone", "الهاتف")}
              aria-label={tr("Téléphone", "الهاتف")}
            />
            <fieldset>
              <legend className="mb-2 text-sm">
                {tr("Note de 1 (mécontent) à 5 (très satisfait)", "من 1 (غير راض) إلى 5 (راض جداً)")}
              </legend>
              <div className="flex gap-2" dir="ltr">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Button
                    key={n}
                    type="button"
                    variant={rating === n ? "default" : "outline"}
                    aria-pressed={rating === n}
                    onClick={() => setRating(n)}
                  >
                    {n}
                  </Button>
                ))}
              </div>
            </fieldset>
            <Button type="submit" disabled={!rating || state === "sending"}>
              {tr("Envoyer", "إرسال")}
            </Button>
          </form>
        )}
      </div>
    </StoreLayout>
  );
}
