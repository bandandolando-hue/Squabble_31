/**
 * Type-safe wrappers for Supabase RPC functions
 * 
 * All game logic lives in SQL functions (database = dealer + judge)
 * These wrappers provide TypeScript types and error handling
 */

import { SupabaseClient } from "@supabase/supabase-js";

// ============================================================================
// Type Definitions (matching SQL function signatures)
// ============================================================================

export type ActionType = "pass" | "draw" | "swap" | "knock" | "otg" | "declare_trips";

export interface ActionData {
  replace_index?: number; // 0-2 for draw action
  give_index?: number; // 0-2 for swap action
}

export interface SubmitActionResult {
  ok: boolean;
  table_id: string;
  action: ActionType;
  actor: string;
  next_turn_player_id: string;
  widow_card: Card | null;
  knock_active: boolean;
  knock_initiator_id: string | null;
  server_ts: string;
}

export interface ResolveHandResult {
  ok: boolean;
  table_id: string;
  status: "active" | "resolved";
  winner?: string;
  reason: string;
  natural_players: string[];
  trips_players: string[];
  next_turn_player_id?: string;
  hand_number?: number;
}

export interface Card {
  rank: string;
  suit: string;
}

export interface HandSnapshot {
  player_id: string;
  cards: Card[] | { hidden: true }[];
  hand_value: number | null;
  hand_type: "natural_31" | "trips" | "standard" | null;
  revealed_at: string | null;
}

export interface PlayerSnapshot {
  player_id: string;
  display_name: string;
  avatar_url: string | null;
  seat_position: number;
  life_chips: number;
  is_on_face: boolean;
  is_eliminated: boolean;
}

export interface TableSnapshot {
  ok: boolean;
  table: {
    id: string;
    level: number;
    status: "waiting" | "active" | "resolved";
    creator_id: string;
    created_at: string;
    started_at: string | null;
    resolved_at: string | null;
    current_turn_player_id: string | null;
  };
  game_state: {
    hand_number: number;
    phase: "playing" | "resolved";
    knock_active: boolean;
    knock_initiator_id: string | null;
    knock_started_at: string | null;
    action_starter_player_id: string | null;
  } | null;
  widow_card: Card | null;
  players: PlayerSnapshot[];
  hands: HandSnapshot[];
  recent_actions: Array<{
    id: string;
    player_id: string;
    action_type: ActionType;
    action_data: Record<string, unknown>;
    created_at: string;
  }>;
}

export interface JoinTableResult {
  table_id: string;
  player_id: string;
  seat_position: number;
  buy_in: number;
  chips_after: number;
}

export interface StartTableResult {
  id: string;
  level: number;
  status: string;
  creator_id: string;
  current_turn_player_id: string;
  created_at: string;
  started_at: string;
}

// ============================================================================
// RPC Function Wrappers
// ============================================================================

/**
 * Submit an action to a table (pass, draw, swap, knock, otg, declare_trips)
 * 
 * Handles:
 * - Turn validation
 * - Card operations (draw from deck, swap with widow)
 * - Natural 31 auto-resolve (if no knock active)
 * - Knock loop completion auto-resolve (when turn returns to knocker)
 * 
 * @returns Action result OR full resolve result (if auto-resolved)
 */
export async function submitAction31(
  client: SupabaseClient,
  tableId: string,
  playerId: string,
  action: ActionType,
  actionData: ActionData = {}
): Promise<SubmitActionResult | ResolveHandResult> {
  const { data, error } = await client.rpc("submit_action_31", {
    p_table_id: tableId,
    p_player_id: playerId,
    p_action: action,
    p_action_data: actionData,
  });

  if (error) {
    throw new Error(`submit_action_31 failed: ${error.message}`);
  }

  return data;
}

/**
 * Get full table state with viewer-aware card visibility
 * 
 * - Viewer sees own cards
 * - Viewer sees revealed cards (after resolve)
 * - Other cards are masked
 */
