# Dictionnaire des données

Généré depuis `src/integrations/supabase/types.ts` (cahier des charges §25). `?` : valeur facultative.
Les règles d'accès et les contraintes sont dans `supabase/migrations/`.

## Tables

### `abandoned_carts`

| Colonne             | Type              |
| ------------------- | ----------------- |
| `consent_at`        | string?           |
| `created_at`        | string            |
| `customer_email`    | string?           |
| `customer_name`     | string?           |
| `customer_phone`    | string?           |
| `id`                | string            |
| `items`             | NonNullable<Json> |
| `last_reminded_at`  | string?           |
| `marketing_consent` | boolean           |
| `reminder_count`    | number            |
| `session_key`       | string            |
| `status`            | string            |
| `subtotal_tnd`      | number            |
| `updated_at`        | string            |
| `user_id`           | string?           |

### `addresses`

| Colonne        | Type    |
| -------------- | ------- |
| `address_line` | string  |
| `city`         | string  |
| `created_at`   | string  |
| `full_name`    | string  |
| `id`           | string  |
| `instructions` | string? |
| `is_default`   | boolean |
| `label`        | string? |
| `phone`        | string  |
| `user_id`      | string  |

### `ai_approvals`

| Colonne        | Type              |
| -------------- | ----------------- |
| `action_type`  | string            |
| `created_at`   | string            |
| `entity_id`    | string?           |
| `entity_type`  | string?           |
| `id`           | string            |
| `payload`      | NonNullable<Json> |
| `rationale`    | string            |
| `requested_by` | string?           |
| `review_note`  | string?           |
| `reviewed_at`  | string?           |
| `reviewed_by`  | string?           |
| `status`       | string            |
| `title`        | string            |

### `ai_feedback`

| Colonne               | Type              |
| --------------------- | ----------------- |
| `created_at`          | string            |
| `edited_before_apply` | boolean           |
| `feature`             | string            |
| `id`                  | string            |
| `metadata`            | NonNullable<Json> |
| `rating`              | string            |
| `reason`              | string?           |
| `reference_id`        | string?           |
| `surface`             | string            |
| `user_id`             | string?           |

### `ai_insights`

| Colonne             | Type              |
| ------------------- | ----------------- |
| `created_at`        | string            |
| `dedupe_key`        | string?           |
| `domain`            | string            |
| `entity_id`         | string?           |
| `entity_type`       | string?           |
| `expires_at`        | string?           |
| `id`                | string            |
| `impact_tnd`        | number?           |
| `severity`          | string            |
| `snoozed_until`     | string?           |
| `status`            | string            |
| `suggested_action`  | NonNullable<Json> |
| `summary_ar`        | string            |
| `summary_fr`        | string            |
| `target_permission` | string            |
| `title_ar`          | string            |
| `title_fr`          | string            |
| `updated_at`        | string            |

### `ai_provider_settings`

| Colonne               | Type              |
| --------------------- | ----------------- |
| `ai_enabled`          | boolean           |
| `ai_model`            | string            |
| `assistant_enabled`   | boolean           |
| `derja_tone`          | string            |
| `fal_api_key`         | string?           |
| `feature_flags`       | NonNullable<Json> |
| `id`                  | boolean           |
| `image_model`         | string            |
| `monthly_budget_usd`  | number?           |
| `openai_api_key`      | string?           |
| `replicate_api_token` | string?           |
| `updated_at`          | string            |
| `updated_by`          | string?           |

### `ai_usage_logs`

| Colonne              | Type    |
| -------------------- | ------- |
| `cache_hit`          | boolean |
| `created_at`         | string  |
| `created_by`         | string? |
| `estimated_cost_usd` | number  |
| `feature`            | string  |
| `id`                 | string  |
| `input_tokens`       | number  |
| `latency_ms`         | number  |
| `model`              | string? |
| `outcome`            | string  |
| `output_tokens`      | number  |
| `prompt_summary`     | string? |
| `provider`           | string  |
| `surface`            | string  |
| `tokens_used`        | number  |

### `audit_findings`

| Colonne              | Type              |
| -------------------- | ----------------- |
| `assigned_to`        | string?           |
| `check_key`          | string            |
| `created_at`         | string            |
| `description_ar`     | string            |
| `description_fr`     | string            |
| `domain`             | string            |
| `due_date`           | string?           |
| `entity_id`          | string?           |
| `entity_type`        | string?           |
| `evidence`           | NonNullable<Json> |
| `id`                 | string            |
| `impact_fr`          | string?           |
| `probable_cause`     | string?           |
| `recommended_action` | string?           |
| `resolution_status`  | string            |
| `resolved_at`        | string?           |
| `resolved_by`        | string?           |
| `run_id`             | string            |
| `severity`           | string            |
| `status`             | string            |
| `title_ar`           | string            |
| `title_fr`           | string            |

### `audit_logs`

| Colonne       | Type              |
| ------------- | ----------------- |
| `action`      | string            |
| `actor_email` | string?           |
| `actor_id`    | string?           |
| `created_at`  | string            |
| `details`     | NonNullable<Json> |
| `entity`      | string            |
| `entity_id`   | string?           |
| `id`          | string            |
| `module`      | string?           |
| `summary`     | string?           |

### `audit_manual_checks`

| Colonne            | Type    |
| ------------------ | ------- |
| `cadence_days`     | number  |
| `check_key`        | string  |
| `checked_at`       | string? |
| `checked_by`       | string? |
| `checked_by_email` | string? |
| `domain`           | string  |
| `evidence_note`    | string? |
| `guidance_fr`      | string  |
| `id`               | string  |
| `next_due_at`      | string? |
| `status`           | string  |
| `title_ar`         | string  |
| `title_fr`         | string  |
| `updated_at`       | string  |

### `audit_runs`

| Colonne       | Type              |
| ------------- | ----------------- |
| `actor_email` | string?           |
| `app_version` | string            |
| `duration_ms` | number            |
| `finished_at` | string?           |
| `id`          | string            |
| `methodology` | string            |
| `run_by`      | string?           |
| `scope`       | string            |
| `score_100`   | number            |
| `started_at`  | string            |
| `summary`     | NonNullable<Json> |

### `automation_executions`

| Colonne           | Type              |
| ----------------- | ----------------- |
| `error_message`   | string?           |
| `executed_at`     | string            |
| `executed_by`     | string?           |
| `id`              | string            |
| `status`          | string            |
| `steps_executed`  | NonNullable<Json> |
| `trigger_event`   | string            |
| `trigger_payload` | NonNullable<Json> |
| `workflow_id`     | string?           |
| `workflow_name`   | string            |

### `automation_workflows`

| Colonne          | Type              |
| ---------------- | ----------------- |
| `actions`        | NonNullable<Json> |
| `conditions`     | NonNullable<Json> |
| `created_at`     | string            |
| `created_by`     | string?           |
| `delay_minutes`  | number            |
| `description_fr` | string?           |
| `id`             | string            |
| `is_active`      | boolean           |
| `last_run_at`    | string?           |
| `name_ar`        | string            |
| `name_fr`        | string            |
| `run_count`      | number            |
| `slug`           | string            |
| `trigger_event`  | string            |
| `updated_at`     | string            |

### `back_in_stock_alerts`

| Colonne       | Type    |
| ------------- | ------- |
| `created_at`  | string  |
| `email`       | string? |
| `id`          | string  |
| `locale`      | string  |
| `notified_at` | string? |
| `phone`       | string? |
| `product_id`  | string  |
| `status`      | string  |
| `user_id`     | string? |
| `variant_id`  | string? |

