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
      classes: {
        Row: {
          created_at: string
          duels_enabled: boolean
          id: string
          join_code: string
          name: string
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duels_enabled?: boolean
          id?: string
          join_code?: string
          name: string
          teacher_id: string
        }
        Update: {
          created_at?: string
          duels_enabled?: boolean
          id?: string
          join_code?: string
          name?: string
          teacher_id?: string
        }
        Relationships: []
      }
      deleted_word_reviews: {
        Row: {
          correct: boolean
          created_at: string
          error_type: string | null
          homework_id: string | null
          id: string
          list_id: string
          mode: string
          student_id: string
          word_id: string
        }
        ComputedFields: never
        Insert: {
          correct: boolean
          created_at: string
          error_type?: string | null
          homework_id?: string | null
          id: string
          list_id: string
          mode: string
          student_id: string
          word_id: string
        }
        Update: {
          correct?: boolean
          created_at?: string
          error_type?: string | null
          homework_id?: string | null
          id?: string
          list_id?: string
          mode?: string
          student_id?: string
          word_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deleted_word_reviews_homework_id_fkey"
            columns: ["homework_id"]
            isOneToOne: false
            referencedRelation: "homeworks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deleted_word_reviews_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "vocab_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deleted_word_reviews_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      duel_players: {
        Row: {
          duel_id: string
          finished: boolean
          idx: number
          q_started_at: string | null
          score: number
          student_id: string
          total_ms: number
        }
        ComputedFields: never
        Insert: {
          duel_id: string
          finished?: boolean
          idx?: number
          q_started_at?: string | null
          score?: number
          student_id: string
          total_ms?: number
        }
        Update: {
          duel_id?: string
          finished?: boolean
          idx?: number
          q_started_at?: string | null
          score?: number
          student_id?: string
          total_ms?: number
        }
        Relationships: [
          {
            foreignKeyName: "duel_players_duel_id_fkey"
            columns: ["duel_id"]
            isOneToOne: false
            referencedRelation: "duels"
            referencedColumns: ["id"]
          },
        ]
      }
      duels: {
        Row: {
          class_id: string
          created_at: string
          expires_at: string
          id: string
          list_id: string
          word_ids: string[]
        }
        ComputedFields: never
        Insert: {
          class_id: string
          created_at?: string
          expires_at?: string
          id?: string
          list_id: string
          word_ids: string[]
        }
        Update: {
          class_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          list_id?: string
          word_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "duels_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duels_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "vocab_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_time: {
        Row: {
          homework_id: string
          seconds: number
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          homework_id: string
          seconds?: number
          student_id: string
          updated_at?: string
        }
        Update: {
          homework_id?: string
          seconds?: number
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_time_homework_id_fkey"
            columns: ["homework_id"]
            isOneToOne: false
            referencedRelation: "homeworks"
            referencedColumns: ["id"]
          },
        ]
      }
      homeworks: {
        Row: {
          archived_at: string | null
          class_id: string
          coverage_rule: boolean
          created_at: string
          due_at: string
          id: string
          instructions: string
          list_id: string
          requirements: Json | null
          student_ids: string[] | null
          teacher_id: string
          word_ids: string[] | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          class_id: string
          coverage_rule?: boolean
          created_at?: string
          due_at: string
          id?: string
          instructions?: string
          list_id: string
          requirements?: Json | null
          student_ids?: string[] | null
          teacher_id: string
          word_ids?: string[] | null
        }
        Update: {
          archived_at?: string | null
          class_id?: string
          coverage_rule?: boolean
          created_at?: string
          due_at?: string
          id?: string
          instructions?: string
          list_id?: string
          requirements?: Json | null
          student_ids?: string[] | null
          teacher_id?: string
          word_ids?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "homeworks_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homeworks_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "vocab_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      list_assignments: {
        Row: {
          class_id: string
          created_at: string
          list_id: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          created_at?: string
          list_id: string
        }
        Update: {
          class_id?: string
          created_at?: string
          list_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "list_assignments_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "list_assignments_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "vocab_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      list_folders: {
        Row: {
          created_at: string
          id: string
          name: string
          share_code: string
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          share_code?: string
          teacher_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          share_code?: string
          teacher_id?: string
        }
        Relationships: []
      }
      match_games: {
        Row: {
          best_run: number
          class_id: string
          created_at: string
          id: string
          list_id: string
          pairs: number
          student_id: string
        }
        ComputedFields: never
        Insert: {
          best_run: number
          class_id: string
          created_at?: string
          id?: string
          list_id: string
          pairs: number
          student_id: string
        }
        Update: {
          best_run?: number
          class_id?: string
          created_at?: string
          id?: string
          list_id?: string
          pairs?: number
          student_id?: string
        }
        Relationships: []
      }
      match_sessions: {
        Row: {
          best_run: number
          class_id: string
          created_at: string
          current_run: number
          finished: boolean
          found: string[]
          id: string
          list_id: string
          pairs: number
          student_id: string
          wave_index: number
          waves: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          best_run?: number
          class_id: string
          created_at?: string
          current_run?: number
          finished?: boolean
          found?: string[]
          id?: string
          list_id: string
          pairs?: number
          student_id: string
          wave_index?: number
          waves: NonNullable<Json>
        }
        Update: {
          best_run?: number
          class_id?: string
          created_at?: string
          current_run?: number
          finished?: boolean
          found?: string[]
          id?: string
          list_id?: string
          pairs?: number
          student_id?: string
          wave_index?: number
          waves?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "match_sessions_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_sessions_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "vocab_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_sessions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          class_id: string | null
          created_at: string
          full_name: string
          id: string
          outfit: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          class_id?: string | null
          created_at?: string
          full_name?: string
          id: string
          outfit?: NonNullable<Json>
        }
        Update: {
          class_id?: string | null
          created_at?: string
          full_name?: string
          id?: string
          outfit?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "profiles_class_fk"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_answers: {
        Row: {
          correct: boolean
          created_at: string
          given: string
          ms: number
          points: number
          q_idx: number
          session_id: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          correct: boolean
          created_at?: string
          given?: string
          ms: number
          points?: number
          q_idx: number
          session_id: string
          student_id: string
        }
        Update: {
          correct?: boolean
          created_at?: string
          given?: string
          ms?: number
          points?: number
          q_idx?: number
          session_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_answers_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "quiz_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_joins: {
        Row: {
          created_at: string
          session_id: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          session_id: string
          student_id: string
        }
        Update: {
          created_at?: string
          session_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_joins_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "quiz_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_sessions: {
        Row: {
          class_id: string
          created_at: string
          format: string
          id: string
          list_id: string
          pin: string
          q_idx: number
          q_started_at: string | null
          questions: NonNullable<Json>
          status: string
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          created_at?: string
          format?: string
          id?: string
          list_id: string
          pin?: string
          q_idx?: number
          q_started_at?: string | null
          questions: NonNullable<Json>
          status?: string
          teacher_id: string
        }
        Update: {
          class_id?: string
          created_at?: string
          format?: string
          id?: string
          list_id?: string
          pin?: string
          q_idx?: number
          q_started_at?: string | null
          questions?: NonNullable<Json>
          status?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_sessions_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_sessions_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "vocab_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews: {
        Row: {
          correct: boolean
          created_at: string
          error_type: string | null
          given_answer: string | null
          homework_id: string | null
          id: string
          mode: string
          skill: string | null
          student_id: string
          word_id: string
        }
        ComputedFields: never
        Insert: {
          correct: boolean
          created_at?: string
          error_type?: string | null
          given_answer?: string | null
          homework_id?: string | null
          id?: string
          mode: string
          skill?: string | null
          student_id: string
          word_id: string
        }
        Update: {
          correct?: boolean
          created_at?: string
          error_type?: string | null
          given_answer?: string | null
          homework_id?: string | null
          id?: string
          mode?: string
          skill?: string | null
          student_id?: string
          word_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_homework_id_fkey"
            columns: ["homework_id"]
            isOneToOne: false
            referencedRelation: "homeworks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_word_id_fkey"
            columns: ["word_id"]
            isOneToOne: false
            referencedRelation: "words"
            referencedColumns: ["id"]
          },
        ]
      }
      skill_progress: {
        Row: {
          correct_count: number
          due_at: string
          last_error: string | null
          last_reviewed_at: string | null
          skill: string
          step: number
          streak: number
          student_id: string
          word_id: string
          wrong_count: number
        }
        ComputedFields: never
        Insert: {
          correct_count?: number
          due_at?: string
          last_error?: string | null
          last_reviewed_at?: string | null
          skill: string
          step?: number
          streak?: number
          student_id: string
          word_id: string
          wrong_count?: number
        }
        Update: {
          correct_count?: number
          due_at?: string
          last_error?: string | null
          last_reviewed_at?: string | null
          skill?: string
          step?: number
          streak?: number
          student_id?: string
          word_id?: string
          wrong_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "skill_progress_word_id_fkey"
            columns: ["word_id"]
            isOneToOne: false
            referencedRelation: "words"
            referencedColumns: ["id"]
          },
        ]
      }
      student_codes: {
        Row: {
          class_id: string
          code: string
          created_at: string
          id: string
          label: string
          pin_reset: boolean
          revoked: boolean
          student_id: string | null
        }
        ComputedFields: never
        Insert: {
          class_id: string
          code: string
          created_at?: string
          id?: string
          label?: string
          pin_reset?: boolean
          revoked?: boolean
          student_id?: string | null
        }
        Update: {
          class_id?: string
          code?: string
          created_at?: string
          id?: string
          label?: string
          pin_reset?: boolean
          revoked?: boolean
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_codes_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_codes_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      student_login_attempts: {
        Row: {
          code: string
          failures: number
          lock_level: number
          locked_until: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          failures?: number
          lock_level?: number
          locked_until?: string | null
          updated_at?: string
        }
        Update: {
          code?: string
          failures?: number
          lock_level?: number
          locked_until?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      student_pin_resets: {
        Row: {
          code_id: string
          expires_at: string
          failures: number
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          code_id: string
          expires_at: string
          failures?: number
          token_hash: string
        }
        Update: {
          code_id?: string
          expires_at?: string
          failures?: number
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_pin_resets_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: true
            referencedRelation: "student_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      study_time: {
        Row: {
          list_id: string
          seconds: number
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          list_id: string
          seconds?: number
          student_id: string
          updated_at?: string
        }
        Update: {
          list_id?: string
          seconds?: number
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_time_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "vocab_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_managers: {
        Row: {
          user_id: string
        }
        ComputedFields: never
        Insert: {
          user_id: string
        }
        Update: {
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_managers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tetris_games: {
        Row: {
          created_at: string
          id: string
          level_reached: number
          list_id: string
          missed_word_ids: string[]
          score: number
          speaking_ko: number
          speaking_ok: number
          student_id: string
          translation_ko: number
          translation_ok: number
          writing_ko: number
          writing_ok: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          level_reached?: number
          list_id: string
          missed_word_ids?: string[]
          score?: number
          speaking_ko?: number
          speaking_ok?: number
          student_id?: string
          translation_ko?: number
          translation_ok?: number
          writing_ko?: number
          writing_ok?: number
        }
        Update: {
          created_at?: string
          id?: string
          level_reached?: number
          list_id?: string
          missed_word_ids?: string[]
          score?: number
          speaking_ko?: number
          speaking_ok?: number
          student_id?: string
          translation_ko?: number
          translation_ok?: number
          writing_ko?: number
          writing_ok?: number
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vocab_lists: {
        Row: {
          created_at: string
          description: string
          folder_id: string | null
          id: string
          is_shared: boolean
          level: string
          school_grade: string | null
          teacher_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          folder_id?: string | null
          id?: string
          is_shared?: boolean
          level?: string
          school_grade?: string | null
          teacher_id: string
          title: string
        }
        Update: {
          created_at?: string
          description?: string
          folder_id?: string | null
          id?: string
          is_shared?: boolean
          level?: string
          school_grade?: string | null
          teacher_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "vocab_lists_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "list_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      word_progress: {
        Row: {
          correct_count: number
          due_at: string
          ease: number
          interval_days: number
          last_reviewed_at: string | null
          repetitions: number
          student_id: string
          word_id: string
          wrong_count: number
        }
        ComputedFields: never
        Insert: {
          correct_count?: number
          due_at?: string
          ease?: number
          interval_days?: number
          last_reviewed_at?: string | null
          repetitions?: number
          student_id: string
          word_id: string
          wrong_count?: number
        }
        Update: {
          correct_count?: number
          due_at?: string
          ease?: number
          interval_days?: number
          last_reviewed_at?: string | null
          repetitions?: number
          student_id?: string
          word_id?: string
          wrong_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "word_progress_word_id_fkey"
            columns: ["word_id"]
            isOneToOne: false
            referencedRelation: "words"
            referencedColumns: ["id"]
          },
        ]
      }
      words: {
        Row: {
          audio_path: string | null
          created_at: string
          example_de: string
          example_fr: string
          french: string
          german: string
          id: string
          list_id: string
        }
        ComputedFields: never
        Insert: {
          audio_path?: string | null
          created_at?: string
          example_de?: string
          example_fr?: string
          french: string
          german: string
          id?: string
          list_id: string
        }
        Update: {
          audio_path?: string | null
          created_at?: string
          example_de?: string
          example_fr?: string
          french?: string
          german?: string
          id?: string
          list_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "words_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "vocab_lists"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      activate_teacher: { Args: { _identifier: string }; Returns: string }
      add_homework_time: {
        Args: { _hw: string; _seconds: number }
        Returns: undefined
      }
      add_study_time: {
        Args: { _kind: string; _ref: string; _seconds: number }
        Returns: undefined
      }
      answer_duel: { Args: { _choice: string; _duel: string }; Returns: Json }
      can_manage_teachers: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      check_student_code: {
        Args: { _code: string }
        Returns: {
          activated: boolean
          class_name: string
        }[]
      }
      class_match_top: {
        Args: { _list: string }
        Returns: {
          best_run: number
          full_name: string
          is_me: boolean
          outfit: Json
        }[]
      }
      class_statistics_summary: { Args: { _class: string }; Returns: Json }
      copy_folder: { Args: { _code: string }; Returns: string }
      copy_school_list: { Args: { _list: string }; Returns: string }
      decide_teacher_request: {
        Args: { _approve: boolean; _user: string }
        Returns: string
      }
      duel_classmates: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
          outfit: Json
        }[]
      }
      duel_question: { Args: { _duel: string }; Returns: Json }
      duels_enabled: { Args: Record<PropertyKey, never>; Returns: boolean }
      generate_student_codes: {
        Args: { _class: string; _count: number }
        Returns: {
          class_id: string
          code: string
          created_at: string
          id: string
          label: string
          pin_reset: boolean
          revoked: boolean
          student_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "student_codes"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      homework_targets_student: {
        Args: { _student: string; _student_ids: string[] }
        Returns: boolean
      }
      is_teacher_of_student: { Args: { _student: string }; Returns: boolean }
      join_class: { Args: { _code: string }; Returns: string }
      list_teacher_requests: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          full_name: string
          identifier: string
          user_id: string
        }[]
      }
      my_class_id: { Args: Record<PropertyKey, never>; Returns: string }
      my_duels: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          duel_id: string
          expires_at: string
          list_title: string
          my_finished: boolean
          my_idx: number
          my_ms: number
          my_outfit: Json
          my_score: number
          opp_finished: boolean
          opp_ms: number
          opp_outfit: Json
          opp_score: number
          opponent: string
          total: number
        }[]
      }
      my_list_settings: {
        Args: { _list?: string }
        Returns: {
          id: string
          is_shared: boolean
          school_grade: string
        }[]
      }
      owns_list: { Args: { _list: string }; Returns: boolean }
      play_match_turn: {
        Args: { _first: string; _second: string; _session: string }
        Returns: Json
      }
      purge_class_data: { Args: { _class: string }; Returns: undefined }
      quiz_for_me: { Args: Record<PropertyKey, never>; Returns: Json }
      quiz_join_pin: { Args: { _pin: string }; Returns: boolean }
      record_answer: {
        Args: {
          _correct: boolean
          _error?: string
          _given?: string
          _mode: string
          _word: string
        }
        Returns: {
          correct_count: number
          due_at: string
          last_error: string | null
          last_reviewed_at: string | null
          skill: string
          step: number
          streak: number
          student_id: string
          word_id: string
          wrong_count: number
        }
        SetofOptions: {
          from: "*"
          to: "skill_progress"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_match: {
        Args: { _best_run: number; _list: string; _pairs: number }
        Returns: undefined
      }
      record_verified_answer: {
        Args: {
          _correct: boolean
          _error?: string
          _given?: string
          _homework?: string
          _mode: string
          _student: string
          _word: string
        }
        Returns: {
          correct_count: number
          due_at: string
          last_error: string | null
          last_reviewed_at: string | null
          skill: string
          step: number
          streak: number
          student_id: string
          word_id: string
          wrong_count: number
        }
        SetofOptions: {
          from: "*"
          to: "skill_progress"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_my_outfit: { Args: { _outfit: Json }; Returns: undefined }
      school_search_shared_lists: {
        Args: { _grade?: string; _offset?: number; _search?: string }
        Returns: {
          author: string
          description: string
          id: string
          is_mine: boolean
          level: string
          school_grade: string
          title: string
          word_count: number
        }[]
      }
      school_shared_lists: {
        Args: { _grade?: string; _offset?: number }
        Returns: {
          author: string
          description: string
          id: string
          is_mine: boolean
          level: string
          school_grade: string
          title: string
          word_count: number
        }[]
      }
      school_shared_words: {
        Args: { _list: string; _offset?: number }
        Returns: {
          example_de: string
          example_fr: string
          french: string
          german: string
        }[]
      }
      set_homework_archived: {
        Args: { _archived: boolean; _hw: string }
        Returns: undefined
      }
      set_school_list_shared: {
        Args: { _list: string; _shared: boolean }
        Returns: undefined
      }
      start_duel: {
        Args: { _list: string; _opponent?: string }
        Returns: string
      }
      start_match_session: { Args: { _list: string }; Returns: Json }
      step_interval: { Args: { _step: number }; Returns: string }
      student_can_access_list: { Args: { _list: string }; Returns: boolean }
      student_homework_done: {
        Args: { _cutoff?: string; _homework: string; _student: string }
        Returns: boolean
      }
      student_homework_done_for_words: {
        Args: {
          _cutoff?: string
          _homework: string
          _student: string
          _words: string[]
        }
        Returns: boolean
      }
      student_homework_group_done: {
        Args: {
          _coverage: boolean
          _created: string
          _cutoff?: string
          _due: string
          _homework: string
          _needs: Json
          _pct: number
          _student: string
          _words: string[]
        }
        Returns: boolean
      }
      student_outfit_unlocks: { Args: { _student: string }; Returns: string[] }
      update_my_name: { Args: { _name: string }; Returns: undefined }
    }
    Enums: {
      app_role: "teacher" | "student"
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
      app_role: ["teacher", "student"],
    },
  },
} as const
