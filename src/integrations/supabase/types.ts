export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      abandoned_carts: {
        Row: {
          consent_at: string | null
          created_at: string
          customer_email: string | null
          customer_name: string | null
          customer_phone: string | null
          id: string
          items: NonNullable<Json>
          last_reminded_at: string | null
          marketing_consent: boolean
          reminder_count: number
          session_key: string
          status: string
          subtotal_tnd: number
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          consent_at?: string | null
          created_at?: string
          customer_email?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          id?: string
          items?: NonNullable<Json>
          last_reminded_at?: string | null
          marketing_consent?: boolean
          reminder_count?: number
          session_key: string
          status?: string
          subtotal_tnd?: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          consent_at?: string | null
          created_at?: string
          customer_email?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          id?: string
          items?: NonNullable<Json>
          last_reminded_at?: string | null
          marketing_consent?: boolean
          reminder_count?: number
          session_key?: string
          status?: string
          subtotal_tnd?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      addresses: {
        Row: {
          address_line: string
          city: string
          created_at: string
          full_name: string
          id: string
          instructions: string | null
          is_default: boolean
          label: string | null
          phone: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address_line: string
          city: string
          created_at?: string
          full_name: string
          id?: string
          instructions?: string | null
          is_default?: boolean
          label?: string | null
          phone: string
          user_id: string
        }
        Update: {
          address_line?: string
          city?: string
          created_at?: string
          full_name?: string
          id?: string
          instructions?: string | null
          is_default?: boolean
          label?: string | null
          phone?: string
          user_id?: string
        }
        Relationships: []
      }
      admin_saved_views: {
        Row: {
          created_at: string
          filters: NonNullable<Json>
          id: string
          is_default: boolean
          is_shared: boolean
          name: string
          screen_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          filters?: NonNullable<Json>
          id?: string
          is_default?: boolean
          is_shared?: boolean
          name: string
          screen_key: string
          user_id?: string
        }
        Update: {
          created_at?: string
          filters?: NonNullable<Json>
          id?: string
          is_default?: boolean
          is_shared?: boolean
          name?: string
          screen_key?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_approvals: {
        Row: {
          action_type: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          payload: NonNullable<Json>
          rationale: string
          requested_by: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          action_type: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          payload?: NonNullable<Json>
          rationale: string
          requested_by?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          title: string
        }
        Update: {
          action_type?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          payload?: NonNullable<Json>
          rationale?: string
          requested_by?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          title?: string
        }
        Relationships: []
      }
      ai_feedback: {
        Row: {
          created_at: string
          edited_before_apply: boolean
          feature: string
          id: string
          metadata: NonNullable<Json>
          rating: string
          reason: string | null
          reference_id: string | null
          surface: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          edited_before_apply?: boolean
          feature: string
          id?: string
          metadata?: NonNullable<Json>
          rating: string
          reason?: string | null
          reference_id?: string | null
          surface?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          edited_before_apply?: boolean
          feature?: string
          id?: string
          metadata?: NonNullable<Json>
          rating?: string
          reason?: string | null
          reference_id?: string | null
          surface?: string
          user_id?: string | null
        }
        Relationships: []
      }
      ai_insights: {
        Row: {
          created_at: string
          dedupe_key: string | null
          domain: string
          entity_id: string | null
          entity_type: string | null
          expires_at: string | null
          id: string
          impact_tnd: number | null
          severity: string
          snoozed_until: string | null
          status: string
          suggested_action: NonNullable<Json>
          summary_ar: string
          summary_fr: string
          target_permission: string
          title_ar: string
          title_fr: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dedupe_key?: string | null
          domain: string
          entity_id?: string | null
          entity_type?: string | null
          expires_at?: string | null
          id?: string
          impact_tnd?: number | null
          severity?: string
          snoozed_until?: string | null
          status?: string
          suggested_action?: NonNullable<Json>
          summary_ar: string
          summary_fr: string
          target_permission?: string
          title_ar: string
          title_fr: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          dedupe_key?: string | null
          domain?: string
          entity_id?: string | null
          entity_type?: string | null
          expires_at?: string | null
          id?: string
          impact_tnd?: number | null
          severity?: string
          snoozed_until?: string | null
          status?: string
          suggested_action?: NonNullable<Json>
          summary_ar?: string
          summary_fr?: string
          target_permission?: string
          title_ar?: string
          title_fr?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_provider_settings: {
        Row: {
          ai_enabled: boolean
          ai_model: string
          anthropic_api_key: string | null
          anthropic_model: string
          assistant_enabled: boolean
          budget_alert_month: string | null
          derja_tone: string
          fal_api_key: string | null
          feature_flags: NonNullable<Json>
          id: boolean
          image_model: string
          monthly_budget_usd: number | null
          openai_api_key: string | null
          replicate_api_token: string | null
          text_provider: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          ai_enabled?: boolean
          ai_model?: string
          anthropic_api_key?: string | null
          anthropic_model?: string
          assistant_enabled?: boolean
          budget_alert_month?: string | null
          derja_tone?: string
          fal_api_key?: string | null
          feature_flags?: NonNullable<Json>
          id?: boolean
          image_model?: string
          monthly_budget_usd?: number | null
          openai_api_key?: string | null
          replicate_api_token?: string | null
          text_provider?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          ai_enabled?: boolean
          ai_model?: string
          anthropic_api_key?: string | null
          anthropic_model?: string
          assistant_enabled?: boolean
          budget_alert_month?: string | null
          derja_tone?: string
          fal_api_key?: string | null
          feature_flags?: NonNullable<Json>
          id?: boolean
          image_model?: string
          monthly_budget_usd?: number | null
          openai_api_key?: string | null
          replicate_api_token?: string | null
          text_provider?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ai_usage_logs: {
        Row: {
          cache_hit: boolean
          created_at: string
          created_by: string | null
          estimated_cost_usd: number
          feature: string
          id: string
          input_tokens: number
          latency_ms: number
          model: string | null
          outcome: string
          output_tokens: number
          prompt_summary: string | null
          provider: string
          surface: string
          tokens_used: number
        }
        ComputedFields: never
        Insert: {
          cache_hit?: boolean
          created_at?: string
          created_by?: string | null
          estimated_cost_usd?: number
          feature: string
          id?: string
          input_tokens?: number
          latency_ms?: number
          model?: string | null
          outcome?: string
          output_tokens?: number
          prompt_summary?: string | null
          provider?: string
          surface?: string
          tokens_used?: number
        }
        Update: {
          cache_hit?: boolean
          created_at?: string
          created_by?: string | null
          estimated_cost_usd?: number
          feature?: string
          id?: string
          input_tokens?: number
          latency_ms?: number
          model?: string | null
          outcome?: string
          output_tokens?: number
          prompt_summary?: string | null
          provider?: string
          surface?: string
          tokens_used?: number
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          default_value: NonNullable<Json>
          domain: string
          is_public: boolean
          key: string
          required_permission: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          default_value: NonNullable<Json>
          domain: string
          is_public?: boolean
          key: string
          required_permission?: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          default_value?: NonNullable<Json>
          domain?: string
          is_public?: boolean
          key?: string
          required_permission?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      app_settings_audit: {
        Row: {
          changed_by: string | null
          changed_by_email: string | null
          created_at: string
          domain: string
          id: string
          new_value: NonNullable<Json>
          old_value: Json | null
          reason: string | null
          setting_key: string
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          changed_by_email?: string | null
          created_at?: string
          domain: string
          id?: string
          new_value: NonNullable<Json>
          old_value?: Json | null
          reason?: string | null
          setting_key: string
        }
        Update: {
          changed_by?: string | null
          changed_by_email?: string | null
          created_at?: string
          domain?: string
          id?: string
          new_value?: NonNullable<Json>
          old_value?: Json | null
          reason?: string | null
          setting_key?: string
        }
        Relationships: []
      }
      audit_findings: {
        Row: {
          assigned_to: string | null
          check_key: string
          created_at: string
          description_ar: string
          description_fr: string
          domain: string
          due_date: string | null
          entity_id: string | null
          entity_type: string | null
          evidence: NonNullable<Json>
          id: string
          impact_fr: string | null
          probable_cause: string | null
          recommended_action: string | null
          resolution_status: string
          resolved_at: string | null
          resolved_by: string | null
          run_id: string
          severity: string
          status: string
          title_ar: string
          title_fr: string
          verification_note: string | null
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          check_key: string
          created_at?: string
          description_ar: string
          description_fr: string
          domain: string
          due_date?: string | null
          entity_id?: string | null
          entity_type?: string | null
          evidence?: NonNullable<Json>
          id?: string
          impact_fr?: string | null
          probable_cause?: string | null
          recommended_action?: string | null
          resolution_status?: string
          resolved_at?: string | null
          resolved_by?: string | null
          run_id: string
          severity: string
          status: string
          title_ar: string
          title_fr: string
          verification_note?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          assigned_to?: string | null
          check_key?: string
          created_at?: string
          description_ar?: string
          description_fr?: string
          domain?: string
          due_date?: string | null
          entity_id?: string | null
          entity_type?: string | null
          evidence?: NonNullable<Json>
          id?: string
          impact_fr?: string | null
          probable_cause?: string | null
          recommended_action?: string | null
          resolution_status?: string
          resolved_at?: string | null
          resolved_by?: string | null
          run_id?: string
          severity?: string
          status?: string
          title_ar?: string
          title_fr?: string
          verification_note?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_findings_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "audit_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_email: string | null
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          entity: string
          entity_id: string | null
          id: string
          module: string | null
          summary: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity: string
          entity_id?: string | null
          id?: string
          module?: string | null
          summary?: string | null
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity?: string
          entity_id?: string | null
          id?: string
          module?: string | null
          summary?: string | null
        }
        Relationships: []
      }
      audit_manual_checks: {
        Row: {
          cadence_days: number
          check_key: string
          checked_at: string | null
          checked_by: string | null
          checked_by_email: string | null
          domain: string
          evidence_note: string | null
          guidance_fr: string
          id: string
          next_due_at: string | null
          status: string
          title_ar: string
          title_fr: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cadence_days?: number
          check_key: string
          checked_at?: string | null
          checked_by?: string | null
          checked_by_email?: string | null
          domain: string
          evidence_note?: string | null
          guidance_fr: string
          id?: string
          next_due_at?: string | null
          status?: string
          title_ar: string
          title_fr: string
          updated_at?: string
        }
        Update: {
          cadence_days?: number
          check_key?: string
          checked_at?: string | null
          checked_by?: string | null
          checked_by_email?: string | null
          domain?: string
          evidence_note?: string | null
          guidance_fr?: string
          id?: string
          next_due_at?: string | null
          status?: string
          title_ar?: string
          title_fr?: string
          updated_at?: string
        }
        Relationships: []
      }
      audit_runs: {
        Row: {
          actor_email: string | null
          app_version: string
          duration_ms: number
          finished_at: string | null
          id: string
          methodology: string
          run_by: string | null
          scope: string
          score_100: number
          started_at: string
          summary: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_email?: string | null
          app_version?: string
          duration_ms?: number
          finished_at?: string | null
          id?: string
          methodology?: string
          run_by?: string | null
          scope?: string
          score_100?: number
          started_at?: string
          summary?: NonNullable<Json>
        }
        Update: {
          actor_email?: string | null
          app_version?: string
          duration_ms?: number
          finished_at?: string | null
          id?: string
          methodology?: string
          run_by?: string | null
          scope?: string
          score_100?: number
          started_at?: string
          summary?: NonNullable<Json>
        }
        Relationships: []
      }
      automation_dead_letters: {
        Row: {
          attempt_count: number
          correlation_id: string
          created_at: string
          error_message: string
          id: string
          idempotency_key: string | null
          max_attempts: number
          next_retry_at: string
          payload: NonNullable<Json>
          status: string
          trigger_event: string
          updated_at: string
          workflow_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          correlation_id: string
          created_at?: string
          error_message: string
          id?: string
          idempotency_key?: string | null
          max_attempts?: number
          next_retry_at?: string
          payload?: NonNullable<Json>
          status?: string
          trigger_event: string
          updated_at?: string
          workflow_id?: string | null
        }
        Update: {
          attempt_count?: number
          correlation_id?: string
          created_at?: string
          error_message?: string
          id?: string
          idempotency_key?: string | null
          max_attempts?: number
          next_retry_at?: string
          payload?: NonNullable<Json>
          status?: string
          trigger_event?: string
          updated_at?: string
          workflow_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "automation_dead_letters_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "automation_workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_executions: {
        Row: {
          error_message: string | null
          executed_at: string
          executed_by: string | null
          id: string
          status: string
          steps_executed: NonNullable<Json>
          trigger_event: string
          trigger_payload: NonNullable<Json>
          workflow_id: string | null
          workflow_name: string
        }
        ComputedFields: never
        Insert: {
          error_message?: string | null
          executed_at?: string
          executed_by?: string | null
          id?: string
          status: string
          steps_executed?: NonNullable<Json>
          trigger_event: string
          trigger_payload?: NonNullable<Json>
          workflow_id?: string | null
          workflow_name: string
        }
        Update: {
          error_message?: string | null
          executed_at?: string
          executed_by?: string | null
          id?: string
          status?: string
          steps_executed?: NonNullable<Json>
          trigger_event?: string
          trigger_payload?: NonNullable<Json>
          workflow_id?: string | null
          workflow_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_executions_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "automation_workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_workflow_versions: {
        Row: {
          actions: NonNullable<Json>
          conditions: NonNullable<Json>
          id: string
          priority: number
          saved_at: string
          saved_by: string | null
          schedule_window: Json | null
          trigger_event: string
          version: number
          workflow_id: string
        }
        ComputedFields: never
        Insert: {
          actions: NonNullable<Json>
          conditions: NonNullable<Json>
          id?: string
          priority: number
          saved_at?: string
          saved_by?: string | null
          schedule_window?: Json | null
          trigger_event: string
          version: number
          workflow_id: string
        }
        Update: {
          actions?: NonNullable<Json>
          conditions?: NonNullable<Json>
          id?: string
          priority?: number
          saved_at?: string
          saved_by?: string | null
          schedule_window?: Json | null
          trigger_event?: string
          version?: number
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_workflow_versions_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "automation_workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_workflows: {
        Row: {
          actions: NonNullable<Json>
          conditions: NonNullable<Json>
          created_at: string
          created_by: string | null
          delay_minutes: number
          description_fr: string | null
          id: string
          is_active: boolean
          last_run_at: string | null
          max_actions_per_event: number
          name_ar: string
          name_fr: string
          priority: number
          run_count: number
          schedule_window: Json | null
          slug: string
          trigger_event: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          actions?: NonNullable<Json>
          conditions?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          delay_minutes?: number
          description_fr?: string | null
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          max_actions_per_event?: number
          name_ar: string
          name_fr: string
          priority?: number
          run_count?: number
          schedule_window?: Json | null
          slug: string
          trigger_event: string
          updated_at?: string
          version?: number
        }
        Update: {
          actions?: NonNullable<Json>
          conditions?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          delay_minutes?: number
          description_fr?: string | null
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          max_actions_per_event?: number
          name_ar?: string
          name_fr?: string
          priority?: number
          run_count?: number
          schedule_window?: Json | null
          slug?: string
          trigger_event?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      b2b_accounts: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          company_name: string
          contact_name: string
          created_at: string
          credit_limit_tnd: number
          credit_used_tnd: number
          discount_pct: number
          email: string
          id: string
          payment_terms_days: number
          phone: string
          status: string
          tax_id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          company_name: string
          contact_name: string
          created_at?: string
          credit_limit_tnd?: number
          credit_used_tnd?: number
          discount_pct?: number
          email: string
          id?: string
          payment_terms_days?: number
          phone: string
          status?: string
          tax_id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          company_name?: string
          contact_name?: string
          created_at?: string
          credit_limit_tnd?: number
          credit_used_tnd?: number
          discount_pct?: number
          email?: string
          id?: string
          payment_terms_days?: number
          phone?: string
          status?: string
          tax_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      b2b_price_overrides: {
        Row: {
          b2b_account_id: string
          custom_price_tnd: number
          id: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          b2b_account_id: string
          custom_price_tnd: number
          id?: string
          variant_id: string
        }
        Update: {
          b2b_account_id?: string
          custom_price_tnd?: number
          id?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "b2b_price_overrides_b2b_account_id_fkey"
            columns: ["b2b_account_id"]
            isOneToOne: false
            referencedRelation: "b2b_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "b2b_price_overrides_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      back_in_stock_alerts: {
        Row: {
          created_at: string
          email: string | null
          id: string
          locale: string
          notified_at: string | null
          phone: string | null
          product_id: string
          status: string
          user_id: string | null
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          locale?: string
          notified_at?: string | null
          phone?: string | null
          product_id: string
          status?: string
          user_id?: string | null
          variant_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          locale?: string
          notified_at?: string | null
          phone?: string | null
          product_id?: string
          status?: string
          user_id?: string | null
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "back_in_stock_alerts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "back_in_stock_alerts_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      back_in_stock_dispatches: {
        Row: {
          alert_id: string
          channel: string
          created_at: string
          id: string
          recipient: string
          status: string
        }
        ComputedFields: never
        Insert: {
          alert_id: string
          channel: string
          created_at?: string
          id?: string
          recipient: string
          status?: string
        }
        Update: {
          alert_id?: string
          channel?: string
          created_at?: string
          id?: string
          recipient?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "back_in_stock_dispatches_alert_id_fkey"
            columns: ["alert_id"]
            isOneToOne: false
            referencedRelation: "back_in_stock_alerts"
            referencedColumns: ["id"]
          },
        ]
      }
      backup_runs: {
        Row: {
          created_at: string
          id: string
          note: string | null
          retention_days: number | null
          size_bytes: number | null
          status: string
          storage: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note?: string | null
          retention_days?: number | null
          size_bytes?: number | null
          status: string
          storage?: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string | null
          retention_days?: number | null
          size_bytes?: number | null
          status?: string
          storage?: string
        }
        Relationships: []
      }
      blog_posts: {
        Row: {
          author_name: string
          category: string
          content_ar: string | null
          content_fr: string
          cover_image: string | null
          created_at: string
          excerpt_ar: string | null
          excerpt_fr: string
          id: string
          is_published: boolean
          published_at: string
          seo_description_ar: string | null
          seo_description_fr: string | null
          seo_keywords: string[]
          seo_title_ar: string | null
          seo_title_fr: string | null
          slug: string
          title_ar: string | null
          title_fr: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_name?: string
          category?: string
          content_ar?: string | null
          content_fr?: string
          cover_image?: string | null
          created_at?: string
          excerpt_ar?: string | null
          excerpt_fr?: string
          id?: string
          is_published?: boolean
          published_at?: string
          seo_description_ar?: string | null
          seo_description_fr?: string | null
          seo_keywords?: string[]
          seo_title_ar?: string | null
          seo_title_fr?: string | null
          slug: string
          title_ar?: string | null
          title_fr: string
          updated_at?: string
        }
        Update: {
          author_name?: string
          category?: string
          content_ar?: string | null
          content_fr?: string
          cover_image?: string | null
          created_at?: string
          excerpt_ar?: string | null
          excerpt_fr?: string
          id?: string
          is_published?: boolean
          published_at?: string
          seo_description_ar?: string | null
          seo_description_fr?: string | null
          seo_keywords?: string[]
          seo_title_ar?: string | null
          seo_title_fr?: string | null
          slug?: string
          title_ar?: string | null
          title_fr?: string
          updated_at?: string
        }
        Relationships: []
      }
      brands: {
        Row: {
          created_at: string
          description_ar: string | null
          description_fr: string | null
          display_order: number
          id: string
          is_active: boolean
          logo_url: string | null
          name: string
          slug: string
          warranty_months: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description_ar?: string | null
          description_fr?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name: string
          slug: string
          warranty_months?: number | null
        }
        Update: {
          created_at?: string
          description_ar?: string | null
          description_fr?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name?: string
          slug?: string
          warranty_months?: number | null
        }
        Relationships: []
      }
      campaign_theme_snapshots: {
        Row: {
          campaign_id: string
          created_at: string
          id: string
          previous_home_snapshot: NonNullable<Json>
          previous_theme_id: string | null
          restored_at: string | null
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          id?: string
          previous_home_snapshot?: NonNullable<Json>
          previous_theme_id?: string | null
          restored_at?: string | null
        }
        Update: {
          campaign_id?: string
          created_at?: string
          id?: string
          previous_home_snapshot?: NonNullable<Json>
          previous_theme_id?: string | null
          restored_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "campaign_theme_snapshots_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: true
            referencedRelation: "marketing_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      carrier_sync_failures: {
        Row: {
          attempts: number
          carrier_code: string
          created_at: string
          error_message: string
          id: string
          last_attempt_at: string
          operation: string
          order_id: string | null
          payload: NonNullable<Json>
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          carrier_code: string
          created_at?: string
          error_message: string
          id?: string
          last_attempt_at?: string
          operation: string
          order_id?: string | null
          payload?: NonNullable<Json>
          status?: string
        }
        Update: {
          attempts?: number
          carrier_code?: string
          created_at?: string
          error_message?: string
          id?: string
          last_attempt_at?: string
          operation?: string
          order_id?: string | null
          payload?: NonNullable<Json>
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "carrier_sync_failures_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      carrier_webhook_logs: {
        Row: {
          accepted: boolean
          created_at: string
          id: string
          order_reference: string | null
          payload: NonNullable<Json>
          provider_code: string
          reported_status: string
          tracking_number: string | null
        }
        ComputedFields: never
        Insert: {
          accepted?: boolean
          created_at?: string
          id?: string
          order_reference?: string | null
          payload?: NonNullable<Json>
          provider_code: string
          reported_status: string
          tracking_number?: string | null
        }
        Update: {
          accepted?: boolean
          created_at?: string
          id?: string
          order_reference?: string | null
          payload?: NonNullable<Json>
          provider_code?: string
          reported_status?: string
          tracking_number?: string | null
        }
        Relationships: []
      }
      cash_collections: {
        Row: {
          amount_collected: number
          amount_expected: number
          collected_at: string
          collected_by_name: string
          created_at: string
          id: string
          note: string | null
          order_id: string
          recorded_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount_collected: number
          amount_expected: number
          collected_at: string
          collected_by_name: string
          created_at?: string
          id?: string
          note?: string | null
          order_id: string
          recorded_by?: string | null
        }
        Update: {
          amount_collected?: number
          amount_expected?: number
          collected_at?: string
          collected_by_name?: string
          created_at?: string
          id?: string
          note?: string | null
          order_id?: string
          recorded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cash_collections_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_movements: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: string
          kind: string
          order_id: string | null
          reason: string | null
          return_id: string | null
          session_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          order_id?: string | null
          reason?: string | null
          return_id?: string | null
          session_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          order_id?: string | null
          reason?: string | null
          return_id?: string | null
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_movements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "returns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "seller_returns_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_sessions: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          counted_amount: number | null
          expected_amount: number | null
          id: string
          opened_at: string
          opened_by: string | null
          opening_float: number
          status: string
          validated_at: string | null
          validated_by: string | null
          variance: number | null
          variance_reason: string | null
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          counted_amount?: number | null
          expected_amount?: number | null
          id?: string
          opened_at?: string
          opened_by?: string | null
          opening_float: number
          status?: string
          validated_at?: string | null
          validated_by?: string | null
          variance?: never
          variance_reason?: string | null
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          counted_amount?: number | null
          expected_amount?: number | null
          id?: string
          opened_at?: string
          opened_by?: string | null
          opening_float?: number
          status?: string
          validated_at?: string | null
          validated_by?: string | null
          variance?: never
          variance_reason?: string | null
        }
        Relationships: []
      }
      categories: {
        Row: {
          allows_condition: boolean
          created_at: string
          description_ar: string | null
          description_fr: string | null
          display_order: number
          id: string
          image_url: string | null
          is_active: boolean
          name_ar: string | null
          name_fr: string
          parent_id: string | null
          show_in_menu: boolean
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allows_condition?: boolean
          created_at?: string
          description_ar?: string | null
          description_fr?: string | null
          display_order?: number
          id?: string
          image_url?: string | null
          is_active?: boolean
          name_ar?: string | null
          name_fr: string
          parent_id?: string | null
          show_in_menu?: boolean
          slug: string
          updated_at?: string
        }
        Update: {
          allows_condition?: boolean
          created_at?: string
          description_ar?: string | null
          description_fr?: string | null
          display_order?: number
          id?: string
          image_url?: string | null
          is_active?: boolean
          name_ar?: string | null
          name_fr?: string
          parent_id?: string | null
          show_in_menu?: boolean
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      category_attribute_options: {
        Row: {
          attribute_id: string
          color_hex: string | null
          created_at: string
          display_order: number
          id: string
          label_ar: string | null
          label_fr: string | null
          value: string
        }
        ComputedFields: never
        Insert: {
          attribute_id: string
          color_hex?: string | null
          created_at?: string
          display_order?: number
          id?: string
          label_ar?: string | null
          label_fr?: string | null
          value: string
        }
        Update: {
          attribute_id?: string
          color_hex?: string | null
          created_at?: string
          display_order?: number
          id?: string
          label_ar?: string | null
          label_fr?: string | null
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "category_attribute_options_attribute_id_fkey"
            columns: ["attribute_id"]
            isOneToOne: false
            referencedRelation: "category_attributes"
            referencedColumns: ["id"]
          },
        ]
      }
      category_attributes: {
        Row: {
          category_id: string
          code: string
          created_at: string
          definition_version: number
          display_order: number
          id: string
          is_comparable: boolean
          is_filterable: boolean
          is_required: boolean
          is_searchable: boolean
          is_variant: boolean
          name_ar: string | null
          name_fr: string
          type: Database["public"]["Enums"]["attribute_type"]
          unit: string | null
          validation_schema: Json | null
        }
        ComputedFields: never
        Insert: {
          category_id: string
          code: string
          created_at?: string
          definition_version?: number
          display_order?: number
          id?: string
          is_comparable?: boolean
          is_filterable?: boolean
          is_required?: boolean
          is_searchable?: boolean
          is_variant?: boolean
          name_ar?: string | null
          name_fr: string
          type?: Database["public"]["Enums"]["attribute_type"]
          unit?: string | null
          validation_schema?: Json | null
        }
        Update: {
          category_id?: string
          code?: string
          created_at?: string
          definition_version?: number
          display_order?: number
          id?: string
          is_comparable?: boolean
          is_filterable?: boolean
          is_required?: boolean
          is_searchable?: boolean
          is_variant?: boolean
          name_ar?: string | null
          name_fr?: string
          type?: Database["public"]["Enums"]["attribute_type"]
          unit?: string | null
          validation_schema?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "category_attributes_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      cms_pages: {
        Row: {
          content_ar: string | null
          content_fr: string
          created_at: string
          id: string
          is_published: boolean
          seo_description_fr: string | null
          seo_title_fr: string | null
          show_in_footer: boolean
          slug: string
          title_ar: string | null
          title_fr: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_ar?: string | null
          content_fr?: string
          created_at?: string
          id?: string
          is_published?: boolean
          seo_description_fr?: string | null
          seo_title_fr?: string | null
          show_in_footer?: boolean
          slug: string
          title_ar?: string | null
          title_fr: string
          updated_at?: string
        }
        Update: {
          content_ar?: string | null
          content_fr?: string
          created_at?: string
          id?: string
          is_published?: boolean
          seo_description_fr?: string | null
          seo_title_fr?: string | null
          show_in_footer?: boolean
          slug?: string
          title_ar?: string | null
          title_fr?: string
          updated_at?: string
        }
        Relationships: []
      }
      cms_preview_tokens: {
        Row: {
          created_at: string
          created_by: string | null
          draft_payload: NonNullable<Json>
          entity_id: string | null
          entity_type: string | null
          expires_at: string
          id: string
          target_path: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          draft_payload?: NonNullable<Json>
          entity_id?: string | null
          entity_type?: string | null
          expires_at?: string
          id?: string
          target_path?: string
          token?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          draft_payload?: NonNullable<Json>
          entity_id?: string | null
          entity_type?: string | null
          expires_at?: string
          id?: string
          target_path?: string
          token?: string
        }
        Relationships: []
      }
      cod_phone_blacklist: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          phone_display: string
          phone_normalized: string
          reason: string
          risk_level: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          phone_display: string
          phone_normalized: string
          reason?: string
          risk_level?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          phone_display?: string
          phone_normalized?: string
          reason?: string
          risk_level?: string
        }
        Relationships: []
      }
      cod_remittances: {
        Row: {
          bank_reference: string | null
          carrier_fees_tnd: number
          created_at: string
          created_by: string | null
          expected_net_tnd: number
          gross_cod_tnd: number
          id: string
          notes: string | null
          provider_id: string
          received_tnd: number
          reconciled_at: string
          reference: string
          remittance_date: string
          shipment_count: number
          status: string
          variance_tnd: number | null
        }
        ComputedFields: never
        Insert: {
          bank_reference?: string | null
          carrier_fees_tnd?: number
          created_at?: string
          created_by?: string | null
          expected_net_tnd?: number
          gross_cod_tnd?: number
          id?: string
          notes?: string | null
          provider_id: string
          received_tnd?: number
          reconciled_at?: string
          reference: string
          remittance_date?: string
          shipment_count?: number
          status?: string
          variance_tnd?: never
        }
        Update: {
          bank_reference?: string | null
          carrier_fees_tnd?: number
          created_at?: string
          created_by?: string | null
          expected_net_tnd?: number
          gross_cod_tnd?: number
          id?: string
          notes?: string | null
          provider_id?: string
          received_tnd?: number
          reconciled_at?: string
          reference?: string
          remittance_date?: string
          shipment_count?: number
          status?: string
          variance_tnd?: never
        }
        Relationships: [
          {
            foreignKeyName: "cod_remittances_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "delivery_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      cod_statement_imports: {
        Row: {
          created_at: string
          disputed_rows: number
          duplicate_rows: number
          file_hash: string
          file_name: string
          id: string
          imported_by: string | null
          matched_rows: number
          partial_rows: number
          provider_id: string | null
          statement_date: string
          statement_ref: string
          status: string
          total_fees_tnd: number
          total_net_received_tnd: number
          total_rows: number
          total_statement_tnd: number
          unmatched_rows: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          disputed_rows?: number
          duplicate_rows?: number
          file_hash: string
          file_name: string
          id?: string
          imported_by?: string | null
          matched_rows?: number
          partial_rows?: number
          provider_id?: string | null
          statement_date?: string
          statement_ref: string
          status?: string
          total_fees_tnd?: number
          total_net_received_tnd?: number
          total_rows?: number
          total_statement_tnd?: number
          unmatched_rows?: number
        }
        Update: {
          created_at?: string
          disputed_rows?: number
          duplicate_rows?: number
          file_hash?: string
          file_name?: string
          id?: string
          imported_by?: string | null
          matched_rows?: number
          partial_rows?: number
          provider_id?: string | null
          statement_date?: string
          statement_ref?: string
          status?: string
          total_fees_tnd?: number
          total_net_received_tnd?: number
          total_rows?: number
          total_statement_tnd?: number
          unmatched_rows?: number
        }
        Relationships: [
          {
            foreignKeyName: "cod_statement_imports_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "delivery_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      cod_statement_lines: {
        Row: {
          carrier_fee_tnd: number
          carrier_reported_collected_tnd: number
          created_at: string
          expected_cod_due_tnd: number
          id: string
          import_id: string
          match_status: string
          net_remitted_tnd: number
          note: string | null
          order_id: string | null
          order_reference: string | null
          row_index: number
          shipment_id: string | null
          statement_amount_tnd: number
          tracking_number: string | null
          variance_tnd: number
        }
        ComputedFields: never
        Insert: {
          carrier_fee_tnd?: number
          carrier_reported_collected_tnd?: number
          created_at?: string
          expected_cod_due_tnd?: number
          id?: string
          import_id: string
          match_status: string
          net_remitted_tnd?: number
          note?: string | null
          order_id?: string | null
          order_reference?: string | null
          row_index: number
          shipment_id?: string | null
          statement_amount_tnd?: number
          tracking_number?: string | null
          variance_tnd?: number
        }
        Update: {
          carrier_fee_tnd?: number
          carrier_reported_collected_tnd?: number
          created_at?: string
          expected_cod_due_tnd?: number
          id?: string
          import_id?: string
          match_status?: string
          net_remitted_tnd?: number
          note?: string | null
          order_id?: string | null
          order_reference?: string | null
          row_index?: number
          shipment_id?: string | null
          statement_amount_tnd?: number
          tracking_number?: string | null
          variance_tnd?: number
        }
        Relationships: [
          {
            foreignKeyName: "cod_statement_lines_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "cod_statement_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cod_statement_lines_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cod_statement_lines_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "delivery_shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      connector_health_checks: {
        Row: {
          checked_at: string
          connector_code: string
          consecutive_failures: number
          degraded_mode: boolean
          last_error: string | null
          last_status: string
          last_success_at: string | null
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          connector_code: string
          consecutive_failures?: number
          degraded_mode?: boolean
          last_error?: string | null
          last_status?: string
          last_success_at?: string | null
        }
        Update: {
          checked_at?: string
          connector_code?: string
          consecutive_failures?: number
          degraded_mode?: boolean
          last_error?: string | null
          last_status?: string
          last_success_at?: string | null
        }
        Relationships: []
      }
      credit_notes: {
        Row: {
          amount_tnd: number
          code: string
          created_at: string
          created_by: string | null
          customer_email: string | null
          customer_name: string
          customer_phone: string | null
          expires_at: string | null
          gift_card_id: string | null
          id: string
          notes: string | null
          order_id: string
          remaining_tnd: number
          return_id: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_tnd: number
          code: string
          created_at?: string
          created_by?: string | null
          customer_email?: string | null
          customer_name: string
          customer_phone?: string | null
          expires_at?: string | null
          gift_card_id?: string | null
          id?: string
          notes?: string | null
          order_id: string
          remaining_tnd: number
          return_id?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          amount_tnd?: number
          code?: string
          created_at?: string
          created_by?: string | null
          customer_email?: string | null
          customer_name?: string
          customer_phone?: string | null
          expires_at?: string | null
          gift_card_id?: string | null
          id?: string
          notes?: string | null
          order_id?: string
          remaining_tnd?: number
          return_id?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "credit_notes_gift_card_id_fkey"
            columns: ["gift_card_id"]
            isOneToOne: false
            referencedRelation: "gift_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_notes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_notes_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "returns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_notes_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "seller_returns_view"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_contacts: {
        Row: {
          address: string | null
          city: string | null
          created_at: string
          created_by: string | null
          customer_key: string
          email: string | null
          full_name: string
          id: string
          is_archived: boolean
          notes: string | null
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city?: string | null
          created_at?: string
          created_by?: string | null
          customer_key: string
          email?: string | null
          full_name: string
          id?: string
          is_archived?: boolean
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string | null
          created_at?: string
          created_by?: string | null
          customer_key?: string
          email?: string | null
          full_name?: string
          id?: string
          is_archived?: boolean
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      crm_segments: {
        Row: {
          code: string
          description_ar: string
          description_fr: string
          display_order: number
          name_ar: string
          name_fr: string
          segment_type: string
        }
        ComputedFields: never
        Insert: {
          code: string
          description_ar: string
          description_fr: string
          display_order?: number
          name_ar: string
          name_fr: string
          segment_type?: string
        }
        Update: {
          code?: string
          description_ar?: string
          description_fr?: string
          display_order?: number
          name_ar?: string
          name_fr?: string
          segment_type?: string
        }
        Relationships: []
      }
      customer_anonymisations: {
        Row: {
          anonymised_at: string
          anonymised_by: string | null
          customer_key: string
        }
        ComputedFields: never
        Insert: {
          anonymised_at?: string
          anonymised_by?: string | null
          customer_key: string
        }
        Update: {
          anonymised_at?: string
          anonymised_by?: string | null
          customer_key?: string
        }
        Relationships: []
      }
      customer_consents: {
        Row: {
          customer_key: string
          email_opt_in: boolean
          sms_opt_in: boolean
          updated_at: string
          whatsapp_opt_in: boolean
        }
        ComputedFields: never
        Insert: {
          customer_key: string
          email_opt_in?: boolean
          sms_opt_in?: boolean
          updated_at?: string
          whatsapp_opt_in?: boolean
        }
        Update: {
          customer_key?: string
          email_opt_in?: boolean
          sms_opt_in?: boolean
          updated_at?: string
          whatsapp_opt_in?: boolean
        }
        Relationships: []
      }
      customer_merges: {
        Row: {
          id: string
          merged_at: string
          merged_by: string | null
          source_key: string
          target_key: string
          undone_at: string | null
          undone_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          merged_at?: string
          merged_by?: string | null
          source_key: string
          target_key: string
          undone_at?: string | null
          undone_by?: string | null
        }
        Update: {
          id?: string
          merged_at?: string
          merged_by?: string | null
          source_key?: string
          target_key?: string
          undone_at?: string | null
          undone_by?: string | null
        }
        Relationships: []
      }
      customer_notes: {
        Row: {
          author_email: string | null
          author_id: string | null
          channel: string
          created_at: string
          customer_key: string
          id: string
          note: string
        }
        ComputedFields: never
        Insert: {
          author_email?: string | null
          author_id?: string | null
          channel?: string
          created_at?: string
          customer_key: string
          id?: string
          note: string
        }
        Update: {
          author_email?: string | null
          author_id?: string | null
          channel?: string
          created_at?: string
          customer_key?: string
          id?: string
          note?: string
        }
        Relationships: []
      }
      customer_quotes: {
        Row: {
          address: string
          city: string
          company_name: string | null
          converted_order_id: string | null
          created_at: string
          customer_name: string
          discount_tnd: number
          email: string | null
          id: string
          items: NonNullable<Json>
          notes: string | null
          phone: string
          quote_number: string
          sent_at: string | null
          status: string
          subtotal_tnd: number
          total_tnd: number
          updated_at: string
          user_id: string | null
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          city?: string
          company_name?: string | null
          converted_order_id?: string | null
          created_at?: string
          customer_name: string
          discount_tnd?: number
          email?: string | null
          id?: string
          items: NonNullable<Json>
          notes?: string | null
          phone: string
          quote_number: string
          sent_at?: string | null
          status?: string
          subtotal_tnd?: number
          total_tnd?: number
          updated_at?: string
          user_id?: string | null
          valid_until?: string
        }
        Update: {
          address?: string
          city?: string
          company_name?: string | null
          converted_order_id?: string | null
          created_at?: string
          customer_name?: string
          discount_tnd?: number
          email?: string | null
          id?: string
          items?: NonNullable<Json>
          notes?: string | null
          phone?: string
          quote_number?: string
          sent_at?: string | null
          status?: string
          subtotal_tnd?: number
          total_tnd?: number
          updated_at?: string
          user_id?: string | null
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_quotes_converted_order_id_fkey"
            columns: ["converted_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_segments: {
        Row: {
          computed_at: string
          customer_key: string
          reasons: string[]
          segments: string[]
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          customer_key: string
          reasons: string[]
          segments: string[]
        }
        Update: {
          computed_at?: string
          customer_key?: string
          reasons?: string[]
          segments?: string[]
        }
        Relationships: []
      }
      data_requests: {
        Row: {
          created_at: string
          id: string
          kind: string
          note: string | null
          processed_at: string | null
          processed_by: string | null
          status: string
          user_email: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          note?: string | null
          processed_at?: string | null
          processed_by?: string | null
          status?: string
          user_email?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
          processed_at?: string | null
          processed_by?: string | null
          status?: string
          user_email?: string | null
          user_id?: string
        }
        Relationships: []
      }
      delivery_campaigns: {
        Row: {
          created_at: string
          ends_at: string
          fee: number | null
          free_threshold: number | null
          id: string
          is_active: boolean
          name: string
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ends_at: string
          fee?: number | null
          free_threshold?: number | null
          id?: string
          is_active?: boolean
          name: string
          starts_at: string
        }
        Update: {
          created_at?: string
          ends_at?: string
          fee?: number | null
          free_threshold?: number | null
          id?: string
          is_active?: boolean
          name?: string
          starts_at?: string
        }
        Relationships: []
      }
      delivery_dispute_events: {
        Row: {
          created_at: string
          created_by: string | null
          dispute_id: string
          id: string
          note: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          dispute_id: string
          id?: string
          note: string
          status: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          dispute_id?: string
          id?: string
          note?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_dispute_events_dispute_id_fkey"
            columns: ["dispute_id"]
            isOneToOne: false
            referencedRelation: "delivery_disputes"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_disputes: {
        Row: {
          claimed_amount_tnd: number
          created_at: string
          id: string
          shipment_id: string
          status: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          claimed_amount_tnd?: number
          created_at?: string
          id?: string
          shipment_id: string
          status?: string
          subject: string
          updated_at?: string
        }
        Update: {
          claimed_amount_tnd?: number
          created_at?: string
          id?: string
          shipment_id?: string
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_disputes_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "delivery_shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_providers: {
        Row: {
          adapter_type: string
          api_base_url: string | null
          cod_commission_pct: number
          code: string
          config: NonNullable<Json>
          created_at: string
          default_fee_tnd: number
          id: string
          is_active: boolean
          name: string
          return_fee_tnd: number
          updated_at: string
          webhook_secret: string | null
        }
        ComputedFields: never
        Insert: {
          adapter_type?: string
          api_base_url?: string | null
          cod_commission_pct?: number
          code: string
          config?: NonNullable<Json>
          created_at?: string
          default_fee_tnd?: number
          id?: string
          is_active?: boolean
          name: string
          return_fee_tnd?: number
          updated_at?: string
          webhook_secret?: string | null
        }
        Update: {
          adapter_type?: string
          api_base_url?: string | null
          cod_commission_pct?: number
          code?: string
          config?: NonNullable<Json>
          created_at?: string
          default_fee_tnd?: number
          id?: string
          is_active?: boolean
          name?: string
          return_fee_tnd?: number
          updated_at?: string
          webhook_secret?: string | null
        }
        Relationships: []
      }
      delivery_shipments: {
        Row: {
          address: string
          carrier_commission_tnd: number
          carrier_fee_tnd: number
          city: string
          cod_amount_tnd: number
          cod_dispute_tnd: number
          cod_reconciled_tnd: number
          cod_remittance_id: string | null
          created_at: string
          created_by: string | null
          customer_name: string
          customer_phone: string
          delivered_at: string | null
          id: string
          net_payable_tnd: number
          notes: string | null
          order_id: string
          order_reference: string
          provider_id: string | null
          reconciled_at: string | null
          reconciliation_status: string
          status: string
          tracking_number: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address: string
          carrier_commission_tnd?: number
          carrier_fee_tnd?: number
          city: string
          cod_amount_tnd?: number
          cod_dispute_tnd?: number
          cod_reconciled_tnd?: number
          cod_remittance_id?: string | null
          created_at?: string
          created_by?: string | null
          customer_name: string
          customer_phone: string
          delivered_at?: string | null
          id?: string
          net_payable_tnd?: number
          notes?: string | null
          order_id: string
          order_reference: string
          provider_id?: string | null
          reconciled_at?: string | null
          reconciliation_status?: string
          status?: string
          tracking_number?: string | null
          updated_at?: string
        }
        Update: {
          address?: string
          carrier_commission_tnd?: number
          carrier_fee_tnd?: number
          city?: string
          cod_amount_tnd?: number
          cod_dispute_tnd?: number
          cod_reconciled_tnd?: number
          cod_remittance_id?: string | null
          created_at?: string
          created_by?: string | null
          customer_name?: string
          customer_phone?: string
          delivered_at?: string | null
          id?: string
          net_payable_tnd?: number
          notes?: string | null
          order_id?: string
          order_reference?: string
          provider_id?: string | null
          reconciled_at?: string | null
          reconciliation_status?: string
          status?: string
          tracking_number?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_shipments_cod_remittance_id_fkey"
            columns: ["cod_remittance_id"]
            isOneToOne: false
            referencedRelation: "cod_remittances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_shipments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_shipments_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "delivery_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_zones: {
        Row: {
          created_at: string
          delegation: string | null
          eta_max_days: number | null
          eta_min_days: number | null
          express_surcharge_tnd: number | null
          fee: number
          free_threshold: number | null
          governorate: string
          id: string
          is_active: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delegation?: string | null
          eta_max_days?: number | null
          eta_min_days?: number | null
          express_surcharge_tnd?: number | null
          fee: number
          free_threshold?: number | null
          governorate: string
          id?: string
          is_active?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          delegation?: string | null
          eta_max_days?: number | null
          eta_min_days?: number | null
          express_surcharge_tnd?: number | null
          fee?: number
          free_threshold?: number | null
          governorate?: string
          id?: string
          is_active?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      description_templates: {
        Row: {
          created_at: string
          display_order: number
          id: string
          instructions: string
          is_active: boolean
          name: string
          summary: string | null
          target_length: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          instructions: string
          is_active?: boolean
          name: string
          summary?: string | null
          target_length?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          instructions?: string
          is_active?: boolean
          name?: string
          summary?: string | null
          target_length?: string
          updated_at?: string
        }
        Relationships: []
      }
      email_provider_settings: {
        Row: {
          api_key: string | null
          auto_abandoned_cart: boolean
          auto_invoice_on_ship: boolean
          auto_order_confirmation: boolean
          from_email: string
          from_name: string
          id: number
          provider: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          api_key?: string | null
          auto_abandoned_cart?: boolean
          auto_invoice_on_ship?: boolean
          auto_order_confirmation?: boolean
          from_email?: string
          from_name?: string
          id?: number
          provider?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          api_key?: string | null
          auto_abandoned_cart?: boolean
          auto_invoice_on_ship?: boolean
          auto_order_confirmation?: boolean
          from_email?: string
          from_name?: string
          id?: number
          provider?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      erp_attachments: {
        Row: {
          created_at: string
          doc_type: string
          entity_id: string
          entity_type: string
          file_name: string
          id: string
          mime_type: string | null
          notes: string | null
          size_bytes: number | null
          storage_path: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          doc_type?: string
          entity_id: string
          entity_type: string
          file_name: string
          id?: string
          mime_type?: string | null
          notes?: string | null
          size_bytes?: number | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          doc_type?: string
          entity_id?: string
          entity_type?: string
          file_name?: string
          id?: string
          mime_type?: string | null
          notes?: string | null
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: []
      }
      error_events: {
        Row: {
          created_at: string
          id: string
          message: string
          path: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          path: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          path?: string
        }
        Relationships: []
      }
      exchange_rates: {
        Row: {
          created_at: string
          created_by: string | null
          currency_code: string
          effective_date: string
          id: string
          notes: string | null
          rate_to_tnd: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          currency_code: string
          effective_date?: string
          id?: string
          notes?: string | null
          rate_to_tnd: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency_code?: string
          effective_date?: string
          id?: string
          notes?: string | null
          rate_to_tnd?: number
        }
        Relationships: []
      }
      experiment_visits: {
        Row: {
          created_at: string
          experiment_id: string
          order_id: string | null
          variant: string
          visitor: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          experiment_id: string
          order_id?: string | null
          variant: string
          visitor: string
        }
        Update: {
          created_at?: string
          experiment_id?: string
          order_id?: string | null
          variant?: string
          visitor?: string
        }
        Relationships: [
          {
            foreignKeyName: "experiment_visits_experiment_id_fkey"
            columns: ["experiment_id"]
            isOneToOne: false
            referencedRelation: "experiments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "experiment_visits_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      experiments: {
        Row: {
          active: boolean
          created_at: string
          id: string
          label_ar: string
          label_fr: string
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          label_ar: string
          label_fr: string
          name: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          label_ar?: string
          label_fr?: string
          name?: string
        }
        Relationships: []
      }
      finance_entries: {
        Row: {
          amount: number
          archived_at: string | null
          created_at: string
          created_by: string | null
          dedupe_key: string
          entry_type: Database["public"]["Enums"]["finance_entry_type"]
          id: string
          note: string | null
          order_id: string | null
          return_id: string | null
          seller_group_id: string | null
          seller_id: string | null
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          dedupe_key: string
          entry_type: Database["public"]["Enums"]["finance_entry_type"]
          id?: string
          note?: string | null
          order_id?: string | null
          return_id?: string | null
          seller_group_id?: string | null
          seller_id?: string | null
          variant_id?: string | null
        }
        Update: {
          amount?: number
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          dedupe_key?: string
          entry_type?: Database["public"]["Enums"]["finance_entry_type"]
          id?: string
          note?: string | null
          order_id?: string | null
          return_id?: string | null
          seller_group_id?: string | null
          seller_id?: string | null
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_entries_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_entries_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "returns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_entries_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "seller_returns_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_entries_seller_group_id_fkey"
            columns: ["seller_group_id"]
            isOneToOne: false
            referencedRelation: "seller_order_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_entries_seller_group_id_fkey"
            columns: ["seller_group_id"]
            isOneToOne: false
            referencedRelation: "seller_orders_view"
            referencedColumns: ["seller_group_id"]
          },
          {
            foreignKeyName: "finance_entries_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "public_seller_shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_entries_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "seller_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_period_lock: {
        Row: {
          id: boolean
          locked_until: string | null
          note: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          locked_until?: string | null
          note?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          locked_until?: string | null
          note?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      flash_sales: {
        Row: {
          created_at: string
          discount_pct: number
          ends_at: string
          id: string
          is_active: boolean
          promo_code: string | null
          starts_at: string
          subtitle_ar: string | null
          subtitle_fr: string | null
          title_ar: string
          title_fr: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discount_pct?: number
          ends_at?: string
          id?: string
          is_active?: boolean
          promo_code?: string | null
          starts_at?: string
          subtitle_ar?: string | null
          subtitle_fr?: string | null
          title_ar: string
          title_fr: string
        }
        Update: {
          created_at?: string
          discount_pct?: number
          ends_at?: string
          id?: string
          is_active?: boolean
          promo_code?: string | null
          starts_at?: string
          subtitle_ar?: string | null
          subtitle_fr?: string | null
          title_ar?: string
          title_fr?: string
        }
        Relationships: []
      }
      follow_up_tasks: {
        Row: {
          assigned_to: string | null
          created_at: string
          created_by: string | null
          done_at: string | null
          due_at: string
          id: string
          order_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          due_at: string
          id?: string
          order_id?: string | null
          title: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          due_at?: string
          id?: string
          order_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "follow_up_tasks_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      fulfillment_task_items: {
        Row: {
          damaged_qty: number
          expected_qty: number
          id: string
          missing_qty: number
          order_item_id: string
          picked_qty: number
          product_name: string
          sku: string
          status: string
          task_id: string
          updated_at: string
          variant_id: string | null
          variant_label: string | null
        }
        ComputedFields: never
        Insert: {
          damaged_qty?: number
          expected_qty: number
          id?: string
          missing_qty?: number
          order_item_id: string
          picked_qty?: number
          product_name: string
          sku: string
          status?: string
          task_id: string
          updated_at?: string
          variant_id?: string | null
          variant_label?: string | null
        }
        Update: {
          damaged_qty?: number
          expected_qty?: number
          id?: string
          missing_qty?: number
          order_item_id?: string
          picked_qty?: number
          product_name?: string
          sku?: string
          status?: string
          task_id?: string
          updated_at?: string
          variant_id?: string | null
          variant_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fulfillment_task_items_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fulfillment_task_items_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "fulfillment_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fulfillment_task_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      fulfillment_tasks: {
        Row: {
          assigned_to: string | null
          carrier_handover_ref: string | null
          created_at: string
          exception_approved_by: string | null
          exception_reason: string | null
          handed_over_at: string | null
          handed_over_by: string | null
          id: string
          order_id: string
          package_type: string | null
          packing_checklist: NonNullable<Json>
          parcel_dimensions: string | null
          parcel_weight_kg: number | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          carrier_handover_ref?: string | null
          created_at?: string
          exception_approved_by?: string | null
          exception_reason?: string | null
          handed_over_at?: string | null
          handed_over_by?: string | null
          id?: string
          order_id: string
          package_type?: string | null
          packing_checklist?: NonNullable<Json>
          parcel_dimensions?: string | null
          parcel_weight_kg?: number | null
          status?: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          carrier_handover_ref?: string | null
          created_at?: string
          exception_approved_by?: string | null
          exception_reason?: string | null
          handed_over_at?: string | null
          handed_over_by?: string | null
          id?: string
          order_id?: string
          package_type?: string | null
          packing_checklist?: NonNullable<Json>
          parcel_dimensions?: string | null
          parcel_weight_kg?: number | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fulfillment_tasks_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_cards: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          initial_balance_tnd: number
          is_active: boolean
          recipient_email: string | null
          recipient_name: string | null
          remaining_balance_tnd: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          initial_balance_tnd: number
          is_active?: boolean
          recipient_email?: string | null
          recipient_name?: string | null
          remaining_balance_tnd: number
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          initial_balance_tnd?: number
          is_active?: boolean
          recipient_email?: string | null
          recipient_name?: string | null
          remaining_balance_tnd?: number
        }
        Relationships: []
      }
      gift_rules: {
        Row: {
          created_at: string
          ends_at: string | null
          gift_variant_id: string
          id: string
          is_active: boolean
          max_redemptions: number | null
          min_order_tnd: number
          name_ar: string
          name_fr: string
          redemptions_count: number
          starts_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ends_at?: string | null
          gift_variant_id: string
          id?: string
          is_active?: boolean
          max_redemptions?: number | null
          min_order_tnd?: number
          name_ar: string
          name_fr: string
          redemptions_count?: number
          starts_at?: string | null
        }
        Update: {
          created_at?: string
          ends_at?: string | null
          gift_variant_id?: string
          id?: string
          is_active?: boolean
          max_redemptions?: number | null
          min_order_tnd?: number
          name_ar?: string
          name_fr?: string
          redemptions_count?: number
          starts_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "gift_rules_gift_variant_id_fkey"
            columns: ["gift_variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      google_integration_settings: {
        Row: {
          ga4_measurement_id: string | null
          google_enabled: boolean
          google_site_verification: string | null
          gtm_container_id: string | null
          id: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          ga4_measurement_id?: string | null
          google_enabled?: boolean
          google_site_verification?: string | null
          gtm_container_id?: string | null
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          ga4_measurement_id?: string | null
          google_enabled?: boolean
          google_site_verification?: string | null
          gtm_container_id?: string | null
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      homepage_drafts: {
        Row: {
          patch: NonNullable<Json>
          section_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          patch: NonNullable<Json>
          section_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          patch?: NonNullable<Json>
          section_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "homepage_drafts_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: true
            referencedRelation: "homepage_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      homepage_section_versions: {
        Row: {
          id: number
          saved_at: string
          saved_by: string | null
          section_id: string
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id?: never
          saved_at?: string
          saved_by?: string | null
          section_id: string
          snapshot: NonNullable<Json>
        }
        Update: {
          id?: never
          saved_at?: string
          saved_by?: string | null
          section_id?: string
          snapshot?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "homepage_section_versions_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "homepage_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      homepage_sections: {
        Row: {
          config: NonNullable<Json>
          display_order: number
          id: string
          is_enabled: boolean
          section_key: string
          subtitle_ar: string | null
          subtitle_fr: string | null
          title_ar: string
          title_fr: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          display_order?: number
          id?: string
          is_enabled?: boolean
          section_key: string
          subtitle_ar?: string | null
          subtitle_fr?: string | null
          title_ar: string
          title_fr: string
          updated_at?: string
        }
        Update: {
          config?: NonNullable<Json>
          display_order?: number
          id?: string
          is_enabled?: boolean
          section_key?: string
          subtitle_ar?: string | null
          subtitle_fr?: string | null
          title_ar?: string
          title_fr?: string
          updated_at?: string
        }
        Relationships: []
      }
      import_expenses: {
        Row: {
          amount_foreign: number
          amount_tnd: number
          created_at: string
          currency: string
          estimated_tnd: number | null
          exchange_rate: number
          expense_type: string
          id: string
          label: string
          shipment_id: string
          variance_note: string | null
        }
        ComputedFields: never
        Insert: {
          amount_foreign: number
          amount_tnd: number
          created_at?: string
          currency?: string
          estimated_tnd?: number | null
          exchange_rate?: number
          expense_type: string
          id?: string
          label: string
          shipment_id: string
          variance_note?: string | null
        }
        Update: {
          amount_foreign?: number
          amount_tnd?: number
          created_at?: string
          currency?: string
          estimated_tnd?: number | null
          exchange_rate?: number
          expense_type?: string
          id?: string
          label?: string
          shipment_id?: string
          variance_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "import_expenses_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "import_shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      import_shipments: {
        Row: {
          actual_arrival: string | null
          allocation_method: string
          created_at: string
          created_by: string | null
          destination_city: string
          estimated_arrival: string | null
          estimated_expenses_tnd: number
          id: string
          notes: string | null
          origin_country: string
          purchase_order_id: string | null
          reference: string
          shipped_at: string | null
          shipping_company: string | null
          status: string
          supplier_id: string | null
          total_expenses_tnd: number
          tracking_number: string | null
          transport_method: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_arrival?: string | null
          allocation_method?: string
          created_at?: string
          created_by?: string | null
          destination_city?: string
          estimated_arrival?: string | null
          estimated_expenses_tnd?: number
          id?: string
          notes?: string | null
          origin_country?: string
          purchase_order_id?: string | null
          reference: string
          shipped_at?: string | null
          shipping_company?: string | null
          status?: string
          supplier_id?: string | null
          total_expenses_tnd?: number
          tracking_number?: string | null
          transport_method?: string
          updated_at?: string
        }
        Update: {
          actual_arrival?: string | null
          allocation_method?: string
          created_at?: string
          created_by?: string | null
          destination_city?: string
          estimated_arrival?: string | null
          estimated_expenses_tnd?: number
          id?: string
          notes?: string | null
          origin_country?: string
          purchase_order_id?: string | null
          reference?: string
          shipped_at?: string | null
          shipping_company?: string | null
          status?: string
          supplier_id?: string | null
          total_expenses_tnd?: number
          tracking_number?: string | null
          transport_method?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_shipments_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_shipments_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      influencer_partners: {
        Row: {
          commission_pct: number
          created_at: string
          created_by: string | null
          fixed_fee_tnd: number
          handle: string
          id: string
          is_active: boolean
          name: string
          notes: string | null
          paid_commission_tnd: number
          phone: string | null
          platform: string
          promo_code: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          commission_pct?: number
          created_at?: string
          created_by?: string | null
          fixed_fee_tnd?: number
          handle: string
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          paid_commission_tnd?: number
          phone?: string | null
          platform?: string
          promo_code: string
          updated_at?: string
        }
        Update: {
          commission_pct?: number
          created_at?: string
          created_by?: string | null
          fixed_fee_tnd?: number
          handle?: string
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          paid_commission_tnd?: number
          phone?: string | null
          platform?: string
          promo_code?: string
          updated_at?: string
        }
        Relationships: []
      }
      installment_partners: {
        Row: {
          annual_rate_pct: number
          category_ids: string[] | null
          conditions_ar: string | null
          conditions_fr: string | null
          created_at: string
          durations_months: number[]
          has_signed_convention: boolean
          id: string
          is_active: boolean
          logo_url: string | null
          min_amount_tnd: number
          name: string
        }
        ComputedFields: never
        Insert: {
          annual_rate_pct?: number
          category_ids?: string[] | null
          conditions_ar?: string | null
          conditions_fr?: string | null
          created_at?: string
          durations_months?: number[]
          has_signed_convention?: boolean
          id?: string
          is_active?: boolean
          logo_url?: string | null
          min_amount_tnd?: number
          name: string
        }
        Update: {
          annual_rate_pct?: number
          category_ids?: string[] | null
          conditions_ar?: string | null
          conditions_fr?: string | null
          created_at?: string
          durations_months?: number[]
          has_signed_convention?: boolean
          id?: string
          is_active?: boolean
          logo_url?: string | null
          min_amount_tnd?: number
          name?: string
        }
        Relationships: []
      }
      inventory: {
        Row: {
          available: number
          damaged: number
          incoming: number
          low_stock_threshold: number
          reserved: number
          updated_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          available?: number
          damaged?: number
          incoming?: number
          low_stock_threshold?: number
          reserved?: number
          updated_at?: string
          variant_id: string
        }
        Update: {
          available?: number
          damaged?: number
          incoming?: number
          low_stock_threshold?: number
          reserved?: number
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: true
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_count_lines: {
        Row: {
          applied: boolean
          count_id: string
          counted_qty: number | null
          expected_qty: number
          id: string
          reason: string | null
          variance_qty: number | null
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          applied?: boolean
          count_id: string
          counted_qty?: number | null
          expected_qty?: number
          id?: string
          reason?: string | null
          variance_qty?: never
          variant_id: string
        }
        Update: {
          applied?: boolean
          count_id?: string
          counted_qty?: number | null
          expected_qty?: number
          id?: string
          reason?: string | null
          variance_qty?: never
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_count_lines_count_id_fkey"
            columns: ["count_id"]
            isOneToOne: false
            referencedRelation: "inventory_counts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_count_lines_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_counts: {
        Row: {
          count_type: string
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          reference: string
          status: string
          validated_at: string | null
          validated_by: string | null
        }
        ComputedFields: never
        Insert: {
          count_type?: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          reference: string
          status?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Update: {
          count_type?: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          reference?: string
          status?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Relationships: []
      }
      inventory_movements: {
        Row: {
          created_at: string
          created_by: string | null
          from_bucket: string | null
          id: string
          movement_type: Database["public"]["Enums"]["movement_type"]
          order_id: string | null
          quantity: number
          reason: string | null
          return_id: string | null
          sku: string | null
          to_bucket: string | null
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          from_bucket?: string | null
          id?: string
          movement_type: Database["public"]["Enums"]["movement_type"]
          order_id?: string | null
          quantity: number
          reason?: string | null
          return_id?: string | null
          sku?: string | null
          to_bucket?: string | null
          variant_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          from_bucket?: string | null
          id?: string
          movement_type?: Database["public"]["Enums"]["movement_type"]
          order_id?: string | null
          quantity?: number
          reason?: string | null
          return_id?: string | null
          sku?: string | null
          to_bucket?: string | null
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      landed_cost_allocations: {
        Row: {
          allocated_expenses_tnd: number
          allocation_method: string
          base_purchase_tnd: number
          calculated_at: string
          id: string
          product_id: string
          purchase_order_item_id: string
          quantity: number
          shipment_id: string
          total_landed_tnd: number
          unit_landed_cost_tnd: number
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          allocated_expenses_tnd: number
          allocation_method: string
          base_purchase_tnd: number
          calculated_at?: string
          id?: string
          product_id: string
          purchase_order_item_id: string
          quantity: number
          shipment_id: string
          total_landed_tnd: number
          unit_landed_cost_tnd: number
          variant_id: string
        }
        Update: {
          allocated_expenses_tnd?: number
          allocation_method?: string
          base_purchase_tnd?: number
          calculated_at?: string
          id?: string
          product_id?: string
          purchase_order_item_id?: string
          quantity?: number
          shipment_id?: string
          total_landed_tnd?: number
          unit_landed_cost_tnd?: number
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "landed_cost_allocations_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "landed_cost_allocations_purchase_order_item_id_fkey"
            columns: ["purchase_order_item_id"]
            isOneToOne: false
            referencedRelation: "purchase_order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "landed_cost_allocations_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "import_shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "landed_cost_allocations_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_moderation_history: {
        Row: {
          action: Database["public"]["Enums"]["moderation_action"]
          actor_id: string | null
          created_at: string
          id: string
          note: string | null
          product_id: string
        }
        ComputedFields: never
        Insert: {
          action: Database["public"]["Enums"]["moderation_action"]
          actor_id?: string | null
          created_at?: string
          id?: string
          note?: string | null
          product_id: string
        }
        Update: {
          action?: Database["public"]["Enums"]["moderation_action"]
          actor_id?: string | null
          created_at?: string
          id?: string
          note?: string | null
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_moderation_history_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_accounts: {
        Row: {
          lifetime_points: number
          points_balance: number
          referral_code: string
          referred_by_user_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          lifetime_points?: number
          points_balance?: number
          referral_code: string
          referred_by_user_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          lifetime_points?: number
          points_balance?: number
          referral_code?: string
          referred_by_user_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      loyalty_transactions: {
        Row: {
          created_at: string
          id: string
          order_id: string | null
          points_delta: number
          reason: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          order_id?: string | null
          points_delta: number
          reason: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          order_id?: string | null
          points_delta?: number
          reason?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_transactions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_campaigns: {
        Row: {
          budget_tnd: number
          campaign_type: string
          channel: string
          clicks: number
          conversions: number
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: string
          impressions: number
          landing_accent: string | null
          landing_image_url: string | null
          landing_product_ids: string[]
          landing_slug: string | null
          landing_text_ar: string | null
          landing_text_fr: string | null
          landing_title_ar: string | null
          landing_title_fr: string | null
          name: string
          notes: string | null
          revenue_tnd: number
          spend_tnd: number
          starts_at: string | null
          status: string
          target_segment: string | null
          updated_at: string
          utm_campaign: string | null
        }
        ComputedFields: never
        Insert: {
          budget_tnd?: number
          campaign_type?: string
          channel?: string
          clicks?: number
          conversions?: number
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          impressions?: number
          landing_accent?: string | null
          landing_image_url?: string | null
          landing_product_ids?: string[]
          landing_slug?: string | null
          landing_text_ar?: string | null
          landing_text_fr?: string | null
          landing_title_ar?: string | null
          landing_title_fr?: string | null
          name: string
          notes?: string | null
          revenue_tnd?: number
          spend_tnd?: number
          starts_at?: string | null
          status?: string
          target_segment?: string | null
          updated_at?: string
          utm_campaign?: string | null
        }
        Update: {
          budget_tnd?: number
          campaign_type?: string
          channel?: string
          clicks?: number
          conversions?: number
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          impressions?: number
          landing_accent?: string | null
          landing_image_url?: string | null
          landing_product_ids?: string[]
          landing_slug?: string | null
          landing_text_ar?: string | null
          landing_text_fr?: string | null
          landing_title_ar?: string | null
          landing_title_fr?: string | null
          name?: string
          notes?: string | null
          revenue_tnd?: number
          spend_tnd?: number
          starts_at?: string | null
          status?: string
          target_segment?: string | null
          updated_at?: string
          utm_campaign?: string | null
        }
        Relationships: []
      }
      media_meta: {
        Row: {
          alt_ar: string | null
          alt_fr: string | null
          path: string
          rights: string | null
          tags: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alt_ar?: string | null
          alt_fr?: string | null
          path: string
          rights?: string | null
          tags?: string[]
          updated_at?: string
        }
        Update: {
          alt_ar?: string | null
          alt_fr?: string | null
          path?: string
          rights?: string | null
          tags?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      merchandising_rules: {
        Row: {
          action: string
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: string
          product_id: string
          reason: string
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          product_id: string
          reason: string
          starts_at?: string
        }
        Update: {
          action?: string
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          product_id?: string
          reason?: string
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "merchandising_rules_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      messaging_provider_settings: {
        Row: {
          id: number
          sms_api_key: string | null
          sms_enabled: boolean
          sms_provider: string
          sms_sender_id: string | null
          updated_at: string
          updated_by: string | null
          whatsapp_access_token: string | null
          whatsapp_business_account_id: string | null
          whatsapp_enabled: boolean
          whatsapp_phone_number_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: number
          sms_api_key?: string | null
          sms_enabled?: boolean
          sms_provider?: string
          sms_sender_id?: string | null
          updated_at?: string
          updated_by?: string | null
          whatsapp_access_token?: string | null
          whatsapp_business_account_id?: string | null
          whatsapp_enabled?: boolean
          whatsapp_phone_number_id?: string | null
        }
        Update: {
          id?: number
          sms_api_key?: string | null
          sms_enabled?: boolean
          sms_provider?: string
          sms_sender_id?: string | null
          updated_at?: string
          updated_by?: string | null
          whatsapp_access_token?: string | null
          whatsapp_business_account_id?: string | null
          whatsapp_enabled?: boolean
          whatsapp_phone_number_id?: string | null
        }
        Relationships: []
      }
      meta_events_log: {
        Row: {
          created_at: string
          currency: string
          error_message: string | null
          event_id: string
          event_name: string
          id: string
          source: string
          status: string
          value_tnd: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string
          error_message?: string | null
          event_id: string
          event_name: string
          id?: string
          source?: string
          status?: string
          value_tnd?: number | null
        }
        Update: {
          created_at?: string
          currency?: string
          error_message?: string | null
          event_id?: string
          event_name?: string
          id?: string
          source?: string
          status?: string
          value_tnd?: number | null
        }
        Relationships: []
      }
      meta_integration_settings: {
        Row: {
          ad_account_id: string | null
          capi_access_token: string | null
          capi_enabled: boolean
          catalog_id: string | null
          connection_status: string
          id: boolean
          last_error: string | null
          last_sync_at: string | null
          pixel_enabled: boolean
          pixel_id: string | null
          test_event_code: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          ad_account_id?: string | null
          capi_access_token?: string | null
          capi_enabled?: boolean
          catalog_id?: string | null
          connection_status?: string
          id?: boolean
          last_error?: string | null
          last_sync_at?: string | null
          pixel_enabled?: boolean
          pixel_id?: string | null
          test_event_code?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          ad_account_id?: string | null
          capi_access_token?: string | null
          capi_enabled?: boolean
          catalog_id?: string | null
          connection_status?: string
          id?: boolean
          last_error?: string | null
          last_sync_at?: string | null
          pixel_enabled?: boolean
          pixel_id?: string | null
          test_event_code?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      nav_links: {
        Row: {
          created_at: string
          display_order: number
          href: string
          id: string
          is_active: boolean
          label_ar: string
          label_fr: string
          location: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          href: string
          id?: string
          is_active?: boolean
          label_ar: string
          label_fr: string
          location: string
        }
        Update: {
          created_at?: string
          display_order?: number
          href?: string
          id?: string
          is_active?: boolean
          label_ar?: string
          label_fr?: string
          location?: string
        }
        Relationships: []
      }
      newsletter_subscribers: {
        Row: {
          email: string
          id: string
          is_subscribed: boolean
          locale: string
          subscribed_at: string
          unsubscribed_at: string | null
        }
        ComputedFields: never
        Insert: {
          email: string
          id?: string
          is_subscribed?: boolean
          locale?: string
          subscribed_at?: string
          unsubscribed_at?: string | null
        }
        Update: {
          email?: string
          id?: string
          is_subscribed?: boolean
          locale?: string
          subscribed_at?: string
          unsubscribed_at?: string | null
        }
        Relationships: []
      }
      notification_outbox: {
        Row: {
          attempts: number
          channel: string
          created_at: string
          dedupe_key: string
          event: string
          id: string
          last_error: string | null
          locked_at: string | null
          next_attempt_at: string
          order_id: string | null
          payload: NonNullable<Json>
          recipient: string
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          channel: string
          created_at?: string
          dedupe_key: string
          event: string
          id?: string
          last_error?: string | null
          locked_at?: string | null
          next_attempt_at?: string
          order_id?: string | null
          payload?: NonNullable<Json>
          recipient: string
          sent_at?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          channel?: string
          created_at?: string
          dedupe_key?: string
          event?: string
          id?: string
          last_error?: string | null
          locked_at?: string | null
          next_attempt_at?: string
          order_id?: string | null
          payload?: NonNullable<Json>
          recipient?: string
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_outbox_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_templates: {
        Row: {
          body_ar: string
          body_fr: string
          channel: string
          event_key: string
          is_active: boolean
          name_ar: string
          name_fr: string
          subject_ar: string
          subject_fr: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body_ar: string
          body_fr: string
          channel?: string
          event_key: string
          is_active?: boolean
          name_ar: string
          name_fr: string
          subject_ar: string
          subject_fr: string
          updated_at?: string
        }
        Update: {
          body_ar?: string
          body_fr?: string
          channel?: string
          event_key?: string
          is_active?: boolean
          name_ar?: string
          name_fr?: string
          subject_ar?: string
          subject_fr?: string
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          body_ar: string | null
          channel: string
          created_at: string
          event_key: string | null
          id: string
          link: string | null
          read_at: string | null
          status: string
          title: string
          title_ar: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          body_ar?: string | null
          channel?: string
          created_at?: string
          event_key?: string | null
          id?: string
          link?: string | null
          read_at?: string | null
          status?: string
          title: string
          title_ar?: string | null
          user_id: string
        }
        Update: {
          body?: string | null
          body_ar?: string | null
          channel?: string
          created_at?: string
          event_key?: string | null
          id?: string
          link?: string | null
          read_at?: string | null
          status?: string
          title?: string
          title_ar?: string | null
          user_id?: string
        }
        Relationships: []
      }
      operating_expenses: {
        Row: {
          amount_tnd: number
          approval_status: string
          approved_at: string | null
          approved_by: string | null
          category: string
          created_at: string
          created_by: string | null
          expense_date: string
          id: string
          label: string
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          amount_tnd: number
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          category: string
          created_at?: string
          created_by?: string | null
          expense_date?: string
          id?: string
          label: string
          notes?: string | null
        }
        Update: {
          amount_tnd?: number
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          expense_date?: string
          id?: string
          label?: string
          notes?: string | null
        }
        Relationships: []
      }
      ops_incidents: {
        Row: {
          assigned_to: string | null
          category: string
          comments: NonNullable<Json>
          created_at: string
          dedupe_key: string | null
          details: NonNullable<Json>
          id: string
          resolved_at: string | null
          resolved_by: string | null
          severity: string
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          category: string
          comments?: NonNullable<Json>
          created_at?: string
          dedupe_key?: string | null
          details?: NonNullable<Json>
          id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          status?: string
          title: string
        }
        Update: {
          assigned_to?: string | null
          category?: string
          comments?: NonNullable<Json>
          created_at?: string
          dedupe_key?: string | null
          details?: NonNullable<Json>
          id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          status?: string
          title?: string
        }
        Relationships: []
      }
      order_attribution: {
        Row: {
          campaign: string | null
          created_at: string
          medium: string | null
          order_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          campaign?: string | null
          created_at?: string
          medium?: string | null
          order_id: string
          source: string
        }
        Update: {
          campaign?: string | null
          created_at?: string
          medium?: string | null
          order_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_attribution_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_batch_allocations: {
        Row: {
          batch_id: string | null
          created_at: string
          id: string
          order_id: string
          order_item_id: string
          origin_type: string
          quantity: number
          released_at: string | null
          unit_cost_tnd: number
          valuation_method: string
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          created_at?: string
          id?: string
          order_id: string
          order_item_id: string
          origin_type?: string
          quantity: number
          released_at?: string | null
          unit_cost_tnd?: number
          valuation_method?: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          id?: string
          order_id?: string
          order_item_id?: string
          origin_type?: string
          quantity?: number
          released_at?: string | null
          unit_cost_tnd?: number
          valuation_method?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_batch_allocations_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "stock_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_batch_allocations_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_batch_allocations_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
        ]
      }
      order_contact_attempts: {
        Row: {
          channel: string
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          order_id: string
          outcome: string
          reason_code: string | null
        }
        ComputedFields: never
        Insert: {
          channel?: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          order_id: string
          outcome: string
          reason_code?: string | null
        }
        Update: {
          channel?: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          order_id?: string
          outcome?: string
          reason_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_contact_attempts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          bundle_id: string | null
          commission_amount: number
          commission_rate: number
          discount_amount: number
          id: string
          image_url: string | null
          is_gift: boolean
          line_total: number
          order_id: string
          product_id: string | null
          product_name: string
          quantity: number
          seller_group_id: string | null
          seller_id: string | null
          sku: string
          unit_cost: number
          unit_price: number
          variant_id: string
          variant_label: string | null
        }
        ComputedFields: never
        Insert: {
          bundle_id?: string | null
          commission_amount?: number
          commission_rate?: number
          discount_amount?: number
          id?: string
          image_url?: string | null
          is_gift?: boolean
          line_total: number
          order_id: string
          product_id?: string | null
          product_name: string
          quantity: number
          seller_group_id?: string | null
          seller_id?: string | null
          sku: string
          unit_cost?: number
          unit_price: number
          variant_id: string
          variant_label?: string | null
        }
        Update: {
          bundle_id?: string | null
          commission_amount?: number
          commission_rate?: number
          discount_amount?: number
          id?: string
          image_url?: string | null
          is_gift?: boolean
          line_total?: number
          order_id?: string
          product_id?: string | null
          product_name?: string
          quantity?: number
          seller_group_id?: string | null
          seller_id?: string | null
          sku?: string
          unit_cost?: number
          unit_price?: number
          variant_id?: string
          variant_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_bundle_id_fkey"
            columns: ["bundle_id"]
            isOneToOne: false
            referencedRelation: "product_bundles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_seller_group_id_fkey"
            columns: ["seller_group_id"]
            isOneToOne: false
            referencedRelation: "seller_order_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_seller_group_id_fkey"
            columns: ["seller_group_id"]
            isOneToOne: false
            referencedRelation: "seller_orders_view"
            referencedColumns: ["seller_group_id"]
          },
          {
            foreignKeyName: "order_items_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "public_seller_shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "seller_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_notes: {
        Row: {
          author_id: string
          created_at: string
          id: string
          note: string
          order_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string
          created_at?: string
          id?: string
          note: string
          order_id: string
        }
        Update: {
          author_id?: string
          created_at?: string
          id?: string
          note?: string
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_notes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_state_events: {
        Row: {
          actor_id: string | null
          created_at: string
          domain: string
          from_state: string
          id: string
          idempotency_key: string | null
          metadata: NonNullable<Json>
          order_id: string
          reason: string | null
          source: string
          to_state: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          domain: string
          from_state: string
          id?: string
          idempotency_key?: string | null
          metadata?: NonNullable<Json>
          order_id: string
          reason?: string | null
          source?: string
          to_state: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          domain?: string
          from_state?: string
          id?: string
          idempotency_key?: string | null
          metadata?: NonNullable<Json>
          order_id?: string
          reason?: string | null
          source?: string
          to_state?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_state_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_status_history: {
        Row: {
          changed_by: string | null
          created_at: string
          from_status: Database["public"]["Enums"]["order_status"] | null
          id: string
          note: string | null
          order_id: string
          to_status: Database["public"]["Enums"]["order_status"]
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["order_status"] | null
          id?: string
          note?: string | null
          order_id: string
          to_status: Database["public"]["Enums"]["order_status"]
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["order_status"] | null
          id?: string
          note?: string | null
          order_id?: string
          to_status?: Database["public"]["Enums"]["order_status"]
        }
        Relationships: [
          {
            foreignKeyName: "order_status_history_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          address: string
          archived_at: string | null
          b2b_account_id: string | null
          b2b_due_date: string | null
          cancelled_at: string | null
          channel: string
          city: string
          collection_state: string
          confirmed_at: string | null
          created_at: string
          customer_name: string
          delivered_at: string | null
          delivery_fee: number
          delivery_mode: string
          delivery_zone_id: string | null
          discount_total: number
          email: string | null
          estimated_dispatch_at: string | null
          gift_card_amount: number
          gift_card_id: string | null
          has_seller_items: boolean
          id: string
          idempotency_key: string | null
          instructions: string | null
          items_signature: string | null
          locale: string | null
          loyalty_discount: number
          loyalty_points_used: number
          order_state: string
          payment_method: string
          payment_status: Database["public"]["Enums"]["payment_status"]
          phone: string
          pickup_expires_at: string | null
          pickup_ready_at: string | null
          pickup_warehouse_id: string | null
          pickup_wh_reserved: boolean
          promised_dispatch_date: string | null
          promo_code: string | null
          promotion_id: string | null
          reference: string
          shipment_state: string
          shipped_at: string | null
          split_from_order_id: string | null
          stamp_duty: number
          status: Database["public"]["Enums"]["order_status"]
          stock_state: Database["public"]["Enums"]["stock_state"]
          subtotal: number
          total: number
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          address: string
          archived_at?: string | null
          b2b_account_id?: string | null
          b2b_due_date?: string | null
          cancelled_at?: string | null
          channel?: string
          city: string
          collection_state?: string
          confirmed_at?: string | null
          created_at?: string
          customer_name: string
          delivered_at?: string | null
          delivery_fee?: number
          delivery_mode?: string
          delivery_zone_id?: string | null
          discount_total?: number
          email?: string | null
          estimated_dispatch_at?: string | null
          gift_card_amount?: number
          gift_card_id?: string | null
          has_seller_items?: boolean
          id?: string
          idempotency_key?: string | null
          instructions?: string | null
          items_signature?: string | null
          locale?: string | null
          loyalty_discount?: number
          loyalty_points_used?: number
          order_state?: string
          payment_method?: string
          payment_status?: Database["public"]["Enums"]["payment_status"]
          phone: string
          pickup_expires_at?: string | null
          pickup_ready_at?: string | null
          pickup_warehouse_id?: string | null
          pickup_wh_reserved?: boolean
          promised_dispatch_date?: string | null
          promo_code?: string | null
          promotion_id?: string | null
          reference: string
          shipment_state?: string
          shipped_at?: string | null
          split_from_order_id?: string | null
          stamp_duty?: number
          status?: Database["public"]["Enums"]["order_status"]
          stock_state?: Database["public"]["Enums"]["stock_state"]
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          address?: string
          archived_at?: string | null
          b2b_account_id?: string | null
          b2b_due_date?: string | null
          cancelled_at?: string | null
          channel?: string
          city?: string
          collection_state?: string
          confirmed_at?: string | null
          created_at?: string
          customer_name?: string
          delivered_at?: string | null
          delivery_fee?: number
          delivery_mode?: string
          delivery_zone_id?: string | null
          discount_total?: number
          email?: string | null
          estimated_dispatch_at?: string | null
          gift_card_amount?: number
          gift_card_id?: string | null
          has_seller_items?: boolean
          id?: string
          idempotency_key?: string | null
          instructions?: string | null
          items_signature?: string | null
          locale?: string | null
          loyalty_discount?: number
          loyalty_points_used?: number
          order_state?: string
          payment_method?: string
          payment_status?: Database["public"]["Enums"]["payment_status"]
          phone?: string
          pickup_expires_at?: string | null
          pickup_ready_at?: string | null
          pickup_warehouse_id?: string | null
          pickup_wh_reserved?: boolean
          promised_dispatch_date?: string | null
          promo_code?: string | null
          promotion_id?: string | null
          reference?: string
          shipment_state?: string
          shipped_at?: string | null
          split_from_order_id?: string | null
          stamp_duty?: number
          status?: Database["public"]["Enums"]["order_status"]
          stock_state?: Database["public"]["Enums"]["stock_state"]
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_b2b_account_id_fkey"
            columns: ["b2b_account_id"]
            isOneToOne: false
            referencedRelation: "b2b_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_delivery_zone_id_fkey"
            columns: ["delivery_zone_id"]
            isOneToOne: false
            referencedRelation: "delivery_zones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_gift_card_id_fkey"
            columns: ["gift_card_id"]
            isOneToOne: false
            referencedRelation: "gift_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_pickup_warehouse_id_fkey"
            columns: ["pickup_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_promotion_id_fkey"
            columns: ["promotion_id"]
            isOneToOne: false
            referencedRelation: "promotions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_split_from_order_id_fkey"
            columns: ["split_from_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_gateway_settings: {
        Row: {
          api_key: string | null
          display_name: string
          is_enabled: boolean
          merchant_or_wallet_id: string | null
          mode: string
          provider_code: string
          updated_at: string
          updated_by: string | null
          webhook_secret: string | null
        }
        ComputedFields: never
        Insert: {
          api_key?: string | null
          display_name: string
          is_enabled?: boolean
          merchant_or_wallet_id?: string | null
          mode?: string
          provider_code: string
          updated_at?: string
          updated_by?: string | null
          webhook_secret?: string | null
        }
        Update: {
          api_key?: string | null
          display_name?: string
          is_enabled?: boolean
          merchant_or_wallet_id?: string | null
          mode?: string
          provider_code?: string
          updated_at?: string
          updated_by?: string | null
          webhook_secret?: string | null
        }
        Relationships: []
      }
      phone_otps: {
        Row: {
          attempts: number
          code_hash: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          phone: string
          proof_token: string | null
          salt: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          phone: string
          proof_token?: string | null
          salt: string
          verified_at?: string | null
        }
        Update: {
          attempts?: number
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          phone?: string
          proof_token?: string | null
          salt?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      preorders: {
        Row: {
          address: string
          city: string
          created_at: string
          customer_name: string
          email: string | null
          id: string
          order_id: string | null
          phone: string
          quantity: number
          status: string
          user_id: string | null
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          address: string
          city: string
          created_at?: string
          customer_name: string
          email?: string | null
          id?: string
          order_id?: string | null
          phone: string
          quantity: number
          status?: string
          user_id?: string | null
          variant_id: string
        }
        Update: {
          address?: string
          city?: string
          created_at?: string
          customer_name?: string
          email?: string | null
          id?: string
          order_id?: string | null
          phone?: string
          quantity?: number
          status?: string
          user_id?: string | null
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "preorders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "preorders_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      price_changes: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          changed_at: string
          changed_by: string | null
          id: string
          new_price: number
          new_promo_price: number | null
          old_price: number
          old_promo_price: number | null
          reason: string | null
          sku: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_price: number
          new_promo_price?: number | null
          old_price: number
          old_promo_price?: number | null
          reason?: string | null
          sku: string
          variant_id: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_price?: number
          new_promo_price?: number | null
          old_price?: number
          old_promo_price?: number | null
          reason?: string | null
          sku?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_changes_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      price_floor_approvals: {
        Row: {
          created_at: string
          field: string
          floor_price: number
          id: string
          product_id: string
          reason: string
          requested_by: string | null
          requested_price: number
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          field?: string
          floor_price: number
          id?: string
          product_id: string
          reason: string
          requested_by?: string | null
          requested_price: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          variant_id?: string | null
        }
        Update: {
          created_at?: string
          field?: string
          floor_price?: number
          id?: string
          product_id?: string
          reason?: string
          requested_by?: string | null
          requested_price?: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "price_floor_approvals_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_floor_approvals_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      price_floor_settings: {
        Row: {
          id: boolean
          margin_pct: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          margin_pct?: number
          updated_at?: string
        }
        Update: {
          id?: boolean
          margin_pct?: number
          updated_at?: string
        }
        Relationships: []
      }
      product_attribute_values: {
        Row: {
          attribute_id: string
          id: string
          option_id: string | null
          product_id: string
          value_boolean: boolean | null
          value_date: string | null
          value_json: Json | null
          value_number: number | null
          value_text: string | null
        }
        ComputedFields: never
        Insert: {
          attribute_id: string
          id?: string
          option_id?: string | null
          product_id: string
          value_boolean?: boolean | null
          value_date?: string | null
          value_json?: Json | null
          value_number?: number | null
          value_text?: string | null
        }
        Update: {
          attribute_id?: string
          id?: string
          option_id?: string | null
          product_id?: string
          value_boolean?: boolean | null
          value_date?: string | null
          value_json?: Json | null
          value_number?: number | null
          value_text?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_attribute_values_attribute_id_fkey"
            columns: ["attribute_id"]
            isOneToOne: false
            referencedRelation: "category_attributes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_attribute_values_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "category_attribute_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_attribute_values_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_bundles: {
        Row: {
          bundle_price_tnd: number
          compare_price_tnd: number
          created_at: string
          description_fr: string | null
          ends_at: string | null
          id: string
          is_active: boolean
          name_ar: string
          name_fr: string
          product_ids: string[]
          starts_at: string | null
        }
        ComputedFields: never
        Insert: {
          bundle_price_tnd: number
          compare_price_tnd: number
          created_at?: string
          description_fr?: string | null
          ends_at?: string | null
          id?: string
          is_active?: boolean
          name_ar: string
          name_fr: string
          product_ids?: string[]
          starts_at?: string | null
        }
        Update: {
          bundle_price_tnd?: number
          compare_price_tnd?: number
          created_at?: string
          description_fr?: string | null
          ends_at?: string | null
          id?: string
          is_active?: boolean
          name_ar?: string
          name_fr?: string
          product_ids?: string[]
          starts_at?: string | null
        }
        Relationships: []
      }
      product_images: {
        Row: {
          alt: string | null
          created_at: string
          id: string
          position: number
          product_id: string
          storage_path: string | null
          url: string
        }
        ComputedFields: never
        Insert: {
          alt?: string | null
          created_at?: string
          id?: string
          position?: number
          product_id: string
          storage_path?: string | null
          url: string
        }
        Update: {
          alt?: string | null
          created_at?: string
          id?: string
          position?: number
          product_id?: string
          storage_path?: string | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_import_batch_changes: {
        Row: {
          after_updated_at: string
          batch_id: string
          before: NonNullable<Json>
          created_at: string
          entity: string
          entity_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          after_updated_at?: string
          batch_id: string
          before: NonNullable<Json>
          created_at?: string
          entity: string
          entity_id: string
          id?: string
        }
        Update: {
          after_updated_at?: string
          batch_id?: string
          before?: NonNullable<Json>
          created_at?: string
          entity?: string
          entity_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_import_batch_changes_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "product_import_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      product_import_batches: {
        Row: {
          created_at: string
          created_by: string | null
          filename: string
          id: string
          rolled_back_at: string | null
          row_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          filename: string
          id?: string
          rolled_back_at?: string | null
          row_count?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          filename?: string
          id?: string
          rolled_back_at?: string | null
          row_count?: number
        }
        Relationships: []
      }
      product_private: {
        Row: {
          internal_notes: string | null
          product_id: string
          purchase_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          internal_notes?: string | null
          product_id: string
          purchase_price?: number
          updated_at?: string
        }
        Update: {
          internal_notes?: string | null
          product_id?: string
          purchase_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_private_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_search_index: {
        Row: {
          embedding: number[] | null
          model: string | null
          product_id: string
          search_text: string
          synonyms: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          embedding?: number[] | null
          model?: string | null
          product_id: string
          search_text?: string
          synonyms?: string[]
          updated_at?: string
        }
        Update: {
          embedding?: number[] | null
          model?: string | null
          product_id?: string
          search_text?: string
          synonyms?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_search_index_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_trade_profiles: {
        Row: {
          consumption_tax_pct: number
          cost_assumptions: NonNullable<Json>
          customs_duty_pct: number
          destination_country: string | null
          hs_code: string | null
          origin_country: string | null
          product_id: string
          trade_type: string
          updated_at: string
          updated_by: string | null
          vat_rate_pct: number | null
        }
        ComputedFields: never
        Insert: {
          consumption_tax_pct?: number
          cost_assumptions?: NonNullable<Json>
          customs_duty_pct?: number
          destination_country?: string | null
          hs_code?: string | null
          origin_country?: string | null
          product_id: string
          trade_type?: string
          updated_at?: string
          updated_by?: string | null
          vat_rate_pct?: number | null
        }
        Update: {
          consumption_tax_pct?: number
          cost_assumptions?: NonNullable<Json>
          customs_duty_pct?: number
          destination_country?: string | null
          hs_code?: string | null
          origin_country?: string | null
          product_id?: string
          trade_type?: string
          updated_at?: string
          updated_by?: string | null
          vat_rate_pct?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "product_trade_profiles_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          barcode: string | null
          combination_key: string
          created_at: string
          id: string
          is_active: boolean
          is_default: boolean
          position: number
          preorder_delay_ar: string | null
          preorder_delay_fr: string | null
          preorder_enabled: boolean
          price: number
          product_id: string
          promo_price: number | null
          sku: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          combination_key?: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          position?: number
          preorder_delay_ar?: string | null
          preorder_delay_fr?: string | null
          preorder_enabled?: boolean
          price: number
          product_id: string
          promo_price?: number | null
          sku: string
          updated_at?: string
        }
        Update: {
          barcode?: string | null
          combination_key?: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          position?: number
          preorder_delay_ar?: string | null
          preorder_delay_fr?: string | null
          preorder_enabled?: boolean
          price?: number
          product_id?: string
          promo_price?: number | null
          sku?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_views: {
        Row: {
          day: string
          product_id: string
          views: number
        }
        ComputedFields: never
        Insert: {
          day?: string
          product_id: string
          views?: number
        }
        Update: {
          day?: string
          product_id?: string
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_views_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          allow_stock_alert: boolean
          approved_at: string | null
          approved_by: string | null
          barcode: string | null
          boost_score: number
          boost_tier: string | null
          boosted_at: string | null
          boosted_until: string | null
          brand: string | null
          brand_id: string | null
          category_id: string
          condition: Database["public"]["Enums"]["listing_condition"] | null
          created_at: string
          description_ar: string | null
          description_fr: string | null
          dimensions_cm: string | null
          has_variants: boolean
          id: string
          import_batch_id: string | null
          is_boosted: boolean
          is_featured: boolean
          landed_cost: number | null
          model: string | null
          moderation_feedback: string | null
          name_ar: string | null
          name_fr: string
          price: number
          promo_price: number | null
          published_at: string | null
          rating_avg: number
          rating_count: number
          seller_id: string | null
          seo_description_ar: string | null
          seo_description_fr: string | null
          seo_title_ar: string | null
          seo_title_fr: string | null
          sku: string
          slug: string
          status: Database["public"]["Enums"]["product_status"]
          submitted_at: string | null
          supplier_lead_days: number | null
          updated_at: string
          video_url: string | null
          warranty: string | null
          warranty_months: number | null
          weight_grams: number | null
        }
        ComputedFields: never
        Insert: {
          allow_stock_alert?: boolean
          approved_at?: string | null
          approved_by?: string | null
          barcode?: string | null
          boost_score?: number
          boost_tier?: string | null
          boosted_at?: string | null
          boosted_until?: string | null
          brand?: string | null
          brand_id?: string | null
          category_id: string
          condition?: Database["public"]["Enums"]["listing_condition"] | null
          created_at?: string
          description_ar?: string | null
          description_fr?: string | null
          dimensions_cm?: string | null
          has_variants?: boolean
          id?: string
          import_batch_id?: string | null
          is_boosted?: boolean
          is_featured?: boolean
          landed_cost?: number | null
          model?: string | null
          moderation_feedback?: string | null
          name_ar?: string | null
          name_fr: string
          price: number
          promo_price?: number | null
          published_at?: string | null
          rating_avg?: number
          rating_count?: number
          seller_id?: string | null
          seo_description_ar?: string | null
          seo_description_fr?: string | null
          seo_title_ar?: string | null
          seo_title_fr?: string | null
          sku: string
          slug: string
          status?: Database["public"]["Enums"]["product_status"]
          submitted_at?: string | null
          supplier_lead_days?: number | null
          updated_at?: string
          video_url?: string | null
          warranty?: string | null
          warranty_months?: number | null
          weight_grams?: number | null
        }
        Update: {
          allow_stock_alert?: boolean
          approved_at?: string | null
          approved_by?: string | null
          barcode?: string | null
          boost_score?: number
          boost_tier?: string | null
          boosted_at?: string | null
          boosted_until?: string | null
          brand?: string | null
          brand_id?: string | null
          category_id?: string
          condition?: Database["public"]["Enums"]["listing_condition"] | null
          created_at?: string
          description_ar?: string | null
          description_fr?: string | null
          dimensions_cm?: string | null
          has_variants?: boolean
          id?: string
          import_batch_id?: string | null
          is_boosted?: boolean
          is_featured?: boolean
          landed_cost?: number | null
          model?: string | null
          moderation_feedback?: string | null
          name_ar?: string | null
          name_fr?: string
          price?: number
          promo_price?: number | null
          published_at?: string | null
          rating_avg?: number
          rating_count?: number
          seller_id?: string | null
          seo_description_ar?: string | null
          seo_description_fr?: string | null
          seo_title_ar?: string | null
          seo_title_fr?: string | null
          sku?: string
          slug?: string
          status?: Database["public"]["Enums"]["product_status"]
          submitted_at?: string | null
          supplier_lead_days?: number | null
          updated_at?: string
          video_url?: string | null
          warranty?: string | null
          warranty_months?: number | null
          weight_grams?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "products_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "public_seller_shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "seller_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          phone: string | null
          preferred_locale: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          phone?: string | null
          preferred_locale?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          phone?: string | null
          preferred_locale?: string
          updated_at?: string
        }
        Relationships: []
      }
      promotions: {
        Row: {
          badge_format: string
          category_id: string | null
          code: string
          created_at: string
          description: string | null
          ends_at: string | null
          id: string
          is_active: boolean
          max_uses: number | null
          max_uses_per_customer: number | null
          min_order_amount: number
          order_phone: string | null
          product_ids: string[] | null
          starts_at: string | null
          type: Database["public"]["Enums"]["promotion_type"]
          used_count: number
          value: number
        }
        ComputedFields: never
        Insert: {
          badge_format?: string
          category_id?: string | null
          code: string
          created_at?: string
          description?: string | null
          ends_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          max_uses_per_customer?: number | null
          min_order_amount?: number
          order_phone?: string | null
          product_ids?: string[] | null
          starts_at?: string | null
          type?: Database["public"]["Enums"]["promotion_type"]
          used_count?: number
          value: number
        }
        Update: {
          badge_format?: string
          category_id?: string | null
          code?: string
          created_at?: string
          description?: string | null
          ends_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          max_uses_per_customer?: number | null
          min_order_amount?: number
          order_phone?: string | null
          product_ids?: string[] | null
          starts_at?: string | null
          type?: Database["public"]["Enums"]["promotion_type"]
          used_count?: number
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "promotions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_order_items: {
        Row: {
          created_at: string
          id: string
          landed_unit_cost_tnd: number | null
          product_id: string
          product_name: string
          purchase_order_id: string
          quantity_ordered: number
          quantity_received: number
          sku: string
          unit_cost_foreign: number
          unit_volume_cm3: number
          unit_weight_grams: number
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          landed_unit_cost_tnd?: number | null
          product_id: string
          product_name: string
          purchase_order_id: string
          quantity_ordered: number
          quantity_received?: number
          sku: string
          unit_cost_foreign: number
          unit_volume_cm3?: number
          unit_weight_grams?: number
          variant_id: string
        }
        Update: {
          created_at?: string
          id?: string
          landed_unit_cost_tnd?: number | null
          product_id?: string
          product_name?: string
          purchase_order_id?: string
          quantity_ordered?: number
          quantity_received?: number
          sku?: string
          unit_cost_foreign?: number
          unit_volume_cm3?: number
          unit_weight_grams?: number
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_items_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          approval_note: string | null
          approved_at: string | null
          approved_by: string | null
          created_at: string
          created_by: string | null
          currency: string
          discount_foreign: number
          due_date: string | null
          exchange_rate: number
          expected_at: string | null
          id: string
          notes: string | null
          origin_type: string
          payment_status: string
          po_number: string
          status: string
          subtotal_foreign: number
          supplier_id: string
          total_foreign: number
          total_tnd: number
          updated_at: string
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          approval_note?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          discount_foreign?: number
          due_date?: string | null
          exchange_rate: number
          expected_at?: string | null
          id?: string
          notes?: string | null
          origin_type?: string
          payment_status?: string
          po_number: string
          status?: string
          subtotal_foreign?: number
          supplier_id: string
          total_foreign?: number
          total_tnd?: number
          updated_at?: string
          warehouse_id?: string | null
        }
        Update: {
          approval_note?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          discount_foreign?: number
          due_date?: string | null
          exchange_rate?: number
          expected_at?: string | null
          id?: string
          notes?: string | null
          origin_type?: string
          payment_status?: string
          po_number?: string
          status?: string
          subtotal_foreign?: number
          supplier_id?: string
          total_foreign?: number
          total_tnd?: number
          updated_at?: string
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limits: {
        Row: {
          hits: number
          key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          hits?: number
          key: string
          window_start?: string
        }
        Update: {
          hits?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      rbac_permissions: {
        Row: {
          code: string
          display_order: number
          label_ar: string
          label_fr: string
          module: string
        }
        ComputedFields: never
        Insert: {
          code: string
          display_order?: number
          label_ar: string
          label_fr: string
          module: string
        }
        Update: {
          code?: string
          display_order?: number
          label_ar?: string
          label_fr?: string
          module?: string
        }
        Relationships: []
      }
      rbac_role_permissions: {
        Row: {
          permission_code: string
          role_code: string
        }
        ComputedFields: never
        Insert: {
          permission_code: string
          role_code: string
        }
        Update: {
          permission_code?: string
          role_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "rbac_role_permissions_permission_code_fkey"
            columns: ["permission_code"]
            isOneToOne: false
            referencedRelation: "rbac_permissions"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "rbac_role_permissions_role_code_fkey"
            columns: ["role_code"]
            isOneToOne: false
            referencedRelation: "rbac_roles"
            referencedColumns: ["code"]
          },
        ]
      }
      rbac_roles: {
        Row: {
          code: string
          created_at: string
          description_ar: string
          description_fr: string
          display_order: number
          is_system: boolean
          name_ar: string
          name_fr: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description_ar: string
          description_fr: string
          display_order?: number
          is_system?: boolean
          name_ar: string
          name_fr: string
        }
        Update: {
          code?: string
          created_at?: string
          description_ar?: string
          description_fr?: string
          display_order?: number
          is_system?: boolean
          name_ar?: string
          name_fr?: string
        }
        Relationships: []
      }
      recommendation_block_events: {
        Row: {
          block_key: string
          created_at: string
          event_type: string
          id: string
          product_id: string | null
          revenue_tnd: number
        }
        ComputedFields: never
        Insert: {
          block_key: string
          created_at?: string
          event_type: string
          id?: string
          product_id?: string | null
          revenue_tnd?: number
        }
        Update: {
          block_key?: string
          created_at?: string
          event_type?: string
          id?: string
          product_id?: string | null
          revenue_tnd?: number
        }
        Relationships: [
          {
            foreignKeyName: "recommendation_block_events_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      recommendation_stats: {
        Row: {
          block: string
          clicks: number
          day: string
          shown: number
        }
        ComputedFields: never
        Insert: {
          block: string
          clicks?: number
          day?: string
          shown?: number
        }
        Update: {
          block?: string
          clicks?: number
          day?: string
          shown?: number
        }
        Relationships: []
      }
      return_items: {
        Row: {
          condition: Database["public"]["Enums"]["return_condition"] | null
          id: string
          loss_amount: number
          order_item_id: string
          processed_at: string | null
          quantity: number
          return_id: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          condition?: Database["public"]["Enums"]["return_condition"] | null
          id?: string
          loss_amount?: number
          order_item_id: string
          processed_at?: string | null
          quantity: number
          return_id: string
          variant_id: string
        }
        Update: {
          condition?: Database["public"]["Enums"]["return_condition"] | null
          id?: string
          loss_amount?: number
          order_item_id?: string
          processed_at?: string | null
          quantity?: number
          return_id?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "return_items_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "return_items_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "returns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "return_items_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "seller_returns_view"
            referencedColumns: ["id"]
          },
        ]
      }
      return_status_history: {
        Row: {
          changed_by: string | null
          created_at: string
          from_status: Database["public"]["Enums"]["return_status"] | null
          id: string
          note: string | null
          return_id: string
          to_status: Database["public"]["Enums"]["return_status"]
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["return_status"] | null
          id?: string
          note?: string | null
          return_id: string
          to_status: Database["public"]["Enums"]["return_status"]
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["return_status"] | null
          id?: string
          note?: string | null
          return_id?: string
          to_status?: Database["public"]["Enums"]["return_status"]
        }
        Relationships: [
          {
            foreignKeyName: "return_status_history_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "returns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "return_status_history_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "seller_returns_view"
            referencedColumns: ["id"]
          },
        ]
      }
      returns: {
        Row: {
          admin_note: string | null
          created_at: string
          description: string | null
          exchange_note: string | null
          exchange_order_id: string | null
          id: string
          order_id: string
          photos: string[]
          processed_at: string | null
          processed_by: string | null
          reason: string
          reference: string
          refund_amount: number
          resolution_type: string
          status: Database["public"]["Enums"]["return_status"]
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          created_at?: string
          description?: string | null
          exchange_note?: string | null
          exchange_order_id?: string | null
          id?: string
          order_id: string
          photos?: string[]
          processed_at?: string | null
          processed_by?: string | null
          reason: string
          reference: string
          refund_amount?: number
          resolution_type?: string
          status?: Database["public"]["Enums"]["return_status"]
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          admin_note?: string | null
          created_at?: string
          description?: string | null
          exchange_note?: string | null
          exchange_order_id?: string | null
          id?: string
          order_id?: string
          photos?: string[]
          processed_at?: string | null
          processed_by?: string | null
          reason?: string
          reference?: string
          refund_amount?: number
          resolution_type?: string
          status?: Database["public"]["Enums"]["return_status"]
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "returns_exchange_order_id_fkey"
            columns: ["exchange_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "returns_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews: {
        Row: {
          author_name: string | null
          comment: string | null
          created_at: string
          fit: number | null
          id: string
          is_verified: boolean
          photo_urls: string[]
          product_id: string
          rating: number
          seller_id: string | null
          size_label: string | null
          status: Database["public"]["Enums"]["review_status"]
          title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          author_name?: string | null
          comment?: string | null
          created_at?: string
          fit?: number | null
          id?: string
          is_verified?: boolean
          photo_urls?: string[]
          product_id: string
          rating: number
          seller_id?: string | null
          size_label?: string | null
          status?: Database["public"]["Enums"]["review_status"]
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          author_name?: string | null
          comment?: string | null
          created_at?: string
          fit?: number | null
          id?: string
          is_verified?: boolean
          photo_urls?: string[]
          product_id?: string
          rating?: number
          seller_id?: string | null
          size_label?: string | null
          status?: Database["public"]["Enums"]["review_status"]
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "public_seller_shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "seller_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sav_repair_events: {
        Row: {
          actor_id: string | null
          created_at: string
          from_status: string | null
          id: string
          note: string | null
          repair_id: string
          to_status: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          from_status?: string | null
          id?: string
          note?: string | null
          repair_id: string
          to_status: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          from_status?: string | null
          id?: string
          note?: string | null
          repair_id?: string
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "sav_repair_events_repair_id_fkey"
            columns: ["repair_id"]
            isOneToOne: false
            referencedRelation: "sav_repairs"
            referencedColumns: ["id"]
          },
        ]
      }
      sav_repairs: {
        Row: {
          created_at: string
          customer_name: string
          email: string | null
          id: string
          issue_description: string
          order_id: string | null
          phone: string
          product_id: string | null
          product_name: string
          serial_number: string | null
          status: string
          target_date: string
          technician_notes: string | null
          ticket_number: string
          under_warranty: boolean
          updated_at: string
          user_id: string | null
          warranty_months: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_name: string
          email?: string | null
          id?: string
          issue_description: string
          order_id?: string | null
          phone: string
          product_id?: string | null
          product_name: string
          serial_number?: string | null
          status?: string
          target_date?: string
          technician_notes?: string | null
          ticket_number: string
          under_warranty?: boolean
          updated_at?: string
          user_id?: string | null
          warranty_months?: number
        }
        Update: {
          created_at?: string
          customer_name?: string
          email?: string | null
          id?: string
          issue_description?: string
          order_id?: string | null
          phone?: string
          product_id?: string | null
          product_name?: string
          serial_number?: string | null
          status?: string
          target_date?: string
          technician_notes?: string | null
          ticket_number?: string
          under_warranty?: boolean
          updated_at?: string
          user_id?: string | null
          warranty_months?: number
        }
        Relationships: [
          {
            foreignKeyName: "sav_repairs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sav_repairs_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      scheduled_prices: {
        Row: {
          applied_at: string | null
          cancelled: boolean
          closed_at: string | null
          created_at: string
          created_by: string | null
          ends_at: string
          id: string
          previous: Json | null
          product_id: string
          promo_price: number
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          cancelled?: boolean
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          ends_at: string
          id?: string
          previous?: Json | null
          product_id: string
          promo_price: number
          starts_at: string
        }
        Update: {
          applied_at?: string | null
          cancelled?: boolean
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string
          id?: string
          previous?: Json | null
          product_id?: string
          promo_price?: number
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scheduled_prices_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      search_misses: {
        Row: {
          first_seen: string
          hits: number
          last_seen: string
          term: string
        }
        ComputedFields: never
        Insert: {
          first_seen?: string
          hits?: number
          last_seen?: string
          term: string
        }
        Update: {
          first_seen?: string
          hits?: number
          last_seen?: string
          term?: string
        }
        Relationships: []
      }
      search_terms: {
        Row: {
          clicks: number
          last_seen: string
          searches: number
          term: string
        }
        ComputedFields: never
        Insert: {
          clicks?: number
          last_seen?: string
          searches?: number
          term: string
        }
        Update: {
          clicks?: number
          last_seen?: string
          searches?: number
          term?: string
        }
        Relationships: []
      }
      seller_application_fields: {
        Row: {
          created_at: string
          display_order: number
          field_key: string
          field_type: string
          id: string
          is_active: boolean
          is_required: boolean
          label_ar: string | null
          label_fr: string
          options: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          field_key: string
          field_type?: string
          id?: string
          is_active?: boolean
          is_required?: boolean
          label_ar?: string | null
          label_fr: string
          options?: string[]
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_order?: number
          field_key?: string
          field_type?: string
          id?: string
          is_active?: boolean
          is_required?: boolean
          label_ar?: string | null
          label_fr?: string
          options?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      seller_applications: {
        Row: {
          address: string | null
          admin_note: string | null
          city: string
          created_at: string
          description_ar: string | null
          description_fr: string | null
          email: string | null
          extra: NonNullable<Json>
          id: string
          logo_url: string | null
          phone: string
          reviewed_at: string | null
          reviewed_by: string | null
          seller_id: string
          shop_name: string
          shop_slug: string
          status: Database["public"]["Enums"]["seller_status"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          admin_note?: string | null
          city: string
          created_at?: string
          description_ar?: string | null
          description_fr?: string | null
          email?: string | null
          extra?: NonNullable<Json>
          id?: string
          logo_url?: string | null
          phone: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          seller_id: string
          shop_name: string
          shop_slug: string
          status?: Database["public"]["Enums"]["seller_status"]
          user_id: string
        }
        Update: {
          address?: string | null
          admin_note?: string | null
          city?: string
          created_at?: string
          description_ar?: string | null
          description_fr?: string | null
          email?: string | null
          extra?: NonNullable<Json>
          id?: string
          logo_url?: string | null
          phone?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          seller_id?: string
          shop_name?: string
          shop_slug?: string
          status?: Database["public"]["Enums"]["seller_status"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "seller_applications_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "public_seller_shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seller_applications_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "seller_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_commission_settings: {
        Row: {
          commission_pct: number
          created_at: string
          created_by: string | null
          fixed_fee: number
          id: string
          note: string | null
          seller_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          commission_pct: number
          created_at?: string
          created_by?: string | null
          fixed_fee?: number
          id?: string
          note?: string | null
          seller_id?: string | null
          updated_at?: string
        }
        Update: {
          commission_pct?: number
          created_at?: string
          created_by?: string | null
          fixed_fee?: number
          id?: string
          note?: string | null
          seller_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "seller_commission_settings_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "public_seller_shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seller_commission_settings_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "seller_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_order_groups: {
        Row: {
          commission_fixed: number
          commission_rate: number
          commission_reversed: number
          commission_total: number
          created_at: string
          delivered_at: string | null
          discount_total: number
          id: string
          net_amount: number
          order_id: string
          refund_total: number
          seller_id: string | null
          status: Database["public"]["Enums"]["order_status"]
          stock_state: Database["public"]["Enums"]["stock_state"]
          subtotal: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          commission_fixed?: number
          commission_rate?: number
          commission_reversed?: number
          commission_total?: number
          created_at?: string
          delivered_at?: string | null
          discount_total?: number
          id?: string
          net_amount?: number
          order_id: string
          refund_total?: number
          seller_id?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          stock_state?: Database["public"]["Enums"]["stock_state"]
          subtotal?: number
          updated_at?: string
        }
        Update: {
          commission_fixed?: number
          commission_rate?: number
          commission_reversed?: number
          commission_total?: number
          created_at?: string
          delivered_at?: string | null
          discount_total?: number
          id?: string
          net_amount?: number
          order_id?: string
          refund_total?: number
          seller_id?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          stock_state?: Database["public"]["Enums"]["stock_state"]
          subtotal?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "seller_order_groups_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seller_order_groups_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "public_seller_shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seller_order_groups_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "seller_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_order_status_history: {
        Row: {
          changed_by: string | null
          created_at: string
          from_status: Database["public"]["Enums"]["order_status"] | null
          id: string
          note: string | null
          seller_group_id: string
          to_status: Database["public"]["Enums"]["order_status"]
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["order_status"] | null
          id?: string
          note?: string | null
          seller_group_id: string
          to_status: Database["public"]["Enums"]["order_status"]
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["order_status"] | null
          id?: string
          note?: string | null
          seller_group_id?: string
          to_status?: Database["public"]["Enums"]["order_status"]
        }
        Relationships: [
          {
            foreignKeyName: "seller_order_status_history_seller_group_id_fkey"
            columns: ["seller_group_id"]
            isOneToOne: false
            referencedRelation: "seller_order_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seller_order_status_history_seller_group_id_fkey"
            columns: ["seller_group_id"]
            isOneToOne: false
            referencedRelation: "seller_orders_view"
            referencedColumns: ["seller_group_id"]
          },
        ]
      }
      seller_profiles: {
        Row: {
          address: string | null
          admin_note: string | null
          approved_at: string | null
          approved_by: string | null
          city: string
          created_at: string
          description_ar: string | null
          description_fr: string | null
          email: string | null
          extra: NonNullable<Json>
          id: string
          logo_url: string | null
          phone: string
          rating_avg: number
          rating_count: number
          shop_name: string
          shop_slug: string
          status: Database["public"]["Enums"]["seller_status"]
          suspended_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          admin_note?: string | null
          approved_at?: string | null
          approved_by?: string | null
          city: string
          created_at?: string
          description_ar?: string | null
          description_fr?: string | null
          email?: string | null
          extra?: NonNullable<Json>
          id?: string
          logo_url?: string | null
          phone: string
          rating_avg?: number
          rating_count?: number
          shop_name: string
          shop_slug: string
          status?: Database["public"]["Enums"]["seller_status"]
          suspended_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: string | null
          admin_note?: string | null
          approved_at?: string | null
          approved_by?: string | null
          city?: string
          created_at?: string
          description_ar?: string | null
          description_fr?: string | null
          email?: string | null
          extra?: NonNullable<Json>
          id?: string
          logo_url?: string | null
          phone?: string
          rating_avg?: number
          rating_count?: number
          shop_name?: string
          shop_slug?: string
          status?: Database["public"]["Enums"]["seller_status"]
          suspended_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      seller_return_notes: {
        Row: {
          author_id: string | null
          created_at: string
          id: string
          note: string
          return_id: string
          seller_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          created_at?: string
          id?: string
          note: string
          return_id: string
          seller_id: string
        }
        Update: {
          author_id?: string | null
          created_at?: string
          id?: string
          note?: string
          return_id?: string
          seller_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "seller_return_notes_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "returns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seller_return_notes_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "seller_returns_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seller_return_notes_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "public_seller_shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seller_return_notes_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "seller_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_settlement_items: {
        Row: {
          commission_amount: number
          created_at: string
          gross_amount: number
          id: string
          net_amount: number
          seller_group_id: string
          settlement_id: string
        }
        ComputedFields: never
        Insert: {
          commission_amount?: number
          created_at?: string
          gross_amount?: number
          id?: string
          net_amount?: number
          seller_group_id: string
          settlement_id: string
        }
        Update: {
          commission_amount?: number
          created_at?: string
          gross_amount?: number
          id?: string
          net_amount?: number
          seller_group_id?: string
          settlement_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "seller_settlement_items_seller_group_id_fkey"
            columns: ["seller_group_id"]
            isOneToOne: true
            referencedRelation: "seller_order_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seller_settlement_items_seller_group_id_fkey"
            columns: ["seller_group_id"]
            isOneToOne: true
            referencedRelation: "seller_orders_view"
            referencedColumns: ["seller_group_id"]
          },
          {
            foreignKeyName: "seller_settlement_items_settlement_id_fkey"
            columns: ["settlement_id"]
            isOneToOne: false
            referencedRelation: "seller_settlements"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_settlement_payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          note: string | null
          paid_at: string
          recorded_by: string | null
          settlement_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          note?: string | null
          paid_at?: string
          recorded_by?: string | null
          settlement_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          note?: string | null
          paid_at?: string
          recorded_by?: string | null
          settlement_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "seller_settlement_payments_settlement_id_fkey"
            columns: ["settlement_id"]
            isOneToOne: false
            referencedRelation: "seller_settlements"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_settlements: {
        Row: {
          commission: number
          created_at: string
          discounts: number
          fees: number
          gross_sales: number
          id: string
          net_amount: number
          note: string | null
          paid_amount: number
          period_end: string | null
          period_start: string | null
          reference: string
          refunds: number
          seller_id: string
          settled_at: string | null
          settled_by: string | null
          status: Database["public"]["Enums"]["settlement_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          commission?: number
          created_at?: string
          discounts?: number
          fees?: number
          gross_sales?: number
          id?: string
          net_amount?: number
          note?: string | null
          paid_amount?: number
          period_end?: string | null
          period_start?: string | null
          reference: string
          refunds?: number
          seller_id: string
          settled_at?: string | null
          settled_by?: string | null
          status?: Database["public"]["Enums"]["settlement_status"]
          updated_at?: string
        }
        Update: {
          commission?: number
          created_at?: string
          discounts?: number
          fees?: number
          gross_sales?: number
          id?: string
          net_amount?: number
          note?: string | null
          paid_amount?: number
          period_end?: string | null
          period_start?: string | null
          reference?: string
          refunds?: number
          seller_id?: string
          settled_at?: string | null
          settled_by?: string | null
          status?: Database["public"]["Enums"]["settlement_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "seller_settlements_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "public_seller_shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seller_settlements_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "seller_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_status_history: {
        Row: {
          changed_by: string | null
          created_at: string
          from_status: Database["public"]["Enums"]["seller_status"] | null
          id: string
          note: string | null
          seller_id: string
          to_status: Database["public"]["Enums"]["seller_status"]
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["seller_status"] | null
          id?: string
          note?: string | null
          seller_id: string
          to_status: Database["public"]["Enums"]["seller_status"]
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["seller_status"] | null
          id?: string
          note?: string | null
          seller_id?: string
          to_status?: Database["public"]["Enums"]["seller_status"]
        }
        Relationships: [
          {
            foreignKeyName: "seller_status_history_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "public_seller_shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seller_status_history_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "seller_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sensitive_access_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: string
          resource_id: string | null
          resource_type: string
        }
        ComputedFields: never
        Insert: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: string
          resource_id?: string | null
          resource_type: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: string
          resource_id?: string | null
          resource_type?: string
        }
        Relationships: []
      }
      site_popups: {
        Row: {
          body_ar: string
          body_fr: string
          created_at: string
          cta_href: string | null
          cta_label_ar: string | null
          cta_label_fr: string | null
          devices: string[]
          ends_at: string | null
          id: string
          is_active: boolean
          show_once: boolean
          starts_at: string | null
          title_ar: string
          title_fr: string
        }
        ComputedFields: never
        Insert: {
          body_ar?: string
          body_fr?: string
          created_at?: string
          cta_href?: string | null
          cta_label_ar?: string | null
          cta_label_fr?: string | null
          devices?: string[]
          ends_at?: string | null
          id?: string
          is_active?: boolean
          show_once?: boolean
          starts_at?: string | null
          title_ar: string
          title_fr: string
        }
        Update: {
          body_ar?: string
          body_fr?: string
          created_at?: string
          cta_href?: string | null
          cta_label_ar?: string | null
          cta_label_fr?: string | null
          devices?: string[]
          ends_at?: string | null
          id?: string
          is_active?: boolean
          show_once?: boolean
          starts_at?: string | null
          title_ar?: string
          title_fr?: string
        }
        Relationships: []
      }
      site_themes: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name_ar: string
          name_fr: string
          slug: string
          tokens: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name_ar: string
          name_fr: string
          slug: string
          tokens: NonNullable<Json>
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name_ar?: string
          name_fr?: string
          slug?: string
          tokens?: NonNullable<Json>
        }
        Relationships: []
      }
      site_visits: {
        Row: {
          added_to_cart: boolean
          day: string
          order_id: string | null
          viewed_product: boolean
          visitor: string
        }
        ComputedFields: never
        Insert: {
          added_to_cart?: boolean
          day?: string
          order_id?: string | null
          viewed_product?: boolean
          visitor: string
        }
        Update: {
          added_to_cart?: boolean
          day?: string
          order_id?: string | null
          viewed_product?: boolean
          visitor?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_visits_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_adjustment_requests: {
        Row: {
          action: string
          available_then: number | null
          damaged_then: number | null
          decided_at: string | null
          decided_by: string | null
          id: string
          origin_type: string | null
          quantity: number
          reason: string
          requested_at: string
          requested_by: string
          requested_email: string | null
          status: string
          unit_cost: number | null
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          available_then?: number | null
          damaged_then?: number | null
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          origin_type?: string | null
          quantity: number
          reason: string
          requested_at?: string
          requested_by: string
          requested_email?: string | null
          status?: string
          unit_cost?: number | null
          variant_id: string
        }
        Update: {
          action?: string
          available_then?: number | null
          damaged_then?: number | null
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          origin_type?: string | null
          quantity?: number
          reason?: string
          requested_at?: string
          requested_by?: string
          requested_email?: string | null
          status?: string
          unit_cost?: number | null
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_adjustment_requests_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_batches: {
        Row: {
          batch_code: string
          id: string
          origin_type: string
          product_id: string
          purchase_order_id: string | null
          quantity_initial: number
          quantity_remaining: number
          received_at: string
          shipment_id: string | null
          supplier_id: string | null
          unit_landed_cost_tnd: number
          variant_id: string
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          batch_code: string
          id?: string
          origin_type?: string
          product_id: string
          purchase_order_id?: string | null
          quantity_initial: number
          quantity_remaining: number
          received_at?: string
          shipment_id?: string | null
          supplier_id?: string | null
          unit_landed_cost_tnd: number
          variant_id: string
          warehouse_id?: string | null
        }
        Update: {
          batch_code?: string
          id?: string
          origin_type?: string
          product_id?: string
          purchase_order_id?: string | null
          quantity_initial?: number
          quantity_remaining?: number
          received_at?: string
          shipment_id?: string | null
          supplier_id?: string | null
          unit_landed_cost_tnd?: number
          variant_id?: string
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_batches_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_batches_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_batches_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "import_shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_batches_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_batches_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_batches_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_quarantines: {
        Row: {
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          quantity: number
          reason: string
          sku: string
          status: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          quantity: number
          reason: string
          sku: string
          status?: string
          variant_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          quantity?: number
          reason?: string
          sku?: string
          status?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_quarantines_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      store_settings: {
        Row: {
          announcement_ar: string | null
          announcement_fr: string | null
          cod_reconcile_alert_days: number
          commission_fixed_fee: number
          condition_options: string[]
          currency: string
          customer_retention_years: number
          default_commission_pct: number
          default_low_stock_threshold: number
          delivery_cities: string[]
          delivery_fee: number
          enforce_segregation_of_duties: boolean
          enforce_staff_mfa: boolean
          footer_config: NonNullable<Json>
          free_delivery_threshold: number | null
          id: boolean
          loyalty_expiry_enabled: boolean
          loyalty_expiry_months: number
          maintenance_message_ar: string | null
          maintenance_message_fr: string | null
          maintenance_mode: boolean
          measure_visits: boolean
          notify_channels: string[]
          out_of_stock_mode: string
          price_floor_margin_pct: number
          purchase_approval_threshold_tnd: number | null
          reapprove_seller_edits: boolean
          require_phone_otp: boolean
          return_window_days: number
          seg_high_basket_tnd: number
          seg_inactive_days: number
          seg_loyal_orders: number
          seg_vip_orders: number
          seg_vip_spent_tnd: number
          seller_terms_ar: string | null
          seller_terms_fr: string | null
          sms_provider: string
          stock_valuation_method: string
          store_name: string
          support_email: string | null
          support_phone: string | null
          unconfirmed_alert_hours: number
          updated_at: string
          weight_fee_per_kg: number
          weight_included_grams: number
        }
        ComputedFields: never
        Insert: {
          announcement_ar?: string | null
          announcement_fr?: string | null
          cod_reconcile_alert_days?: number
          commission_fixed_fee?: number
          condition_options?: string[]
          currency?: string
          customer_retention_years?: number
          default_commission_pct?: number
          default_low_stock_threshold?: number
          delivery_cities?: string[]
          delivery_fee?: number
          enforce_segregation_of_duties?: boolean
          enforce_staff_mfa?: boolean
          footer_config?: NonNullable<Json>
          free_delivery_threshold?: number | null
          id?: boolean
          loyalty_expiry_enabled?: boolean
          loyalty_expiry_months?: number
          maintenance_message_ar?: string | null
          maintenance_message_fr?: string | null
          maintenance_mode?: boolean
          measure_visits?: boolean
          notify_channels?: string[]
          out_of_stock_mode?: string
          price_floor_margin_pct?: number
          purchase_approval_threshold_tnd?: number | null
          reapprove_seller_edits?: boolean
          require_phone_otp?: boolean
          return_window_days?: number
          seg_high_basket_tnd?: number
          seg_inactive_days?: number
          seg_loyal_orders?: number
          seg_vip_orders?: number
          seg_vip_spent_tnd?: number
          seller_terms_ar?: string | null
          seller_terms_fr?: string | null
          sms_provider?: string
          stock_valuation_method?: string
          store_name?: string
          support_email?: string | null
          support_phone?: string | null
          unconfirmed_alert_hours?: number
          updated_at?: string
          weight_fee_per_kg?: number
          weight_included_grams?: number
        }
        Update: {
          announcement_ar?: string | null
          announcement_fr?: string | null
          cod_reconcile_alert_days?: number
          commission_fixed_fee?: number
          condition_options?: string[]
          currency?: string
          customer_retention_years?: number
          default_commission_pct?: number
          default_low_stock_threshold?: number
          delivery_cities?: string[]
          delivery_fee?: number
          enforce_segregation_of_duties?: boolean
          enforce_staff_mfa?: boolean
          footer_config?: NonNullable<Json>
          free_delivery_threshold?: number | null
          id?: boolean
          loyalty_expiry_enabled?: boolean
          loyalty_expiry_months?: number
          maintenance_message_ar?: string | null
          maintenance_message_fr?: string | null
          maintenance_mode?: boolean
          measure_visits?: boolean
          notify_channels?: string[]
          out_of_stock_mode?: string
          price_floor_margin_pct?: number
          purchase_approval_threshold_tnd?: number | null
          reapprove_seller_edits?: boolean
          require_phone_otp?: boolean
          return_window_days?: number
          seg_high_basket_tnd?: number
          seg_inactive_days?: number
          seg_loyal_orders?: number
          seg_vip_orders?: number
          seg_vip_spent_tnd?: number
          seller_terms_ar?: string | null
          seller_terms_fr?: string | null
          sms_provider?: string
          stock_valuation_method?: string
          store_name?: string
          support_email?: string | null
          support_phone?: string | null
          unconfirmed_alert_hours?: number
          updated_at?: string
          weight_fee_per_kg?: number
          weight_included_grams?: number
        }
        Relationships: []
      }
      supplier_credit_notes: {
        Row: {
          amount_tnd: number
          created_at: string
          created_by: string | null
          id: string
          quantity: number
          reason: string
          reference: string
          status: string
          supplier_id: string
          updated_at: string
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_tnd: number
          created_at?: string
          created_by?: string | null
          id?: string
          quantity: number
          reason: string
          reference?: string
          status?: string
          supplier_id: string
          updated_at?: string
          variant_id?: string | null
        }
        Update: {
          amount_tnd?: number
          created_at?: string
          created_by?: string | null
          id?: string
          quantity?: number
          reason?: string
          reference?: string
          status?: string
          supplier_id?: string
          updated_at?: string
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_credit_notes_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_credit_notes_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_invoices: {
        Row: {
          amount_foreign: number
          amount_tnd: number
          created_at: string
          created_by: string | null
          currency: string
          due_date: string | null
          exchange_rate: number
          id: string
          invoice_date: string
          invoice_number: string
          notes: string | null
          origin_type: string
          paid_tnd: number
          purchase_order_id: string | null
          shipment_id: string | null
          status: string
          supplier_id: string
          updated_at: string
          vat_amount_tnd: number
        }
        ComputedFields: never
        Insert: {
          amount_foreign?: number
          amount_tnd?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          due_date?: string | null
          exchange_rate?: number
          id?: string
          invoice_date?: string
          invoice_number: string
          notes?: string | null
          origin_type?: string
          paid_tnd?: number
          purchase_order_id?: string | null
          shipment_id?: string | null
          status?: string
          supplier_id: string
          updated_at?: string
          vat_amount_tnd?: number
        }
        Update: {
          amount_foreign?: number
          amount_tnd?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          due_date?: string | null
          exchange_rate?: number
          id?: string
          invoice_date?: string
          invoice_number?: string
          notes?: string | null
          origin_type?: string
          paid_tnd?: number
          purchase_order_id?: string | null
          shipment_id?: string | null
          status?: string
          supplier_id?: string
          updated_at?: string
          vat_amount_tnd?: number
        }
        Relationships: [
          {
            foreignKeyName: "supplier_invoices_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_invoices_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "import_shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_invoices_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_payments: {
        Row: {
          amount_foreign: number
          amount_tnd: number
          created_by: string | null
          currency: string
          exchange_rate: number
          id: string
          notes: string | null
          paid_at: string
          payment_method: string
          purchase_order_id: string | null
          reference: string | null
          supplier_id: string
        }
        ComputedFields: never
        Insert: {
          amount_foreign: number
          amount_tnd: number
          created_by?: string | null
          currency?: string
          exchange_rate: number
          id?: string
          notes?: string | null
          paid_at?: string
          payment_method?: string
          purchase_order_id?: string | null
          reference?: string | null
          supplier_id: string
        }
        Update: {
          amount_foreign?: number
          amount_tnd?: number
          created_by?: string | null
          currency?: string
          exchange_rate?: number
          id?: string
          notes?: string | null
          paid_at?: string
          payment_method?: string
          purchase_order_id?: string | null
          reference?: string | null
          supplier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_payments_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_payments_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_quotes: {
        Row: {
          amount: number | null
          created_at: string
          created_by: string | null
          currency: string
          details: string | null
          id: string
          lead_time_days: number | null
          status: string
          supplier_id: string
          title: string
          updated_at: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string
          details?: string | null
          id?: string
          lead_time_days?: number | null
          status?: string
          supplier_id: string
          title: string
          updated_at?: string
          valid_until?: string | null
        }
        Update: {
          amount?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string
          details?: string | null
          id?: string
          lead_time_days?: number | null
          status?: string
          supplier_id?: string
          title?: string
          updated_at?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_quotes_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          bank_rib: string | null
          company_name: string | null
          contact_person: string | null
          country: string
          created_at: string
          currency: string
          email: string | null
          id: string
          is_active: boolean
          lead_time_days: number
          name: string
          notes: string | null
          origin_type: string
          payment_terms: string | null
          phone: string | null
          rating: number
          swift_code: string | null
          tax_id: string | null
          trade_register: string | null
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          bank_rib?: string | null
          company_name?: string | null
          contact_person?: string | null
          country?: string
          created_at?: string
          currency?: string
          email?: string | null
          id?: string
          is_active?: boolean
          lead_time_days?: number
          name: string
          notes?: string | null
          origin_type?: string
          payment_terms?: string | null
          phone?: string | null
          rating?: number
          swift_code?: string | null
          tax_id?: string | null
          trade_register?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          address?: string | null
          bank_rib?: string | null
          company_name?: string | null
          contact_person?: string | null
          country?: string
          created_at?: string
          currency?: string
          email?: string | null
          id?: string
          is_active?: boolean
          lead_time_days?: number
          name?: string
          notes?: string | null
          origin_type?: string
          payment_terms?: string | null
          phone?: string | null
          rating?: number
          swift_code?: string | null
          tax_id?: string | null
          trade_register?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      support_reply_templates: {
        Row: {
          body_ar: string
          body_fr: string
          code: string
          display_order: number
          is_active: boolean
          kind: string
          title_ar: string
          title_fr: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body_ar: string
          body_fr: string
          code: string
          display_order?: number
          is_active?: boolean
          kind?: string
          title_ar: string
          title_fr: string
          updated_at?: string
        }
        Update: {
          body_ar?: string
          body_fr?: string
          code?: string
          display_order?: number
          is_active?: boolean
          kind?: string
          title_ar?: string
          title_fr?: string
          updated_at?: string
        }
        Relationships: []
      }
      support_ticket_messages: {
        Row: {
          author_email: string | null
          author_id: string | null
          author_type: string
          body: string
          channel: string
          created_at: string
          id: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          author_email?: string | null
          author_id?: string | null
          author_type: string
          body: string
          channel?: string
          created_at?: string
          id?: string
          ticket_id: string
        }
        Update: {
          author_email?: string | null
          author_id?: string | null
          author_type?: string
          body?: string
          channel?: string
          created_at?: string
          id?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_ticket_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          assigned_to: string | null
          category: string | null
          channel: string
          created_at: string
          created_by: string | null
          customer_key: string | null
          due_at: string
          email: string | null
          first_response_at: string | null
          full_name: string
          id: string
          last_customer_message_at: string
          last_staff_reply_at: string | null
          order_id: string | null
          order_ref: string | null
          phone: string | null
          priority: string
          reference: string
          reopened_count: number
          resolved_at: string | null
          satisfaction: number | null
          satisfaction_at: string | null
          status: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          category?: string | null
          channel?: string
          created_at?: string
          created_by?: string | null
          customer_key?: string | null
          due_at?: string
          email?: string | null
          first_response_at?: string | null
          full_name: string
          id?: string
          last_customer_message_at?: string
          last_staff_reply_at?: string | null
          order_id?: string | null
          order_ref?: string | null
          phone?: string | null
          priority?: string
          reference: string
          reopened_count?: number
          resolved_at?: string | null
          satisfaction?: number | null
          satisfaction_at?: string | null
          status?: string
          subject: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          category?: string | null
          channel?: string
          created_at?: string
          created_by?: string | null
          customer_key?: string | null
          due_at?: string
          email?: string | null
          first_response_at?: string | null
          full_name?: string
          id?: string
          last_customer_message_at?: string
          last_staff_reply_at?: string | null
          order_id?: string | null
          order_ref?: string | null
          phone?: string | null
          priority?: string
          reference?: string
          reopened_count?: number
          resolved_at?: string | null
          satisfaction?: number | null
          satisfaction_at?: string | null
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      tax_settings: {
        Row: {
          fiscal_id: string
          id: number
          stamp_duty_tnd: number
          updated_at: string
          updated_by: string | null
          vat_included_in_prices: boolean
          vat_rate_pct: number
        }
        ComputedFields: never
        Insert: {
          fiscal_id?: string
          id?: number
          stamp_duty_tnd?: number
          updated_at?: string
          updated_by?: string | null
          vat_included_in_prices?: boolean
          vat_rate_pct?: number
        }
        Update: {
          fiscal_id?: string
          id?: number
          stamp_duty_tnd?: number
          updated_at?: string
          updated_by?: string | null
          vat_included_in_prices?: boolean
          vat_rate_pct?: number
        }
        Relationships: []
      }
      token_balances: {
        Row: {
          balance: number
          created_at: string
          id: string
          total_earned: number
          total_spent: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          created_at?: string
          id?: string
          total_earned?: number
          total_spent?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          balance?: number
          created_at?: string
          id?: string
          total_earned?: number
          total_spent?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      token_transactions: {
        Row: {
          amount: number
          balance_after: number
          created_at: string
          id: string
          note: string | null
          product_id: string | null
          reason: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after: number
          created_at?: string
          id?: string
          note?: string | null
          product_id?: string | null
          reason: string
          user_id: string
        }
        Update: {
          amount?: number
          balance_after?: number
          created_at?: string
          id?: string
          note?: string | null
          product_id?: string | null
          reason?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "token_transactions_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      url_redirects: {
        Row: {
          created_at: string
          created_by: string | null
          hits: number
          id: string
          is_active: boolean
          notes: string | null
          source_path: string
          status_code: number
          target_path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          hits?: number
          id?: string
          is_active?: boolean
          notes?: string | null
          source_path: string
          status_code?: number
          target_path: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          hits?: number
          id?: string
          is_active?: boolean
          notes?: string | null
          source_path?: string
          status_code?: number
          target_path?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_rbac_roles: {
        Row: {
          assigned_by: string | null
          created_at: string
          role_code: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          created_at?: string
          role_code: string
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          role_code?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_rbac_roles_role_code_fkey"
            columns: ["role_code"]
            isOneToOne: false
            referencedRelation: "rbac_roles"
            referencedColumns: ["code"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      variant_attribute_values: {
        Row: {
          attribute_id: string
          option_id: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          attribute_id: string
          option_id: string
          variant_id: string
        }
        Update: {
          attribute_id?: string
          option_id?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "variant_attribute_values_attribute_id_fkey"
            columns: ["attribute_id"]
            isOneToOne: false
            referencedRelation: "category_attributes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "variant_attribute_values_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "category_attribute_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "variant_attribute_values_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      variant_barcodes: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          id: string
          is_primary: boolean
          origin: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_primary?: boolean
          origin?: string
          variant_id: string
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_primary?: boolean
          origin?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "variant_barcodes_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      variant_costs: {
        Row: {
          cost: number
          updated_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          cost?: number
          updated_at?: string
          variant_id: string
        }
        Update: {
          cost?: number
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "variant_costs_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: true
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_scan_logs: {
        Row: {
          actor_id: string | null
          context: string
          created_at: string
          expected_sku: string | null
          id: string
          idempotency_key: string | null
          note: string | null
          order_id: string | null
          outcome: string
          qty: number
          resolved_variant_id: string | null
          scanned_code: string
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          context: string
          created_at?: string
          expected_sku?: string | null
          id?: string
          idempotency_key?: string | null
          note?: string | null
          order_id?: string | null
          outcome: string
          qty?: number
          resolved_variant_id?: string | null
          scanned_code: string
          task_id?: string | null
        }
        Update: {
          actor_id?: string | null
          context?: string
          created_at?: string
          expected_sku?: string | null
          id?: string
          idempotency_key?: string | null
          note?: string | null
          order_id?: string | null
          outcome?: string
          qty?: number
          resolved_variant_id?: string | null
          scanned_code?: string
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_scan_logs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_scan_logs_resolved_variant_id_fkey"
            columns: ["resolved_variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_scan_logs_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "fulfillment_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_stock: {
        Row: {
          quantity: number
          reserved: number
          updated_at: string
          variant_id: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          quantity?: number
          reserved?: number
          updated_at?: string
          variant_id: string
          warehouse_id: string
        }
        Update: {
          quantity?: number
          reserved?: number
          updated_at?: string
          variant_id?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_stock_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_stock_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_transfers: {
        Row: {
          created_at: string
          created_by: string | null
          from_warehouse_id: string | null
          id: string
          note: string | null
          product_name: string
          quantity: number
          sku: string
          status: string
          to_warehouse_id: string | null
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          from_warehouse_id?: string | null
          id?: string
          note?: string | null
          product_name: string
          quantity: number
          sku: string
          status?: string
          to_warehouse_id?: string | null
          variant_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          from_warehouse_id?: string | null
          id?: string
          note?: string | null
          product_name?: string
          quantity?: number
          sku?: string
          status?: string
          to_warehouse_id?: string | null
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_transfers_from_warehouse_id_fkey"
            columns: ["from_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_transfers_to_warehouse_id_fkey"
            columns: ["to_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_transfers_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouses: {
        Row: {
          address: string | null
          allow_click_collect: boolean
          b2b_phone: string | null
          city: string
          code: string
          created_at: string
          dispatch_delay_ar: string
          dispatch_delay_fr: string
          id: string
          is_active: boolean
          is_default: boolean
          is_public_store: boolean
          latitude: number | null
          longitude: number | null
          name_ar: string
          name_fr: string
          opening_hours: NonNullable<Json>
          phone: string | null
          sav_phone: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          allow_click_collect?: boolean
          b2b_phone?: string | null
          city?: string
          code: string
          created_at?: string
          dispatch_delay_ar?: string
          dispatch_delay_fr?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          is_public_store?: boolean
          latitude?: number | null
          longitude?: number | null
          name_ar: string
          name_fr: string
          opening_hours?: NonNullable<Json>
          phone?: string | null
          sav_phone?: string | null
        }
        Update: {
          address?: string | null
          allow_click_collect?: boolean
          b2b_phone?: string | null
          city?: string
          code?: string
          created_at?: string
          dispatch_delay_ar?: string
          dispatch_delay_fr?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          is_public_store?: boolean
          latitude?: number | null
          longitude?: number | null
          name_ar?: string
          name_fr?: string
          opening_hours?: NonNullable<Json>
          phone?: string | null
          sav_phone?: string | null
        }
        Relationships: []
      }
      wishlists: {
        Row: {
          created_at: string
          product_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          product_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          product_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wishlists_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      public_seller_shops: {
        Row: {
          city: string | null
          created_at: string | null
          description_ar: string | null
          description_fr: string | null
          id: string | null
          logo_url: string | null
          rating_avg: number | null
          rating_count: number | null
          shop_name: string | null
          shop_slug: string | null
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          created_at?: string | null
          description_ar?: string | null
          description_fr?: string | null
          id?: string | null
          logo_url?: string | null
          rating_avg?: number | null
          rating_count?: number | null
          shop_name?: string | null
          shop_slug?: string | null
        }
        Update: {
          city?: string | null
          created_at?: string | null
          description_ar?: string | null
          description_fr?: string | null
          id?: string | null
          logo_url?: string | null
          rating_avg?: number | null
          rating_count?: number | null
          shop_name?: string | null
          shop_slug?: string | null
        }
        Relationships: []
      }
      seller_orders_view: {
        Row: {
          address: string | null
          city: string | null
          commission_fixed: number | null
          commission_rate: number | null
          commission_reversed: number | null
          commission_total: number | null
          created_at: string | null
          customer_name: string | null
          delivered_at: string | null
          discount_total: number | null
          email: string | null
          instructions: string | null
          item_count: number | null
          net_amount: number | null
          order_created_at: string | null
          order_id: string | null
          order_status: Database["public"]["Enums"]["order_status"] | null
          payment_status: Database["public"]["Enums"]["payment_status"] | null
          phone: string | null
          reference: string | null
          refund_total: number | null
          seller_group_id: string | null
          status: Database["public"]["Enums"]["order_status"] | null
          stock_state: Database["public"]["Enums"]["stock_state"] | null
          subtotal: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "seller_order_groups_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_returns_view: {
        Row: {
          address: string | null
          admin_note: string | null
          all_mine: boolean | null
          city: string | null
          created_at: string | null
          customer_name: string | null
          description: string | null
          id: string | null
          my_item_count: number | null
          my_refund_estimate: number | null
          order_id: string | null
          order_reference: string | null
          phone: string | null
          photos: string[] | null
          processed_at: string | null
          reason: string | null
          reference: string | null
          refund_amount: number | null
          status: Database["public"]["Enums"]["return_status"] | null
          total_item_count: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "returns_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      _adjust_warehouse_stock: {
        Args: { _delta: number; _variant_id: string; _warehouse_id: string }
        Returns: undefined
      }
      _allocate_order_batches_internal: {
        Args: { _order_id: string }
        Returns: number
      }
      _apply_group_status: {
        Args: {
          _actor: string
          _group_id: string
          _note: string
          _status: Database["public"]["Enums"]["order_status"]
        }
        Returns: undefined
      }
      _apply_inventory_adjustment: {
        Args: {
          _action: string
          _origin_type: string
          _quantity: number
          _reason: string
          _unit_cost: number
          _variant_id: string
        }
        Returns: undefined
      }
      _apply_order_status: {
        Args: {
          _actor: string
          _note: string
          _order_id: string
          _status: Database["public"]["Enums"]["order_status"]
        }
        Returns: undefined
      }
      _audit_add: {
        Args: {
          _action: string
          _bad_severity: string
          _bad_status: string
          _cnt: number
          _desc_fr: string
          _domain: string
          _entities?: Json
          _impact_fr: string
          _key: string
          _run: string
          _title_ar: string
          _title_fr: string
        }
        Returns: undefined
      }
      _automation_recipients: {
        Args: Record<PropertyKey, never>
        Returns: {
          user_id: string
        }[]
      }
      _check_po_followup: {
        Args: { _po_id: string; _what: string }
        Returns: undefined
      }
      _compute_promised_dispatch_date: {
        Args: { _now?: string }
        Returns: string
      }
      _consume_batches_fifo: {
        Args: { _quantity: number; _variant_id: string }
        Returns: number
      }
      _create_manual_batch: {
        Args: {
          _origin_type: string
          _prefix?: string
          _quantity: number
          _unit_cost: number
          _variant_id: string
        }
        Returns: string
      }
      _customer_keys: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          last_seen: string
          member_key: string
          root_key: string
        }[]
      }
      _enqueue_order_notification: {
        Args: { _event: string; _order_id: string }
        Returns: undefined
      }
      _ensure_loyalty_account: {
        Args: { _user_id: string }
        Returns: {
          lifetime_points: number
          points_balance: number
          referral_code: string
          referred_by_user_id: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "loyalty_accounts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      _finalize_direct_order_return: {
        Args: {
          _actor?: string
          _group_id?: string
          _note?: string
          _order_id: string
        }
        Returns: undefined
      }
      _fuzzy_token_match: {
        Args: { _haystack: string; _tok: string }
        Returns: boolean
      }
      _is_valid_domain_transition: {
        Args: {
          _allow_reopen?: boolean
          _domain: string
          _from: string
          _to: string
        }
        Returns: boolean
      }
      _move_stock: {
        Args: {
          _actor: string
          _from: string
          _order_id: string
          _qty: number
          _reason: string
          _return_id: string
          _to: string
          _type: Database["public"]["Enums"]["movement_type"]
          _variant_id: string
        }
        Returns: undefined
      }
      _norm_search: { Args: { _s: string }; Returns: string }
      _order_result: { Args: { _order_id: string }; Returns: Json }
      _order_status_from_rank: {
        Args: { _rank: number }
        Returns: Database["public"]["Enums"]["order_status"]
      }
      _order_status_rank: {
        Args: { _status: Database["public"]["Enums"]["order_status"] }
        Returns: number
      }
      _order_transition_allowed: {
        Args: {
          _from: Database["public"]["Enums"]["order_status"]
          _to: Database["public"]["Enums"]["order_status"]
        }
        Returns: boolean
      }
      _po_approval_missing: {
        Args: { _approved_by: string; _total_tnd: number }
        Returns: boolean
      }
      _pos_cash_session: { Args: Record<PropertyKey, never>; Returns: string }
      _preorder_remaining: { Args: { _variant_id: string }; Returns: number }
      _promo_covers: {
        Args: {
          _product_id: string
          _promo: Omit<
            Database["public"]["Tables"]["promotions"]["Row"],
            Database["public"]["Tables"]["promotions"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      _recredit_batches: {
        Args: { _quantity: number; _variant_id: string }
        Returns: undefined
      }
      _refresh_order_status_from_groups: {
        Args: { _actor: string; _order_id: string }
        Returns: undefined
      }
      _release_order_batches_internal: {
        Args: { _order_id: string }
        Returns: number
      }
      _release_pickup_wh_reservation: {
        Args: { _order_id: string }
        Returns: undefined
      }
      _require_mfa_aal2_if_enabled: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      _run_workflow_actions: {
        Args: {
          _dry: boolean
          _wf: Omit<
            Database["public"]["Tables"]["automation_workflows"]["Row"],
            Database["public"]["Tables"]["automation_workflows"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      _seller_group_fully_returned: {
        Args: { _group_id: string }
        Returns: boolean
      }
      _sod_enforced: { Args: Record<PropertyKey, never>; Returns: boolean }
      _spread_discount: {
        Args: { _amount: number; _order_id: string; _promo_id: string }
        Returns: undefined
      }
      _support_open_ticket: {
        Args: {
          _channel: string
          _email: string
          _full_name: string
          _message: string
          _order_ref: string
          _phone: string
          _subject: string
        }
        Returns: {
          assigned_to: string | null
          category: string | null
          channel: string
          created_at: string
          created_by: string | null
          customer_key: string | null
          due_at: string
          email: string | null
          first_response_at: string | null
          full_name: string
          id: string
          last_customer_message_at: string
          last_staff_reply_at: string | null
          order_id: string | null
          order_ref: string | null
          phone: string | null
          priority: string
          reference: string
          reopened_count: number
          resolved_at: string | null
          satisfaction: number | null
          satisfaction_at: string | null
          status: string
          subject: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "support_tickets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      _sync_loyalty_for_order: {
        Args: { _order_id: string }
        Returns: undefined
      }
      _sync_purchase_order_payment_status: {
        Args: { _po_id: string }
        Returns: undefined
      }
      _variant_lot_gaps: {
        Args: Record<PropertyKey, never>
        Returns: {
          expected_qty: number
          lot_qty: number
          variant_id: string
        }[]
      }
      _variants_below_floor: {
        Args: Record<PropertyKey, never>
        Returns: {
          floor_price: number
          selling_price: number
          sku: string
          variant_id: string
        }[]
      }
      _volumetric_grams: { Args: { _dimensions: string }; Returns: number }
      abandoned_carts_due_for_reminder: {
        Args: { _limit?: number }
        Returns: {
          consent_at: string | null
          created_at: string
          customer_email: string | null
          customer_name: string | null
          customer_phone: string | null
          id: string
          items: NonNullable<Json>
          last_reminded_at: string | null
          marketing_consent: boolean
          reminder_count: number
          session_key: string
          status: string
          subtotal_tnd: number
          updated_at: string
          user_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "abandoned_carts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      active_experiment: { Args: Record<PropertyKey, never>; Returns: Json }
      active_merchandising: {
        Args: Record<PropertyKey, never>
        Returns: {
          action: string
          product_id: string
        }[]
      }
      add_cash_movement: {
        Args: { _amount: number; _kind: string; _reason: string }
        Returns: undefined
      }
      add_order_delivery_note: {
        Args: { _note: string; _order_id: string }
        Returns: undefined
      }
      adjust_inventory:
        | {
            Args: {
              _action: string
              _quantity: number
              _reason: string
              _variant_id: string
            }
            Returns: undefined
          }
        | {
            Args: {
              _action: string
              _origin_type: string
              _quantity: number
              _reason: string
              _unit_cost: number
              _variant_id: string
            }
            Returns: undefined
          }
      admin_archive_test_order: {
        Args: { _reason?: string; _reference: string }
        Returns: Json
      }
      admin_bulk_adjust_product_prices: {
        Args: { _delta: number; _mode: string; _product_ids: string[] }
        Returns: number
      }
      admin_cancel_settlement: {
        Args: { _note?: string; _settlement_id: string }
        Returns: undefined
      }
      admin_create_exchange_order: {
        Args: {
          _note?: string
          _quantity?: number
          _replacement_variant_id: string
          _return_id: string
        }
        Returns: Json
      }
      admin_create_return: {
        Args: {
          _description?: string
          _initial_status?: Database["public"]["Enums"]["return_status"]
          _items: Json
          _order_id: string
          _reason: string
        }
        Returns: Json
      }
      admin_create_settlement: {
        Args: {
          _note?: string
          _period_end?: string
          _period_start?: string
          _seller_id: string
        }
        Returns: Json
      }
      admin_customer_directory: {
        Args: { _limit?: number; _offset?: number; _q?: string }
        Returns: {
          cancelled_count: number
          city: string
          customer_key: string
          delivered_count: number
          email: string
          first_order_at: string
          full_name: string
          last_order_at: string
          order_count: number
          phone: string
          total: number
          total_spent: number
          user_id: string
        }[]
      }
      admin_delete_finance_record: {
        Args: { _id: string; _reason: string; _table: string }
        Returns: undefined
      }
      admin_duplicate_product: { Args: { _source_id: string }; Returns: string }
      admin_exists: { Args: Record<PropertyKey, never>; Returns: boolean }
      admin_get_ai_settings_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          ai_model: string
          assistant_enabled: boolean
          fal_key_hint: string
          has_fal_key: boolean
          has_openai_key: boolean
          has_replicate_token: boolean
          image_model: string
          openai_key_hint: string
          replicate_token_hint: string
          updated_at: string
        }[]
      }
      admin_get_ai_settings_status_v2: {
        Args: Record<PropertyKey, never>
        Returns: {
          ai_enabled: boolean
          ai_model: string
          assistant_enabled: boolean
          derja_tone: string
          fal_key_hint: string
          feature_flags: Json
          has_fal_key: boolean
          has_openai_key: boolean
          has_replicate_token: boolean
          image_model: string
          monthly_budget_usd: number
          openai_key_hint: string
          replicate_token_hint: string
          updated_at: string
        }[]
      }
      admin_get_anthropic_settings: {
        Args: Record<PropertyKey, never>
        Returns: {
          has_key: boolean
          key_hint: string
          model: string
          text_provider: string
        }[]
      }
      admin_get_google_settings: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_get_messaging_settings: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_get_meta_settings_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          access_token_hint: string
          ad_account_id: string
          capi_enabled: boolean
          catalog_id: string
          connection_status: string
          has_access_token: boolean
          last_error: string
          last_sync_at: string
          pixel_enabled: boolean
          pixel_id: string
          test_event_code: string
        }[]
      }
      admin_get_payment_gateways_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          api_key_hint: string
          display_name: string
          has_api_key: boolean
          has_webhook_secret: boolean
          is_enabled: boolean
          merchant_or_wallet_id: string
          mode: string
          provider_code: string
          updated_at: string
        }[]
      }
      admin_issue_credit_note: {
        Args: {
          _amount_tnd: number
          _notes?: string
          _return_id: string
          _valid_days?: number
        }
        Returns: Json
      }
      admin_manage_tokens: {
        Args: { _amount: number; _note?: string; _target_user_id: string }
        Returns: Json
      }
      admin_record_settlement_payment: {
        Args: { _amount: number; _note?: string; _settlement_id: string }
        Returns: Json
      }
      admin_review_seller: {
        Args: {
          _note?: string
          _seller_id: string
          _status: Database["public"]["Enums"]["seller_status"]
        }
        Returns: undefined
      }
      admin_revoke_sessions: { Args: { _user_id: string }; Returns: number }
      admin_save_ai_settings: {
        Args: {
          _ai_model?: string
          _assistant_enabled?: boolean
          _clear_fal_key?: boolean
          _clear_openai_key?: boolean
          _clear_replicate_token?: boolean
          _fal_api_key?: string
          _image_model?: string
          _openai_api_key?: string
          _replicate_api_token?: string
        }
        Returns: undefined
      }
      admin_save_ai_settings_v2: {
        Args: {
          _ai_enabled?: boolean
          _ai_model?: string
          _assistant_enabled?: boolean
          _clear_fal_key?: boolean
          _clear_monthly_budget?: boolean
          _clear_openai_key?: boolean
          _clear_replicate_token?: boolean
          _derja_tone?: string
          _fal_api_key?: string
          _feature_flags?: Json
          _image_model?: string
          _monthly_budget_usd?: number
          _openai_api_key?: string
          _replicate_api_token?: string
        }
        Returns: undefined
      }
      admin_save_anthropic_settings: {
        Args: {
          _api_key?: string
          _clear_key?: boolean
          _model?: string
          _text_provider?: string
        }
        Returns: undefined
      }
      admin_save_google_settings: {
        Args: {
          _ga4_measurement_id?: string
          _google_enabled?: boolean
          _google_site_verification?: string
          _gtm_container_id?: string
        }
        Returns: undefined
      }
      admin_save_messaging_settings: {
        Args: {
          _sms_api_key?: string
          _sms_enabled?: boolean
          _sms_provider?: string
          _sms_sender_id?: string
          _whatsapp_access_token?: string
          _whatsapp_business_account_id?: string
          _whatsapp_enabled: boolean
          _whatsapp_phone_number_id?: string
        }
        Returns: undefined
      }
      admin_save_meta_settings: {
        Args: {
          _ad_account_id?: string
          _capi_access_token?: string
          _capi_enabled?: boolean
          _catalog_id?: string
          _clear_token?: boolean
          _connection_status?: string
          _last_error?: string
          _pixel_enabled?: boolean
          _pixel_id?: string
          _test_event_code?: string
        }
        Returns: undefined
      }
      admin_save_payment_gateway: {
        Args: {
          _api_key?: string
          _clear_api_key?: boolean
          _is_enabled: boolean
          _merchant_or_wallet_id?: string
          _mode: string
          _provider_code: string
          _webhook_secret?: string
        }
        Returns: undefined
      }
      admin_set_active_theme: { Args: { _id: string }; Returns: undefined }
      admin_set_seller_commission: {
        Args: {
          _commission_pct: number
          _fixed_fee?: number
          _note?: string
          _seller_id: string
        }
        Returns: undefined
      }
      admin_update_customer_profile: {
        Args: { _full_name: string; _phone?: string; _user_id: string }
        Returns: undefined
      }
      allocate_order_batches: { Args: { _order_id: string }; Returns: number }
      anonymise_inactive_customer: {
        Args: { _key: string }
        Returns: undefined
      }
      apply_import_product_update: {
        Args: {
          _batch_id: string
          _cost?: number
          _name_ar: string
          _name_fr: string
          _price: number
          _product_id: string
        }
        Returns: Json
      }
      apply_scheduled_prices: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      apply_shipment_landed_cost: {
        Args: {
          _allocation_method: string
          _allocations: Json
          _shipment_id: string
        }
        Returns: number
      }
      approve_operating_expense: {
        Args: { _approve?: boolean; _expense_id: string }
        Returns: Json
      }
      approve_price_change: { Args: { _id: string }; Returns: undefined }
      approve_purchase_order: {
        Args: { _note?: string; _po_id: string }
        Returns: undefined
      }
      assign_batch_origin: {
        Args: {
          _batch_id: string
          _origin_type: string
          _supplier_id?: string
          _unit_cost?: number
        }
        Returns: undefined
      }
      boost_product: {
        Args: { _days?: number; _product_id: string; _tier: string }
        Returns: Json
      }
      campaign_acquisition: {
        Args: Record<PropertyKey, never>
        Returns: {
          new_customers: number
          orders: number
          spend: number
          utm_campaign: string
        }[]
      }
      campaign_landing: { Args: { _slug: string }; Returns: Json }
      cancel_my_order: {
        Args: { _order_id: string; _reason?: string }
        Returns: undefined
      }
      cancel_preorder: { Args: { _id: string }; Returns: undefined }
      cancel_scheduled_price: { Args: { _id: string }; Returns: undefined }
      carrier_apply_order_status: {
        Args: {
          _order_id: string
          _status: Database["public"]["Enums"]["order_status"]
        }
        Returns: boolean
      }
      cash_forecast: { Args: Record<PropertyKey, never>; Returns: Json }
      check_b2b_credit_order: {
        Args: { _order_total_tnd: number; _user_id: string }
        Returns: Json
      }
      check_media_usage_before_delete: { Args: { _url: string }; Returns: Json }
      check_ops_stock_and_pickup_incidents: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      check_product_price_floors: { Args: { _variants: Json }; Returns: Json }
      check_promo: { Args: { _code: string; _subtotal: number }; Returns: Json }
      check_promo_items: {
        Args: { _code: string; _items: Json }
        Returns: Json
      }
      claim_first_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      claim_notifications: {
        Args: { _limit?: number }
        Returns: {
          attempts: number
          channel: string
          created_at: string
          dedupe_key: string
          event: string
          id: string
          last_error: string | null
          locked_at: string | null
          next_attempt_at: string
          order_id: string | null
          payload: NonNullable<Json>
          recipient: string
          sent_at: string | null
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "notification_outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_order_gift: {
        Args: { _gift_rule_id: string; _order_id: string }
        Returns: Json
      }
      close_cash_session: { Args: { _counted: number }; Returns: Json }
      collect_cod_payment: {
        Args: {
          _amount: number
          _collected_at?: string
          _collected_by: string
          _note?: string
          _order_id: string
        }
        Returns: undefined
      }
      complete_notification: {
        Args: { _error?: string; _id: string; _ok: boolean }
        Returns: undefined
      }
      complete_packing_and_handover: {
        Args: {
          _approve_exception?: boolean
          _carrier_ref?: string
          _checklist?: Json
          _dimensions?: string
          _handover?: boolean
          _package_type?: string
          _task_id: string
          _weight_kg?: number
        }
        Returns: Json
      }
      conversion_stats: { Args: { _days?: number }; Returns: Json }
      convert_preorder: { Args: { _id: string }; Returns: string }
      convert_quote_to_order: { Args: { _quote_id: string }; Returns: Json }
      create_cms_preview_token: {
        Args: {
          _draft_payload?: Json
          _entity_id?: string
          _entity_type?: string
          _target_path: string
        }
        Returns: Json
      }
      create_order: {
        Args: {
          _address: string
          _city: string
          _customer_name: string
          _delegation?: string
          _delivery_mode?: string
          _email: string
          _gift_card_code?: string
          _idempotency_key?: string
          _instructions: string
          _items: Json
          _locale?: string
          _loyalty_points?: number
          _otp_token?: string
          _payment_method?: string
          _phone: string
          _pickup_warehouse_id?: string
          _promo_code?: string
          _save_address?: boolean
        }
        Returns: Json
      }
      create_pos_sale: {
        Args: {
          _city?: string
          _customer_name?: string
          _items?: Json
          _note?: string
          _payment_method?: string
          _phone?: string
        }
        Returns: Json
      }
      create_preorder: {
        Args: {
          _address: string
          _city: string
          _customer_name: string
          _email?: string
          _phone: string
          _quantity: number
          _variant_id: string
        }
        Returns: undefined
      }
      create_product_import_batch: {
        Args: { _filename: string; _row_count: number }
        Returns: string
      }
      create_sav_repair: {
        Args: {
          _customer_name: string
          _email: string
          _issue_description: string
          _order_id?: string
          _phone: string
          _product_id?: string
          _product_name: string
          _serial_number?: string
        }
        Returns: Json
      }
      current_seller_id: { Args: Record<PropertyKey, never>; Returns: string }
      decide_quarantine: {
        Args: { _id: string; _note: string; _release: boolean }
        Returns: undefined
      }
      decide_stock_adjustment: {
        Args: { _approve: boolean; _request_id: string }
        Returns: undefined
      }
      delete_product: { Args: { _product_id: string }; Returns: string }
      detect_automation_conflicts: {
        Args: Record<PropertyKey, never>
        Returns: {
          conflicting_slugs: string[]
          priority: number
          trigger_event: string
        }[]
      }
      dispatch_back_in_stock_for_variant: {
        Args: { _variant_id: string }
        Returns: number
      }
      document_price_change: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      enqueue_automation_dead_letter: {
        Args: {
          _correlation_id: string
          _error_message: string
          _idempotency_key?: string
          _payload: Json
          _trigger_event: string
          _workflow_id: string
        }
        Returns: Json
      }
      experiment_results: {
        Args: { _experiment_id: string }
        Returns: {
          orders: number
          variant: string
          visitors: number
        }[]
      }
      expire_loyalty_points: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      expire_unpaid_online_orders: {
        Args: { _minutes?: number }
        Returns: number
      }
      export_accounting_ledger: {
        Args: { _from: string; _to: string }
        Returns: Json
      }
      export_carrier_manifest: { Args: { _status?: string }; Returns: Json }
      export_customers_csv: { Args: Record<PropertyKey, never>; Returns: Json }
      export_my_data: { Args: Record<PropertyKey, never>; Returns: Json }
      export_newsletter_csv: { Args: Record<PropertyKey, never>; Returns: Json }
      export_orders_csv: { Args: Record<PropertyKey, never>; Returns: Json }
      follow_up_delivery_dispute: {
        Args: { _dispute_id: string; _note: string; _status: string }
        Returns: undefined
      }
      get_ai_monthly_spend_usd: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_ai_public_flags: { Args: Record<PropertyKey, never>; Returns: Json }
      get_assistant_public_status: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      get_best_sellers: {
        Args: { _limit?: number }
        Returns: {
          product_id: string
          sold: number
        }[]
      }
      get_bundle_margin: { Args: { _bundle_id: string }; Returns: Json }
      get_category_attributes: {
        Args: { _category_id: string }
        Returns: {
          category_id: string
          code: string
          depth: number
          display_order: number
          id: string
          inherited: boolean
          is_filterable: boolean
          is_required: boolean
          is_searchable: boolean
          is_variant: boolean
          name_ar: string
          name_fr: string
          type: Database["public"]["Enums"]["attribute_type"]
          unit: string
        }[]
      }
      get_customer_360: { Args: { _customer_id: string }; Returns: Json }
      get_degraded_connectors: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      get_google_tracking_public_config: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_meta_pixel_public_config: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_my_loyalty_summary: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_my_rbac_profile: { Args: Record<PropertyKey, never>; Returns: Json }
      get_or_create_token_balance: {
        Args: { _user_id?: string }
        Returns: {
          balance: number
          total_earned: number
          total_spent: number
          user_id: string
        }[]
      }
      get_origin_financial_summary: {
        Args: { _from?: string; _to?: string }
        Returns: Json
      }
      get_overdue_quotes: { Args: Record<PropertyKey, never>; Returns: Json }
      get_partner_performance_report: {
        Args: { _days?: number }
        Returns: Json
      }
      get_product_bundles_for_product: {
        Args: { _product_id?: string }
        Returns: Json
      }
      get_product_store_availability: {
        Args: { _product_id: string }
        Returns: Json
      }
      get_public_payment_methods: {
        Args: Record<PropertyKey, never>
        Returns: {
          display_name: string
          mode: string
          provider_code: string
        }[]
      }
      get_public_stamp_duty: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_seller_shop: { Args: { _slug: string }; Returns: Json }
      get_trending_products: {
        Args: { _days?: number; _limit?: number }
        Returns: Json
      }
      get_variant_availability: {
        Args: { _product_ids: string[] }
        Returns: {
          available: number
          product_id: string
          variant_id: string
        }[]
      }
      has_permission: { Args: { _perm: string }; Returns: boolean }
      has_purchased: { Args: { _product_id: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_staff_permission: { Args: { _perm: string }; Returns: boolean }
      import_cod_statement: {
        Args: {
          _file_hash: string
          _file_name: string
          _lines: Json
          _provider_id: string
          _statement_date: string
          _statement_ref: string
        }
        Returns: Json
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_seller: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      log_ai_usage: {
        Args: {
          _cache_hit?: boolean
          _estimated_cost_usd?: number
          _feature: string
          _input_tokens?: number
          _latency_ms?: number
          _model?: string
          _outcome?: string
          _output_tokens?: number
          _prompt_summary?: string
          _provider?: string
          _surface?: string
        }
        Returns: string
      }
      log_audit_event: {
        Args: {
          _action: string
          _entity_id?: string
          _entity_type?: string
          _metadata?: Json
          _module: string
          _summary: string
        }
        Returns: string
      }
      log_recommendation: {
        Args: { _block: string; _click?: boolean }
        Returns: undefined
      }
      log_search_miss: { Args: { _q: string }; Returns: undefined }
      log_search_term: {
        Args: { _click?: boolean; _q: string }
        Returns: undefined
      }
      mark_order_ready_for_pickup: {
        Args: { _order_id: string }
        Returns: Json
      }
      mask_secret_hint: { Args: { _val: string }; Returns: string }
      media_usage: {
        Args: { _paths: string[] }
        Returns: {
          location: string
          path: string
        }[]
      }
      merge_customers: {
        Args: { _source: string; _target: string }
        Returns: string
      }
      mfa_satisfied: { Args: Record<PropertyKey, never>; Returns: boolean }
      moderate_listing: {
        Args: {
          _action: Database["public"]["Enums"]["moderation_action"]
          _note?: string
          _product_id: string
        }
        Returns: undefined
      }
      my_admin_access: { Args: Record<PropertyKey, never>; Returns: Json }
      my_seller_id: { Args: Record<PropertyKey, never>; Returns: string }
      next_cycle_count_variants: {
        Args: { _limit?: number }
        Returns: {
          available: number
          variant_id: string
        }[]
      }
      normalize_phone: { Args: { _phone: string }; Returns: string }
      open_cash_session: { Args: { _opening_float: number }; Returns: string }
      open_delivery_dispute: {
        Args: { _amount: number; _subject: string; _tracking: string }
        Returns: string
      }
      open_supplier_credits: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      otp_issue: { Args: { _code: string; _phone: string }; Returns: string }
      otp_verify: { Args: { _code: string; _phone: string }; Returns: Json }
      pos_refund: {
        Args: { _items: Json; _reason: string; _reference: string }
        Returns: Json
      }
      preorder_info: { Args: { _variant_id: string }; Returns: Json }
      preview_automation_workflow: {
        Args: { _workflow_id: string }
        Returns: Json
      }
      preview_gift_margin: { Args: { _gift_rule_id: string }; Returns: Json }
      process_deletion_request: {
        Args: { _approve: boolean; _request_id: string }
        Returns: undefined
      }
      process_expired_pickups: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      process_return: {
        Args: { _items: Json; _note?: string; _return_id: string }
        Returns: Json
      }
      quarantine_stock: {
        Args: { _quantity: number; _reason: string; _sku: string }
        Returns: string
      }
      quote_delivery: {
        Args: {
          _city: string
          _delegation?: string
          _items?: Json
          _subtotal: number
        }
        Returns: Json
      }
      raise_ops_incident: {
        Args: {
          _category: string
          _dedupe_key?: string
          _details?: Json
          _severity: string
          _source_key?: string
          _title: string
        }
        Returns: string
      }
      rate_limit_hit: {
        Args: { _key: string; _max: number; _window_seconds: number }
        Returns: boolean
      }
      rate_support_ticket: {
        Args: { _phone: string; _rating: number; _reference: string }
        Returns: boolean
      }
      recalculate_warehouse_stock: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      receive_purchase_order_item: {
        Args: { _po_item_id: string; _qty: number; _shipment_id?: string }
        Returns: Json
      }
      reconcile_cod_remittance: {
        Args: {
          _bank_reference?: string
          _notes?: string
          _provider_id: string
          _received_tnd: number
          _remittance_date?: string
          _shipment_ids: string[]
        }
        Returns: Json
      }
      reconcile_cod_shipment: { Args: { _shipment_id: string }; Returns: Json }
      record_ai_feedback: {
        Args: {
          _edited_before_apply?: boolean
          _feature: string
          _metadata?: Json
          _rating: string
          _reason?: string
          _reference_id?: string
          _surface: string
        }
        Returns: string
      }
      record_b2b_payment: {
        Args: { _amount_tnd: number; _order_id: string }
        Returns: Json
      }
      record_carrier_failure_replay: {
        Args: { _error?: string; _failure_id: string; _success: boolean }
        Returns: Json
      }
      record_connector_health: {
        Args: { _connector_code: string; _error?: string; _ok: boolean }
        Returns: Json
      }
      record_experiment_visit: {
        Args: { _experiment_id: string; _variant: string; _visitor: string }
        Returns: undefined
      }
      record_import_product_created: {
        Args: { _batch_id: string; _product_id: string }
        Returns: undefined
      }
      record_manual_audit_check: {
        Args: { _check_key: string; _evidence_note?: string; _status: string }
        Returns: Json
      }
      record_product_view: { Args: { _product_id: string }; Returns: undefined }
      record_recommendation_event: {
        Args: {
          _block_key: string
          _consented: boolean
          _event_type: string
          _product_id?: string
          _revenue_tnd?: number
        }
        Returns: boolean
      }
      record_site_visit: { Args: { _visitor: string }; Returns: undefined }
      record_visit_step: {
        Args: { _step: string; _visitor: string }
        Returns: undefined
      }
      redeem_loyalty_points: { Args: { _points?: number }; Returns: Json }
      register_variant_barcode: {
        Args: {
          _code?: string
          _is_primary?: boolean
          _origin?: string
          _variant_id: string
        }
        Returns: Json
      }
      replay_notification: { Args: { _id: string }; Returns: undefined }
      report_picking_exception: {
        Args: {
          _qty: number
          _reason: string
          _task_id: string
          _task_item_id: string
          _type: string
        }
        Returns: Json
      }
      request_account_deletion: { Args: { _note?: string }; Returns: undefined }
      request_customer_quote: {
        Args: {
          _address: string
          _city: string
          _company_name: string
          _customer_name: string
          _email: string
          _items: Json
          _notes: string
          _phone: string
        }
        Returns: Json
      }
      request_price_floor_approval: {
        Args: {
          _field: string
          _reason: string
          _requested_price: number
          _variant_id: string
        }
        Returns: Json
      }
      request_return: {
        Args: {
          _description?: string
          _items: Json
          _order_id: string
          _photos?: string[]
          _reason: string
        }
        Returns: Json
      }
      request_return_with_resolution: {
        Args: {
          _description?: string
          _exchange_note?: string
          _items: Json
          _order_id: string
          _photos?: string[]
          _reason: string
          _resolution_type?: string
        }
        Returns: Json
      }
      require_seller: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string | null
          admin_note: string | null
          approved_at: string | null
          approved_by: string | null
          city: string
          created_at: string
          description_ar: string | null
          description_fr: string | null
          email: string | null
          extra: NonNullable<Json>
          id: string
          logo_url: string | null
          phone: string
          rating_avg: number
          rating_count: number
          shop_name: string
          shop_slug: string
          status: Database["public"]["Enums"]["seller_status"]
          suspended_at: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "seller_profiles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reset_app_setting: {
        Args: { _key: string; _reason?: string }
        Returns: Json
      }
      resolve_ai_approval: {
        Args: { _approval_id: string; _decision: string; _note?: string }
        Returns: Json
      }
      resolve_cms_preview_entity: {
        Args: { _entity_type: string; _slug: string; _token: string }
        Returns: Json
      }
      resolve_cod_statement_line: {
        Args: {
          _action: string
          _line_id: string
          _note?: string
          _shipment_id?: string
        }
        Returns: Json
      }
      resolve_ops_incident_by_key: {
        Args: { _dedupe_key: string }
        Returns: number
      }
      restore_ended_campaign_snapshots: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      retention_candidates: {
        Args: Record<PropertyKey, never>
        Returns: {
          customer_key: string
          full_name: string
          last_activity: string
        }[]
      }
      retry_automation_dead_letter: {
        Args: { _dead_letter_id: string; _mark_resolved?: boolean }
        Returns: Json
      }
      return_to_supplier: {
        Args: {
          _amount_tnd: number
          _quantity: number
          _reason: string
          _supplier_id: string
          _variant_id: string
        }
        Returns: string
      }
      review_price_floor_approval: {
        Args: { _approval_id: string; _approve: boolean }
        Returns: Json
      }
      rollback_automation_workflow: {
        Args: { _target_version: number; _workflow_id: string }
        Returns: Json
      }
      rollback_product_import_batch: {
        Args: { _batch_id: string }
        Returns: Json
      }
      run_audit_total: {
        Args: { _app_version?: string; _scope?: string }
        Returns: string
      }
      run_automation_sweep: { Args: Record<PropertyKey, never>; Returns: Json }
      run_data_retention_purge: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      save_product: {
        Args: {
          _attributes: Json
          _images: Json
          _product: Json
          _variants: Json
        }
        Returns: string
      }
      save_product_trade_profile: {
        Args: { _product_id: string; _profile: Json }
        Returns: undefined
      }
      scan_picking_item: {
        Args: {
          _code: string
          _idempotency_key?: string
          _qty?: number
          _task_id: string
        }
        Returns: Json
      }
      schedule_price: {
        Args: {
          _ends_at: string
          _product_id: string
          _promo_price: number
          _starts_at: string
        }
        Returns: string
      }
      search_products: {
        Args: {
          _brands?: string[]
          _category_id?: string
          _filters?: Json
          _in_stock?: boolean
          _limit?: number
          _max_price?: number
          _min_price?: number
          _offset?: number
          _on_sale?: boolean
          _q?: string
          _sort?: string
        }
        Returns: {
          product_id: string
          total: number
        }[]
      }
      seller_adjust_inventory: {
        Args: {
          _action: string
          _quantity: number
          _reason: string
          _variant_id: string
        }
        Returns: undefined
      }
      seller_listing_detail: { Args: { _product_id: string }; Returns: Json }
      seller_owns_return: { Args: { _return_id: string }; Returns: boolean }
      seller_set_listing_status: {
        Args: {
          _product_id: string
          _status: Database["public"]["Enums"]["product_status"]
        }
        Returns: undefined
      }
      seller_update_return_status: {
        Args: {
          _note?: string
          _return_id: string
          _status: Database["public"]["Enums"]["return_status"]
        }
        Returns: undefined
      }
      send_customer_quote: {
        Args: {
          _discount_tnd?: number
          _items?: Json
          _quote_id: string
          _valid_until?: string
        }
        Returns: Json
      }
      set_app_setting: {
        Args: { _key: string; _reason?: string; _value: Json }
        Returns: Json
      }
      set_finance_period_lock: {
        Args: { _note: string; _until: string }
        Returns: undefined
      }
      set_low_stock_threshold: {
        Args: { _threshold: number; _variant_id: string }
        Returns: undefined
      }
      set_shipment_status: {
        Args: { _shipment_id: string; _status: string }
        Returns: Json
      }
      set_supplier_credit_status: {
        Args: { _id: string; _status: string }
        Returns: undefined
      }
      set_ticket_category: {
        Args: { _category: string; _ticket_id: string }
        Returns: undefined
      }
      set_user_role: {
        Args: {
          _grant: boolean
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: undefined
      }
      set_variant_preorder: {
        Args: {
          _delay_ar?: string
          _delay_fr?: string
          _enabled: boolean
          _variant_id: string
        }
        Returns: undefined
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      simulate_automation_dry_run: {
        Args: { _days?: number; _trigger_type: string }
        Returns: Json
      }
      split_order: {
        Args: { _items: Json; _note?: string; _order_id: string }
        Returns: string
      }
      staff_get_ai_runtime_config: {
        Args: Record<PropertyKey, never>
        Returns: {
          ai_model: string
          assistant_enabled: boolean
          fal_api_key: string
          image_model: string
          openai_api_key: string
          replicate_api_token: string
        }[]
      }
      staff_get_ai_runtime_config_v2: {
        Args: Record<PropertyKey, never>
        Returns: {
          ai_enabled: boolean
          ai_model: string
          assistant_enabled: boolean
          derja_tone: string
          fal_api_key: string
          feature_flags: Json
          image_model: string
          monthly_budget_usd: number
          openai_api_key: string
          replicate_api_token: string
        }[]
      }
      staff_get_anthropic_runtime: {
        Args: Record<PropertyKey, never>
        Returns: {
          anthropic_api_key: string
          anthropic_model: string
          text_provider: string
        }[]
      }
      staff_get_delivery_providers_runtime: {
        Args: { _provider_id?: string }
        Returns: {
          adapter_type: string
          api_base_url: string
          cod_commission_pct: number
          code: string
          config: Json
          default_fee_tnd: number
          id: string
          is_active: boolean
          name: string
          return_fee_tnd: number
          webhook_secret: string
        }[]
      }
      staff_get_meta_runtime_secrets: {
        Args: Record<PropertyKey, never>
        Returns: {
          ad_account_id: string
          capi_access_token: string
          capi_enabled: boolean
          catalog_id: string
          pixel_id: string
          test_event_code: string
        }[]
      }
      staff_save_delivery_provider_api: {
        Args: {
          _adapter_type: string
          _api_base_url: string
          _config: Json
          _id: string
          _webhook_secret: string
        }
        Returns: undefined
      }
      start_fulfillment_task: { Args: { _order_id: string }; Returns: Json }
      stock_state_breakdown: {
        Args: Record<PropertyKey, never>
        Returns: {
          in_transit: number
          preparing: number
          returning_qty: number
          to_inspect: number
          variant_id: string
        }[]
      }
      submit_contact_inquiry: {
        Args: {
          _email?: string
          _full_name: string
          _message?: string
          _order_ref?: string
          _phone: string
          _subject?: string
        }
        Returns: Json
      }
      submit_listing: { Args: { _product_id: string }; Returns: undefined }
      submit_product_review: {
        Args: {
          _author_name?: string
          _comment?: string
          _photo_urls?: string[]
          _product_id: string
          _rating: number
          _title?: string
        }
        Returns: Json
      }
      submit_seller_application: { Args: { _payload: Json }; Returns: Json }
      submit_stock_adjustment: {
        Args: {
          _action: string
          _origin_type?: string
          _quantity: number
          _reason: string
          _unit_cost?: number
          _variant_id: string
        }
        Returns: string
      }
      subscribe_back_in_stock: {
        Args: {
          _email?: string
          _locale?: string
          _phone?: string
          _product_id: string
          _variant_id?: string
        }
        Returns: Json
      }
      subscribe_newsletter: {
        Args: { _email: string; _locale?: string }
        Returns: boolean
      }
      support_log_customer_message: {
        Args: { _body: string; _ticket_id: string }
        Returns: undefined
      }
      support_open_ticket: {
        Args: {
          _channel: string
          _email: string
          _full_name: string
          _message: string
          _order_ref: string
          _phone: string
          _subject: string
        }
        Returns: string
      }
      support_reply: {
        Args: { _body: string; _internal?: boolean; _ticket_id: string }
        Returns: undefined
      }
      support_update_ticket: {
        Args: {
          _assigned_to?: string
          _priority?: string
          _status?: string
          _ticket_id: string
          _unassign?: boolean
        }
        Returns: undefined
      }
      system_usage: { Args: Record<PropertyKey, never>; Returns: Json }
      team_mfa_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          enrolled: boolean
          user_id: string
        }[]
      }
      top_viewed_products: {
        Args: { _days?: number }
        Returns: {
          name: string
          prior_views: number
          product_id: string
          sku: string
          views: number
        }[]
      }
      track_order: {
        Args: { _phone: string; _reference: string }
        Returns: Json
      }
      track_sav_repair: {
        Args: { _phone: string; _ticket_number: string }
        Returns: Json
      }
      transition_order_domain_state: {
        Args: {
          _allow_reopen?: boolean
          _domain: string
          _idempotency_key?: string
          _metadata?: Json
          _order_id: string
          _reason?: string
          _source?: string
          _to_state: string
        }
        Returns: Json
      }
      unmerge_customers: { Args: { _merge_id: string }; Returns: undefined }
      unsubscribe_newsletter: { Args: { _email: string }; Returns: undefined }
      update_order_status: {
        Args: {
          _note?: string
          _order_id: string
          _status: Database["public"]["Enums"]["order_status"]
        }
        Returns: undefined
      }
      update_return_status: {
        Args: {
          _note?: string
          _return_id: string
          _status: Database["public"]["Enums"]["return_status"]
        }
        Returns: undefined
      }
      update_seller_order_status: {
        Args: {
          _note?: string
          _seller_group_id: string
          _status: Database["public"]["Enums"]["order_status"]
        }
        Returns: undefined
      }
      update_seller_profile: { Args: { _payload: Json }; Returns: undefined }
      upsert_abandoned_cart:
        | {
            Args: {
              _customer_email: string
              _customer_name: string
              _customer_phone: string
              _items: Json
              _session_key: string
              _subtotal_tnd: number
            }
            Returns: undefined
          }
        | {
            Args: {
              _customer_email: string
              _customer_name: string
              _customer_phone: string
              _items: Json
              _marketing_consent: boolean
              _session_key: string
              _subtotal_tnd: number
            }
            Returns: undefined
          }
      upsert_product_attribute_json_values: {
        Args: { _items: Json; _product_id: string }
        Returns: undefined
      }
      validate_cash_session: {
        Args: { _reason: string; _session_id: string }
        Returns: undefined
      }
      validate_cms_preview_token: { Args: { _token: string }; Returns: Json }
      validate_inventory_count: { Args: { _count_id: string }; Returns: number }
      variants_below_floor: {
        Args: Record<PropertyKey, never>
        Returns: {
          floor_price: number
          selling_price: number
          sku: string
          variant_id: string
        }[]
      }
      visit_funnel: { Args: { _days?: number }; Returns: Json }
    }
    Enums: {
      app_role: "admin" | "staff"
      attribute_type:
        | "text"
        | "number"
        | "boolean"
        | "dropdown"
        | "multi_select"
        | "color"
        | "date"
        | "measurement"
        | "range"
        | "dimension"
        | "structured"
      finance_entry_type:
        | "revenue"
        | "cogs"
        | "discount"
        | "delivery_income"
        | "cash_collected"
        | "refund"
        | "return_revenue_reversal"
        | "return_cogs_reversal"
        | "return_loss"
        | "damage_loss"
        | "commission"
        | "commission_reversal"
        | "seller_settlement"
        | "card_collected"
        | "card_refund"
      listing_condition: "new" | "like_new" | "good" | "acceptable" | "other"
      moderation_action:
        | "submitted"
        | "approved"
        | "rejected"
        | "paused"
        | "reactivated"
        | "archived"
        | "updated"
      movement_type:
        | "initial"
        | "restock"
        | "removal"
        | "reservation"
        | "reservation_release"
        | "shipment"
        | "delivery_return"
        | "return_restock"
        | "return_damaged"
        | "damage"
        | "damage_writeoff"
        | "damage_repaired"
        | "incoming"
        | "incoming_received"
        | "quarantine"
        | "quarantine_release"
      order_status:
        | "pending"
        | "unreachable"
        | "confirmed"
        | "preparing"
        | "ready_to_ship"
        | "shipped"
        | "out_for_delivery"
        | "refused"
        | "return_in_progress"
        | "delivered"
        | "cancelled"
        | "returned"
      payment_status: "unpaid" | "paid" | "refunded"
      product_status:
        | "draft"
        | "published"
        | "archived"
        | "pending"
        | "rejected"
        | "paused"
        | "ready"
      promotion_type: "percent" | "fixed"
      return_condition: "resalable" | "damaged" | "unsellable"
      return_status:
        | "requested"
        | "approved"
        | "rejected"
        | "received"
        | "processed"
      review_status: "published" | "hidden"
      seller_status: "pending" | "approved" | "rejected" | "suspended"
      settlement_status: "pending" | "partial" | "paid" | "cancelled"
      stock_state: "reserved" | "consumed" | "released"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      app_role: ["admin", "staff"],
      attribute_type: [
        "text",
        "number",
        "boolean",
        "dropdown",
        "multi_select",
        "color",
        "date",
        "measurement",
        "range",
        "dimension",
        "structured",
      ],
      finance_entry_type: [
        "revenue",
        "cogs",
        "discount",
        "delivery_income",
        "cash_collected",
        "refund",
        "return_revenue_reversal",
        "return_cogs_reversal",
        "return_loss",
        "damage_loss",
        "commission",
        "commission_reversal",
        "seller_settlement",
        "card_collected",
        "card_refund",
      ],
      listing_condition: ["new", "like_new", "good", "acceptable", "other"],
      moderation_action: [
        "submitted",
        "approved",
        "rejected",
        "paused",
        "reactivated",
        "archived",
        "updated",
      ],
      movement_type: [
        "initial",
        "restock",
        "removal",
        "reservation",
        "reservation_release",
        "shipment",
        "delivery_return",
        "return_restock",
        "return_damaged",
        "damage",
        "damage_writeoff",
        "damage_repaired",
        "incoming",
        "incoming_received",
        "quarantine",
        "quarantine_release",
      ],
      order_status: [
        "pending",
        "unreachable",
        "confirmed",
        "preparing",
        "ready_to_ship",
        "shipped",
        "out_for_delivery",
        "refused",
        "return_in_progress",
        "delivered",
        "cancelled",
        "returned",
      ],
      payment_status: ["unpaid", "paid", "refunded"],
      product_status: [
        "draft",
        "published",
        "archived",
        "pending",
        "rejected",
        "paused",
        "ready",
      ],
      promotion_type: ["percent", "fixed"],
      return_condition: ["resalable", "damaged", "unsellable"],
      return_status: [
        "requested",
        "approved",
        "rejected",
        "received",
        "processed",
      ],
      review_status: ["published", "hidden"],
      seller_status: ["pending", "approved", "rejected", "suspended"],
      settlement_status: ["pending", "partial", "paid", "cancelled"],
      stock_state: ["reserved", "consumed", "released"],
    },
  },
} as const