### `backup_runs`

| Colonne          | Type    |
| ---------------- | ------- |
| `created_at`     | string  |
| `id`             | string  |
| `note`           | string? |
| `retention_days` | number? |
| `size_bytes`     | number? |
| `status`         | string  |
| `storage`        | string  |

### `blog_posts`

| Colonne              | Type     |
| -------------------- | -------- |
| `author_name`        | string   |
| `category`           | string   |
| `content_ar`         | string?  |
| `content_fr`         | string   |
| `cover_image`        | string?  |
| `created_at`         | string   |
| `excerpt_ar`         | string?  |
| `excerpt_fr`         | string   |
| `id`                 | string   |
| `is_published`       | boolean  |
| `published_at`       | string   |
| `seo_description_ar` | string?  |
| `seo_description_fr` | string?  |
| `seo_keywords`       | string[] |
| `seo_title_ar`       | string?  |
| `seo_title_fr`       | string?  |
| `slug`               | string   |
| `title_ar`           | string?  |
| `title_fr`           | string   |
| `updated_at`         | string   |

### `brands`

| Colonne          | Type    |
| ---------------- | ------- |
| `created_at`     | string  |
| `description_ar` | string? |
| `description_fr` | string? |
| `display_order`  | number  |
| `id`             | string  |
| `is_active`      | boolean |
| `logo_url`       | string? |
| `name`           | string  |
| `slug`           | string  |

### `carrier_webhook_logs`

| Colonne           | Type              |
| ----------------- | ----------------- |
| `accepted`        | boolean           |
| `created_at`      | string            |
| `id`              | string            |
| `order_reference` | string?           |
| `payload`         | NonNullable<Json> |
| `provider_code`   | string            |
| `reported_status` | string            |
| `tracking_number` | string?           |

### `cash_collections`

| Colonne             | Type    |
| ------------------- | ------- |
| `amount_collected`  | number  |
| `amount_expected`   | number  |
| `collected_at`      | string  |
| `collected_by_name` | string  |
| `created_at`        | string  |
| `id`                | string  |
| `note`              | string? |
| `order_id`          | string  |
| `recorded_by`       | string? |

### `categories`

| Colonne            | Type    |
| ------------------ | ------- |
| `allows_condition` | boolean |
| `created_at`       | string  |
| `description_ar`   | string? |
| `description_fr`   | string? |
| `display_order`    | number  |
| `id`               | string  |
| `image_url`        | string? |
| `is_active`        | boolean |
| `name_ar`          | string? |
| `name_fr`          | string  |
| `parent_id`        | string? |
| `slug`             | string  |
| `updated_at`       | string  |

### `category_attribute_options`

| Colonne         | Type    |
| --------------- | ------- |
| `attribute_id`  | string  |
| `color_hex`     | string? |
| `created_at`    | string  |
| `display_order` | number  |
| `id`            | string  |
| `label_ar`      | string? |
| `label_fr`      | string? |
| `value`         | string  |

### `category_attributes`

| Colonne         | Type           |
| --------------- | -------------- |
| `category_id`   | string         |
| `code`          | string         |
| `created_at`    | string         |
| `display_order` | number         |
| `id`            | string         |
| `is_filterable` | boolean        |
| `is_required`   | boolean        |
| `is_searchable` | boolean        |
| `is_variant`    | boolean        |
| `name_ar`       | string?        |
| `name_fr`       | string         |
| `type`          | attribute_type |
| `unit`          | string?        |

### `cms_pages`

| Colonne              | Type    |
| -------------------- | ------- |
| `content_ar`         | string? |
| `content_fr`         | string  |
| `created_at`         | string  |
| `id`                 | string  |
| `is_published`       | boolean |
| `seo_description_fr` | string? |
| `seo_title_fr`       | string? |
| `show_in_footer`     | boolean |
| `slug`               | string  |
| `title_ar`           | string? |
| `title_fr`           | string  |
| `updated_at`         | string  |

### `cod_phone_blacklist`

| Colonne            | Type    |
| ------------------ | ------- |
| `created_at`       | string  |
| `created_by`       | string? |
| `id`               | string  |
| `phone_display`    | string  |
| `phone_normalized` | string  |
| `reason`           | string  |
| `risk_level`       | string  |

### `cod_remittances`

| Colonne            | Type    |
| ------------------ | ------- |
| `bank_reference`   | string? |
| `carrier_fees_tnd` | number  |
| `created_at`       | string  |
| `created_by`       | string? |
| `expected_net_tnd` | number  |
| `gross_cod_tnd`    | number  |
| `id`               | string  |
| `notes`            | string? |
| `provider_id`      | string  |
| `received_tnd`     | number  |
| `reconciled_at`    | string  |
| `reference`        | string  |
| `remittance_date`  | string  |
| `shipment_count`   | number  |
| `status`           | string  |
| `variance_tnd`     | number? |

### `credit_notes`

| Colonne          | Type    |
| ---------------- | ------- |
| `amount_tnd`     | number  |
| `code`           | string  |
| `created_at`     | string  |
| `created_by`     | string? |
| `customer_email` | string? |
| `customer_name`  | string  |
| `customer_phone` | string? |
| `expires_at`     | string? |
| `gift_card_id`   | string? |
| `id`             | string  |
| `notes`          | string? |
| `order_id`       | string  |
| `remaining_tnd`  | number  |
| `return_id`      | string? |
| `status`         | string  |
| `user_id`        | string? |

### `crm_contacts`

| Colonne        | Type    |
| -------------- | ------- |
| `address`      | string? |
| `city`         | string? |
| `created_at`   | string  |
| `created_by`   | string? |
| `customer_key` | string  |
| `email`        | string? |
| `full_name`    | string  |
| `id`           | string  |
| `is_archived`  | boolean |
| `notes`        | string? |
| `phone`        | string? |
| `updated_at`   | string  |

### `crm_segments`

| Colonne          | Type   |
| ---------------- | ------ |
| `code`           | string |
| `description_ar` | string |
| `description_fr` | string |
| `display_order`  | number |
| `name_ar`        | string |
| `name_fr`        | string |
| `segment_type`   | string |

### `customer_consents`

| Colonne           | Type    |
| ----------------- | ------- |
| `customer_key`    | string  |
| `email_opt_in`    | boolean |
| `sms_opt_in`      | boolean |
| `updated_at`      | string  |
| `whatsapp_opt_in` | boolean |

### `customer_notes`

| Colonne        | Type    |
| -------------- | ------- |
| `author_email` | string? |
| `author_id`    | string? |
| `channel`      | string  |
| `created_at`   | string  |
| `customer_key` | string  |
| `id`           | string  |
| `note`         | string  |

### `data_requests`

| Colonne        | Type    |
| -------------- | ------- |
| `created_at`   | string  |
| `id`           | string  |
| `kind`         | string  |
| `note`         | string? |
| `processed_at` | string? |
| `processed_by` | string? |
| `status`       | string  |
| `user_email`   | string? |
| `user_id`      | string  |

### `delivery_campaigns`

| Colonne          | Type    |
| ---------------- | ------- |
| `created_at`     | string  |
| `ends_at`        | string  |
| `fee`            | number? |
| `free_threshold` | number? |
| `id`             | string  |
| `is_active`      | boolean |
| `name`           | string  |
| `starts_at`      | string  |

### `delivery_providers`

