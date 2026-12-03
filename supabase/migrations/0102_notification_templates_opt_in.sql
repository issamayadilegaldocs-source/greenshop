-- 0102: admin message templates are now used for automatic sends. The seeded rows were never sent
-- (and promise a 24-48h delivery), so they start inactive: built-in texts stay until the admin
-- reviews and activates a template. Run once, before deploying the code that reads them.
update public.notification_templates
set body_fr = replace(body_fr, 'paiement à la livraison', '{{payment}}'),
    body_ar = replace(body_ar, 'الدفع عند الاستلام', '{{payment}}')
where event_key = 'order_created';

update public.notification_templates
set is_active = false
where event_key in ('order_created', 'order_confirmed', 'order_shipped', 'order_delivered');
