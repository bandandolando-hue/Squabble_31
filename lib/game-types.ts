/**
 * Squabble_31 Game Types
 * 
 * TypeScript type definitions aligned to database schema.
 * Authority: CANONICAL
 * Last Updated: 2026-01-29
 * 
 * IMPORTANT: These types mirror the database schema exactly.
 * Do not add computed fields or client-only properties here.
 */

// ============================================================================
// CORE PLAYER TYPES
// ============================================================================

export interface Player {
  id: string; // UUID
  display_name: string;
  avatar_url: string | null;
  created_at: string; // ISO 8601 timestamp
  last_seen_at: string;
}

export interface PlayerCurrencies {
  player_id: string; // UUID
  chips: number; // bigint in DB, number in JS (safe up to 2^53)
  shiny: number;
  reputation_level: number;
  reputation_xp: number;
  updated_at: string;
}

export interface PlayerCharm {
  id: string; // UUID
  player_id: string;
  charm_type: string;
  granted_at: string;
  expires_at: string;
  archived_at: string | null;
}

export type QuestType = "daily" | "weekly";

export interface PlayerQuest {
  id: string; // UUID
  player_id: string;
  quest_type: QuestType;
  objective: string;
  progress: number;
  target: number;
  xp_reward: number;
  shiny_reward: number;
  completed_at: string | null;
  expires_at: string;
}

export interface FreeChipClaim {
  id: string; // UUID
  player_id: string;
  claimed_at: string;
  chips_granted: number;
  claim_sequence: number;
}

// ============================================================================
// GAME TABLE TYPES
// ============================================================================

export type TableStatus = "waiting" | "active" | "resolved";

export type TableLevel = 1 | 2 | 3 | 4 | 5;

export interface Table {
  id: string; // UUID
  level: TableLevel;
  status: TableStatus;
  creator_id: string;
  created_at: string;
  started_at: string | null;
  resolved_at: string | null;
  current_turn_player_id: string | null;
}

export interface TablePlayer {
  table_id: string; // UUID
  player_id: string;
  seat_position: number; // 0-4
  life_chips: number; // 3 down to 0 (On Face)
  is_on_face: boolean;
  is_eliminated: boolean;
  joined_at: string;
}

// ============================================================================
// CARD TYPES
// ============================================================================

export type Suit = "♠" | "♥" | "♦" | "♣";

export type Rank = "A" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "J" | "Q" | "K";

export interface Card {
  rank: Rank;
  suit: Suit;
}

export type HandType = "natural_31" | "trips" | "standard";

export interface TableHand {
  table_id: string; // UUID
  player_id: string;
  cards: Card[]; // Always length 3
  hand_value: number;
  hand_type: HandType | null;
  revealed_at: string | null;
}

export interface TableDeckState {
  table_id: string; // UUID (server-only)
  deck_seed: string;
  shuffled_deck: Card[]; // Always length 52
  cards_dealt: number;
  widow_card: Card | null;
}

// ============================================================================
// ACTION TYPES
// ============================================================================

export type ActionType = "draw" | "swap" | "pass" | "knock" | "otg" | "declare_trips" | "reveal";

export interface TableAction {
  id: string; // UUID
  table_id: string;
  player_id: string;
  action_type: ActionType;
  action_data: Record<string, unknown> | null; // JSONB arbitrary payload
  created_at: string;
}

// ============================================================================
// VIEW TYPES (Derived from DB views)
// ============================================================================

export interface ActiveCharm {
  player_id: string;
  charm_type: string;
  granted_at: string;
  expires_at: string;
  is_active: boolean;
}

export interface PlayerProfile {
  id: string;
  display_name: string;
  avatar_url: string | null;
  created_at: string;
  chips: number;
  shiny: number;
  reputation_level: number;
  reputation_xp: number;
  reputation_multiplier: number;
  xp_for_next_level: number;
}

export interface ActiveWaitingTable {
  id: string;
  level: TableLevel;
  creator_id: string;
  created_at: string;
  buyin_cost: number;
  current_players: number;
}

// ============================================================================
// COMPUTED CONSTANTS
// ============================================================================

export const TABLE_BUYINS: Record<TableLevel, number> = {
  1: 1_000,
  2: 10_000,
  3: 50_000,
  4: 200_000,
  5: 1_000_000,
};

export const BASE_FREE_CHIPS = 5_000;
export const FREE_CHIP_INTERVAL_HOURS = 4;
export const PRIZE_PACK_CLAIM_THRESHOLD = 6;

// ============================================================================
// HELPER FUNCTIONS (Pure, no side effects)
// ============================================================================

/**
 * Calculate reputation multiplier from level.
 * Formula: 1.0 + min(level / 100, 1.0)
 */
export function getReputationMultiplier(level: number): number {
  return 1.0 + Math.min(level / 100, 1.0);
}

/**
 * Calculate XP required for next level.
 * Formula: round(20 + 5 * level^1.2)
 */
export function getXpForLevel(currentLevel: number): number {
  return Math.round(20 + 5 * Math.pow(currentLevel, 1.2));
}

/**
 * Get buy-in cost for table level.
 */
export function getTableBuyin(level: TableLevel): number {
  return TABLE_BUYINS[level];
}

/**
 * Calculate card value for Squabble_31.
 * Ace = 11, Face cards = 10, Number cards = face value
 */
export function getCardValue(rank: Rank): number {
  if (rank === "A") return 11;
  if (["J", "Q", "K"].includes(rank)) return 10;
  return parseInt(rank, 10);
}

/**
 * Calculate hand value (best same-suit total).
 * Returns highest sum of cards with matching suit.
 */
export function calculateHandValue(cards: Card[]): number {
  if (cards.length !== 3) throw new Error("Hand must have exactly 3 cards");

  const suitTotals: Record<Suit, number> = {
    "♠": 0,
    "♥": 0,
    "♦": 0,
    "♣": 0,
  };

  for (const card of cards) {
    suitTotals[card.suit] += getCardValue(card.rank);
  }

  return Math.max(...Object.values(suitTotals));
}

/**
 * Detect hand type.
 */
export function detectHandType(cards: Card[]): HandType {
  if (cards.length !== 3) throw new Error("Hand must have exactly 3 cards");

  // Check for trips (3 of a kind)
  const ranks = cards.map((c) => c.rank);
  if (ranks[0] === ranks[1] && ranks[1] === ranks[2]) {
    return "trips";
  }

  // Check for Natural 31 (Ace + two 10-value cards, same suit)
  const suits = cards.map((c) => c.suit);
  const allSameSuit = suits[0] === suits[1] && suits[1] === suits[2];

  if (allSameSuit) {
    const hasAce = ranks.includes("A");
    const tenValueCards = ranks.filter((r) => ["10", "J", "Q", "K"].includes(r));
    if (hasAce && tenValueCards.length === 2) {
      return "natural_31";
    }
  }

  return "standard";
}

/**
 * Check if player can afford table buy-in.
 */
export function canAffordBuyin(chips: number, level: TableLevel): boolean {
  return chips >= getTableBuyin(level);
}

/**
 * Check if player meets reputation requirement for table level (if any).
 * Currently no reputation gates defined; returns true always.
 * Update this if level-based reputation gates are added.
 */
export function meetsReputationRequirement(
  reputationLevel: number,
  tableLevel: TableLevel
): boolean {
  // TODO: Define reputation gates per table level
  // For now, all tables accessible at any reputation level
  return true;
}