| Colonne              | Type              |
| -------------------- | ----------------- |
| `adapter_type`       | string            |
| `api_base_url`       | string?           |
| `cod_commission_pct` | number            |
| `code`               | string            |
| `config`             | NonNullable<Json> |
| `created_at`         | string            |
| `default_fee_tnd`    | number            |
| `id`                 | string            |
| `is_active`          | boolean           |
| `name`               | string            |
| `return_fee_tnd`     | number            |
| `updated_at`         | string            |
| `webhook_secret`     | string?           |

### `delivery_shipments`

| Colonne                  | Type    |
| ------------------------ | ------- |
| `address`                | string  |
| `carrier_commission_tnd` | number  |
| `carrier_fee_tnd`        | number  |
| `city`                   | string  |
| `cod_amount_tnd`         | number  |
| `cod_remittance_id`      | string? |
| `created_at`             | string  |
| `created_by`             | string? |
| `customer_name`          | string  |
| `customer_phone`         | string  |
| `delivered_at`           | string? |
| `id`                     | string  |
| `net_payable_tnd`        | number  |
| `notes`                  | string? |
| `order_id`               | string  |
| `order_reference`        | string  |
| `provider_id`            | string? |
| `reconciled_at`          | string? |
| `reconciliation_status`  | string  |
| `status`                 | string  |
| `tracking_number`        | string? |
| `updated_at`             | string  |

### `delivery_zones`

| Colonne          | Type    |
| ---------------- | ------- |
| `created_at`     | string  |
| `delegation`     | string? |
| `eta_max_days`   | number? |
| `eta_min_days`   | number? |
| `fee`            | number  |
| `free_threshold` | number? |
| `governorate`    | string  |
| `id`             | string  |
| `is_active`      | boolean |
| `updated_at`     | string  |

### `description_templates`

| Colonne         | Type    |
| --------------- | ------- |
| `created_at`    | string  |
| `display_order` | number  |
| `id`            | string  |
| `instructions`  | string  |
| `is_active`     | boolean |
| `name`          | string  |
| `summary`       | string? |
| `target_length` | string  |
| `updated_at`    | string  |

### `email_provider_settings`

| Colonne                   | Type    |
| ------------------------- | ------- |
| `api_key`                 | string? |
| `auto_abandoned_cart`     | boolean |
| `auto_invoice_on_ship`    | boolean |
| `auto_order_confirmation` | boolean |
| `from_email`              | string  |
| `from_name`               | string  |
| `id`                      | number  |
| `provider`                | string  |
| `updated_at`              | string  |
| `updated_by`              | string? |

### `erp_attachments`

| Colonne        | Type    |
| -------------- | ------- |
| `created_at`   | string  |
| `doc_type`     | string  |
| `entity_id`    | string  |
| `entity_type`  | string  |
| `file_name`    | string  |
| `id`           | string  |
| `mime_type`    | string? |
| `notes`        | string? |
| `size_bytes`   | number? |
| `storage_path` | string  |
| `uploaded_by`  | string? |

### `error_events`

| Colonne      | Type   |
| ------------ | ------ |
| `created_at` | string |
| `id`         | string |
| `message`    | string |
| `path`       | string |

### `exchange_rates`

| Colonne          | Type    |
| ---------------- | ------- |
| `created_at`     | string  |
| `created_by`     | string? |
| `currency_code`  | string  |
| `effective_date` | string  |
| `id`             | string  |
| `notes`          | string? |
| `rate_to_tnd`    | number  |

### `experiment_visits`

| Colonne         | Type    |
| --------------- | ------- |
| `created_at`    | string  |
| `experiment_id` | string  |
| `order_id`      | string? |
| `variant`       | string  |
| `visitor`       | string  |

### `experiments`

| Colonne      | Type    |
| ------------ | ------- |
| `active`     | boolean |
| `created_at` | string  |
| `id`         | string  |
| `label_ar`   | string  |
| `label_fr`   | string  |
| `name`       | string  |

### `finance_entries`

| Colonne           | Type               |
| ----------------- | ------------------ |
| `amount`          | number             |
| `archived_at`     | string?            |
| `created_at`      | string             |
| `created_by`      | string?            |
| `dedupe_key`      | string             |
| `entry_type`      | finance_entry_type |
| `id`              | string             |
| `note`            | string?            |
| `order_id`        | string?            |
| `return_id`       | string?            |
| `seller_group_id` | string?            |
| `seller_id`       | string?            |
| `variant_id`      | string?            |

### `flash_sales`

| Colonne        | Type    |
| -------------- | ------- |
| `created_at`   | string  |
| `discount_pct` | number  |
| `ends_at`      | string  |
| `id`           | string  |
| `is_active`    | boolean |
| `promo_code`   | string? |
| `starts_at`    | string  |
| `subtitle_ar`  | string? |
| `subtitle_fr`  | string? |
| `title_ar`     | string  |
| `title_fr`     | string  |

### `follow_up_tasks`

| Colonne       | Type    |
| ------------- | ------- |
| `assigned_to` | string? |
| `created_at`  | string  |
| `created_by`  | string? |
| `done_at`     | string? |
| `due_at`      | string  |
| `id`          | string  |
| `order_id`    | string? |
| `title`       | string  |

### `gift_cards`

| Colonne                 | Type    |
| ----------------------- | ------- |
| `code`                  | string  |
| `created_at`            | string  |
| `created_by`            | string? |
| `expires_at`            | string? |
| `id`                    | string  |
| `initial_balance_tnd`   | number  |
| `is_active`             | boolean |
| `recipient_email`       | string? |
| `recipient_name`        | string? |
| `remaining_balance_tnd` | number  |

### `google_integration_settings`

| Colonne                    | Type    |
| -------------------------- | ------- |
| `ga4_measurement_id`       | string? |
| `google_enabled`           | boolean |
| `google_site_verification` | string? |
| `gtm_container_id`         | string? |
| `id`                       | boolean |
| `updated_at`               | string  |
| `updated_by`               | string? |

### `homepage_sections`

| Colonne         | Type              |
| --------------- | ----------------- |
| `config`        | NonNullable<Json> |
| `display_order` | number            |
| `id`            | string            |
| `is_enabled`    | boolean           |
| `section_key`   | string            |
| `subtitle_ar`   | string?           |
| `subtitle_fr`   | string?           |
| `title_ar`      | string            |
| `title_fr`      | string            |
| `updated_at`    | string            |

### `import_expenses`

| Colonne          | Type    |
| ---------------- | ------- |
| `amount_foreign` | number  |
| `amount_tnd`     | number  |
| `created_at`     | string  |
| `currency`       | string  |
| `estimated_tnd`  | number? |
| `exchange_rate`  | number  |
| `expense_type`   | string  |
| `id`             | string  |
| `label`          | string  |
| `shipment_id`    | string  |
| `variance_note`  | string? |

### `import_shipments`

| Colonne                  | Type    |
| ------------------------ | ------- |
| `actual_arrival`         | string? |
| `allocation_method`      | string  |
| `created_at`             | string  |
| `created_by`             | string? |
| `destination_city`       | string  |
| `estimated_arrival`      | string? |
| `estimated_expenses_tnd` | number  |
| `id`                     | string  |
| `notes`                  | string? |
| `origin_country`         | string  |
| `purchase_order_id`      | string? |
| `reference`              | string  |
| `shipped_at`             | string? |
| `shipping_company`       | string? |
| `status`                 | string  |
| `supplier_id`            | string? |
| `total_expenses_tnd`     | number  |
| `tracking_number`        | string? |
| `transport_method`       | string  |
| `updated_at`             | string  |

### `influencer_partners`

