/**
 * Squabble_31 API Types (Draft)
 * 
 * Shared request/response shapes for API handlers and clients.
 * Authority: DRAFT
 * Last Updated: 2026-01-30
 */

import type {
  ActionType,
  Card,
  PlayerProfile,
  Table,
  TableLevel,
  TablePlayer,
} from "@/lib/game-types";

// ============================================================================
// Base Response Envelopes
// ============================================================================

export type ApiErrorCode =
  | "unauthorized"
  | "not_found"
  | "invalid_request"
  | "invalid_action"
  | "not_your_turn"
  | "insufficient_chips"
  | "insufficient_players"
  | "too_soon"
  | "table_resolved"
  | "server_error";

export interface ApiError {
  code: ApiErrorCode;
  message: string;
}

export interface ApiSuccess<T> {
  ok: true;
  data: T;
}

export interface ApiFailure {
  ok: false;
  error: ApiError;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

// ============================================================================
// Health
// ============================================================================

export type HealthResponse = ApiResponse<{ ts: string }>;

// ============================================================================
// Me
// ============================================================================

export type MeResponse = ApiResponse<{
  id: string;
  display_name: string;
  avatar_url: string | null;
}>;

export type MeStatusResponse = ApiResponse<{
  profile: {
    id: string;
    display_name: string;
    avatar_url: string | null;
    reputation_level: number;
    reputation_xp: number;
    reputation_multiplier: number;
  };
  currencies: {
    chips: number;
    shiny: number;
  };
}>;

export type ClaimFreeChipsResponse = ApiResponse<{
  chips_granted: number;
  claim_sequence: number;
  next_claim_at: string;
  prize_pack_awarded: boolean;
}>;

// ============================================================================
// Tables
// ============================================================================

export interface CreateTableRequest {
  level: TableLevel;
  player_ids: string[];
}

export type CreateTableResponse = ApiResponse<{
  table_id: string;
  status: "waiting" | "active" | "resolved";
  level: TableLevel;
  buyin: number;
}>;

export type GetTableResponse = ApiResponse<{
  table: Table;
  players: TablePlayer[];
  your_hand: Card[];
  widow_card: Card | null;
}>;

export interface TableActionRequest {
  action: ActionType;
  payload?: Record<string, unknown>;
}

export type TableActionResponse = ApiResponse<{
  next_turn_player_id: string | null;
  your_hand: Card[];
  table_status: Table["status"];
}>;
