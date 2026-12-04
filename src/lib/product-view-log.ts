import { supabase } from "@/integrations/supabase/client";

/** Counts one view per product per browser session, with no visitor id. Never blocks the page. */
export function logProductView(productId: string): void {
  try {
    const key = `product-view:${productId}`;
    if (window.sessionStorage.getItem(key)) return;
    window.sessionStorage.setItem(key, "1");
  } catch {
    return;
  }
  void supabase.rpc("record_product_view", { _product_id: productId }).then(() => {});
}