| Colonne               | Type    |
| --------------------- | ------- |
| `commission_pct`      | number  |
| `created_at`          | string  |
| `created_by`          | string? |
| `fixed_fee_tnd`       | number  |
| `handle`              | string  |
| `id`                  | string  |
| `is_active`           | boolean |
| `name`                | string  |
| `notes`               | string? |
| `paid_commission_tnd` | number  |
| `phone`               | string? |
| `platform`            | string  |
| `promo_code`          | string  |
| `updated_at`          | string  |

### `inventory`

| Colonne               | Type   |
| --------------------- | ------ |
| `available`           | number |
| `damaged`             | number |
| `incoming`            | number |
| `low_stock_threshold` | number |
| `reserved`            | number |
| `updated_at`          | string |
| `variant_id`          | string |

### `inventory_count_lines`

| Colonne        | Type    |
| -------------- | ------- |
| `applied`      | boolean |
| `count_id`     | string  |
| `counted_qty`  | number  |
| `expected_qty` | number  |
| `id`           | string  |
| `reason`       | string? |
| `variance_qty` | number? |
| `variant_id`   | string  |

### `inventory_counts`

| Colonne        | Type    |
| -------------- | ------- |
| `count_type`   | string  |
| `created_at`   | string  |
| `created_by`   | string? |
| `id`           | string  |
| `notes`        | string? |
| `reference`    | string  |
| `status`       | string  |
| `validated_at` | string? |
| `validated_by` | string? |

### `inventory_movements`

| Colonne         | Type          |
| --------------- | ------------- |
| `created_at`    | string        |
| `created_by`    | string?       |
| `from_bucket`   | string?       |
| `id`            | string        |
| `movement_type` | movement_type |
| `order_id`      | string?       |
| `quantity`      | number        |
| `reason`        | string?       |
| `return_id`     | string?       |
| `sku`           | string?       |
| `to_bucket`     | string?       |
| `variant_id`    | string?       |

### `landed_cost_allocations`

| Colonne                  | Type   |
| ------------------------ | ------ |
| `allocated_expenses_tnd` | number |
| `allocation_method`      | string |
| `base_purchase_tnd`      | number |
| `calculated_at`          | string |
| `id`                     | string |
| `product_id`             | string |
| `purchase_order_item_id` | string |
| `quantity`               | number |
| `shipment_id`            | string |
| `total_landed_tnd`       | number |
| `unit_landed_cost_tnd`   | number |
| `variant_id`             | string |

### `listing_moderation_history`

| Colonne      | Type              |
| ------------ | ----------------- |
| `action`     | moderation_action |
| `actor_id`   | string?           |
| `created_at` | string            |
| `id`         | string            |
| `note`       | string?           |
| `product_id` | string            |

### `loyalty_accounts`

| Colonne               | Type    |
| --------------------- | ------- |
| `lifetime_points`     | number  |
| `points_balance`      | number  |
| `referral_code`       | string  |
| `referred_by_user_id` | string? |
| `updated_at`          | string  |
| `user_id`             | string  |

### `loyalty_transactions`

| Colonne        | Type    |
| -------------- | ------- |
| `created_at`   | string  |
| `id`           | string  |
| `order_id`     | string? |
| `points_delta` | number  |
| `reason`       | string  |
| `user_id`      | string  |

### `marketing_campaigns`

| Colonne          | Type    |
| ---------------- | ------- |
| `budget_tnd`     | number  |
| `campaign_type`  | string  |
| `channel`        | string  |
| `clicks`         | number  |
| `conversions`    | number  |
| `created_at`     | string  |
| `created_by`     | string? |
| `ends_at`        | string? |
| `id`             | string  |
| `impressions`    | number  |
| `name`           | string  |
| `notes`          | string? |
| `revenue_tnd`    | number  |
| `spend_tnd`      | number  |
| `starts_at`      | string? |
| `status`         | string  |
| `target_segment` | string? |
| `updated_at`     | string  |
| `utm_campaign`   | string? |

### `messaging_provider_settings`

| Colonne                        | Type    |
| ------------------------------ | ------- |
| `id`                           | number  |
| `sms_api_key`                  | string? |
| `sms_enabled`                  | boolean |
| `sms_provider`                 | string  |
| `sms_sender_id`                | string? |
| `updated_at`                   | string  |
| `updated_by`                   | string? |
| `whatsapp_access_token`        | string? |
| `whatsapp_business_account_id` | string? |
| `whatsapp_enabled`             | boolean |
| `whatsapp_phone_number_id`     | string? |

### `meta_events_log`

| Colonne         | Type    |
| --------------- | ------- |
| `created_at`    | string  |
| `currency`      | string  |
| `error_message` | string? |
| `event_id`      | string  |
| `event_name`    | string  |
| `id`            | string  |
| `source`        | string  |
| `status`        | string  |
| `value_tnd`     | number? |

### `meta_integration_settings`

| Colonne             | Type    |
| ------------------- | ------- |
| `ad_account_id`     | string? |
| `capi_access_token` | string? |
| `capi_enabled`      | boolean |
| `catalog_id`        | string? |
| `connection_status` | string  |
| `id`                | boolean |
| `last_error`        | string? |
| `last_sync_at`      | string? |
| `pixel_enabled`     | boolean |
| `pixel_id`          | string? |
| `test_event_code`   | string? |
| `updated_at`        | string  |
| `updated_by`        | string? |

### `newsletter_subscribers`

| Colonne           | Type    |
| ----------------- | ------- |
| `email`           | string  |
| `id`              | string  |
| `is_subscribed`   | boolean |
| `locale`          | string  |
| `subscribed_at`   | string  |
| `unsubscribed_at` | string? |

### `notification_outbox`

| Colonne           | Type              |
| ----------------- | ----------------- |
| `attempts`        | number            |
| `channel`         | string            |
| `created_at`      | string            |
| `dedupe_key`      | string            |
| `event`           | string            |
| `id`              | string            |
| `last_error`      | string?           |
| `locked_at`       | string?           |
| `next_attempt_at` | string            |
| `order_id`        | string?           |
| `payload`         | NonNullable<Json> |
| `recipient`       | string            |
| `sent_at`         | string?           |
| `status`          | string            |

### `notification_templates`

| Colonne      | Type    |
| ------------ | ------- |
| `body_ar`    | string  |
| `body_fr`    | string  |
| `channel`    | string  |
| `event_key`  | string  |
| `is_active`  | boolean |
| `name_ar`    | string  |
| `name_fr`    | string  |
| `subject_ar` | string  |
| `subject_fr` | string  |
| `updated_at` | string  |

### `notifications`

| Colonne      | Type    |
| ------------ | ------- |
| `body`       | string? |
| `body_ar`    | string? |
| `channel`    | string  |
| `created_at` | string  |
| `event_key`  | string? |
| `id`         | string  |
| `link`       | string? |
| `read_at`    | string? |
| `status`     | string  |
| `title`      | string  |
| `title_ar`   | string? |
| `user_id`    | string  |

### `operating_expenses`

| Colonne        | Type    |
| -------------- | ------- |
| `amount_tnd`   | number  |
| `category`     | string  |
| `created_at`   | string  |
| `created_by`   | string? |
| `expense_date` | string  |
| `id`           | string  |
| `label`        | string  |
| `notes`        | string? |

### `order_attribution`

| Colonne      | Type    |
| ------------ | ------- |
| `campaign`   | string? |
| `created_at` | string  |
| `medium`     | string? |
| `order_id`   | string  |
| `source`     | string  |

### `order_batch_allocations`

