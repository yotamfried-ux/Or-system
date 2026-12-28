
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "booking_restrictions": {
                  Row: {
                    "actions": (string)[],"created_at": string,"created_by": string,"ends_at": string | null,"id": string,"lift_reason": string | null,"lifted_at": string | null,"lifted_by": string | null,"reason": string,"relationship_id": string,"starts_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actions": (string)[],"created_at"?: string,"created_by": string,"ends_at"?: string | null,"id": string,"lift_reason"?: string | null,"lifted_at"?: string | null,"lifted_by"?: string | null,"reason": string,"relationship_id": string,"starts_at": string
                  }
                  Update: {
                    "actions"?: (string)[],"created_at"?: string,"created_by"?: string,"ends_at"?: string | null,"id"?: string,"lift_reason"?: string | null,"lifted_at"?: string | null,"lifted_by"?: string | null,"reason"?: string,"relationship_id"?: string,"starts_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "booking_restrictions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "booking_restrictions_lifted_by_fkey"
      columns: ["lifted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "booking_restrictions_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"business_setting_versions": {
                  Row: {
                    "category": string,"change_reason": string | null,"created_at": string,"effective_from": string | null,"id": string,"published_at": string | null,"published_by": string | null,"revision": number,"settings": NonNullable<Json>,"state": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"change_reason"?: string | null,"created_at"?: string,"effective_from"?: string | null,"id": string,"published_at"?: string | null,"published_by"?: string | null,"revision"?: number,"settings": NonNullable<Json>,"state"?: string,"version": number
                  }
                  Update: {
                    "category"?: string,"change_reason"?: string | null,"created_at"?: string,"effective_from"?: string | null,"id"?: string,"published_at"?: string | null,"published_by"?: string | null,"revision"?: number,"settings"?: NonNullable<Json>,"state"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_setting_versions_published_by_fkey"
      columns: ["published_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"calendar_workouts": {
                  Row: {
                    "assignment_id": string | null,"booking_policy_version_id": string | null,"id": string,"relationship_id": string,"revision": number,"scheduled_at": string,"state": string,"time_zone": string,"workout_key": string | null,"missed_at": string | null,"move_state": string | null,"move_from": string | null,"move_asked_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "assignment_id"?: string | null,"booking_policy_version_id"?: string | null,"id": string,"relationship_id": string,"revision"?: number,"scheduled_at": string,"state"?: string,"time_zone": string,"workout_key"?: string | null,"missed_at"?: string | null,"move_state"?: string | null,"move_from"?: string | null,"move_asked_at"?: string | null
                  }
                  Update: {
                    "assignment_id"?: string | null,"booking_policy_version_id"?: string | null,"id"?: string,"relationship_id"?: string,"revision"?: number,"scheduled_at"?: string,"state"?: string,"time_zone"?: string,"workout_key"?: string | null,"missed_at"?: string | null,"move_state"?: string | null,"move_from"?: string | null,"move_asked_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_workouts_assignment_id_relationship_id_fkey"
      columns: ["assignment_id","relationship_id"]
isOneToOne: false
      referencedRelation: "program_assignments"
      referencedColumns: ["id","relationship_id"]
    },{
      foreignKeyName: "calendar_workouts_booking_policy_version_id_fkey"
      columns: ["booking_policy_version_id"]
isOneToOne: false
      referencedRelation: "business_setting_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "calendar_workouts_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"chat_mentions": {
                  Row: {
                    "calendar_workout_id": string | null,"exercise_id": string | null,"kind": string,"message_id": string,"note_id": string | null,"ordinal": number,"relationship_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calendar_workout_id"?: string | null,"exercise_id"?: string | null,"kind": string,"message_id": string,"ordinal": number,"relationship_id": string
                  }
                  Update: {
                    "calendar_workout_id"?: string | null,"exercise_id"?: string | null,"kind"?: string,"message_id"?: string,"ordinal"?: number,"relationship_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chat_mentions_calendar_workout_id_fkey"
      columns: ["calendar_workout_id"]
isOneToOne: false
      referencedRelation: "calendar_workouts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chat_mentions_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chat_mentions_message_id_relationship_id_fkey"
      columns: ["message_id","relationship_id"]
isOneToOne: false
      referencedRelation: "chat_messages"
      referencedColumns: ["id","relationship_id"]
    }
                  ]
                },"chat_messages": {
                  Row: {
                    "body": string,"client_message_id": string,"created_at": string,"id": string,"relationship_id": string,"sender_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"client_message_id": string,"created_at"?: string,"id"?: string,"relationship_id": string,"sender_id": string
                  }
                  Update: {
                    "body"?: string,"client_message_id"?: string,"created_at"?: string,"id"?: string,"relationship_id"?: string,"sender_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chat_messages_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chat_messages_sender_id_fkey"
      columns: ["sender_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"checkin_schedules": {
                  Row: {
                    "anchor_date": string,"cadence": string,"coach_id": string,"effective_at": string,"enabled": boolean,"id": string,"local_time": string,"overdue_after_hours": number | null,"relationship_id": string | null,"tier": string | null,"timezone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anchor_date": string,"cadence": string,"coach_id": string,"effective_at"?: string,"enabled"?: boolean,"id"?: string,"local_time": string,"overdue_after_hours"?: number | null,"relationship_id"?: string | null,"tier"?: string | null,"timezone": string
                  }
                  Update: {
                    "anchor_date"?: string,"cadence"?: string,"coach_id"?: string,"effective_at"?: string,"enabled"?: boolean,"id"?: string,"local_time"?: string,"overdue_after_hours"?: number | null,"relationship_id"?: string | null,"tier"?: string | null,"timezone"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "checkin_schedules_coach_id_fkey"
      columns: ["coach_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checkin_schedules_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"checkins": {
                  Row: {
                    "average_steps": number | null,"challenge": string | null,"outlook": string | null,"protein_goal": string | null,"preparation": string | null,"completed_workouts": number | null,"id": string,"measurements": Json | null,"overdue_at": string | null,"pain": boolean | null,"pain_notes": string | null,"partial_workouts": number | null,"period_start": string,"planned_workouts": number | null,"previous_weight_kg": number | null,"protein_grams": number | null,"relationship_id": string,"schedule_id": string,"scheduled_at": string,"scheduled_date": string,"scores": Json | null,"status": string,"submitted_at": string | null,"technique_media_id": string | null,"timezone": string,"weight_kg": number | null,"worked": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "average_steps"?: number | null,"challenge"?: string | null,"outlook"?: string | null,"protein_goal"?: string | null,"preparation"?: string | null,"completed_workouts"?: number | null,"id"?: string,"measurements"?: Json | null,"overdue_at"?: string | null,"pain"?: boolean | null,"pain_notes"?: string | null,"partial_workouts"?: number | null,"period_start": string,"planned_workouts"?: number | null,"previous_weight_kg"?: number | null,"protein_grams"?: number | null,"relationship_id": string,"schedule_id": string,"scheduled_at": string,"scheduled_date": string,"scores"?: Json | null,"status"?: string,"submitted_at"?: string | null,"technique_media_id"?: string | null,"timezone": string,"weight_kg"?: number | null,"worked"?: string | null
                  }
                  Update: {
                    "average_steps"?: number | null,"challenge"?: string | null,"outlook"?: string | null,"protein_goal"?: string | null,"preparation"?: string | null,"completed_workouts"?: number | null,"id"?: string,"measurements"?: Json | null,"overdue_at"?: string | null,"pain"?: boolean | null,"pain_notes"?: string | null,"partial_workouts"?: number | null,"period_start"?: string,"planned_workouts"?: number | null,"previous_weight_kg"?: number | null,"protein_grams"?: number | null,"relationship_id"?: string,"schedule_id"?: string,"scheduled_at"?: string,"scheduled_date"?: string,"scores"?: Json | null,"status"?: string,"submitted_at"?: string | null,"technique_media_id"?: string | null,"timezone"?: string,"weight_kg"?: number | null,"worked"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "checkins_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checkins_schedule_id_fkey"
      columns: ["schedule_id"]
isOneToOne: false
      referencedRelation: "checkin_schedules"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checkins_technique_media_id_fkey"
      columns: ["technique_media_id"]
isOneToOne: false
      referencedRelation: "private_media"
      referencedColumns: ["id"]
    }
                  ]
                },"coach_trainees": {
                  Row: {
                    "active": boolean,"closed_at": string | null,"coach_id": string,"created_at": string,"id": string,"trainee_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"closed_at"?: string | null,"coach_id": string,"created_at"?: string,"id"?: string,"trainee_id": string
                  }
                  Update: {
                    "active"?: boolean,"closed_at"?: string | null,"coach_id"?: string,"created_at"?: string,"id"?: string,"trainee_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "coach_trainees_coach_id_fkey"
      columns: ["coach_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "coach_trainees_trainee_id_fkey"
      columns: ["trainee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"consents": {
                  Row: {
                    "content_version_id": string,"relationship_id": string,"signed_at": string,"signed_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content_version_id": string,"relationship_id": string,"signed_at"?: string,"signed_name": string
                  }
                  Update: {
                    "content_version_id"?: string,"relationship_id"?: string,"signed_at"?: string,"signed_name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "consents_content_version_id_fkey"
      columns: ["content_version_id"]
isOneToOne: false
      referencedRelation: "content_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "consents_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"content_versions": {
                  Row: {
                    "approved_at": string | null,"content": NonNullable<Json>,"content_sha256": string | null,"id": string,"kind": string,"locale": string,"tier": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"content": NonNullable<Json>,"content_sha256"?: string | null,"id"?: string,"kind": string,"locale"?: string,"tier"?: string | null,"version": number
                  }
                  Update: {
                    "approved_at"?: string | null,"content"?: NonNullable<Json>,"content_sha256"?: string | null,"id"?: string,"kind"?: string,"locale"?: string,"tier"?: string | null,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"exercise_alternatives": {
                  Row: {
                    "alternative_id": string,"exercise_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alternative_id": string,"exercise_id": string
                  }
                  Update: {
                    "alternative_id"?: string,"exercise_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "exercise_alternatives_alternative_id_fkey"
      columns: ["alternative_id"]
isOneToOne: false
      referencedRelation: "exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "exercise_alternatives_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "exercises"
      referencedColumns: ["id"]
    }
                  ]
                },"exercise_videos": {
                  Row: {
                    "added_at": string,"exercise_id": string,"id": string,"origin": string,"persona": string,"reviewed_at": string | null,"reviewed_by": string | null,"url": string,"withdrawn_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "added_at"?: string,"exercise_id": string,"id": string,"origin": string,"persona"?: string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"url": string,"withdrawn_at"?: string | null
                  }
                  Update: {
                    "added_at"?: string,"exercise_id"?: string,"id"?: string,"origin"?: string,"persona"?: string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"url"?: string,"withdrawn_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "exercise_videos_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "exercise_videos_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"exercises": {
                  Row: {
                    "alternatives_na": boolean,"revision": number,"archived_at": string | null,"category": string,"coach_id": string,"common_mistakes": string,"muscles":string,"equipment": (string)[],"id": string,"instructions": string,"key_points": string,"name": string,"name_en": string,"notes": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alternatives_na"?: boolean,"revision"?: number,"muscles"?:string,"archived_at"?: string | null,"category": string,"coach_id": string,"common_mistakes"?: string,"equipment"?: (string)[],"id": string,"instructions"?: string,"key_points"?: string,"name": string,"name_en"?: string,"notes"?: string,"updated_at"?: string
                  }
                  Update: {
                    "alternatives_na"?: boolean,"revision"?: number,"muscles"?:string,"archived_at"?: string | null,"category"?: string,"coach_id"?: string,"common_mistakes"?: string,"equipment"?: (string)[],"id"?: string,"instructions"?: string,"key_points"?: string,"name"?: string,"name_en"?: string,"notes"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "exercises_coach_id_fkey"
      columns: ["coach_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"group_session_participants": {
                  Row: {
                    "calendar_workout_id": string,"enrolled_at": string,"group_session_id": string,"relationship_id": string,"removed_at": string | null,"request_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calendar_workout_id": string,"enrolled_at"?: string,"group_session_id": string,"relationship_id": string,"removed_at"?: string | null,"request_id": string
                  }
                  Update: {
                    "calendar_workout_id"?: string,"enrolled_at"?: string,"group_session_id"?: string,"relationship_id"?: string,"removed_at"?: string | null,"request_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_session_participants_calendar_workout_id_relationshi_fkey"
      columns: ["calendar_workout_id","relationship_id"]
isOneToOne: false
      referencedRelation: "calendar_workouts"
      referencedColumns: ["id","relationship_id"]
    },{
      foreignKeyName: "group_session_participants_group_session_id_fkey"
      columns: ["group_session_id"]
isOneToOne: false
      referencedRelation: "group_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_session_participants_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"group_sessions": {
                  Row: {
                    "coach_id": string,"created_at": string,"id": string,"label": string,"revision": number,"scheduled_at": string,"state": string,"time_zone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "coach_id": string,"created_at"?: string,"id": string,"label": string,"revision"?: number,"scheduled_at": string,"state"?: string,"time_zone": string
                  }
                  Update: {
                    "coach_id"?: string,"created_at"?: string,"id"?: string,"label"?: string,"revision"?: number,"scheduled_at"?: string,"state"?: string,"time_zone"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_sessions_coach_id_fkey"
      columns: ["coach_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"health_declarations": {
                  Row: {
                    "answers": NonNullable<Json>,"clearance_required": boolean,"content_version_id": string,"expires_on": string,"id": string,"relationship_id": string,"request_id": string | null,"signed_at": string,"signed_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answers": NonNullable<Json>,"clearance_required": boolean,"content_version_id": string,"expires_on": string,"id"?: string,"relationship_id": string,"request_id"?: string | null,"signed_at"?: string,"signed_name": string
                  }
                  Update: {
                    "answers"?: NonNullable<Json>,"clearance_required"?: boolean,"content_version_id"?: string,"expires_on"?: string,"id"?: string,"relationship_id"?: string,"request_id"?: string | null,"signed_at"?: string,"signed_name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "health_declarations_content_version_id_fkey"
      columns: ["content_version_id"]
isOneToOne: false
      referencedRelation: "content_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "health_declarations_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"inactivity_rules": {
                  Row: {
                    "coach_id": string,"effective_at": string,"lookback_days": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "coach_id": string,"effective_at"?: string,"lookback_days"?: number | null
                  }
                  Update: {
                    "coach_id"?: string,"effective_at"?: string,"lookback_days"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "inactivity_rules_coach_id_fkey"
      columns: ["coach_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"landing_drafts": {
                  Row: {
                    "content": NonNullable<Json>,"id": number,"revision": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "content"?: NonNullable<Json>,"id"?: number,"revision"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "content"?: NonNullable<Json>,"id"?: number,"revision"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "landing_drafts_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"landing_leads": {
                  Row: {
                    "close_reason": string | null,"contact": string,"contact_kind": string,"created_at": string,"id": string,"landing_version": number | null,"message": string | null,"name": string,"notice_version": number,"plan_code": string | null,"source_hash": string,"status": string,"status_changed_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "close_reason"?: string | null,"contact": string,"contact_kind": string,"created_at"?: string,"id": string,"landing_version"?: number | null,"message"?: string | null,"name": string,"notice_version": number,"plan_code"?: string | null,"source_hash": string,"status"?: string,"status_changed_at"?: string | null
                  }
                  Update: {
                    "close_reason"?: string | null,"contact"?: string,"contact_kind"?: string,"created_at"?: string,"id"?: string,"landing_version"?: number | null,"message"?: string | null,"name"?: string,"notice_version"?: number,"plan_code"?: string | null,"source_hash"?: string,"status"?: string,"status_changed_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"landing_state": {
                  Row: {
                    "changed_at": string,"changed_by": string | null,"id": number,"live_version_id": string | null,"revision": number
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"changed_by"?: string | null,"id"?: number,"live_version_id"?: string | null,"revision"?: number
                  }
                  Update: {
                    "changed_at"?: string,"changed_by"?: string | null,"id"?: number,"live_version_id"?: string | null,"revision"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "landing_state_changed_by_fkey"
      columns: ["changed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "landing_state_live_version_id_fkey"
      columns: ["live_version_id"]
isOneToOne: false
      referencedRelation: "landing_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"landing_versions": {
                  Row: {
                    "content": NonNullable<Json>,"content_sha256": string,"draft_revision": number,"id": string,"plans": NonNullable<Json>,"published_at": string,"published_by": string,"restored_from": number | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "content": NonNullable<Json>,"content_sha256": string,"draft_revision": number,"id": string,"plans"?: NonNullable<Json>,"published_at"?: string,"published_by": string,"restored_from"?: number | null,"version": number
                  }
                  Update: {
                    "content"?: NonNullable<Json>,"content_sha256"?: string,"draft_revision"?: number,"id"?: string,"plans"?: NonNullable<Json>,"published_at"?: string,"published_by"?: string,"restored_from"?: number | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "landing_versions_published_by_fkey"
      columns: ["published_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"medical_clearances": {
                  Row: {
                    "accepted_on": string | null,"declaration_id": string,"id": string,"issued_on": string,"media_id": string,"medical_policy_version": number | null,"physician_limit_on": string | null,"relationship_id": string,"renewal_due_on": string | null,"review_state": string,"reviewed_at": string | null,"submitted_at": string,"valid_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_on"?: string | null,"declaration_id": string,"id"?: string,"issued_on": string,"media_id": string,"medical_policy_version"?: number | null,"physician_limit_on"?: string | null,"relationship_id": string,"renewal_due_on"?: string | null,"review_state"?: string,"reviewed_at"?: string | null,"submitted_at"?: string,"valid_until"?: string | null
                  }
                  Update: {
                    "accepted_on"?: string | null,"declaration_id"?: string,"id"?: string,"issued_on"?: string,"media_id"?: string,"medical_policy_version"?: number | null,"physician_limit_on"?: string | null,"relationship_id"?: string,"renewal_due_on"?: string | null,"review_state"?: string,"reviewed_at"?: string | null,"submitted_at"?: string,"valid_until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "medical_clearances_declaration_id_relationship_id_fkey"
      columns: ["declaration_id","relationship_id"]
isOneToOne: false
      referencedRelation: "health_declarations"
      referencedColumns: ["id","relationship_id"]
    },{
      foreignKeyName: "medical_clearances_private_media_fk"
      columns: ["media_id"]
isOneToOne: true
      referencedRelation: "private_media"
      referencedColumns: ["id"]
    }
                  ]
                },"membership_business_days": {
                  Row: {
                    "day": string,"is_business_day": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"is_business_day": boolean
                  }
                  Update: {
                    "day"?: string,"is_business_day"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"membership_events": {
                  Row: {
                    "data": NonNullable<Json>,"id": string,"kind": string,"membership_id": string,"occurred_at": string,"relationship_id": string,"request": Json | null,"request_id": string | null,"result": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "data"?: NonNullable<Json>,"id"?: string,"kind": string,"membership_id": string,"occurred_at"?: string,"relationship_id": string,"request"?: Json | null,"request_id"?: string | null,"result"?: Json | null
                  }
                  Update: {
                    "data"?: NonNullable<Json>,"id"?: string,"kind"?: string,"membership_id"?: string,"occurred_at"?: string,"relationship_id"?: string,"request"?: Json | null,"request_id"?: string | null,"result"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "membership_events_membership_id_relationship_id_fkey"
      columns: ["membership_id","relationship_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["id","relationship_id"]
    }
                  ]
                },"membership_freezes": {
                  Row: {
                    "cancelled_at": string | null,"ends_on": string,"id": string,"membership_id": string,"starts_on": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancelled_at"?: string | null,"ends_on": string,"id": string,"membership_id": string,"starts_on": string
                  }
                  Update: {
                    "cancelled_at"?: string | null,"ends_on"?: string,"id"?: string,"membership_id"?: string,"starts_on"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "membership_freezes_membership_id_fkey"
      columns: ["membership_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["id"]
    }
                  ]
                },"membership_policies": {
                  Row: {
                    "approved_at": string | null,"automatic_renewal": boolean,"freeze_extends_term": boolean,"freeze_max_days": number | null,"freeze_notice_days": number | null,"id": string,"operating_hours": Json | null,"renewal_notice_days": number | null,"response_window": string | null,"terms_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"automatic_renewal"?: boolean,"freeze_extends_term"?: boolean,"freeze_max_days"?: number | null,"freeze_notice_days"?: number | null,"id"?: string,"operating_hours"?: Json | null,"renewal_notice_days"?: number | null,"response_window"?: string | null,"terms_id": string
                  }
                  Update: {
                    "approved_at"?: string | null,"automatic_renewal"?: boolean,"freeze_extends_term"?: boolean,"freeze_max_days"?: number | null,"freeze_notice_days"?: number | null,"id"?: string,"operating_hours"?: Json | null,"renewal_notice_days"?: number | null,"response_window"?: string | null,"terms_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "membership_policies_terms_id_fkey"
      columns: ["terms_id"]
isOneToOne: true
      referencedRelation: "content_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "cancellation_deadline": string | null,"cancellation_requested_on": string | null,"currency": string | null,"ends_on": string,"id": string,"initial_months": number,"initial_sessions": number | null,"plan_version_id": string | null,"policy_id": string | null,"price_minor": number | null,"relationship_id": string,"remaining_sessions": number | null,"revision": number,"starts_on": string,"status": string,"tier": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancellation_deadline"?: string | null,"cancellation_requested_on"?: string | null,"currency"?: string | null,"ends_on": string,"id"?: string,"initial_months": number,"initial_sessions"?: number | null,"plan_version_id"?: string | null,"policy_id"?: string | null,"price_minor"?: number | null,"relationship_id": string,"remaining_sessions"?: number | null,"revision"?: number,"starts_on": string,"status"?: string,"tier": string
                  }
                  Update: {
                    "cancellation_deadline"?: string | null,"cancellation_requested_on"?: string | null,"currency"?: string | null,"ends_on"?: string,"id"?: string,"initial_months"?: number,"initial_sessions"?: number | null,"plan_version_id"?: string | null,"policy_id"?: string | null,"price_minor"?: number | null,"relationship_id"?: string,"remaining_sessions"?: number | null,"revision"?: number,"starts_on"?: string,"status"?: string,"tier"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_plan_version_id_fkey"
      columns: ["plan_version_id"]
isOneToOne: false
      referencedRelation: "plan_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_policy_id_fkey"
      columns: ["policy_id"]
isOneToOne: false
      referencedRelation: "membership_policies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"notice_receipts": {
                  Row: {
                    "collection_point": string,"content_version_id": string,"profile_id": string,"recorded_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "collection_point": string,"content_version_id": string,"profile_id": string,"recorded_at"?: string
                  }
                  Update: {
                    "collection_point"?: string,"content_version_id"?: string,"profile_id"?: string,"recorded_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notice_receipts_content_version_id_fkey"
      columns: ["content_version_id"]
isOneToOne: false
      referencedRelation: "content_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notice_receipts_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "created_at": string,"dedupe_key": string,"id": string,"kind": string,"read_at": string | null,"recipient_id": string,"relationship_id": string,"urgency": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"dedupe_key": string,"id"?: string,"kind": string,"read_at"?: string | null,"recipient_id": string,"relationship_id": string,"urgency": string
                  }
                  Update: {
                    "created_at"?: string,"dedupe_key"?: string,"id"?: string,"kind"?: string,"read_at"?: string | null,"recipient_id"?: string,"relationship_id"?: string,"urgency"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"nutrition_preferences": {
                  Row: {
                    "daily_protein_target_grams": number | null,"menu_enabled": boolean,"optional_protein_enabled": boolean,"relationship_id": string,"technique_video_enabled": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "daily_protein_target_grams"?: number | null,"menu_enabled"?: boolean,"optional_protein_enabled"?: boolean,"relationship_id": string,"technique_video_enabled"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "daily_protein_target_grams"?: number | null,"menu_enabled"?: boolean,"optional_protein_enabled"?: boolean,"relationship_id"?: string,"technique_video_enabled"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "nutrition_preferences_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: true
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"onboarding": {
                  Row: {
                    "age_years": number | null,"birth_date": string | null,"city": string | null,"completed_at": string | null,"daily_routine": string | null,"email": string | null,"equipment": (string)[] | null,"exercise_preferences": string | null,"full_name": string | null,"goals": (string)[] | null,"motivation": string | null,"phone": string | null,"preferred_address": string | null,"preferred_training_times": string | null,"previous_experience": string | null,"relationship_id": string,"revision": number,"tier": string | null,"training_levels": (string)[] | null,"training_location": string | null,"updated_at": string,"workout_minutes": number | null,"workouts_per_week": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "age_years"?: number | null,"birth_date"?: string | null,"city"?: string | null,"completed_at"?: string | null,"daily_routine"?: string | null,"email"?: string | null,"equipment"?: (string)[] | null,"exercise_preferences"?: string | null,"full_name"?: string | null,"goals"?: (string)[] | null,"motivation"?: string | null,"phone"?: string | null,"preferred_address"?: string | null,"preferred_training_times"?: string | null,"previous_experience"?: string | null,"relationship_id": string,"revision"?: number,"tier"?: string | null,"training_levels"?: (string)[] | null,"training_location"?: string | null,"updated_at"?: string,"workout_minutes"?: number | null,"workouts_per_week"?: number | null
                  }
                  Update: {
                    "age_years"?: number | null,"birth_date"?: string | null,"city"?: string | null,"completed_at"?: string | null,"daily_routine"?: string | null,"email"?: string | null,"equipment"?: (string)[] | null,"exercise_preferences"?: string | null,"full_name"?: string | null,"goals"?: (string)[] | null,"motivation"?: string | null,"phone"?: string | null,"preferred_address"?: string | null,"preferred_training_times"?: string | null,"previous_experience"?: string | null,"relationship_id"?: string,"revision"?: number,"tier"?: string | null,"training_levels"?: (string)[] | null,"training_location"?: string | null,"updated_at"?: string,"workout_minutes"?: number | null,"workouts_per_week"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "onboarding_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: true
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"pain_reports": {
                  Row: {
                    "calendar_workout_id": string | null,"created_at": string,"id": string,"notes": string,"operation_id": string,"relationship_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calendar_workout_id"?: string | null,"created_at"?: string,"id"?: string,"notes": string,"operation_id": string,"relationship_id": string
                  }
                  Update: {
                    "calendar_workout_id"?: string | null,"created_at"?: string,"id"?: string,"notes"?: string,"operation_id"?: string,"relationship_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pain_reports_calendar_workout_id_fkey"
      columns: ["calendar_workout_id"]
isOneToOne: false
      referencedRelation: "calendar_workouts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pain_reports_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"payment_records": {
                  Row: {
                    "amount_minor": number,"currency": string,"external_reference": string | null,"id": string,"membership_id": string | null,"method": string,"note": string | null,"received_on": string,"recorded_at": string,"recorded_by": string,"relationship_id": string,"request": NonNullable<Json>,"reversal_reason": string | null,"reversed_at": string | null,"reversed_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"currency": string,"external_reference"?: string | null,"id": string,"membership_id"?: string | null,"method": string,"note"?: string | null,"received_on": string,"recorded_at"?: string,"recorded_by": string,"relationship_id": string,"request": NonNullable<Json>,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null
                  }
                  Update: {
                    "amount_minor"?: number,"currency"?: string,"external_reference"?: string | null,"id"?: string,"membership_id"?: string | null,"method"?: string,"note"?: string | null,"received_on"?: string,"recorded_at"?: string,"recorded_by"?: string,"relationship_id"?: string,"request"?: NonNullable<Json>,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_records_membership_id_relationship_id_fkey"
      columns: ["membership_id","relationship_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["id","relationship_id"]
    },{
      foreignKeyName: "payment_records_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_records_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_records_reversed_by_fkey"
      columns: ["reversed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"payment_refunds": {
                  Row: {
                    "amount_minor": number,"id": string,"payment_id": string,"reason": string,"recorded_at": string,"recorded_by": string,"refunded_on": string,"request": NonNullable<Json>,"reversal_reason": string | null,"reversed_at": string | null,"reversed_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"id": string,"payment_id": string,"reason": string,"recorded_at"?: string,"recorded_by": string,"refunded_on": string,"request": NonNullable<Json>,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null
                  }
                  Update: {
                    "amount_minor"?: number,"id"?: string,"payment_id"?: string,"reason"?: string,"recorded_at"?: string,"recorded_by"?: string,"refunded_on"?: string,"request"?: NonNullable<Json>,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_refunds_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payment_records"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_refunds_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_refunds_reversed_by_fkey"
      columns: ["reversed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"plan_versions": {
                  Row: {
                    "available": boolean,"change_reason": string | null,"contract_months": number,"currency": string,"effective_from": string,"effective_until": string | null,"entitlements": NonNullable<Json>,"freeze_allowed": boolean,"id": string,"plan_id": string,"price_minor": number,"published_at": string | null,"published_by": string | null,"renewal": string,"response_cadence": string | null,"revision": number,"session_count": number | null,"state": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "available"?: boolean,"change_reason"?: string | null,"contract_months": number,"currency"?: string,"effective_from": string,"effective_until"?: string | null,"entitlements"?: NonNullable<Json>,"freeze_allowed"?: boolean,"id": string,"plan_id": string,"price_minor": number,"published_at"?: string | null,"published_by"?: string | null,"renewal"?: string,"response_cadence"?: string | null,"revision"?: number,"session_count"?: number | null,"state"?: string,"version": number
                  }
                  Update: {
                    "available"?: boolean,"change_reason"?: string | null,"contract_months"?: number,"currency"?: string,"effective_from"?: string,"effective_until"?: string | null,"entitlements"?: NonNullable<Json>,"freeze_allowed"?: boolean,"id"?: string,"plan_id"?: string,"price_minor"?: number,"published_at"?: string | null,"published_by"?: string | null,"renewal"?: string,"response_cadence"?: string | null,"revision"?: number,"session_count"?: number | null,"state"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "plan_versions_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plan_versions_published_by_fkey"
      columns: ["published_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"plans": {
                  Row: {
                    "code": string,"created_at": string,"id": string,"tier": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"id": string,"tier": string,"title": string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"id"?: string,"tier"?: string,"title"?: string
                  }
                  Relationships: [
                    
                  ]
                },"privacy_requests": {
                  Row: {
                    "created_at": string,"decided_at": string | null,"decided_by": string | null,"decision_reason": string | null,"details": string | null,"fulfilled_at": string | null,"id": string,"kind": string,"legal_hold": boolean,"requester_id": string,"state": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_reason"?: string | null,"details"?: string | null,"fulfilled_at"?: string | null,"id": string,"kind": string,"legal_hold"?: boolean,"requester_id": string,"state"?: string
                  }
                  Update: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_reason"?: string | null,"details"?: string | null,"fulfilled_at"?: string | null,"id"?: string,"kind"?: string,"legal_hold"?: boolean,"requester_id"?: string,"state"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "privacy_requests_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "privacy_requests_requester_id_fkey"
      columns: ["requester_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"private_media": {
                  Row: {
                    "bucket_id": string | null,"created_at": string,"id": string,"kind": string,"object_name": string | null,"owner_id": string,"photo_angle": string | null,"photo_month": string | null,"relationship_id": string,"reserved_until": string,"share_with_coach": boolean,"state": string,"updated_at": string,"uploaded_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket_id"?: never,"created_at"?: string,"id": string,"kind": string,"object_name"?: never,"owner_id": string,"photo_angle"?: string | null,"photo_month"?: string | null,"relationship_id": string,"reserved_until"?: string,"share_with_coach"?: boolean,"state"?: string,"updated_at"?: string,"uploaded_at"?: string | null
                  }
                  Update: {
                    "bucket_id"?: never,"created_at"?: string,"id"?: string,"kind"?: string,"object_name"?: never,"owner_id"?: string,"photo_angle"?: string | null,"photo_month"?: string | null,"relationship_id"?: string,"reserved_until"?: string,"share_with_coach"?: boolean,"state"?: string,"updated_at"?: string,"uploaded_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "private_media_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "private_media_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"display_name": string | null,"id": string,"role": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name"?: string | null,"id": string,"role"?: string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string | null,"id"?: string,"role"?: string
                  }
                  Relationships: [
                    
                  ]
                },"program_assignments": {
                  Row: {
                    "assigned_at": string,"ended_at": string | null,"id": string,"program_id": string,"program_version": number,"relationship_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_at"?: string,"ended_at"?: string | null,"id": string,"program_id": string,"program_version": number,"relationship_id": string
                  }
                  Update: {
                    "assigned_at"?: string,"ended_at"?: string | null,"id"?: string,"program_id"?: string,"program_version"?: number,"relationship_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "program_assignments_program_id_program_version_fkey"
      columns: ["program_id","program_version"]
isOneToOne: false
      referencedRelation: "program_versions"
      referencedColumns: ["program_id","version"]
    },{
      foreignKeyName: "program_assignments_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"program_versions": {
                  Row: {
                    "name": string,"program_id": string,"published_at": string,"version": number,"workouts": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "name": string,"program_id": string,"published_at"?: string,"version": number,"workouts": NonNullable<Json>
                  }
                  Update: {
                    "name"?: string,"program_id"?: string,"published_at"?: string,"version"?: number,"workouts"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "program_versions_program_id_fkey"
      columns: ["program_id"]
isOneToOne: false
      referencedRelation: "programs"
      referencedColumns: ["id"]
    }
                  ]
                },"programs": {
                  Row: {
                    "archived_at": string | null,"coach_id": string,"continues": string | null,"created_at": string,"id": string,"latest_version": number,"name": string,"reusable": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"coach_id": string,"continues"?: string | null,"created_at"?: string,"id": string,"latest_version": number,"name": string,"reusable"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"coach_id"?: string,"continues"?: string | null,"created_at"?: string,"id"?: string,"latest_version"?: number,"name"?: string,"reusable"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "programs_coach_id_fkey"
      columns: ["coach_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "programs_latest_version_fk"
      columns: ["id","latest_version"]
isOneToOne: false
      referencedRelation: "program_versions"
      referencedColumns: ["program_id","version"]
    }
                  ]
                },"progress_metrics": {
                  Row: {
                    "body_fat_percent": number | null,"circumferences_cm": NonNullable<Json>,"measured_on": string,"note": string | null,"relationship_id": string,"steps": number | null,"updated_at": string,"weight_kg": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body_fat_percent"?: number | null,"circumferences_cm"?: NonNullable<Json>,"measured_on": string,"note"?: string | null,"relationship_id": string,"steps"?: number | null,"updated_at"?: string,"weight_kg"?: number | null
                  }
                  Update: {
                    "body_fat_percent"?: number | null,"circumferences_cm"?: NonNullable<Json>,"measured_on"?: string,"note"?: string | null,"relationship_id"?: string,"steps"?: number | null,"updated_at"?: string,"weight_kg"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "progress_metrics_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"protein_entries": {
                  Row: {
                    "consumed_on": string,"grams": number,"percent_of_target": number | null,"relationship_id": string,"target_grams": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "consumed_on": string,"grams": number,"percent_of_target"?: never,"relationship_id": string,"target_grams"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "consumed_on"?: string,"grams"?: number,"percent_of_target"?: never,"relationship_id"?: string,"target_grams"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "protein_entries_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"purpose_consents": {
                  Row: {
                    "decision": string,"id": string,"notice_version_id": string | null,"profile_id": string,"purpose": string,"recorded_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "decision": string,"id": string,"notice_version_id"?: string | null,"profile_id": string,"purpose": string,"recorded_at"?: string
                  }
                  Update: {
                    "decision"?: string,"id"?: string,"notice_version_id"?: string | null,"profile_id"?: string,"purpose"?: string,"recorded_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "purpose_consents_notice_version_id_fkey"
      columns: ["notice_version_id"]
isOneToOne: false
      referencedRelation: "content_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purpose_consents_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"trainee_bonuses": {
                  Row: {
                    "activated_at": string,"exercise_id": string,"prescription": NonNullable<Json>,"relationship_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activated_at"?: string,"exercise_id": string,"prescription": NonNullable<Json>,"relationship_id": string
                  }
                  Update: {
                    "activated_at"?: string,"exercise_id"?: string,"prescription"?: NonNullable<Json>,"relationship_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trainee_bonuses_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trainee_bonuses_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"workout_items": {
                  Row: {
                    "display_name": string,"exercise_id": string,"exercise_order": number,"group_order": number,"group_type": string,"id": string,"instructions": string,"kind": string,"prescribed_display_name": string,"prescribed_exercise_id": string,"prescribed_instructions": string,"session_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "display_name": string,"exercise_id": string,"exercise_order": number,"group_order": number,"group_type": string,"id": string,"instructions": string,"kind": string,"prescribed_display_name": string,"prescribed_exercise_id": string,"prescribed_instructions": string,"session_id": string
                  }
                  Update: {
                    "display_name"?: string,"exercise_id"?: string,"exercise_order"?: number,"group_order"?: number,"group_type"?: string,"id"?: string,"instructions"?: string,"kind"?: string,"prescribed_display_name"?: string,"prescribed_exercise_id"?: string,"prescribed_instructions"?: string,"session_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workout_items_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "workout_items_prescribed_exercise_id_fkey"
      columns: ["prescribed_exercise_id"]
isOneToOne: false
      referencedRelation: "exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "workout_items_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "workout_sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"workout_sessions": {
                  Row: {
                    "calendar_workout_id": string,"finished_at": string | null,"id": string,"relationship_id": string,"revision": number,"started_at": string,"state": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calendar_workout_id": string,"finished_at"?: string | null,"id"?: string,"relationship_id": string,"revision"?: number,"started_at"?: string,"state"?: string
                  }
                  Update: {
                    "calendar_workout_id"?: string,"finished_at"?: string | null,"id"?: string,"relationship_id"?: string,"revision"?: number,"started_at"?: string,"state"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workout_sessions_calendar_workout_id_relationship_id_fkey"
      columns: ["calendar_workout_id","relationship_id"]
isOneToOne: false
      referencedRelation: "calendar_workouts"
      referencedColumns: ["id","relationship_id"]
    },{
      foreignKeyName: "workout_sessions_relationship_id_fkey"
      columns: ["relationship_id"]
isOneToOne: false
      referencedRelation: "coach_trainees"
      referencedColumns: ["id"]
    }
                  ]
                },"workout_sets": {
                  Row: {
                    "completed": boolean,"item_id": string,"notes": string | null,"ordinal": number,"prescribed_reps": number | null,"prescribed_reps_max": number | null,"prescribed_seconds": number | null,"reps": number | null,"rest_seconds": number,"rir": number | null,"rpe": number | null,"seconds": number | null,"session_id": string,"updated_at": string | null,"weight_entered": boolean,"weight_kg": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "completed"?: boolean,"item_id": string,"notes"?: string | null,"ordinal": number,"prescribed_reps"?: number | null,"prescribed_reps_max"?: number | null,"prescribed_seconds"?: number | null,"reps"?: number | null,"rest_seconds": number,"rir"?: number | null,"rpe"?: number | null,"seconds"?: number | null,"session_id": string,"updated_at"?: string | null,"weight_entered"?: boolean,"weight_kg"?: number | null
                  }
                  Update: {
                    "completed"?: boolean,"item_id"?: string,"notes"?: string | null,"ordinal"?: number,"prescribed_reps"?: number | null,"prescribed_reps_max"?: number | null,"prescribed_seconds"?: number | null,"reps"?: number | null,"rest_seconds"?: number,"rir"?: number | null,"rpe"?: number | null,"seconds"?: number | null,"session_id"?: string,"updated_at"?: string | null,"weight_entered"?: boolean,"weight_kg"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "workout_sets_session_id_item_id_fkey"
      columns: ["session_id","item_id"]
isOneToOne: false
      referencedRelation: "workout_items"
      referencedColumns: ["session_id","id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invitation_v1":
{ Args: { "p_token": string }; Returns: string
                           },
"accept_terms_v1":
{ Args: { "p_content_version_id": string,"p_relationship_id": string,"p_signed_name": string }; Returns: {
              "content_version_id": string,
"relationship_id": string,
"signed_at": string,
"signed_name": string
            }
                          SetofOptions: {
        from: "*"
        to: "consents"
        isOneToOne: true
        isSetofReturn: false
      } },
"acknowledge_notice_v1":
{ Args: { "p_collection_point": string,"p_content_version_id": string }; Returns: Json
                           },
"add_exercise_video_v1":
{ Args: { "p_exercise_id": string,"p_id": string,"p_origin": string,"p_persona": string,"p_url": string }; Returns: {
              "added_at": string,
"exercise_id": string,
"id": string,
"origin": string,
"persona": string,
"reviewed_at": string | null,
"reviewed_by": string | null,
"url": string,
"withdrawn_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "exercise_videos"
        isOneToOne: true
        isSetofReturn: false
      } },
"approve_exercise_video_v1":
{ Args: { "p_approved": boolean,"p_id": string }; Returns: {
              "added_at": string,
"exercise_id": string,
"id": string,
"origin": string,
"persona": string,
"reviewed_at": string | null,
"reviewed_by": string | null,
"url": string,
"withdrawn_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "exercise_videos"
        isOneToOne: true
        isSetofReturn: false
      } },
"approve_private_media_deletion_v1":
{ Args: { "p_approval_reference": string,"p_media_id": string }; Returns: undefined
                           },
"assign_program_v1":
{ Args: { "p_id": string,"p_program_id": string,"p_program_version": number,"p_relationship_id": string }; Returns: {
              "assigned_at": string,
"ended_at": string | null,
"id": string,
"program_id": string,
"program_version": number,
"relationship_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "program_assignments"
        isOneToOne: true
        isSetofReturn: false
      } },
"booking_restrictions_v1":
{ Args: { "p_active_only"?: boolean }; Returns: Json
                           },
"business_report_v1":
{ Args: { "p_compare"?: boolean,"p_from": string,"p_tier"?: string,"p_to": string }; Returns: Json
                           },
"business_settings_v1":
{ Args: { "p_category": string }; Returns: Json
                           },
"cancel_group_session_v1":
{ Args: { "p_expected_revision": number,"p_group_session_id": string }; Returns: {
              "coach_id": string,
"created_at": string,
"id": string,
"label": string,
"revision": number,
"scheduled_at": string,
"state": string,
"time_zone": string
            }
                          SetofOptions: {
        from: "*"
        to: "group_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"cancel_workout_v1":
{ Args: { "p_expected_revision": number,"p_id": string }; Returns: {
              "assignment_id": string,
"booking_policy_version_id": string | null,
"id": string,
"relationship_id": string,
"revision": number,
"scheduled_at": string,
"state": string,
"time_zone": string,
"workout_key": string
            }
                          SetofOptions: {
        from: "*"
        to: "calendar_workouts"
        isOneToOne: true
        isSetofReturn: false
      } },
"change_membership_to_plan_v1":
{ Args: { "p_expected_revision": number,"p_membership_id": string,"p_plan_version_id": string,"p_replacement_id": string,"p_request_id": string }; Returns: Json
                           },
"change_membership_v1":
{ Args: { "p_action": string,"p_expected_revision": number,"p_membership_id": string,"p_payload"?: Json,"p_request_id": string }; Returns: Json
                           },
"claim_export_v1":
{ Args: { "p_job_id": string,"p_token": string }; Returns: Json
                           },
"clone_program_v1":
{ Args: { "p_id": string,"p_name": string,"p_source_id": string,"p_source_version": number }; Returns: {
              "name": string,
"program_id": string,
"published_at": string,
"version": number,
"workouts": NonNullable<Json>
            }
                          SetofOptions: {
        from: "*"
        to: "program_versions"
        isOneToOne: true
        isSetofReturn: false
      } },
"close_relationship_v1":
{ Args: { "p_relationship_id": string }; Returns: undefined
                           },
"coach_weekly_summary_v1":
{ Args: { "p_after_relationship"?: string,"p_limit"?: number,"p_timezone": string,"p_week_start": string }; Returns: {
              "completed_workouts": number,"last_workout_at": string,"membership_ends_on": string,"membership_tier": string,"open_checkins": number,"overdue_checkins": number,"partial_workouts": number,"planned_workouts": number,"relationship_id": string,"trainee_id": string,"unread_attention": number,"unread_urgent": number
            }[]
                           },
"complete_export_v1":
{ Args: { "p_file_base64": string,"p_job_id": string,"p_row_count": number }; Returns: Json
                           },
"configure_checkin_v1":
{ Args: { "p_anchor_date": string,"p_cadence": string,"p_enabled": boolean,"p_local_time": string,"p_overdue_after_hours"?: number,"p_relationship_id": string,"p_tier": string,"p_timezone": string }; Returns: {
              "anchor_date": string,
"cadence": string,
"coach_id": string,
"effective_at": string,
"enabled": boolean,
"id": string,
"local_time": string,
"overdue_after_hours": number | null,
"relationship_id": string | null,
"tier": string | null,
"timezone": string
            }
                          SetofOptions: {
        from: "*"
        to: "checkin_schedules"
        isOneToOne: true
        isSetofReturn: false
      } },
"configure_inactivity_v1":
{ Args: { "p_lookback_days": number }; Returns: {
              "coach_id": string,
"effective_at": string,
"lookback_days": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "inactivity_rules"
        isOneToOne: true
        isSetofReturn: false
      } },
"confirm_private_media_deletion_v1":
{ Args: { "p_media_id": string }; Returns: undefined
                           },
"create_group_session_v1":
{ Args: { "p_id": string,"p_label": string,"p_scheduled_at": string,"p_time_zone": string }; Returns: {
              "coach_id": string,
"created_at": string,
"id": string,
"label": string,
"revision": number,
"scheduled_at": string,
"state": string,
"time_zone": string
            }
                          SetofOptions: {
        from: "*"
        to: "group_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_invitation_v1":
{ Args: { "p_email": string }; Returns: Json
                           },
"create_plan_v1":
{ Args: { "p_code": string,"p_plan_id": string,"p_tier": string,"p_title": string }; Returns: Json
                           },
"decide_privacy_request_v1":
{ Args: { "p_decision": string,"p_id": string,"p_legal_hold"?: boolean,"p_reason"?: string }; Returns: Json
                           },
"end_program_assignment_v1":
{ Args: { "p_id": string }; Returns: {
              "assigned_at": string,
"ended_at": string | null,
"id": string,
"program_id": string,
"program_version": number,
"relationship_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "program_assignments"
        isOneToOne: true
        isSetofReturn: false
      } },
"enroll_group_session_v1":
{ Args: { "p_assignment_id": string,"p_group_session_id": string,"p_request_id": string,"p_workout_key": string }; Returns: {
              "calendar_workout_id": string,
"enrolled_at": string,
"group_session_id": string,
"relationship_id": string,
"removed_at": string | null,
"request_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "group_session_participants"
        isOneToOne: true
        isSetofReturn: false
      } },
"export_payload_v1":
{ Args: { "p_job_id": string }; Returns: Json
                           },
"export_status_v1":
{ Args: { "p_job_id": string }; Returns: Json
                           },
"fail_export_v1":
{ Args: { "p_code": string,"p_job_id": string }; Returns: undefined
                           },
"fail_private_media_upload_v1":
{ Args: { "p_media_id": string }; Returns: {
              "bucket_id": string | null,
"created_at": string,
"id": string,
"kind": string,
"object_name": string | null,
"owner_id": string,
"photo_angle": string | null,
"photo_month": string | null,
"relationship_id": string,
"reserved_until": string,
"share_with_coach": boolean,
"state": string,
"updated_at": string,
"uploaded_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "private_media"
        isOneToOne: true
        isSetofReturn: false
      } },
"finalize_private_media_v1":
{ Args: { "p_media_id": string }; Returns: {
              "bucket_id": string | null,
"created_at": string,
"id": string,
"kind": string,
"object_name": string | null,
"owner_id": string,
"photo_angle": string | null,
"photo_month": string | null,
"relationship_id": string,
"reserved_until": string,
"share_with_coach": boolean,
"state": string,
"updated_at": string,
"uploaded_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "private_media"
        isOneToOne: true
        isSetofReturn: false
      } },
"financial_report_v1":
{ Args: { "p_from": string,"p_tier"?: string,"p_to": string }; Returns: Json
                           },
"grant_owner_v1":
{ Args: { "p_profile_id": string }; Returns: undefined
                           },
"health_status_v1":
{ Args: { "p_relationship_id": string }; Returns: Json
                           },
"landing_admin_v1":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"landing_leads_v1":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_status"?: string }; Returns: Json
                           },
"landing_page_v1":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"lift_booking_restriction_v1":
{ Args: { "p_id": string,"p_reason": string }; Returns: Json
                           },
"list_plans_v1":
{ Args: { "p_on"?: string }; Returns: Json
                           },
"mark_notification_read_v1":
{ Args: { "p_notification_id": string }; Returns: undefined
                           },
"membership_dashboard_v1":
{ Args: { "p_expiring_days"?: number,"p_low_balance"?: number }; Returns: Json
                           },
"membership_rights_v1":
{ Args: { "p_membership_id": string }; Returns: Json
                           },
"membership_summary_v1":
{ Args: { "p_relationship_id": string }; Returns: Json
                           },
"move_group_session_v1":
{ Args: { "p_expected_revision": number,"p_group_session_id": string,"p_scheduled_at": string }; Returns: {
              "coach_id": string,
"created_at": string,
"id": string,
"label": string,
"revision": number,
"scheduled_at": string,
"state": string,
"time_zone": string
            }
                          SetofOptions: {
        from: "*"
        to: "group_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"move_workout_v1":
{ Args: { "p_expected_revision": number,"p_id": string,"p_scheduled_at": string }; Returns: {
              "assignment_id": string,
"booking_policy_version_id": string | null,
"id": string,
"relationship_id": string,
"revision": number,
"scheduled_at": string,
"state": string,
"time_zone": string,
"workout_key": string
            }
                          SetofOptions: {
        from: "*"
        to: "calendar_workouts"
        isOneToOne: true
        isSetofReturn: false
      } },
"my_capabilities_v1":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_consents_v1":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_privacy_requests_v1":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"nutrition_settings_v1":
{ Args: { "p_relationship_id": string }; Returns: {
              "daily_protein_target_grams": number,"protein_mode": string,"technique_video_available": boolean
            }[]
                           },
"open_workout_v1":
{ Args: { "p_calendar_workout_id": string }; Returns: {
              "calendar_workout_id": string,
"finished_at": string | null,
"id": string,
"relationship_id": string,
"revision": number,
"started_at": string,
"state": string
            }
                          SetofOptions: {
        from: "*"
        to: "workout_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"owner_customer_detail_v1":
{ Args: { "p_relationship_id": string }; Returns: Json
                           },
"owner_customers_count_v1":
{ Args: { "p_filters"?: Json }; Returns: number
                           },
"owner_customers_v1":
{ Args: { "p_filters"?: Json,"p_limit"?: number,"p_offset"?: number,"p_sort"?: string }; Returns: Json
                           },
"pi_build_due_v1":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"pi_build_report_v1":
{ Args: { "p_window_start": string }; Returns: Json
                           },
"pi_controls_v1":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"pi_confirm_claim_v1":
{ Args: { "p_claim": string,"p_id": string }; Returns: boolean },
"pi_record_delivery_v2":
{ Args: { "p_claim": string,"p_code": string,"p_id": string,"p_status": number }; Returns: boolean },
"pi_next_report_v1":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"pi_preview_v1":
{ Args: { "p_window_start": string }; Returns: Json
                           },
"pi_record_delivery_v1":
{ Args: { "p_code": string,"p_id": string,"p_status": number }; Returns: undefined
                           },
"preview_business_setting_v1":
{ Args: { "p_version_id": string }; Returns: Json
                           },
"preview_landing_v1":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"prior_exercise_performance_v1":
{ Args: { "p_item_id": string,"p_session_id": string }; Returns: {
              "exercise_order": number,"item_order": number,"past_at": string,"past_session_id": string,"reps": number,"set_ordinal": number,"weight_kg": number
            }[]
                           },
"prior_exercise_performance_v2":
{ Args: { "p_item_id": string,"p_session_id": string }; Returns: {
              "exercise_order": number,"item_order": number,"past_at": string,"past_session_id": string,"reps": number | null,"seconds": number | null,"set_ordinal": number,"weight_kg": number
            }[]
                           },
"privacy_request_queue_v1":
{ Args: { "p_open_only"?: boolean }; Returns: Json
                           },
"private_media_deletion_queue_v1":
{ Args: { "p_limit"?: number }; Returns: {
              "bucket_id": string,"media_id": string,"object_name": string
            }[]
                           },
"private_media_download_v1":
{ Args: { "p_media_id": string }; Returns: {
              "bucket_id": string,"object_name": string
            }[]
                           },
"progress_period_summary_v1":
{ Args: { "p_end": string,"p_relationship_id": string,"p_start": string }; Returns: {
              "average_body_fat_percent": number,"average_circumferences_cm": Json,"average_steps": number,"average_weight_kg": number,"measurement_count": number
            }[]
                           },
"publish_business_setting_v1":
{ Args: { "p_effective_from": string,"p_expected_revision": number,"p_reason": string,"p_version_id": string }; Returns: Json
                           },
"publish_landing_v1":
{ Args: { "p_expected_revision": number,"p_request_id": string }; Returns: Json
                           },
"publish_plan_version_v1":
{ Args: { "p_expected_revision": number,"p_reason": string,"p_version_id": string }; Returns: Json
                           },
"publish_program_v1":
{ Args: { "p_expected_version": number,"p_id": string,"p_name": string,"p_workouts": Json }; Returns: {
              "name": string,
"program_id": string,
"published_at": string,
"version": number,
"workouts": NonNullable<Json>
            }
                          SetofOptions: {
        from: "*"
        to: "program_versions"
        isOneToOne: true
        isSetofReturn: false
      } },
"published_content_v1":
{ Args: { "p_kind": string,"p_scope"?: string }; Returns: Json
                           },
"purge_exports_v1":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"record_guardian_consent_v1":
{ Args: { "p_content_version_id": string,"p_guardian_name": string,"p_relation": string,"p_relationship_id": string }; Returns: Json
                           },
"record_job_run_v1":
{ Args: { "p_attempted_at": string,"p_job": string,"p_ok": boolean }; Returns: undefined
                           },
"record_payment_v1":
{ Args: { "p_amount_minor": number,"p_currency": string,"p_external_reference": string,"p_membership_id": string,"p_method": string,"p_note"?: string,"p_payment_id": string,"p_received_on": string,"p_relationship_id": string }; Returns: Json
                           },
"record_progress_metrics_v1":
{ Args: { "p_body_fat_percent"?: number,"p_circumferences_cm"?: Json,"p_measured_on": string,"p_relationship_id": string,"p_replace"?: boolean,"p_steps"?: number,"p_weight_kg"?: number }; Returns: {
              "body_fat_percent": number | null,
"circumferences_cm": NonNullable<Json>,
"measured_on": string,
"note": string | null,
"relationship_id": string,
"steps": number | null,
"updated_at": string,
"weight_kg": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "progress_metrics"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_progress_metrics_v2":
{ Args: { "p_body_fat_percent"?: number,"p_circumferences_cm"?: Json,"p_measured_on": string,"p_note"?: string,"p_relationship_id": string,"p_replace"?: boolean,"p_steps"?: number,"p_weight_kg"?: number }; Returns: {
              "body_fat_percent": number | null,
"circumferences_cm": NonNullable<Json>,
"measured_on": string,
"note": string | null,
"relationship_id": string,
"steps": number | null,
"updated_at": string,
"weight_kg": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "progress_metrics"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_protein_v1":
{ Args: { "p_consumed_on": string,"p_grams": number,"p_relationship_id": string }; Returns: {
              "consumed_on": string,
"grams": number,
"percent_of_target": number | null,
"relationship_id": string,
"target_grams": number | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "protein_entries"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_refund_v1":
{ Args: { "p_amount_minor": number,"p_payment_id": string,"p_reason": string,"p_refund_id": string,"p_refunded_on": string }; Returns: Json
                           },
"record_ux_event_v1":
{ Args: { "p_event_type": string,"p_id": string,"p_props"?: Json }; Returns: Json
                           },
"release_legal_hold_v1":
{ Args: { "p_reason": string,"p_request_id": string }; Returns: Json
                           },
"remove_group_session_participant_v1":
{ Args: { "p_calendar_workout_id": string,"p_group_session_id": string }; Returns: {
              "calendar_workout_id": string,
"enrolled_at": string,
"group_session_id": string,
"relationship_id": string,
"removed_at": string | null,
"request_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "group_session_participants"
        isOneToOne: true
        isSetofReturn: false
      } },
"report_pain_v1":
{ Args: { "p_calendar_workout_id": string,"p_notes": string,"p_operation_id": string,"p_relationship_id": string }; Returns: {
              "calendar_workout_id": string | null,
"created_at": string,
"id": string,
"notes": string,
"operation_id": string,
"relationship_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "pain_reports"
        isOneToOne: true
        isSetofReturn: false
      } },
"request_export_v1":
{ Args: { "p_columns": (string)[],"p_filters": Json,"p_job_id": string,"p_kind": string }; Returns: Json
                           },
"request_private_media_deletion_v1":
{ Args: { "p_media_id": string }; Returns: {
              "bucket_id": string | null,
"created_at": string,
"id": string,
"kind": string,
"object_name": string | null,
"owner_id": string,
"photo_angle": string | null,
"photo_month": string | null,
"relationship_id": string,
"reserved_until": string,
"share_with_coach": boolean,
"state": string,
"updated_at": string,
"uploaded_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "private_media"
        isOneToOne: true
        isSetofReturn: false
      } },
"request_subject_export_v1":
{ Args: { "p_job_id": string,"p_request_id": string }; Returns: Json
                           },
"reserve_private_media_v1":
{ Args: { "p_kind": string,"p_media_id": string,"p_photo_angle"?: string,"p_photo_month"?: string,"p_relationship_id": string,"p_share_with_coach"?: boolean }; Returns: {
              "bucket_id": string | null,
"created_at": string,
"id": string,
"kind": string,
"object_name": string | null,
"owner_id": string,
"photo_angle": string | null,
"photo_month": string | null,
"relationship_id": string,
"reserved_until": string,
"share_with_coach": boolean,
"state": string,
"updated_at": string,
"uploaded_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "private_media"
        isOneToOne: true
        isSetofReturn: false
      } },
"restore_landing_version_v1":
{ Args: { "p_expected_state_revision": number,"p_request_id": string,"p_version": number }; Returns: Json
                           },
"restrict_bookings_v1":
{ Args: { "p_actions": (string)[],"p_ends_at"?: string,"p_id": string,"p_reason": string,"p_relationship_id": string,"p_starts_at"?: string }; Returns: Json
                           },
"retire_plan_version_v1":
{ Args: { "p_effective_until": string,"p_version_id": string }; Returns: Json
                           },
"reverse_ledger_entry_v1":
{ Args: { "p_id": string,"p_kind": string,"p_reason": string }; Returns: Json
                           },
"review_medical_clearance_v1":
{ Args: { "p_approved": boolean,"p_clearance_id": string,"p_valid_until"?: string }; Returns: {
              "accepted_on": string | null,
"declaration_id": string,
"id": string,
"issued_on": string,
"media_id": string,
"medical_policy_version": number | null,
"physician_limit_on": string | null,
"relationship_id": string,
"renewal_due_on": string | null,
"review_state": string,
"reviewed_at": string | null,
"submitted_at": string,
"valid_until": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "medical_clearances"
        isOneToOne: true
        isSetofReturn: false
      } },
"revoke_owner_v1":
{ Args: { "p_profile_id": string }; Returns: undefined
                           },
"run_engagement_jobs":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"run_membership_jobs":
{ Args: { "p_limit"?: number }; Returns: Json
                           },
"run_retention_v1":
{ Args: { "p_dry_run"?: boolean,"p_limit"?: number }; Returns: Json
                           },
"save_business_setting_draft_v1":
{ Args: { "p_category": string,"p_expected_revision": number,"p_settings": Json,"p_version_id": string }; Returns: Json
                           },
"save_exercise_v1":
{ Args: { "p_category": string,"p_equipment": (string)[],"p_id": string,"p_instructions": string,"p_name": string,"p_notes": string }; Returns: {
              "archived_at": string | null,
"category": string,
"coach_id": string,
"common_mistakes": string,
"equipment": (string)[],
"id": string,
"instructions": string,
"key_points": string,
"name": string,
"name_en": string,
"notes": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "exercises"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_exercise_v2":
{ Args: { "p_category": string,"p_common_mistakes": string,"p_equipment": (string)[],"p_id": string,"p_instructions": string,"p_key_points": string,"p_name": string,"p_name_en": string,"p_notes": string }; Returns: {
              "archived_at": string | null,
"category": string,
"coach_id": string,
"common_mistakes": string,
"equipment": (string)[],
"id": string,
"instructions": string,
"key_points": string,
"name": string,
"name_en": string,
"notes": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "exercises"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_landing_draft_v1":
{ Args: { "p_content": Json,"p_expected_revision": number }; Returns: Json
                           },
"save_onboarding_v1":
{ Args: { "p_complete"?: boolean,"p_expected_revision": number,"p_patch": Json,"p_relationship_id": string }; Returns: {
              "age_years": number | null,
"birth_date": string | null,
"city": string | null,
"completed_at": string | null,
"daily_routine": string | null,
"email": string | null,
"equipment": (string)[] | null,
"exercise_preferences": string | null,
"full_name": string | null,
"goals": (string)[] | null,
"motivation": string | null,
"phone": string | null,
"preferred_address": string | null,
"preferred_training_times": string | null,
"previous_experience": string | null,
"relationship_id": string,
"revision": number,
"tier": string | null,
"training_levels": (string)[] | null,
"training_location": string | null,
"updated_at": string,
"workout_minutes": number | null,
"workouts_per_week": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "onboarding"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_plan_draft_v1":
{ Args: { "p_draft": Json,"p_expected_revision": number,"p_plan_id": string,"p_version_id": string }; Returns: Json
                           },
"schedule_workout_v1":
{ Args: { "p_assignment_id": string,"p_id": string,"p_scheduled_at": string,"p_time_zone": string,"p_workout_key": string }; Returns: {
              "assignment_id": string,
"booking_policy_version_id": string | null,
"id": string,
"relationship_id": string,
"revision": number,
"scheduled_at": string,
"state": string,
"time_zone": string,
"workout_key": string
            }
                          SetofOptions: {
        from: "*"
        to: "calendar_workouts"
        isOneToOne: true
        isSetofReturn: false
      } },
"send_chat_message_v1":
{ Args: { "p_body": string,"p_client_message_id": string,"p_mentions"?: Json,"p_relationship_id": string }; Returns: {
              "body": string,
"client_message_id": string,
"created_at": string,
"id": string,
"relationship_id": string,
"sender_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "chat_messages"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_display_name_v1":
{ Args: { "p_name": string }; Returns: undefined
                           },
"set_exercise_alternative_v1":
{ Args: { "p_alternative_id": string,"p_enabled": boolean,"p_exercise_id": string }; Returns: undefined
                           },
"set_exercise_archived_v1":
{ Args: { "p_archived": boolean,"p_id": string }; Returns: {
              "archived_at": string | null,
"category": string,
"coach_id": string,
"common_mistakes": string,
"equipment": (string)[],
"id": string,
"instructions": string,
"key_points": string,
"name": string,
"name_en": string,
"notes": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "exercises"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_lead_status_v1":
{ Args: { "p_close_reason"?: string,"p_lead_id": string,"p_status": string }; Returns: Json
                           },
"set_nutrition_preferences_v1":
{ Args: { "p_menu_enabled"?: boolean,"p_optional_protein_enabled": boolean,"p_relationship_id": string,"p_target_grams": number,"p_technique_video_enabled"?: boolean }; Returns: {
              "daily_protein_target_grams": number | null,
"menu_enabled": boolean,
"optional_protein_enabled": boolean,
"relationship_id": string,
"technique_video_enabled": boolean,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "nutrition_preferences"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_pi_controls_v1":
{ Args: { "p_local_measurement"?: boolean,"p_research_export"?: boolean }; Returns: Json
                           },
"set_private_media_sharing_v1":
{ Args: { "p_media_id": string,"p_shared": boolean }; Returns: {
              "bucket_id": string | null,
"created_at": string,
"id": string,
"kind": string,
"object_name": string | null,
"owner_id": string,
"photo_angle": string | null,
"photo_month": string | null,
"relationship_id": string,
"reserved_until": string,
"share_with_coach": boolean,
"state": string,
"updated_at": string,
"uploaded_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "private_media"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_purpose_consent_v1":
{ Args: { "p_granted": boolean,"p_notice_version_id"?: string,"p_purpose": string,"p_request_id": string }; Returns: Json
                           },
"set_trainee_bonus_v2":
{ Args: { "p_exercise_id": string,"p_prescription": Json,"p_relationship_id": string,"p_expected_activation": string | null }; Returns: undefined },
"set_trainee_bonus_v1":
{ Args: { "p_exercise_id": string,"p_prescription": Json,"p_relationship_id": string }; Returns: undefined
                           },
"start_membership_from_plan_v1":
{ Args: { "p_membership_id": string,"p_plan_version_id": string,"p_relationship_id": string,"p_starts_on": string }; Returns: Json
                           },
"start_membership_v1":
{ Args: { "p_initial_months": number,"p_membership_id": string,"p_relationship_id": string,"p_sessions"?: number,"p_starts_on": string,"p_tier": string }; Returns: Json
                           },
"submit_checkin_v1":
{ Args: { "p_answers": Json,"p_checkin_id": string }; Returns: {
              "average_steps": number | null,
"challenge": string | null,"outlook": string | null,"protein_goal": string | null,"preparation": string | null,
"completed_workouts": number | null,
"id": string,
"overdue_at": string | null,
"pain": boolean | null,
"pain_notes": string | null,
"partial_workouts": number | null,
"period_start": string,
"planned_workouts": number | null,
"previous_weight_kg": number | null,
"protein_grams": number | null,
"relationship_id": string,
"schedule_id": string,
"scheduled_at": string,
"scheduled_date": string,
"scores": Json | null,
"status": string,
"submitted_at": string | null,
"technique_media_id": string | null,
"timezone": string,
"weight_kg": number | null,
"worked": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "checkins"
        isOneToOne: true
        isSetofReturn: false
      } },
"submit_health_v1":
{ Args: { "p_answers": Json,"p_content_version_id": string,"p_relationship_id": string,"p_request_id"?: string,"p_signed_name": string }; Returns: {
              "answers": NonNullable<Json>,
"clearance_required": boolean,
"content_version_id": string,
"expires_on": string,
"id": string,
"relationship_id": string,
"request_id": string | null,
"signed_at": string,
"signed_name": string
            }
                          SetofOptions: {
        from: "*"
        to: "health_declarations"
        isOneToOne: true
        isSetofReturn: false
      } },
"submit_lead_v1":
{ Args: { "p_contact": string,"p_contact_kind": string,"p_lead_id": string,"p_message": string,"p_name": string,"p_notice_version": number,"p_plan_code": string,"p_source_hash": string }; Returns: Json
                           },
"submit_medical_clearance_v1":
{ Args: { "p_declaration_id": string,"p_issued_on": string,"p_media_id": string,"p_relationship_id": string }; Returns: {
              "accepted_on": string | null,
"declaration_id": string,
"id": string,
"issued_on": string,
"media_id": string,
"medical_policy_version": number | null,
"physician_limit_on": string | null,
"relationship_id": string,
"renewal_due_on": string | null,
"review_state": string,
"reviewed_at": string | null,
"submitted_at": string,
"valid_until": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "medical_clearances"
        isOneToOne: true
        isSetofReturn: false
      } },
"submit_privacy_request_v1":
{ Args: { "p_details"?: string,"p_id": string,"p_kind": string }; Returns: Json
                           },
"suggest_menu_v1":
{ Args: { "p_measured_on": string,"p_relationship_id": string }; Returns: {
              "disclaimer": string,"menu": Json,"status": string,"template_id": string
            }[]
                           },
"sync_workout_v1":
{ Args: { "p_base_revision": number,"p_command": Json,"p_operation_id": string,"p_session_id": string }; Returns: Json
                           },
"trainee_cancel_workout_v1":
{ Args: { "p_expected_revision": number,"p_id": string }; Returns: {
              "assignment_id": string,
"booking_policy_version_id": string | null,
"id": string,
"relationship_id": string,
"revision": number,
"scheduled_at": string,
"state": string,
"time_zone": string,
"workout_key": string
            }
                          SetofOptions: {
        from: "*"
        to: "calendar_workouts"
        isOneToOne: true
        isSetofReturn: false
      } },
"unpublish_landing_v1":
{ Args: { "p_expected_state_revision": number }; Returns: Json
                           },
"withdraw_privacy_request_v1":
{ Args: { "p_id": string }; Returns: Json
                           },
"workout_progress_v1":
{ Args: { "p_exercise_id": string,"p_from": string,"p_relationship_id": string,"p_until": string }; Returns: {
              "completed_sets": number,"external_load_kg": number,"finished_at": string,"max_weight_kg": number,"reps": number,"session_id": string,"state": string
            }[]
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
