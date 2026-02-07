/**
 * Squabble_31 Database Query Layer
 * 
 * Server-only database operations.
 * Import in API routes only. NEVER in client components.
 * 
 * Authority: Server-only
 * Last Updated: 2026-01-30
 */

import type {
  Card,
  PlayerCharm,
  PlayerCurrencies,
  PlayerProfile,
  PlayerQuest,
  Table,
  TableAction,
  TableHand,
  TableLevel,
  TablePlayer,
  FreeChipClaim,
  TableDeckState,
} from "@/lib/game-types";
import { getSql } from "@/lib/server-db";
import type { Sql } from "postgres";

type SqlClient = ReturnType<typeof getSql>;

// ============================================================================
// PLAYER QUERIES
// ============================================================================

export async function getPlayerProfile(playerId: string): Promise<PlayerProfile | null> {
  const sql = getSql();

  const rows = await sql<PlayerProfile[]>`
    select
      p.id,
      p.display_name,
      p.avatar_url,
      p.created_at,
      pc.chips,
      pc.shiny,
      pc.reputation_level,
      pc.reputation_xp,
      (1.0 + least(pc.reputation_level / 100.0, 1.0)) as reputation_multiplier,
      round(20 + 5 * power(pc.reputation_level, 1.2))::integer as xp_for_next_level
    from players p
    join player_currencies pc on p.id = pc.player_id
    where p.id = ${playerId}::uuid
  `;

  return rows[0] || null;
}

export async function getPlayerCurrencies(playerId: string): Promise<PlayerCurrencies | null> {
  const sql = getSql();

  const rows = await sql<PlayerCurrencies[]>`
    select * from player_currencies
    where player_id = ${playerId}::uuid
  `;

  return rows[0] || null;
}

export async function deductChips(
  playerId: string,
  amount: number
): Promise<PlayerCurrencies | null> {
  const sql = getSql();

  const rows = await sql<PlayerCurrencies[]>`
    update player_currencies
    set chips = chips - ${amount}
    where player_id = ${playerId}::uuid and chips >= ${amount}
    returning *
  `;

  return rows[0] || null; // Returns null if insufficient funds
}

export async function addChips(
  playerId: string,
  amount: number
): Promise<PlayerCurrencies> {
  const sql = getSql();

  const rows = await sql<PlayerCurrencies[]>`
    update player_currencies
    set chips = chips + ${amount}
    where player_id = ${playerId}::uuid
    returning *
  `;

  return rows[0]!;
}

// ============================================================================
// FREE CHIP CLAIMS
// ============================================================================

export async function getLastFreeChipClaim(
  playerId: string
): Promise<FreeChipClaim | null> {
  const sql = getSql();

  const rows = await sql<FreeChipClaim[]>`
    select * from free_chip_claims
    where player_id = ${playerId}::uuid
    order by claimed_at desc
    limit 1
  `;

  return rows[0] || null;
}

export async function getClaimSequence(playerId: string): Promise<number> {
  const sql = getSql();

  const rows = await sql<{ seq: number }[]>`
    select coalesce(max(claim_sequence), 0) as seq
    from free_chip_claims
    where player_id = ${playerId}::uuid
  `;

  return rows[0]?.seq || 0;
}

export async function recordFreeChipClaim(
  playerId: string,
  chipsGranted: number,
  claimSequence: number
): Promise<FreeChipClaim> {
  const sql = getSql();

  const rows = await sql<FreeChipClaim[]>`
    insert into free_chip_claims (player_id, chips_granted, claim_sequence)
    values (${playerId}::uuid, ${chipsGranted}, ${claimSequence})
    returning *
  `;

  return rows[0]!;
}

// ============================================================================
// TABLE QUERIES
// ============================================================================

export async function createTable(
  level: TableLevel,
  creatorId: string
): Promise<Table> {
  const sql = getSql();

  const rows = await sql<Table[]>`
    insert into tables (level, status, creator_id)
    values (${level}, 'waiting', ${creatorId}::uuid)
    returning *
  `;

  return rows[0]!;
}

export async function getTable(tableId: string): Promise<Table | null> {
  const sql = getSql();

  const rows = await sql<Table[]>`
    select * from tables
    where id = ${tableId}::uuid
  `;

  return rows[0] || null;
}

export async function getTablePlayers(tableId: string): Promise<TablePlayer[]> {
  const sql = getSql();

  return sql<TablePlayer[]>`
    select * from table_players
    where table_id = ${tableId}::uuid
    order by seat_position
  `;
}

export async function addPlayerToTable(
  tableId: string,
  playerId: string,
  seatPosition: number
): Promise<TablePlayer> {
  const sql = getSql();

  const rows = await sql<TablePlayer[]>`
    insert into table_players (table_id, player_id, seat_position, life_chips)
    values (${tableId}::uuid, ${playerId}::uuid, ${seatPosition}, 3)
    returning *
  `;

  return rows[0]!;
}

export async function startTable(tableId: string): Promise<Table> {
  const sql = getSql();

  const rows = await sql<Table[]>`
    update tables
    set status = 'active', started_at = now()
    where id = ${tableId}::uuid
    returning *
  `;

  return rows[0]!;
}

// ============================================================================
// TABLE HANDS & DECK
// ============================================================================

