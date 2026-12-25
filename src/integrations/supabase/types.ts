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
  public: {
    Tables: {
      app_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      apps: {
        Row: {
          api_key_id: string
          created_at: string
          description: string | null
          hmac_secret_enc: string
          id: string
          key_mask: string
          key_prefix: string
          name: string
          secret_set_at: string
          secret_version: number
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          api_key_id: string
          created_at?: string
          description?: string | null
          hmac_secret_enc: string
          id?: string
          key_mask?: string
          key_prefix?: string
          name: string
          secret_set_at?: string
          secret_version?: number
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          api_key_id?: string
          created_at?: string
          description?: string | null
          hmac_secret_enc?: string
          id?: string
          key_mask?: string
          key_prefix?: string
          name?: string
          secret_set_at?: string
          secret_version?: number
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      forum_categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          slug: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          slug: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          slug?: string
          sort_order?: number
        }
        Relationships: []
      }
      forum_replies: {
        Row: {
          body: string
          created_at: string
          hidden: boolean
          id: string
          score: number
          thread_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          hidden?: boolean
          id?: string
          score?: number
          thread_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          hidden?: boolean
          id?: string
          score?: number
          thread_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "forum_replies_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "forum_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_reports: {
        Row: {
          created_at: string
          id: string
          reason: string
          reporter_id: string
          status: string
          target_id: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reason: string
          reporter_id: string
          status?: string
          target_id: string
          target_type: string
        }
        Update: {
          created_at?: string
          id?: string
          reason?: string
          reporter_id?: string
          status?: string
          target_id?: string
          target_type?: string
        }
        Relationships: []
      }
      forum_threads: {
        Row: {
          body: string
          category_id: string
          created_at: string
          hidden: boolean
          id: string
          last_activity_at: string
          locked: boolean
          pinned: boolean
          reply_count: number
          score: number
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          category_id: string
          created_at?: string
          hidden?: boolean
          id?: string
          last_activity_at?: string
          locked?: boolean
          pinned?: boolean
          reply_count?: number
          score?: number
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          category_id?: string
          created_at?: string
          hidden?: boolean
          id?: string
          last_activity_at?: string
          locked?: boolean
          pinned?: boolean
          reply_count?: number
          score?: number
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "forum_threads_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "forum_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_votes: {
        Row: {
          created_at: string
          target_id: string
          target_type: string
          user_id: string
          value: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          target_id: string
          target_type: string
          user_id: string
          value: number
        }
        Update: {
          created_at?: string
          target_id?: string
          target_type?: string
          user_id?: string
          value?: number
        }
        Relationships: []
      }
      integration_credentials: {
        Row: {
          config: NonNullable<Json>
          config_enc: string | null
          created_at: string
          enabled: boolean
          id: string
          provider: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          config_enc?: string | null
          created_at?: string
          enabled?: boolean
          id?: string
          provider: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          config?: NonNullable<Json>
          config_enc?: string | null
          created_at?: string
          enabled?: boolean
          id?: string
          provider?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      license_blocklist: {
        Row: {
          created_at: string
          hwid: string | null
          id: string
          ip: string | null
          license_key: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hwid?: string | null
          id?: string
          ip?: string | null
          license_key: string
          reason: string
        }
        Update: {
          created_at?: string
          hwid?: string | null
          id?: string
          ip?: string | null
          license_key?: string
          reason?: string
        }
        Relationships: []
      }
      license_sessions: {
        Row: {
          app_id: string
          bound_country: string | null
          bound_ip: string
          bound_sub_app: string | null
          bound_ua_hash: string
          created_at: string
          current_signing_key: string
          expires_at: string
          hwid: string
          id: string
          last_seen_at: string
          license_id: string
          request_count: number
          revoked: boolean
          revoked_reason: string | null
          session_token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_id: string
          bound_country?: string | null
          bound_ip: string
          bound_sub_app?: string | null
          bound_ua_hash: string
          created_at?: string
          current_signing_key: string
          expires_at?: string
          hwid: string
          id?: string
          last_seen_at?: string
          license_id: string
          request_count?: number
          revoked?: boolean
          revoked_reason?: string | null
          session_token: string
          user_id: string
        }
        Update: {
          app_id?: string
          bound_country?: string | null
          bound_ip?: string
          bound_sub_app?: string | null
          bound_ua_hash?: string
          created_at?: string
          current_signing_key?: string
          expires_at?: string
          hwid?: string
          id?: string
          last_seen_at?: string
          license_id?: string
          request_count?: number
          revoked?: boolean
          revoked_reason?: string | null
          session_token?: string
          user_id?: string
        }
        Relationships: []
      }
      license_sub_apps: {
        Row: {
          created_at: string
          license_id: string
          sub_app_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          license_id: string
          sub_app_id: string
        }
        Update: {
          created_at?: string
          license_id?: string
          sub_app_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "license_sub_apps_license_id_fkey"
            columns: ["license_id"]
            isOneToOne: false
            referencedRelation: "licenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "license_sub_apps_sub_app_id_fkey"
            columns: ["sub_app_id"]
            isOneToOne: false
            referencedRelation: "sub_apps"
            referencedColumns: ["id"]
          },
        ]
      }
      licenses: {
        Row: {
          activated_at: string | null
          app_id: string
          created_at: string
          customer_email: string | null
          duration_days: number | null
          expires_at: string | null
          hwid: string | null
          id: string
          last_validated_at: string | null
          license_key: string
          notes: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          app_id: string
          created_at?: string
          customer_email?: string | null
          duration_days?: number | null
          expires_at?: string | null
          hwid?: string | null
          id?: string
          last_validated_at?: string | null
          license_key: string
          notes?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          activated_at?: string | null
          app_id?: string
          created_at?: string
          customer_email?: string | null
          duration_days?: number | null
          expires_at?: string | null
          hwid?: string | null
          id?: string
          last_validated_at?: string | null
          license_key?: string
          notes?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "licenses_app_id_fkey"
            columns: ["app_id"]
            isOneToOne: false
            referencedRelation: "apps"
            referencedColumns: ["id"]
          },
        ]
      }
      nonces: {
        Row: {
          app_id: string
          expires_at: string
          id: string
          license_key: string
          nonce: string
          used_at: string
        }
        ComputedFields: never
        Insert: {
          app_id: string
          expires_at?: string
          id?: string
          license_key: string
          nonce: string
          used_at?: string
        }
        Update: {
          app_id?: string
          expires_at?: string
          id?: string
          license_key?: string
          nonce?: string
          used_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "nonces_app_id_fkey"
            columns: ["app_id"]
            isOneToOne: false
            referencedRelation: "apps"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          email: string | null
          id: string
          parent_user_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          parent_user_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          parent_user_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          count: number
          key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          key: string
          window_start?: string
        }
        Update: {
          count?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      sub_apps: {
        Row: {
          app_id: string
          created_at: string
          description: string | null
          id: string
          name: string
          slug: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_id: string
          created_at?: string
          description?: string | null
          id?: string
          name: string
          slug: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          app_id?: string
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          slug?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sub_apps_app_id_fkey"
            columns: ["app_id"]
            isOneToOne: false
            referencedRelation: "apps"
            referencedColumns: ["id"]
          },
        ]
      }
      sub_user_invites: {
        Row: {
          child_user_id: string | null
          created_at: string
          email: string
          id: string
          parent_user_id: string
          quota_3month: number
          quota_day: number
          quota_lifetime: number
          quota_month: number
          quota_week: number
          status: string
          updated_at: string
          used_3month: number
          used_day: number
          used_lifetime: number
          used_month: number
          used_week: number
        }
        ComputedFields: never
        Insert: {
          child_user_id?: string | null
          created_at?: string
          email: string
          id?: string
          parent_user_id: string
          quota_3month?: number
          quota_day?: number
          quota_lifetime?: number
          quota_month?: number
          quota_week?: number
          status?: string
          updated_at?: string
          used_3month?: number
          used_day?: number
          used_lifetime?: number
          used_month?: number
          used_week?: number
        }
        Update: {
          child_user_id?: string | null
          created_at?: string
          email?: string
          id?: string
          parent_user_id?: string
          quota_3month?: number
          quota_day?: number
          quota_lifetime?: number
          quota_month?: number
          quota_week?: number
          status?: string
          updated_at?: string
          used_3month?: number
          used_day?: number
          used_lifetime?: number
          used_month?: number
          used_week?: number
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          id: string
          status: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          tier: Database["public"]["Enums"]["subscription_tier"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          id?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tier?: Database["public"]["Enums"]["subscription_tier"]
          updated_at?: string
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          id?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tier?: Database["public"]["Enums"]["subscription_tier"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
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
      validation_logs: {
        Row: {
          app_id: string | null
          created_at: string
          hwid: string | null
          id: string
          ip: string | null
          license_key: string | null
          reason: string | null
          success: boolean
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          app_id?: string | null
          created_at?: string
          hwid?: string | null
          id?: string
          ip?: string | null
          license_key?: string | null
          reason?: string | null
          success: boolean
          user_id?: string | null
        }
        Update: {
          app_id?: string | null
          created_at?: string
          hwid?: string | null
          id?: string
          ip?: string | null
          license_key?: string | null
          reason?: string | null
          success?: boolean
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "validation_logs_app_id_fkey"
            columns: ["app_id"]
            isOneToOne: false
            referencedRelation: "apps"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      check_rate_limit: {
        Args: { _key: string; _max: number; _window_seconds: number }
        Returns: boolean
      }
      duration_bucket: { Args: { _days: number }; Returns: string }
      generate_license: {
        Args: {
          _app_id: string
          _customer_email: string
          _duration_days: number
          _license_key: string
          _notes: string
        }
        Returns: {
          activated_at: string | null
          app_id: string
          created_at: string
          customer_email: string | null
          duration_days: number | null
          expires_at: string | null
          hwid: string | null
          id: string
          last_validated_at: string | null
          license_key: string
          notes: string | null
          status: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "licenses"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      get_parent_user: { Args: { _user_id: string }; Returns: string }
      has_staff_role: { Args: { _user_id: string }; Returns: boolean }
      is_platform_owner: { Args: { _user_id: string }; Returns: boolean }
      is_super_admin: { Args: { _user_id: string }; Returns: boolean }
      set_license_sub_apps: {
        Args: { _license_id: string; _sub_app_ids: string[] }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "super_admin" | "admin"
      subscription_status: "active" | "past_due" | "canceled" | "incomplete"
      subscription_tier: "free" | "pro" | "business"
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
  public: {
    Enums: {
      app_role: ["super_admin", "admin"],
      subscription_status: ["active", "past_due", "canceled", "incomplete"],
      subscription_tier: ["free", "pro", "business"],
    },
  },
} as const