export async function getTableSnapshot31(
  client: SupabaseClient,
  tableId: string,
  viewerId: string
): Promise<TableSnapshot> {
  const { data, error } = await client.rpc("get_table_snapshot_31", {
    p_table_id: tableId,
    p_viewer_id: viewerId,
  });

  if (error) {
    throw new Error(`get_table_snapshot_31 failed: ${error.message}`);
  }

  return data;
}

/**
 * Join a table (requires sufficient chips for buy-in)
 * 
 * - Validates buy-in amount based on table level
 * - Deducts chips from player_currencies
 * - Assigns seat (0-4)
 * - Starts player with 3 life chips
 */
export async function joinTable31(
  client: SupabaseClient,
  playerId: string,
  tableId: string
): Promise<JoinTableResult> {
  const { data, error } = await client.rpc("join_table_31", {
    p_player_id: playerId,
    p_table_id: tableId,
  });

  if (error) {
    throw new Error(`join_table_31 failed: ${error.message}`);
  }

  return data;
}

/**
 * Start a table (creator only, requires 4-5 players)
 * 
 * - Validates creator_id matches requester_id
 * - Validates 4-5 players seated
 * - Sets status to 'active'
 * - Assigns first turn to seat 0
 */
export async function startTable31(
  client: SupabaseClient,
  tableId: string,
  requesterId: string
): Promise<StartTableResult> {
  const { data, error } = await client.rpc("start_table_31", {
    p_table_id: tableId,
    p_requester_id: requesterId,
  });

  if (error) {
    throw new Error(`start_table_31 failed: ${error.message}`);
  }

  return data;
}

/**
 * Force hand resolution (admin/debug only)
 * 
 * Normally called automatically by submit_action_31, but exposed for:
 * - Manual intervention
 * - Testing/debugging
 * - Timeout enforcement
 */
export async function resolveHand31(
  client: SupabaseClient,
  tableId: string,
  reason: "knock" | "natural31" | "force" = "force"
): Promise<ResolveHandResult> {
  const { data, error } = await client.rpc("resolve_hand_31", {
    p_table_id: tableId,
    p_reason: reason,
  });

  if (error) {
    throw new Error(`resolve_hand_31 failed: ${error.message}`);
  }

  return data;
}

// ============================================================================
// Economy Functions
// ============================================================================

/**
 * Grant chips to a player (admin function)
 */
export async function grantChips(
  client: SupabaseClient,
  playerId: string,
  amount: number,
  event: string,
  reason: string,
  meta: Record<string, unknown> = {}
): Promise<number> {
  const { data, error } = await client.rpc("grant_chips", {
    p_player_id: playerId,
    p_amount: amount,
    p_event: event,
    p_reason: reason,
    p_meta: meta,
  });

  if (error) {
    throw new Error(`grant_chips failed: ${error.message}`);
  }

  return data;
}

/**
 * Spend chips (e.g., buy-in, cosmetics)
 */
export async function spendChips(
  client: SupabaseClient,
  playerId: string,
  amount: number,
  event: string,
  reason: string,
  meta: Record<string, unknown> = {}
): Promise<number> {
  const { data, error } = await client.rpc("spend_chips", {
    p_player_id: playerId,
    p_amount: amount,
    p_event: event,
    p_reason: reason,
    p_meta: meta,
  });

  if (error) {
    throw new Error(`spend_chips failed: ${error.message}`);
  }

  return data;
}

/**
 * Convert shiny to chips
 */
export async function convertShinyToChips(
  client: SupabaseClient,
  playerId: string,
  shinyCost: number,
  chipsGrant: number,
  reason: string,
  meta: Record<string, unknown> = {}
): Promise<{ new_shiny: number; new_chips: number }> {
  const { data, error } = await client.rpc("convert_shiny_to_chips", {
    p_player_id: playerId,
    p_shiny_cost: shinyCost,
    p_chips_grant: chipsGrant,
    p_reason: reason,
    p_meta: meta,
  });

  if (error) {
    throw new Error(`convert_shiny_to_chips failed: ${error.message}`);
  }

  return data;
}
