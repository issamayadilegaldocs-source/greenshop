import { useEffect, useRef, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";

const KEY = "weshop.cart-session";

/** After an order: the next cart is a new one (0078 compares orders with the cart date). */
export const forgetCartSession = () => localStorage.removeItem(KEY);

/**
 * Opt-in (unticked by default) for one abandoned-cart e-mail. Nothing is sent to the server
 * until the box is ticked; unticking it records the withdrawal.
 */
export function CartReminderConsent({
  name,
  phone,
  email,
  items,
  subtotal,
}: {
  name: string;
  phone: string;
  email: string;
  items: { name: string; qty: number; price: number }[];
  subtotal: number;
}) {
  const { tr } = useI18n();
  const [consent, setConsent] = useState(false);
  const saved = useRef(false);
  const itemsJson = JSON.stringify(items);

  useEffect(() => {
    if (!email.includes("@") || (!consent && !saved.current)) return;
    const timer = setTimeout(() => {
      let session = localStorage.getItem(KEY);
      if (!session) {
        session = crypto.randomUUID();
        localStorage.setItem(KEY, session);
      }
      saved.current = true;
      // then() is required: a supabase query is only sent once it is awaited.
      void supabase
        .rpc("upsert_abandoned_cart", {
          _session_key: session,
          _customer_name: name,
          _customer_phone: phone,
          _customer_email: email.trim(),
          _items: JSON.parse(itemsJson),
          _subtotal_tnd: subtotal,
          _marketing_consent: consent,
        })
        .then(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, [consent, name, phone, email, itemsJson, subtotal]);

  return (
    <label className="flex cursor-pointer items-start gap-2">
      <Checkbox
        checked={consent}
        onCheckedChange={(v) => setConsent(Boolean(v))}
        className="mt-0.5"
      />
      <span className="leading-snug text-muted-foreground">
        {tr(
          "M'envoyer un rappel par e-mail si je ne termine pas ma commande (facultatif).",
          "أرسلوا لي تذكيراً بالبريد الإلكتروني إذا لم أكمل طلبي (اختياري).",
        )}
      </span>
    </label>
  );
}
