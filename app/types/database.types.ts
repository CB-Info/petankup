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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      free_match_invitations: {
        Row: {
          created_at: string
          id: string
          match_id: string
          player_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          match_id: string
          player_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          match_id?: string
          player_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "free_match_invitations_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "free_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "free_match_invitations_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "free_match_players"
            referencedColumns: ["id"]
          },
        ]
      }
      free_match_players: {
        Row: {
          created_at: string
          display_name: string
          id: string
          match_id: string
          side: Database["public"]["Enums"]["free_match_side"]
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          display_name: string
          id?: string
          match_id: string
          side: Database["public"]["Enums"]["free_match_side"]
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          match_id?: string
          side?: Database["public"]["Enums"]["free_match_side"]
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "free_match_players_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "free_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      free_matches: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          played_on: string
          score_a: number
          score_b: number
          updated_at: string
          visibility: Database["public"]["Enums"]["free_match_visibility"]
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          played_on?: string
          score_a: number
          score_b: number
          updated_at?: string
          visibility?: Database["public"]["Enums"]["free_match_visibility"]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          played_on?: string
          score_a?: number
          score_b?: number
          updated_at?: string
          visibility?: Database["public"]["Enums"]["free_match_visibility"]
        }
        Relationships: []
      }
      friendships: {
        Row: {
          created_at: string
          id: string
          requester_id: string
          status: Database["public"]["Enums"]["friendship_status"]
          updated_at: string
          user_high_id: string
          user_low_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          requester_id: string
          status?: Database["public"]["Enums"]["friendship_status"]
          updated_at?: string
          user_high_id: string
          user_low_id: string
        }
        Update: {
          created_at?: string
          id?: string
          requester_id?: string
          status?: Database["public"]["Enums"]["friendship_status"]
          updated_at?: string
          user_high_id?: string
          user_low_id?: string
        }
        Relationships: []
      }
      player_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          confirmed_at: string | null
          created_at: string
          display_name: string
          id: string
          updated_at: string
          visibility: Database["public"]["Enums"]["profile_visibility"]
        }
        Insert: {
          confirmed_at?: string | null
          created_at?: string
          display_name: string
          id: string
          updated_at?: string
          visibility?: Database["public"]["Enums"]["profile_visibility"]
        }
        Update: {
          confirmed_at?: string | null
          created_at?: string
          display_name?: string
          id?: string
          updated_at?: string
          visibility?: Database["public"]["Enums"]["profile_visibility"]
        }
        Relationships: []
      }
      team_players: {
        Row: {
          created_at: string
          display_name: string
          id: string
          team_id: string
          tournament_id: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          display_name: string
          id?: string
          team_id: string
          tournament_id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          team_id?: string
          tournament_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "team_players_team_belongs_to_tournament"
            columns: ["team_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "tournament_id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string
          id: string
          name: string
          tournament_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          tournament_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          tournament_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teams_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_invitations: {
        Row: {
          created_at: string
          id: string
          team_player_id: string | null
          tournament_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          team_player_id?: string | null
          tournament_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          team_player_id?: string | null
          tournament_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_invitations_team_player_id_fkey"
            columns: ["team_player_id"]
            isOneToOne: true
            referencedRelation: "team_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_invitations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_matches: {
        Row: {
          bracket_position: number | null
          created_at: string
          id: string
          is_third_place_match: boolean | null
          pool_number: number | null
          round_number: number
          score_a: number | null
          score_b: number | null
          stage: Database["public"]["Enums"]["tournament_match_stage"]
          status: Database["public"]["Enums"]["match_status"]
          team_a_id: string
          team_b_id: string
          teams_in_round: number | null
          tournament_id: string
          updated_at: string
          winner_id: string | null
        }
        Insert: {
          bracket_position?: number | null
          created_at?: string
          id?: string
          is_third_place_match?: boolean | null
          pool_number?: number | null
          round_number: number
          score_a?: number | null
          score_b?: number | null
          stage?: Database["public"]["Enums"]["tournament_match_stage"]
          status?: Database["public"]["Enums"]["match_status"]
          team_a_id: string
          team_b_id: string
          teams_in_round?: number | null
          tournament_id: string
          updated_at?: string
          winner_id?: string | null
        }
        Update: {
          bracket_position?: number | null
          created_at?: string
          id?: string
          is_third_place_match?: boolean | null
          pool_number?: number | null
          round_number?: number
          score_a?: number | null
          score_b?: number | null
          stage?: Database["public"]["Enums"]["tournament_match_stage"]
          status?: Database["public"]["Enums"]["match_status"]
          team_a_id?: string
          team_b_id?: string
          teams_in_round?: number | null
          tournament_id?: string
          updated_at?: string
          winner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tournament_matches_team_a_same_pool_fkey"
            columns: ["tournament_id", "pool_number", "team_a_id"]
            isOneToOne: false
            referencedRelation: "tournament_pool_teams"
            referencedColumns: ["tournament_id", "pool_number", "team_id"]
          },
          {
            foreignKeyName: "tournament_matches_team_a_same_tournament_fkey"
            columns: ["team_a_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "tournament_matches_team_b_same_pool_fkey"
            columns: ["tournament_id", "pool_number", "team_b_id"]
            isOneToOne: false
            referencedRelation: "tournament_pool_teams"
            referencedColumns: ["tournament_id", "pool_number", "team_id"]
          },
          {
            foreignKeyName: "tournament_matches_team_b_same_tournament_fkey"
            columns: ["team_b_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "tournament_matches_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_matches_winner_id_fkey"
            columns: ["winner_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_members: {
        Row: {
          created_at: string
          id: string
          tournament_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          tournament_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          tournament_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_members_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_pool_teams: {
        Row: {
          draw_position: number
          pool_number: number
          team_id: string
          tournament_id: string
        }
        Insert: {
          draw_position: number
          pool_number: number
          team_id: string
          tournament_id: string
        }
        Update: {
          draw_position?: number
          pool_number?: number
          team_id?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_pool_teams_team_same_tournament_fkey"
            columns: ["team_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "tournament_id"]
          },
        ]
      }
      tournaments: {
        Row: {
          completed_at: string | null
          created_at: string
          date: string
          description: string | null
          final_bracket_size: number | null
          format: Database["public"]["Enums"]["tournament_format"]
          id: string
          location: string | null
          name: string
          owner_id: string | null
          status: Database["public"]["Enums"]["tournament_status"]
          updated_at: string
          visibility: Database["public"]["Enums"]["tournament_visibility"]
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          date: string
          description?: string | null
          final_bracket_size?: number | null
          format?: Database["public"]["Enums"]["tournament_format"]
          id?: string
          location?: string | null
          name: string
          owner_id?: string | null
          status?: Database["public"]["Enums"]["tournament_status"]
          updated_at?: string
          visibility?: Database["public"]["Enums"]["tournament_visibility"]
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          date?: string
          description?: string | null
          final_bracket_size?: number | null
          format?: Database["public"]["Enums"]["tournament_format"]
          id?: string
          location?: string | null
          name?: string
          owner_id?: string | null
          status?: Database["public"]["Enums"]["tournament_status"]
          updated_at?: string
          visibility?: Database["public"]["Enums"]["tournament_visibility"]
        }
        Relationships: []
      }
      user_free_match_stats: {
        Row: {
          last_updated: string
          losses: number
          matches_played: number
          points_conceded: number
          points_scored: number
          user_id: string
          wins: number
        }
        Insert: {
          last_updated?: string
          losses?: number
          matches_played?: number
          points_conceded?: number
          points_scored?: number
          user_id: string
          wins?: number
        }
        Update: {
          last_updated?: string
          losses?: number
          matches_played?: number
          points_conceded?: number
          points_scored?: number
          user_id?: string
          wins?: number
        }
        Relationships: []
      }
      user_stats: {
        Row: {
          last_tournament_at: string | null
          last_updated: string
          losses: number
          matches_played: number
          podiums: number
          points_conceded: number
          points_scored: number
          tournaments_played: number
          tournaments_won: number
          user_id: string
          wins: number
        }
        Insert: {
          last_tournament_at?: string | null
          last_updated?: string
          losses?: number
          matches_played?: number
          podiums?: number
          points_conceded?: number
          points_scored?: number
          tournaments_played?: number
          tournaments_won?: number
          user_id: string
          wins?: number
        }
        Update: {
          last_tournament_at?: string | null
          last_updated?: string
          losses?: number
          matches_played?: number
          podiums?: number
          points_conceded?: number
          points_scored?: number
          tournaments_played?: number
          tournaments_won?: number
          user_id?: string
          wins?: number
        }
        Relationships: []
      }
      user_tournament_results: {
        Row: {
          final_rank: number
          is_podium: boolean
          is_winner: boolean
          losses: number
          points_conceded: number
          points_scored: number
          team_id: string
          tournament_completed_at: string
          tournament_id: string
          user_id: string
          wins: number
        }
        Insert: {
          final_rank: number
          is_podium?: boolean
          is_winner?: boolean
          losses?: number
          points_conceded?: number
          points_scored?: number
          team_id: string
          tournament_completed_at: string
          tournament_id: string
          user_id: string
          wins?: number
        }
        Update: {
          final_rank?: number
          is_podium?: boolean
          is_winner?: boolean
          losses?: number
          points_conceded?: number
          points_scored?: number
          team_id?: string
          tournament_completed_at?: string
          tournament_id?: string
          user_id?: string
          wins?: number
        }
        Relationships: [
          {
            foreignKeyName: "user_tournament_results_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_tournament_results_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_free_match_invitation: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      accept_friendship: { Args: { p_user_id: string }; Returns: undefined }
      accept_tournament_invitation: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      block_player: { Args: { p_user_id: string }; Returns: undefined }
      cancel_final_phase: {
        Args: { p_tournament_id: string }
        Returns: undefined
      }
      cancel_friendship_request: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      cancel_tournament_invitation: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      confirm_my_profile: {
        Args: {
          p_display_name: string
          p_visibility: Database["public"]["Enums"]["profile_visibility"]
        }
        Returns: undefined
      }
      create_free_match: {
        Args: {
          p_played_on: string
          p_players: Json
          p_score_a: number
          p_score_b: number
          p_visibility: Database["public"]["Enums"]["free_match_visibility"]
        }
        Returns: string
      }
      create_team_with_players: {
        Args: { p_name: string; p_players: Json; p_tournament_id: string }
        Returns: string
      }
      delete_my_account: { Args: never; Returns: undefined }
      find_account_by_display_name: {
        Args: { p_display_name: string }
        Returns: {
          display_name: string
          user_id: string
        }[]
      }
      get_friendships: { Args: never; Returns: Json }
      get_my_invitations: { Args: never; Returns: Json }
      get_my_profile: {
        Args: never
        Returns: {
          confirmed_at: string
          created_at: string
          display_name: string
          id: string
          updated_at: string
          visibility: Database["public"]["Enums"]["profile_visibility"]
        }[]
      }
      get_profiles_by_ids: {
        Args: { p_user_ids: string[] }
        Returns: {
          created_at: string
          display_name: string
          id: string
          updated_at: string
        }[]
      }
      get_public_tournament: {
        Args: { p_tournament_id: string }
        Returns: Json
      }
      get_user_profile: {
        Args: { p_as_stranger?: boolean; p_user_id: string }
        Returns: Json
      }
      invite_tournament_member_by_display_name: {
        Args: { p_display_name: string; p_tournament_id: string }
        Returns: {
          created_at: string
          id: string
          team_player_id: string | null
          tournament_id: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "tournament_invitations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      leave_free_match: { Args: { p_match_id: string }; Returns: undefined }
      leave_tournament: {
        Args: { p_tournament_id: string }
        Returns: undefined
      }
      refuse_free_match_invitation: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      refuse_friendship: { Args: { p_user_id: string }; Returns: undefined }
      refuse_tournament_invitation: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      remove_friendship: { Args: { p_user_id: string }; Returns: undefined }
      remove_tournament_member: {
        Args: { p_member_id: string }
        Returns: undefined
      }
      request_friendship: {
        Args: { p_display_name: string }
        Returns: Database["public"]["Enums"]["friendship_status"]
      }
      start_final_phase: {
        Args: { p_matches: Json; p_tournament_id: string }
        Returns: undefined
      }
      start_pool_tournament: {
        Args: {
          p_final_bracket_size: number
          p_matches: Json
          p_pools: Json
          p_tournament_id: string
        }
        Returns: undefined
      }
      start_tournament: {
        Args: { p_matches: Json; p_tournament_id: string }
        Returns: undefined
      }
      text_array_has_no_blank_values: {
        Args: { arr: string[] }
        Returns: boolean
      }
      unblock_player: { Args: { p_user_id: string }; Returns: undefined }
      update_team_with_players: {
        Args: { p_name: string; p_players: Json; p_team_id: string }
        Returns: string
      }
    }
    Enums: {
      free_match_side: "A" | "B"
      free_match_visibility: "private" | "public"
      friendship_status: "pending" | "accepted"
      match_status: "pending" | "completed"
      profile_visibility: "private" | "public"
      tournament_format: "round_robin" | "pools"
      tournament_match_stage: "round_robin" | "pool" | "final_phase"
      tournament_status: "draft" | "in_progress" | "completed"
      tournament_visibility: "private" | "public"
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
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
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
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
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
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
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
      free_match_side: ["A", "B"],
      free_match_visibility: ["private", "public"],
      friendship_status: ["pending", "accepted"],
      match_status: ["pending", "completed"],
      profile_visibility: ["private", "public"],
      tournament_format: ["round_robin", "pools"],
      tournament_match_stage: ["round_robin", "pool", "final_phase"],
      tournament_status: ["draft", "in_progress", "completed"],
      tournament_visibility: ["private", "public"],
    },
  },
} as const