export async function dealHand(
  tableId: string,
  playerId: string,
  cards: Card[]
): Promise<TableHand> {
  const sql = getSql();

  const rows = await sql<TableHand[]>`
    insert into table_hands (table_id, player_id, cards, hand_type)
    values (${tableId}::uuid, ${playerId}::uuid, ${JSON.stringify(cards)}, null)
    on conflict (table_id, player_id) do update
    set cards = ${JSON.stringify(cards)}
    returning *
  `;

  return rows[0]!;
}

export async function getTableHand(
  tableId: string,
  playerId: string
): Promise<TableHand | null> {
  const sql = getSql();

  const rows = await sql<TableHand[]>`
    select * from table_hands
    where table_id = ${tableId}::uuid and player_id = ${playerId}::uuid
  `;

  return rows[0] || null;
}

export async function updateTableHand(
  tableId: string,
  playerId: string,
  cards: Card[],
  handValue: number,
  handType: string | null
): Promise<TableHand> {
  const sql = getSql();

  const rows = await sql<TableHand[]>`
    update table_hands
    set cards = ${JSON.stringify(cards)}, hand_value = ${handValue}, hand_type = ${handType}
    where table_id = ${tableId}::uuid and player_id = ${playerId}::uuid
    returning *
  `;

  return rows[0]!;
}

export async function getTableDeckState(
  tableId: string
): Promise<TableDeckState | null> {
  const sql = getSql();

  const rows = await sql<TableDeckState[]>`
    select * from table_deck_state
    where table_id = ${tableId}::uuid
  `;

  return rows[0] || null;
}

export async function initializeTableDeck(
  tableId: string,
  deckSeed: string,
  shuffledDeck: Card[]
): Promise<TableDeckState> {
  const sql = getSql();

  const rows = await sql<TableDeckState[]>`
    insert into table_deck_state (table_id, deck_seed, shuffled_deck, cards_dealt)
    values (${tableId}::uuid, ${deckSeed}, ${JSON.stringify(shuffledDeck)}, 0)
    on conflict (table_id) do update
    set shuffled_deck = ${JSON.stringify(shuffledDeck)}
    returning *
  `;

  return rows[0]!;
}

export async function updateTableDeckState(
  tableId: string,
  cardsDelt: number,
  widowCard: Card | null
): Promise<TableDeckState> {
  const sql = getSql();

  const rows = await sql<TableDeckState[]>`
    update table_deck_state
    set cards_dealt = ${cardsDelt}, widow_card = ${widowCard ? JSON.stringify(widowCard) : null}
    where table_id = ${tableId}::uuid
    returning *
  `;

  return rows[0]!;
}

// ============================================================================
// TABLE ACTIONS (AUDIT LOG)
// ============================================================================

export async function recordTableAction(
  tableId: string,
  playerId: string,
  actionType: string,
  actionData?: Record<string, unknown>
): Promise<TableAction> {
  const sql = getSql();

  const rows = await sql<TableAction[]>`
    insert into table_actions (table_id, player_id, action_type, action_data)
    values (${tableId}::uuid, ${playerId}::uuid, ${actionType}, ${
      actionData ? JSON.stringify(actionData) : null
    })
    returning *
  `;

  return rows[0]!;
}

export async function getTableActions(tableId: string): Promise<TableAction[]> {
  const sql = getSql();

  return sql<TableAction[]>`
    select * from table_actions
    where table_id = ${tableId}::uuid
    order by created_at
  `;
}

// ============================================================================
// PLAYER LIFE & STATE
// ============================================================================

export async function deductPlayerLife(
  tableId: string,
  playerId: string,
  amount: number = 1
): Promise<TablePlayer | null> {
  const sql = getSql();

  const rows = await sql<TablePlayer[]>`
    update table_players
    set life_chips = life_chips - ${amount},
        is_on_face = case when life_chips - ${amount} = 0 then true else is_on_face end
    where table_id = ${tableId}::uuid and player_id = ${playerId}::uuid
    returning *
  `;

  return rows[0] || null;
}

export async function eliminatePlayer(
  tableId: string,
  playerId: string
): Promise<TablePlayer> {
  const sql = getSql();

  const rows = await sql<TablePlayer[]>`
    update table_players
    set is_eliminated = true
    where table_id = ${tableId}::uuid and player_id = ${playerId}::uuid
    returning *
  `;

  return rows[0]!;
}

export async function setCurrentTurnPlayer(
  tableId: string,
  playerId: string | null
): Promise<Table> {
  const sql = getSql();

  const rows = await sql<Table[]>`
    update tables
    set current_turn_player_id = ${playerId}::uuid
    where id = ${tableId}::uuid
    returning *
  `;

  return rows[0]!;
}

// ============================================================================
// QUESTS
// ============================================================================

export async function getActiveQuests(
  playerId: string
): Promise<PlayerQuest[]> {
  const sql = getSql();

  return sql<PlayerQuest[]>`
    select * from player_quests
    where player_id = ${playerId}::uuid and completed_at is null
  `;
}

export async function updateQuestProgress(
  questId: string,
  progress: number
): Promise<PlayerQuest> {
  const sql = getSql();

  const rows = await sql<PlayerQuest[]>`
    update player_quests
    set progress = ${progress}
    where id = ${questId}::uuid
    returning *
  `;

  return rows[0]!;
}

// ============================================================================
// CHARMS
// ============================================================================

export async function getActiveCharms(playerId: string): Promise<PlayerCharm[]> {
  const sql = getSql();

  return sql<PlayerCharm[]>`
    select * from player_charms
    where player_id = ${playerId}::uuid and archived_at is null and expires_at > now()
  `;
}
