import { supabase } from "@/integrations/supabase/client";

/** Keeps enough of a phone number or e-mail to recognise it, without copying it into the journal. */
export function maskRef(ref: string): string {
  return ref.length <= 6 ? ref : `${ref.slice(0, 3)}…${ref.slice(-3)}`;
}

/**
 * Journal of sensitive data consulted or exported from the back office (cahier des charges V2 §12.1).
 * Written by the screen: it records normal use, it does not prevent direct reads.
 */
export function logSensitiveAccess(action: "customer_viewed" | "export", ref: string) {
  void supabase
    .rpc("log_audit_event", {
      _module: "privacy",
      _action: `access.${action}`,
      _summary:
        action === "export"
          ? `Export de données depuis ${ref}`
          : `Fiche client consultée (${maskRef(ref)})`,
      _entity_type: action === "export" ? "export" : "customer",
      _entity_id: action === "export" ? ref : maskRef(ref),
    })
    .then(({ error }) => {
      if (error) console.warn("access journal", error.message);
    });
}