| Colonne            | Type    |
| ------------------ | ------- |
| `batch_id`         | string? |
| `created_at`       | string  |
| `id`               | string  |
| `order_id`         | string  |
| `order_item_id`    | string  |
| `origin_type`      | string  |
| `quantity`         | number  |
| `released_at`      | string? |
| `unit_cost_tnd`    | number  |
| `valuation_method` | string  |

### `order_contact_attempts`

| Colonne       | Type    |
| ------------- | ------- |
| `channel`     | string  |
| `created_at`  | string  |
| `created_by`  | string? |
| `id`          | string  |
| `note`        | string? |
| `order_id`    | string  |
| `outcome`     | string  |
| `reason_code` | string? |

### `order_items`

| Colonne             | Type    |
| ------------------- | ------- |
| `commission_amount` | number  |
| `commission_rate`   | number  |
| `discount_amount`   | number  |
| `id`                | string  |
| `image_url`         | string? |
| `line_total`        | number  |
| `order_id`          | string  |
| `product_id`        | string? |
| `product_name`      | string  |
| `quantity`          | number  |
| `seller_group_id`   | string? |
| `seller_id`         | string? |
| `sku`               | string  |
| `unit_cost`         | number  |
| `unit_price`        | number  |
| `variant_id`        | string  |
| `variant_label`     | string? |

### `order_notes`

| Colonne      | Type   |
| ------------ | ------ |
| `author_id`  | string |
| `created_at` | string |
| `id`         | string |
| `note`       | string |
| `order_id`   | string |

### `order_status_history`

| Colonne       | Type          |
| ------------- | ------------- |
| `changed_by`  | string?       |
| `created_at`  | string        |
| `from_status` | order_status? |
| `id`          | string        |
| `note`        | string?       |
| `order_id`    | string        |
| `to_status`   | order_status  |

### `orders`

| Colonne               | Type           |
| --------------------- | -------------- |
| `address`             | string         |
| `archived_at`         | string?        |
| `cancelled_at`        | string?        |
| `channel`             | string         |
| `city`                | string         |
| `confirmed_at`        | string?        |
| `created_at`          | string         |
| `customer_name`       | string         |
| `delivered_at`        | string?        |
| `delivery_fee`        | number         |
| `delivery_zone_id`    | string?        |
| `discount_total`      | number         |
| `email`               | string?        |
| `gift_card_amount`    | number         |
| `gift_card_id`        | string?        |
| `has_seller_items`    | boolean        |
| `id`                  | string         |
| `idempotency_key`     | string?        |
| `instructions`        | string?        |
| `items_signature`     | string?        |
| `loyalty_discount`    | number         |
| `loyalty_points_used` | number         |
| `payment_method`      | string         |
| `payment_status`      | payment_status |
| `phone`               | string         |
| `pickup_warehouse_id` | string?        |
| `promo_code`          | string?        |
| `promotion_id`        | string?        |
| `reference`           | string         |
| `shipped_at`          | string?        |
| `split_from_order_id` | string?        |
| `status`              | order_status   |
| `stock_state`         | stock_state    |
| `subtotal`            | number         |
| `total`               | number         |
| `updated_at`          | string         |
| `user_id`             | string?        |

### `payment_gateway_settings`

| Colonne                 | Type    |
| ----------------------- | ------- |
| `api_key`               | string? |
| `display_name`          | string  |
| `is_enabled`            | boolean |
| `merchant_or_wallet_id` | string? |
| `mode`                  | string  |
| `provider_code`         | string  |
| `updated_at`            | string  |
| `updated_by`            | string? |
| `webhook_secret`        | string? |

### `phone_otps`

| Colonne       | Type    |
| ------------- | ------- |
| `attempts`    | number  |
| `code_hash`   | string  |
| `consumed_at` | string? |
| `created_at`  | string  |
| `expires_at`  | string  |
| `id`          | string  |
| `phone`       | string  |
| `proof_token` | string? |
| `salt`        | string  |
| `verified_at` | string? |

### `preorders`

| Colonne         | Type    |
| --------------- | ------- |
| `address`       | string  |
| `city`          | string  |
| `created_at`    | string  |
| `customer_name` | string  |
| `email`         | string? |
| `id`            | string  |
| `order_id`      | string? |
| `phone`         | string  |
| `quantity`      | number  |
| `status`        | string  |
| `user_id`       | string? |
| `variant_id`    | string  |

### `product_attribute_values`

| Colonne         | Type     |
| --------------- | -------- |
| `attribute_id`  | string   |
| `id`            | string   |
| `option_id`     | string?  |
| `product_id`    | string   |
| `value_boolean` | boolean? |
| `value_date`    | string?  |
| `value_number`  | number?  |
| `value_text`    | string?  |

### `product_bundles`

| Colonne             | Type     |
| ------------------- | -------- |
| `bundle_price_tnd`  | number   |
| `compare_price_tnd` | number   |
| `created_at`        | string   |
| `description_fr`    | string?  |
| `id`                | string   |
| `is_active`         | boolean  |
| `name_ar`           | string   |
| `name_fr`           | string   |
| `product_ids`       | string[] |

### `product_images`

| Colonne        | Type    |
| -------------- | ------- |
| `alt`          | string? |
| `created_at`   | string  |
| `id`           | string  |
| `position`     | number  |
| `product_id`   | string  |
| `storage_path` | string? |
| `url`          | string  |

### `product_private`

| Colonne          | Type    |
| ---------------- | ------- |
| `internal_notes` | string? |
| `product_id`     | string  |
| `purchase_price` | number  |
| `updated_at`     | string  |

### `product_search_index`

| Colonne       | Type      |
| ------------- | --------- |
| `embedding`   | number[]? |
| `model`       | string?   |
| `product_id`  | string    |
| `search_text` | string    |
| `synonyms`    | string[]  |
| `updated_at`  | string    |

### `product_variants`

| Colonne             | Type    |
| ------------------- | ------- |
| `barcode`           | string? |
| `combination_key`   | string  |
| `created_at`        | string  |
| `id`                | string  |
| `is_active`         | boolean |
| `is_default`        | boolean |
| `position`          | number  |
| `preorder_delay_ar` | string? |
| `preorder_delay_fr` | string? |
| `preorder_enabled`  | boolean |
| `price`             | number  |
| `product_id`        | string  |
| `promo_price`       | number? |
| `sku`               | string  |
| `updated_at`        | string  |

### `products`

| Colonne               | Type               |
| --------------------- | ------------------ |
| `approved_at`         | string?            |
| `approved_by`         | string?            |
| `barcode`             | string?            |
| `boost_score`         | number             |
| `boost_tier`          | string?            |
| `boosted_at`          | string?            |
| `boosted_until`       | string?            |
| `brand`               | string?            |
| `brand_id`            | string?            |
| `category_id`         | string             |
| `condition`           | listing_condition? |
| `created_at`          | string             |
| `description_ar`      | string?            |
| `description_fr`      | string?            |
| `dimensions_cm`       | string?            |
| `has_variants`        | boolean            |
| `id`                  | string             |
| `is_boosted`          | boolean            |
| `is_featured`         | boolean            |
| `landed_cost`         | number?            |
| `model`               | string?            |
| `moderation_feedback` | string?            |
| `name_ar`             | string?            |
| `name_fr`             | string             |
| `price`               | number             |
| `promo_price`         | number?            |
| `published_at`        | string?            |
| `rating_avg`          | number             |
| `rating_count`        | number             |
| `seller_id`           | string?            |
| `seo_description_ar`  | string?            |
| `seo_description_fr`  | string?            |
| `seo_title_ar`        | string?            |
| `seo_title_fr`        | string?            |
| `sku`                 | string             |
| `slug`                | string             |
| `status`              | product_status     |
| `submitted_at`        | string?            |
| `updated_at`          | string             |
| `video_url`           | string?            |
| `warranty`            | string?            |
| `weight_grams`        | number?            |

