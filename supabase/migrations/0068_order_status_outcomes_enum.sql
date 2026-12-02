-- 0068: order lifecycle statuses required by the cahier des charges (Section 4.1).
-- Enum values only: new values must be committed before 0069 uses them.
--   ready_to_ship      prête à expédier        (après préparation)
--   unreachable        client injoignable      (avant confirmation)
--   refused            refusée à la livraison  (colis chez le transporteur)
--   return_in_progress retour en cours         (colis refusé en route vers l'entrepôt)
alter type public.order_status add value if not exists 'ready_to_ship' after 'preparing';
alter type public.order_status add value if not exists 'unreachable' after 'pending';
alter type public.order_status add value if not exists 'refused' after 'out_for_delivery';
alter type public.order_status add value if not exists 'return_in_progress' after 'refused';
