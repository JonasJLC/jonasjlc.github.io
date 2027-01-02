// Table types from the live schema (Supabase MCP `generate_typescript_types`, 2026-11-15), reformatted. `Relationships`
// is loosened to a plain list, so embedded selects (`select('*, sp_recipe_ingredients(*)')`) are not inferred from it.
// For the exact generated file, regenerate after every migration:
//   supabase gen types typescript --linked > src/lib/supabase/database.types.ts

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Rel = { foreignKeyName: string; columns: string[]; isOneToOne: boolean; referencedRelation: string; referencedColumns: string[] };

export type Database = {
  __InternalSupabase: { PostgrestVersion: '14.18' };
  public: {
    Tables: {
      feature_chat_calls: {
        Row: { called_at: string; id: number; user_id: string };
        Insert: { called_at?: string; id?: never; user_id: string };
        Update: { called_at?: string; id?: never; user_id?: string };
        Relationships: [];
      };
      feature_requests: {
        Row: {
          app: string
          created_at: string; created_by: string | null; created_by_name: string; details: Json;
          github_issue_number: number | null; github_issue_url: string | null; household_id: string; id: string;
          owner_note: string | null; status: string; summary: string; title: string; transcript: Json; updated_at: string;
        };
        Insert: {
          app?: string
          created_at?: string; created_by?: string | null; created_by_name?: string; details?: Json;
          github_issue_number?: number | null; github_issue_url?: string | null; household_id: string; id?: string;
          owner_note?: string | null; status?: string; summary: string; title: string; transcript?: Json; updated_at?: string;
        };
        Update: {
          app?: string
          created_at?: string; created_by?: string | null; created_by_name?: string; details?: Json;
          github_issue_number?: number | null; github_issue_url?: string | null; household_id?: string; id?: string;
          owner_note?: string | null; status?: string; summary?: string; title?: string; transcript?: Json; updated_at?: string;
        };
        Relationships: Rel[];
      };
      ferie_state: {
        Row: { data: Json; household_id: string; updated_at: string; updated_by: string | null; version: number };
        Insert: { data?: Json; household_id: string; updated_at?: string; updated_by?: string | null; version?: number };
        Update: { data?: Json; household_id?: string; updated_at?: string; updated_by?: string | null; version?: number };
        Relationships: Rel[];
      };
      household_members: {
        Row: { created_at: string; household_id: string; is_owner: boolean; person: string | null; user_id: string };
        Insert: { created_at?: string; household_id: string; is_owner?: boolean; person?: string | null; user_id: string };
        Update: { created_at?: string; household_id?: string; is_owner?: boolean; person?: string | null; user_id?: string };
        Relationships: Rel[];
      };
      households: {
        Row: { created_at: string; id: string; name: string };
        Insert: { created_at?: string; id?: string; name?: string };
        Update: { created_at?: string; id?: string; name?: string };
        Relationships: [];
      };
      sp_calendar_sources: {
        Row: {
          color: string; created_at: string; created_by: string | null; enabled: boolean; household_id: string; id: string;
          label: string; last_error: string | null; last_fetched_at: string | null; person: string; position: number; shared: boolean; updated_at: string;
        };
        Insert: {
          color: string; created_at?: string; created_by?: string | null; enabled?: boolean; household_id: string; id?: string;
          label: string; last_error?: string | null; last_fetched_at?: string | null; person: string; position?: number; shared?: boolean; updated_at?: string;
        };
        Update: {
          color?: string; created_at?: string; created_by?: string | null; enabled?: boolean; household_id?: string; id?: string;
          label?: string; last_error?: string | null; last_fetched_at?: string | null; person?: string; position?: number; shared?: boolean; updated_at?: string;
        };
        Relationships: Rel[];
      };
      sp_cycle_log: {
        Row: { created_at: string; household_id: string; id: string; period_start: string; person: string };
        Insert: { created_at?: string; household_id: string; id?: string; period_start: string; person: string };
        Update: { created_at?: string; household_id?: string; id?: string; period_start?: string; person?: string };
        Relationships: Rel[];
      };
      sp_dinner_ideas: {
        Row: {
          created_at: string; created_by: string | null; household_id: string; id: string; image_path: string | null;
          note: string | null; promoted_recipe_id: string | null; tags: string[]; title: string; updated_at: string;
        };
        Insert: {
          created_at?: string; created_by?: string | null; household_id: string; id?: string; image_path?: string | null;
          note?: string | null; promoted_recipe_id?: string | null; tags?: string[]; title: string; updated_at?: string;
        };
        Update: {
          created_at?: string; created_by?: string | null; household_id?: string; id?: string; image_path?: string | null;
          note?: string | null; promoted_recipe_id?: string | null; tags?: string[]; title?: string; updated_at?: string;
        };
        Relationships: Rel[];
      };
      sp_grocery_categories: {
        Row: { created_at: string; created_by: string | null; household_id: string; id: string; name: string; position: number; updated_at: string };
        Insert: { created_at?: string; created_by?: string | null; household_id: string; id?: string; name: string; position?: number; updated_at?: string };
        Update: { created_at?: string; created_by?: string | null; household_id?: string; id?: string; name?: string; position?: number; updated_at?: string };
        Relationships: Rel[];
      };
      sp_habit_completions: {
        Row: { completed_by: string; created_at: string; date: string; habit_id: string; household_id: string; id: string; source: string };
        Insert: { completed_by: string; created_at?: string; date: string; habit_id: string; household_id: string; id?: string; source?: string };
        Update: { completed_by?: string; created_at?: string; date?: string; habit_id?: string; household_id?: string; id?: string; source?: string };
        Relationships: Rel[];
      };
      sp_habits: {
        Row: {
          archived_at: string | null; color: string; created_at: string; created_by: string | null; frequency: string; household_id: string;
          icon: string | null; id: string; owner: string; per_week_count: number | null; reminder_time: string | null; rule: Json | null;
          title: string; tracking: string; updated_at: string; weekdays: number[] | null;
        };
        Insert: {
          archived_at?: string | null; color?: string; created_at?: string; created_by?: string | null; frequency?: string; household_id: string;
          icon?: string | null; id?: string; owner: string; per_week_count?: number | null; reminder_time?: string | null; rule?: Json | null;
          title: string; tracking?: string; updated_at?: string; weekdays?: number[] | null;
        };
        Update: {
          archived_at?: string | null; color?: string; created_at?: string; created_by?: string | null; frequency?: string; household_id?: string;
          icon?: string | null; id?: string; owner?: string; per_week_count?: number | null; reminder_time?: string | null; rule?: Json | null;
          title?: string; tracking?: string; updated_at?: string; weekdays?: number[] | null;
        };
        Relationships: Rel[];
      };
      sp_health_connections: {
        Row: {
          backfilled_from: string | null; connected_at: string; household_id: string; last_error: string | null; last_synced_at: string | null; person: string;
          source: string; step_goal: number | null;
        };
        Insert: {
          backfilled_from?: string | null; connected_at?: string; household_id: string; last_error?: string | null; last_synced_at?: string | null; person: string;
          source: string; step_goal?: number | null;
        };
        Update: {
          backfilled_from?: string | null; connected_at?: string; household_id?: string; last_error?: string | null; last_synced_at?: string | null; person?: string;
          source?: string; step_goal?: number | null;
        };
        Relationships: Rel[];
      };
      sp_health_daily: {
        Row: {
          activity_goal: number | null; activity_goal_unit: string | null; activity_progress: number | null; cycle_day: number | null;
          date: string; detail: Json | null; household_id: string; id: string; person: string; sleep_score: number | null; source: string;
          steps: number | null; synced_at: string;
        };
        Insert: {
          activity_goal?: number | null; activity_goal_unit?: string | null; activity_progress?: number | null; cycle_day?: number | null;
          date: string; detail?: Json | null; household_id: string; id?: string; person: string; sleep_score?: number | null; source: string;
          steps?: number | null; synced_at?: string;
        };
        Update: {
          activity_goal?: number | null; activity_goal_unit?: string | null; activity_progress?: number | null; cycle_day?: number | null;
          date?: string; detail?: Json | null; household_id?: string; id?: string; person?: string; sleep_score?: number | null; source?: string;
          steps?: number | null; synced_at?: string;
        };
        Relationships: Rel[];
      };
      sp_health_sharing: {
        Row: { changed_at: string; household_id: string; metric: string; person: string; shared: boolean };
        Insert: { changed_at?: string; household_id: string; metric: string; person: string; shared: boolean };
        Update: { changed_at?: string; household_id?: string; metric?: string; person?: string; shared?: boolean };
        Relationships: Rel[];
      };
      sp_meal_plan_entries: {
        Row: {
          calendar_event_id: string | null; calendar_synced_at: string | null; created_at: string; created_by: string | null;
          date: string; free_text: string | null; household_id: string; id: string; idea_id: string | null;
          recipe_id: string | null; servings: number | null; updated_at: string;
        };
        Insert: {
          calendar_event_id?: string | null; calendar_synced_at?: string | null; created_at?: string; created_by?: string | null;
          date: string; free_text?: string | null; household_id: string; id?: string; idea_id?: string | null;
          recipe_id?: string | null; servings?: number | null; updated_at?: string;
        };
        Update: {
          calendar_event_id?: string | null; calendar_synced_at?: string | null; created_at?: string; created_by?: string | null;
          date?: string; free_text?: string | null; household_id?: string; id?: string; idea_id?: string | null;
          recipe_id?: string | null; servings?: number | null; updated_at?: string;
        };
        Relationships: Rel[];
      };
      sp_workouts: {
        Row: { created_at: string; created_by: string | null; updated_at: string; household_id: string; person: string; date: string; type: string };
        Insert: { created_at?: string; created_by?: string | null; updated_at?: string; household_id: string; person: string; date: string; type: string };
        Update: { created_at?: string; created_by?: string | null; updated_at?: string; household_id?: string; person?: string; date?: string; type?: string };
        Relationships: Rel[];
      };
      sp_training_titles: {
        Row: { created_at: string; created_by: string | null; updated_at: string; household_id: string; person: string; title: string; type: string };
        Insert: { created_at?: string; created_by?: string | null; updated_at?: string; household_id: string; person: string; title: string; type: string };
        Update: { created_at?: string; created_by?: string | null; updated_at?: string; household_id?: string; person?: string; title?: string; type?: string };
        Relationships: Rel[];
      };
      sp_pauses: {
        Row: { created_at: string; created_by: string | null; updated_at: string; id: string; household_id: string; person: string; from_date: string; to_date: string; reason: string };
        Insert: { created_at?: string; created_by?: string | null; updated_at?: string; id?: string; household_id: string; person: string; from_date: string; to_date: string; reason: string };
        Update: { created_at?: string; created_by?: string | null; updated_at?: string; id?: string; household_id?: string; person?: string; from_date?: string; to_date?: string; reason?: string };
        Relationships: Rel[];
      };
      sp_kcal_reservations: {
        Row: { created_at: string; created_by: string | null; updated_at: string; household_id: string; person: string; date: string; kcal: number; reason: string };
        Insert: { created_at?: string; created_by?: string | null; updated_at?: string; household_id: string; person: string; date: string; kcal: number; reason: string };
        Update: { created_at?: string; created_by?: string | null; updated_at?: string; household_id?: string; person?: string; date?: string; kcal?: number; reason?: string };
        Relationships: Rel[];
      };
      sp_meals: {
        Row: { created_at: string; created_by: string | null; updated_at: string; id: string; household_id: string; date: string; time: string; type: string; source: string; title: string; confidence: string; recipe_id: string | null; total_g: number; items: Json };
        Insert: { created_at?: string; created_by?: string | null; updated_at?: string; id?: string; household_id: string; date: string; time: string; type: string; source: string; title: string; confidence: string; recipe_id?: string | null; total_g: number; items: Json };
        Update: { created_at?: string; created_by?: string | null; updated_at?: string; id?: string; household_id?: string; date?: string; time?: string; type?: string; source?: string; title?: string; confidence?: string; recipe_id?: string | null; total_g?: number; items?: Json };
        Relationships: Rel[];
      };
      sp_meal_portions: {
        Row: { meal_id: string; household_id: string; person: string; portion_g: number; kcal: number; protein: number; carbs: number; fat: number };
        Insert: { meal_id: string; household_id: string; person: string; portion_g: number; kcal: number; protein: number; carbs: number; fat: number };
        Update: { meal_id?: string; household_id?: string; person?: string; portion_g?: number; kcal?: number; protein?: number; carbs?: number; fat?: number };
        Relationships: Rel[];
      };
      sp_food_favorites: {
        Row: { created_at: string; created_by: string | null; updated_at: string; id: string; household_id: string; person: string; name: string; items: Json };
        Insert: { created_at?: string; created_by?: string | null; updated_at?: string; id?: string; household_id: string; person: string; name: string; items: Json };
        Update: { created_at?: string; created_by?: string | null; updated_at?: string; id?: string; household_id?: string; person?: string; name?: string; items?: Json };
        Relationships: Rel[];
      };
      sp_pots: {
        Row: { created_at: string; created_by: string | null; updated_at: string; id: string; household_id: string; name: string; grams: number };
        Insert: { created_at?: string; created_by?: string | null; updated_at?: string; id?: string; household_id: string; name: string; grams: number };
        Update: { created_at?: string; created_by?: string | null; updated_at?: string; id?: string; household_id?: string; name?: string; grams?: number };
        Relationships: Rel[];
      };
      sp_health_profiles: {
        Row: { created_at: string; created_by: string | null; updated_at: string; household_id: string; person: string; sex: string; birth_year: number; height_cm: number; activity: string; min_kcal: number | null; ceiling_pct: number; active_pct: number };
        Insert: { created_at?: string; created_by?: string | null; updated_at?: string; household_id: string; person: string; sex: string; birth_year: number; height_cm: number; activity: string; min_kcal?: number | null; ceiling_pct?: number; active_pct?: number };
        Update: { created_at?: string; created_by?: string | null; updated_at?: string; household_id?: string; person?: string; sex?: string; birth_year?: number; height_cm?: number; activity?: string; min_kcal?: number | null; ceiling_pct?: number; active_pct?: number };
        Relationships: Rel[];
      };
      sp_weight_goals: {
        Row: { created_at: string; created_by: string | null; updated_at: string; household_id: string; person: string; start_kg: number; target_kg: number; pace_kg: number; start_date: string; strength_per_week: number; cardio_per_week: number; mobility_per_week: number; adjust_kcal: number; adjust_step: number; adjusted_on: string | null };
        Insert: { created_at?: string; created_by?: string | null; updated_at?: string; household_id: string; person: string; start_kg: number; target_kg: number; pace_kg: number; start_date: string; strength_per_week?: number; cardio_per_week?: number; mobility_per_week?: number; adjust_kcal?: number; adjust_step?: number; adjusted_on?: string | null };
        Update: { created_at?: string; created_by?: string | null; updated_at?: string; household_id?: string; person?: string; start_kg?: number; target_kg?: number; pace_kg?: number; start_date?: string; strength_per_week?: number; cardio_per_week?: number; mobility_per_week?: number; adjust_kcal?: number; adjust_step?: number; adjusted_on?: string | null };
        Relationships: Rel[];
      };
      sp_weights: {
        Row: { created_at: string; created_by: string | null; updated_at: string; household_id: string; person: string; date: string; kg: number };
        Insert: { created_at?: string; created_by?: string | null; updated_at?: string; household_id: string; person: string; date: string; kg: number };
        Update: { created_at?: string; created_by?: string | null; updated_at?: string; household_id?: string; person?: string; date?: string; kg?: number };
        Relationships: Rel[];
      };
      sp_calorie_goals: {
        Row: { activity: string; age: number; created_at: string; created_by: string | null; height_cm: number; household_id: string; id: string; lose_kg: number; person: string; sex: string; target_date: string; updated_at: string; weight_kg: number };
        Insert: { activity: string; age: number; created_at?: string; created_by?: string | null; height_cm: number; household_id: string; id?: string; lose_kg?: number; person: string; sex: string; target_date: string; updated_at?: string; weight_kg: number };
        Update: { activity?: string; age?: number; created_at?: string; created_by?: string | null; height_cm?: number; household_id?: string; id?: string; lose_kg?: number; person?: string; sex?: string; target_date?: string; updated_at?: string; weight_kg?: number };
        Relationships: Rel[];
      };
      sp_profiles: {
        Row: { created_at: string; created_by: string | null; dislikes: string[]; household_id: string; id: string; person: string; preferences: string | null; updated_at: string };
        Insert: { created_at?: string; created_by?: string | null; dislikes?: string[]; household_id: string; id?: string; person: string; preferences?: string | null; updated_at?: string };
        Update: { created_at?: string; created_by?: string | null; dislikes?: string[]; household_id?: string; id?: string; person?: string; preferences?: string | null; updated_at?: string };
        Relationships: Rel[];
      };
      sp_recipe_categories: {
        Row: { created_at: string; created_by: string | null; household_id: string; id: string; name: string; position: number; updated_at: string };
        Insert: { created_at?: string; created_by?: string | null; household_id: string; id?: string; name: string; position?: number; updated_at?: string };
        Update: { created_at?: string; created_by?: string | null; household_id?: string; id?: string; name?: string; position?: number; updated_at?: string };
        Relationships: Rel[];
      };
      sp_recipe_ingredients: {
        Row: {
          amount: number | null; canonical_name: string | null; created_at: string; created_by: string | null;
          food_g: number | null; food_ref: string | null; grocery_category_id: string | null; household_id: string; id: string; name: string;
          note: string | null; position: number; recipe_id: string; scales: boolean; unit: string | null; updated_at: string;
        };
        Insert: {
          amount?: number | null; canonical_name?: string | null; created_at?: string; created_by?: string | null;
          food_g?: number | null; food_ref?: string | null; grocery_category_id?: string | null; household_id: string; id?: string; name: string;
          note?: string | null; position?: number; recipe_id: string; scales?: boolean; unit?: string | null; updated_at?: string;
        };
        Update: {
          amount?: number | null; canonical_name?: string | null; created_at?: string; created_by?: string | null;
          food_g?: number | null; food_ref?: string | null; grocery_category_id?: string | null; household_id?: string; id?: string; name?: string;
          note?: string | null; position?: number; recipe_id?: string; scales?: boolean; unit?: string | null; updated_at?: string;
        };
        Relationships: Rel[];
      };
      sp_recipes: {
        Row: {
          archived_at: string | null; base_servings: number; category_id: string | null; created_at: string;
          created_by: string | null; descriptor: string | null; household_id: string; id: string; image_fetch_attempted_at: string | null; image_path: string | null;
          image_source_url: string | null; nutrition: Json | null; original_text: string | null; source_url: string | null; steps: Json; tags: string[];
          thumb_path: string | null; title: string; total_minutes: number | null; updated_at: string;
        };
        Insert: {
          archived_at?: string | null; base_servings?: number; category_id?: string | null; created_at?: string;
          created_by?: string | null; descriptor?: string | null; household_id: string; id?: string; image_fetch_attempted_at?: string | null; image_path?: string | null;
          image_source_url?: string | null; nutrition?: Json | null; original_text?: string | null; source_url?: string | null; steps?: Json; tags?: string[];
          thumb_path?: string | null; title: string; total_minutes?: number | null; updated_at?: string;
        };
        Update: {
          archived_at?: string | null; base_servings?: number; category_id?: string | null; created_at?: string;
          created_by?: string | null; descriptor?: string | null; household_id?: string; id?: string; image_fetch_attempted_at?: string | null; image_path?: string | null;
          image_source_url?: string | null; nutrition?: Json | null; original_text?: string | null; source_url?: string | null; steps?: Json; tags?: string[];
          thumb_path?: string | null; title?: string; total_minutes?: number | null; updated_at?: string;
        };
        Relationships: Rel[];
      };
      sp_shopping_items: {
        Row: {
          amount: number | null; canonical_name: string | null; checked_at: string | null; checked_by: string | null;
          client_updated_at: string | null; created_at: string; created_by: string | null; grocery_category_id: string | null;
          household_id: string; id: string; name: string; plan_entry_id: string | null; recipe_id: string | null;
          source: string; status: string; unit: string | null; updated_at: string;
        };
        Insert: {
          amount?: number | null; canonical_name?: string | null; checked_at?: string | null; checked_by?: string | null;
          client_updated_at?: string | null; created_at?: string; created_by?: string | null; grocery_category_id?: string | null;
          household_id: string; id?: string; name: string; plan_entry_id?: string | null; recipe_id?: string | null;
          source?: string; status?: string; unit?: string | null; updated_at?: string;
        };
        Update: {
          amount?: number | null; canonical_name?: string | null; checked_at?: string | null; checked_by?: string | null;
          client_updated_at?: string | null; created_at?: string; created_by?: string | null; grocery_category_id?: string | null;
          household_id?: string; id?: string; name?: string; plan_entry_id?: string | null; recipe_id?: string | null;
          source?: string; status?: string; unit?: string | null; updated_at?: string;
        };
        Relationships: Rel[];
      };
      sp_staples: {
        Row: { created_at: string; created_by: string | null; description: string | null; household_id: string; id: string; name: string; updated_at: string };
        Insert: { created_at?: string; created_by?: string | null; description?: string | null; household_id: string; id?: string; name: string; updated_at?: string };
        Update: { created_at?: string; created_by?: string | null; description?: string | null; household_id?: string; id?: string; name?: string; updated_at?: string };
        Relationships: Rel[];
      };
      sp_todos: {
        Row: {
          completed_at: string | null; completed_by: string | null; created_at: string; created_by: string | null;
          due_date: string | null; household_id: string; id: string; note: string | null; owner: string; title: string; updated_at: string;
        };
        Insert: {
          completed_at?: string | null; completed_by?: string | null; created_at?: string; created_by?: string | null;
          due_date?: string | null; household_id: string; id?: string; note?: string | null; owner?: string; title: string; updated_at?: string;
        };
        Update: {
          completed_at?: string | null; completed_by?: string | null; created_at?: string; created_by?: string | null;
          due_date?: string | null; household_id?: string; id?: string; note?: string | null; owner?: string; title?: string; updated_at?: string;
        };
        Relationships: Rel[];
      };
      sp_unit_preferences: {
        Row: { created_at: string; created_by: string | null; household_id: string; id: string; ingredient_key: string; unit: string; updated_at: string };
        Insert: { created_at?: string; created_by?: string | null; household_id: string; id?: string; ingredient_key: string; unit: string; updated_at?: string };
        Update: { created_at?: string; created_by?: string | null; household_id?: string; id?: string; ingredient_key?: string; unit?: string; updated_at?: string };
        Relationships: Rel[];
      };
      // key_hash is write-only: the browser may insert it but has no grant to read it.
      sp_widget_keys: {
        Row: { created_at: string; household_id: string; id: string; label: string; last_used_at: string | null; user_id: string };
        Insert: { household_id: string; key_hash: string; label: string };
        Update: { [_ in never]: never };
        Relationships: Rel[];
      };
    };
    Views: { [_ in never]: never };
    // Only the functions the browser calls. Return columns are nullable here although the generator says otherwise.
    Functions: {
      sp_save_meal: { Args: { p_meal: Json; p_portions: Json }; Returns: string };
      sp_health_for: {
        Args: { p_from: string; p_person: string; p_to: string };
        Returns: {
          activity_goal: number | null; activity_goal_unit: string | null; activity_progress: number | null; cycle_day: number | null;
          date: string; detail: Json | null; hidden: string[]; sleep_score: number | null; source: string; steps: number | null; synced_at: string;
        }[];
      };
      sp_health_sources: {
        Args: never;
        Returns: {
          connected_at: string; last_error: string | null; last_synced_at: string | null; person: string; source: string;
          step_goal: number | null;
        }[];
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

/** Row, insert and update types of a public table: `Tables<'sp_recipes'>`, `TablesInsert<'sp_recipes'>`. */
export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row'];
export type TablesInsert<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Insert'];
export type TablesUpdate<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Update'];