### `profiles`

| Colonne            | Type    |
| ------------------ | ------- |
| `created_at`       | string  |
| `email`            | string? |
| `full_name`        | string? |
| `id`               | string  |
| `phone`            | string? |
| `preferred_locale` | string  |
| `updated_at`       | string  |

### `promotions`

| Colonne                 | Type           |
| ----------------------- | -------------- |
| `category_id`           | string?        |
| `code`                  | string         |
| `created_at`            | string         |
| `description`           | string?        |
| `ends_at`               | string?        |
| `id`                    | string         |
| `is_active`             | boolean        |
| `max_uses`              | number?        |
| `max_uses_per_customer` | number?        |
| `min_order_amount`      | number         |
| `product_ids`           | string[]?      |
| `starts_at`             | string?        |
| `type`                  | promotion_type |
| `used_count`            | number         |
| `value`                 | number         |

### `purchase_order_items`

| Colonne                | Type    |
| ---------------------- | ------- |
| `created_at`           | string  |
| `id`                   | string  |
| `landed_unit_cost_tnd` | number? |
| `product_id`           | string  |
| `product_name`         | string  |
| `purchase_order_id`    | string  |
| `quantity_ordered`     | number  |
| `quantity_received`    | number  |
| `sku`                  | string  |
| `unit_cost_foreign`    | number  |
| `unit_volume_cm3`      | number  |
| `unit_weight_grams`    | number  |
| `variant_id`           | string  |

### `purchase_orders`

| Colonne            | Type    |
| ------------------ | ------- |
| `approval_note`    | string? |
| `approved_at`      | string? |
| `approved_by`      | string? |
| `created_at`       | string  |
| `created_by`       | string? |
| `currency`         | string  |
| `discount_foreign` | number  |
| `due_date`         | string? |
| `exchange_rate`    | number  |
| `expected_at`      | string? |
| `id`               | string  |
| `notes`            | string? |
| `origin_type`      | string  |
| `payment_status`   | string  |
| `po_number`        | string  |
| `status`           | string  |
| `subtotal_foreign` | number  |
| `supplier_id`      | string  |
| `total_foreign`    | number  |
| `total_tnd`        | number  |
| `updated_at`       | string  |
| `warehouse_id`     | string? |

### `rate_limits`

| Colonne        | Type   |
| -------------- | ------ |
| `hits`         | number |
| `key`          | string |
| `window_start` | string |

### `rbac_permissions`

| Colonne         | Type   |
| --------------- | ------ |
| `code`          | string |
| `display_order` | number |
| `label_ar`      | string |
| `label_fr`      | string |
| `module`        | string |

### `rbac_role_permissions`

| Colonne           | Type   |
| ----------------- | ------ |
| `permission_code` | string |
| `role_code`       | string |

### `rbac_roles`

| Colonne          | Type    |
| ---------------- | ------- |
| `code`           | string  |
| `created_at`     | string  |
| `description_ar` | string  |
| `description_fr` | string  |
| `display_order`  | number  |
| `is_system`      | boolean |
| `name_ar`        | string  |
| `name_fr`        | string  |

### `return_items`

| Colonne         | Type              |
| --------------- | ----------------- |
| `condition`     | return_condition? |
| `id`            | string            |
| `loss_amount`   | number            |
| `order_item_id` | string            |
| `processed_at`  | string?           |
| `quantity`      | number            |
| `return_id`     | string            |
| `variant_id`    | string            |

### `return_status_history`

| Colonne       | Type           |
| ------------- | -------------- |
| `changed_by`  | string?        |
| `created_at`  | string         |
| `from_status` | return_status? |
| `id`          | string         |
| `note`        | string?        |
| `return_id`   | string         |
| `to_status`   | return_status  |

### `returns`

| Colonne             | Type          |
| ------------------- | ------------- |
| `admin_note`        | string?       |
| `created_at`        | string        |
| `description`       | string?       |
| `exchange_note`     | string?       |
| `exchange_order_id` | string?       |
| `id`                | string        |
| `order_id`          | string        |
| `photos`            | string[]      |
| `processed_at`      | string?       |
| `processed_by`      | string?       |
| `reason`            | string        |
| `reference`         | string        |
| `refund_amount`     | number        |
| `resolution_type`   | string        |
| `status`            | return_status |
| `updated_at`        | string        |
| `user_id`           | string?       |

### `reviews`

| Colonne       | Type          |
| ------------- | ------------- |
| `author_name` | string?       |
| `comment`     | string?       |
| `created_at`  | string        |
| `fit`         | number?       |
| `id`          | string        |
| `is_verified` | boolean       |
| `photo_urls`  | string[]      |
| `product_id`  | string        |
| `rating`      | number        |
| `seller_id`   | string?       |
| `size_label`  | string?       |
| `status`      | review_status |
| `title`       | string?       |
| `updated_at`  | string        |
| `user_id`     | string        |

### `scheduled_prices`

| Colonne       | Type    |
| ------------- | ------- |
| `applied_at`  | string? |
| `cancelled`   | boolean |
| `closed_at`   | string? |
| `created_at`  | string  |
| `created_by`  | string? |
| `ends_at`     | string  |
| `id`          | string  |
| `previous`    | Json?   |
| `product_id`  | string  |
| `promo_price` | number  |
| `starts_at`   | string  |

### `seller_application_fields`

| Colonne         | Type     |
| --------------- | -------- |
| `created_at`    | string   |
| `display_order` | number   |
| `field_key`     | string   |
| `field_type`    | string   |
| `id`            | string   |
| `is_active`     | boolean  |
| `is_required`   | boolean  |
| `label_ar`      | string?  |
| `label_fr`      | string   |
| `options`       | string[] |
| `updated_at`    | string   |

### `seller_applications`

| Colonne          | Type              |
| ---------------- | ----------------- |
| `address`        | string?           |
| `admin_note`     | string?           |
| `city`           | string            |
| `created_at`     | string            |
| `description_ar` | string?           |
| `description_fr` | string?           |
| `email`          | string?           |
| `extra`          | NonNullable<Json> |
| `id`             | string            |
| `logo_url`       | string?           |
| `phone`          | string            |
| `reviewed_at`    | string?           |
| `reviewed_by`    | string?           |
| `seller_id`      | string            |
| `shop_name`      | string            |
| `shop_slug`      | string            |
| `status`         | seller_status     |
| `user_id`        | string            |

### `seller_commission_settings`

| Colonne          | Type    |
| ---------------- | ------- |
| `commission_pct` | number  |
| `created_at`     | string  |
| `created_by`     | string? |
| `fixed_fee`      | number  |
| `id`             | string  |
| `note`           | string? |
| `seller_id`      | string? |
| `updated_at`     | string  |

### `seller_order_groups`

| Colonne               | Type         |
| --------------------- | ------------ |
| `commission_fixed`    | number       |
| `commission_rate`     | number       |
| `commission_reversed` | number       |
| `commission_total`    | number       |
| `created_at`          | string       |
| `delivered_at`        | string?      |
| `discount_total`      | number       |
| `id`                  | string       |
| `net_amount`          | number       |
| `order_id`            | string       |
| `refund_total`        | number       |
| `seller_id`           | string?      |
| `status`              | order_status |
| `stock_state`         | stock_state  |
| `subtotal`            | number       |
| `updated_at`          | string       |

### `seller_order_status_history`

| Colonne           | Type          |
| ----------------- | ------------- |
| `changed_by`      | string?       |
| `created_at`      | string        |
| `from_status`     | order_status? |
| `id`              | string        |
| `note`            | string?       |
| `seller_group_id` | string        |
| `to_status`       | order_status  |

### `seller_profiles`

| Colonne          | Type              |
| ---------------- | ----------------- |
| `address`        | string?           |
| `admin_note`     | string?           |
| `approved_at`    | string?           |
| `approved_by`    | string?           |
| `city`           | string            |
| `created_at`     | string            |
| `description_ar` | string?           |
| `description_fr` | string?           |
| `email`          | string?           |
| `extra`          | NonNullable<Json> |
| `id`             | string            |
| `logo_url`       | string?           |
| `phone`          | string            |
| `rating_avg`     | number            |
| `rating_count`   | number            |
| `shop_name`      | string            |
| `shop_slug`      | string            |
| `status`         | seller_status     |
| `suspended_at`   | string?           |
| `updated_at`     | string            |
| `user_id`        | string            |

### `seller_return_notes`

| Colonne      | Type    |
| ------------ | ------- |
| `author_id`  | string? |
| `created_at` | string  |
| `id`         | string  |
| `note`       | string  |
| `return_id`  | string  |
| `seller_id`  | string  |

### `seller_settlement_items`

| Colonne             | Type   |
| ------------------- | ------ |
| `commission_amount` | number |
| `created_at`        | string |
| `gross_amount`      | number |
| `id`                | string |
| `net_amount`        | number |
| `seller_group_id`   | string |
| `settlement_id`     | string |

### `seller_settlement_payments`

| Colonne         | Type    |
| --------------- | ------- |
| `amount`        | number  |
| `created_at`    | string  |
| `id`            | string  |
| `note`          | string? |
| `paid_at`       | string  |
| `recorded_by`   | string? |
| `settlement_id` | string  |

### `seller_settlements`

| Colonne        | Type              |
| -------------- | ----------------- |
| `commission`   | number            |
| `created_at`   | string            |
| `discounts`    | number            |
| `fees`         | number            |
| `gross_sales`  | number            |
| `id`           | string            |
| `net_amount`   | number            |
| `note`         | string?           |
| `paid_amount`  | number            |
| `period_end`   | string?           |
| `period_start` | string?           |
| `reference`    | string            |
| `refunds`      | number            |
| `seller_id`    | string            |
| `settled_at`   | string?           |
| `settled_by`   | string?           |
| `status`       | settlement_status |
| `updated_at`   | string            |

### `seller_status_history`

| Colonne       | Type           |
| ------------- | -------------- |
| `changed_by`  | string?        |
| `created_at`  | string         |
| `from_status` | seller_status? |
| `id`          | string         |
| `note`        | string?        |
| `seller_id`   | string         |
| `to_status`   | seller_status  |

### `site_visits`

| Colonne    | Type    |
| ---------- | ------- |
| `day`      | string  |
| `order_id` | string? |
| `visitor`  | string  |

### `stock_adjustment_requests`

| Colonne           | Type    |
| ----------------- | ------- |
| `action`          | string  |
| `available_then`  | number? |
| `damaged_then`    | number? |
| `decided_at`      | string? |
| `decided_by`      | string? |
| `id`              | string  |
| `origin_type`     | string? |
| `quantity`        | number  |
| `reason`          | string  |
| `requested_at`    | string  |
| `requested_by`    | string  |
| `requested_email` | string? |
| `status`          | string  |
| `unit_cost`       | number? |
| `variant_id`      | string  |

### `stock_batches`

| Colonne                | Type    |
| ---------------------- | ------- |
| `batch_code`           | string  |
| `id`                   | string  |
| `origin_type`          | string  |
| `product_id`           | string  |
| `purchase_order_id`    | string? |
| `quantity_initial`     | number  |
| `quantity_remaining`   | number  |
| `received_at`          | string  |
| `shipment_id`          | string? |
| `supplier_id`          | string? |
| `unit_landed_cost_tnd` | number  |
| `variant_id`           | string  |
| `warehouse_id`         | string? |

### `store_settings`

| Colonne                           | Type     |
| --------------------------------- | -------- |
| `announcement_ar`                 | string?  |
| `announcement_fr`                 | string?  |
| `cod_reconcile_alert_days`        | number   |
| `commission_fixed_fee`            | number   |
| `condition_options`               | string[] |
| `currency`                        | string   |
| `default_commission_pct`          | number   |
| `default_low_stock_threshold`     | number   |
| `delivery_cities`                 | string[] |
| `delivery_fee`                    | number   |
| `enforce_segregation_of_duties`   | boolean  |
| `enforce_staff_mfa`               | boolean  |
| `free_delivery_threshold`         | number?  |
| `id`                              | boolean  |
| `measure_visits`                  | boolean  |
| `notify_channels`                 | string[] |
| `out_of_stock_mode`               | string   |
| `purchase_approval_threshold_tnd` | number?  |
| `reapprove_seller_edits`          | boolean  |
| `require_phone_otp`               | boolean  |
| `return_window_days`              | number   |
| `seller_terms_ar`                 | string?  |
| `seller_terms_fr`                 | string?  |
| `sms_provider`                    | string   |
| `stock_valuation_method`          | string   |
| `store_name`                      | string   |
| `support_email`                   | string?  |
| `support_phone`                   | string?  |
| `unconfirmed_alert_hours`         | number   |
| `updated_at`                      | string   |
| `weight_fee_per_kg`               | number   |
| `weight_included_grams`           | number   |

### `supplier_credit_notes`

| Colonne       | Type    |
| ------------- | ------- |
| `amount_tnd`  | number  |
| `created_at`  | string  |
| `created_by`  | string? |
| `id`          | string  |
| `quantity`    | number  |
| `reason`      | string  |
| `reference`   | string  |
| `status`      | string  |
| `supplier_id` | string  |
| `updated_at`  | string  |
| `variant_id`  | string? |

### `supplier_invoices`

| Colonne             | Type    |
| ------------------- | ------- |
| `amount_foreign`    | number  |
| `amount_tnd`        | number  |
| `created_at`        | string  |
| `created_by`        | string? |
| `currency`          | string  |
| `due_date`          | string? |
| `exchange_rate`     | number  |
| `id`                | string  |
| `invoice_date`      | string  |
| `invoice_number`    | string  |
| `notes`             | string? |
| `origin_type`       | string  |
| `paid_tnd`          | number  |
| `purchase_order_id` | string? |
| `shipment_id`       | string? |
| `status`            | string  |
| `supplier_id`       | string  |
| `updated_at`        | string  |
| `vat_amount_tnd`    | number  |

### `supplier_payments`

| Colonne             | Type    |
| ------------------- | ------- |
| `amount_foreign`    | number  |
| `amount_tnd`        | number  |
| `created_by`        | string? |
| `currency`          | string  |
| `exchange_rate`     | number  |
| `id`                | string  |
| `notes`             | string? |
| `paid_at`           | string  |
| `payment_method`    | string  |
| `purchase_order_id` | string? |
| `reference`         | string? |
| `supplier_id`       | string  |

### `supplier_quotes`

| Colonne          | Type    |
| ---------------- | ------- |
| `amount`         | number? |
| `created_at`     | string  |
| `created_by`     | string? |
| `currency`       | string  |
| `details`        | string? |
| `id`             | string  |
| `lead_time_days` | number? |
| `status`         | string  |
| `supplier_id`    | string  |
| `title`          | string  |
| `updated_at`     | string  |
| `valid_until`    | string? |

### `suppliers`

| Colonne          | Type    |
| ---------------- | ------- |
| `address`        | string? |
| `bank_rib`       | string? |
| `company_name`   | string? |
| `contact_person` | string? |
| `country`        | string  |
| `created_at`     | string  |
| `currency`       | string  |
| `email`          | string? |
| `id`             | string  |
| `is_active`      | boolean |
| `lead_time_days` | number  |
| `name`           | string  |
| `notes`          | string? |
| `origin_type`    | string  |
| `payment_terms`  | string? |
| `phone`          | string? |
| `rating`         | number  |
| `swift_code`     | string? |
| `tax_id`         | string? |
| `trade_register` | string? |
| `updated_at`     | string  |
| `website`        | string? |

### `support_reply_templates`

| Colonne         | Type    |
| --------------- | ------- |
| `body_ar`       | string  |
| `body_fr`       | string  |
| `code`          | string  |
| `display_order` | number  |
| `is_active`     | boolean |
| `title_ar`      | string  |
| `title_fr`      | string  |
| `updated_at`    | string  |

### `support_ticket_messages`

| Colonne        | Type    |
| -------------- | ------- |
| `author_email` | string? |
| `author_id`    | string? |
| `author_type`  | string  |
| `body`         | string  |
| `channel`      | string  |
| `created_at`   | string  |
| `id`           | string  |
| `ticket_id`    | string  |

### `support_tickets`

| Colonne                    | Type    |
| -------------------------- | ------- |
| `assigned_to`              | string? |
| `channel`                  | string  |
| `created_at`               | string  |
| `created_by`               | string? |
| `customer_key`             | string? |
| `due_at`                   | string  |
| `email`                    | string? |
| `first_response_at`        | string? |
| `full_name`                | string  |
| `id`                       | string  |
| `last_customer_message_at` | string  |
| `last_staff_reply_at`      | string? |
| `order_id`                 | string? |
| `order_ref`                | string? |
| `phone`                    | string? |
| `priority`                 | string  |
| `reference`                | string  |
| `resolved_at`              | string? |
| `status`                   | string  |
| `subject`                  | string  |
| `updated_at`               | string  |

### `tax_settings`

| Colonne                  | Type    |
| ------------------------ | ------- |
| `fiscal_id`              | string  |
| `id`                     | number  |
| `stamp_duty_tnd`         | number  |
| `updated_at`             | string  |
| `updated_by`             | string? |
| `vat_included_in_prices` | boolean |
| `vat_rate_pct`           | number  |

### `token_balances`

| Colonne        | Type   |
| -------------- | ------ |
| `balance`      | number |
| `created_at`   | string |
| `id`           | string |
| `total_earned` | number |
| `total_spent`  | number |
| `updated_at`   | string |
| `user_id`      | string |

### `token_transactions`

| Colonne         | Type    |
| --------------- | ------- |
| `amount`        | number  |
| `balance_after` | number  |
| `created_at`    | string  |
| `id`            | string  |
| `note`          | string? |
| `product_id`    | string? |
| `reason`        | string  |
| `user_id`       | string  |

### `url_redirects`

| Colonne       | Type    |
| ------------- | ------- |
| `created_at`  | string  |
| `created_by`  | string? |
| `hits`        | number  |
| `id`          | string  |
| `is_active`   | boolean |
| `notes`       | string? |
| `source_path` | string  |
| `status_code` | number  |
| `target_path` | string  |
| `updated_at`  | string  |

### `user_rbac_roles`

| Colonne       | Type    |
| ------------- | ------- |
| `assigned_by` | string? |
| `created_at`  | string  |
| `role_code`   | string  |
| `user_id`     | string  |

### `user_roles`

| Colonne      | Type     |
| ------------ | -------- |
| `created_at` | string   |
| `id`         | string   |
| `role`       | app_role |
| `user_id`    | string   |

### `variant_attribute_values`

| Colonne        | Type   |
| -------------- | ------ |
| `attribute_id` | string |
| `option_id`    | string |
| `variant_id`   | string |

### `variant_costs`

| Colonne      | Type   |
| ------------ | ------ |
| `cost`       | number |
| `updated_at` | string |
| `variant_id` | string |

### `warehouse_transfers`

| Colonne             | Type    |
| ------------------- | ------- |
| `created_at`        | string  |
| `created_by`        | string? |
| `from_warehouse_id` | string? |
| `id`                | string  |
| `note`              | string? |
| `product_name`      | string  |
| `quantity`          | number  |
| `sku`               | string  |
| `status`            | string  |
| `to_warehouse_id`   | string? |
| `variant_id`        | string? |

### `warehouses`

| Colonne               | Type    |
| --------------------- | ------- |
| `address`             | string? |
| `allow_click_collect` | boolean |
| `city`                | string  |
| `code`                | string  |
| `created_at`          | string  |
| `id`                  | string  |
| `is_active`           | boolean |
| `is_default`          | boolean |
| `name_ar`             | string  |
| `name_fr`             | string  |
| `phone`               | string? |

### `wishlists`

| Colonne      | Type   |
| ------------ | ------ |
| `created_at` | string |
| `product_id` | string |
| `user_id`    | string |

## Vues

### `public_seller_shops`

| Colonne          | Type    |
| ---------------- | ------- |
| `city`           | string? |
| `created_at`     | string? |
| `description_ar` | string? |
| `description_fr` | string? |
| `id`             | string? |
| `logo_url`       | string? |
| `rating_avg`     | number? |
| `rating_count`   | number? |
| `shop_name`      | string? |
| `shop_slug`      | string? |

### `seller_orders_view`

| Colonne               | Type            |
| --------------------- | --------------- |
| `address`             | string?         |
| `city`                | string?         |
| `commission_fixed`    | number?         |
| `commission_rate`     | number?         |
| `commission_reversed` | number?         |
| `commission_total`    | number?         |
| `created_at`          | string?         |
| `customer_name`       | string?         |
| `delivered_at`        | string?         |
| `discount_total`      | number?         |
| `email`               | string?         |
| `instructions`        | string?         |
| `item_count`          | number?         |
| `net_amount`          | number?         |
| `order_created_at`    | string?         |
| `order_id`            | string?         |
| `order_status`        | order_status?   |
| `payment_status`      | payment_status? |
| `phone`               | string?         |
| `reference`           | string?         |
| `refund_total`        | number?         |
| `seller_group_id`     | string?         |
| `status`              | order_status?   |
| `stock_state`         | stock_state?    |
| `subtotal`            | number?         |

### `seller_returns_view`

| Colonne              | Type           |
| -------------------- | -------------- |
| `address`            | string?        |
| `admin_note`         | string?        |
| `all_mine`           | boolean?       |
| `city`               | string?        |
| `created_at`         | string?        |
| `customer_name`      | string?        |
| `description`        | string?        |
| `id`                 | string?        |
| `my_item_count`      | number?        |
| `my_refund_estimate` | number?        |
| `order_id`           | string?        |
| `order_reference`    | string?        |
| `phone`              | string?        |
| `photos`             | string[]?      |
| `processed_at`       | string?        |
| `reason`             | string?        |
| `reference`          | string?        |
| `refund_amount`      | number?        |
| `status`             | return_status? |
| `total_item_count`   | number?        |
| `user_id`            | string?        |
