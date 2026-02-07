# Squabble_31 Database Schema Inventory

**Authority Level**: CANONICAL  
**Version**: 1.0.0  
**Generated**: 2026-01-30

---

## Core Player Tables

### `players`
**Purpose**: Core player identity and profile  
**Row Count**: Unbounded  
**Authority**: Registration system

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | uuid | PK, DEFAULT gen_random_uuid() | Immutable player ID |
| `display_name` | text | NOT NULL, CHECK(len >= 3) | Public name |
| `avatar_url` | text | NULLABLE | Cosmetic |
| `created_at` | timestamptz | NOT NULL, DEFAULT now() | Account creation |
| `last_seen_at` | timestamptz | NOT NULL, DEFAULT now() | Session tracking |

**Indexes**:
- `idx_players_display_name` on `display_name`
- `idx_players_last_seen` on `last_seen_at DESC`

**Triggers**:
- `trigger_create_player_currencies` — Auto-create `player_currencies` row

---

### `player_currencies`
**Purpose**: Chips, shiny, reputation tracking per player  
**Row Count**: 1:1 with `players`  
**Authority**: Game economy system

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `player_id` | uuid | PK, FK → players(id) | One per player |
| `chips` | bigint | NOT NULL, DEFAULT 0, >= 0 | Core currency |
| `shiny` | integer | NOT NULL, DEFAULT 0, >= 0 | Slow meta |
| `reputation_level` | integer | NOT NULL, DEFAULT 1, >= 1 | Player level |
| `reputation_xp` | integer | NOT NULL, DEFAULT 0, >= 0 | XP for next level |
| `updated_at` | timestamptz | NOT NULL, DEFAULT now() | Last change |

**Computed**: `reputation_multiplier = 1.0 + min(reputation_level / 100.0, 1.0)` (capped 2.0×)

**Key Constraints**:
- Chips can only be spent if balance >= cost
- Reputation level unlocks access to higher-stake tables

---

### `player_charms`
**Purpose**: Cosmetic items (visual-only, never affect gameplay)  
**Row Count**: Unbounded (multi-per player)  
**Authority**: Cosmetic system

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | uuid | PK, DEFAULT gen_random_uuid() | Unique instance |
| `player_id` | uuid | FK → players(id) | Owner |
| `charm_type` | text | NOT NULL | E.g. "24h_basic", "12h_special" |
| `granted_at` | timestamptz | NOT NULL, DEFAULT now() | Awarded |
| `expires_at` | timestamptz | NOT NULL | Hard expiration |
| `archived_at` | timestamptz | NULLABLE | Moved to archive |

**Indexes**:
- `idx_player_charms_active` on `(player_id, archived_at)` WHERE archived_at IS NULL
- `idx_player_charms_expiry` on `expires_at` WHERE archived_at IS NULL

**Constraints**: `expires_at > granted_at`

**Design**: Charms are **visual-only**. They never affect:
- Card outcomes
- Chip rewards
- Table access
- Gameplay mechanics

Expired charms (`expires_at < now()`) are hard-deleted or moved to archive.

---

### `player_quests`
**Purpose**: Daily/weekly objective tracking  
**Row Count**: Unbounded  
**Authority**: Quest system

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | uuid | PK, DEFAULT gen_random_uuid() | Quest instance |
| `player_id` | uuid | FK → players(id) | Owner |
| `quest_type` | text | NOT NULL, IN ('daily', 'weekly') | Refresh period |
| `objective` | text | NOT NULL | Goal (e.g. "survive_knock") |
| `progress` | integer | NOT NULL, DEFAULT 0, >= 0 | Current |
| `target` | integer | NOT NULL, > 0 | Goal |
| `xp_reward` | integer | NOT NULL, > 0 | XP on complete |
| `shiny_reward` | integer | NOT NULL, DEFAULT 0, >= 0 | Shiny on complete |
| `completed_at` | timestamptz | NULLABLE | When finished |
| `expires_at` | timestamptz | NOT NULL | Quest refresh |

**Indexes**:
- `idx_player_quests_active` on `(player_id, quest_type, expires_at)` WHERE completed_at IS NULL

**Quest Types**:
- **Daily**: 3–4 quests, refresh every 24h, XP 25–55
- **Weekly**: 1 quest, separate refresh, XP 150–200, occasional +5–10 shiny

---

### `free_chip_claims`
**Purpose**: Heartbeat system (4-hour free chip claims)  
**Row Count**: Unbounded (multi-per player over time)  
**Authority**: Claim handler

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | uuid | PK, DEFAULT gen_random_uuid() | Claim instance |
| `player_id` | uuid | FK → players(id) | Claimer |
| `claimed_at` | timestamptz | NOT NULL, DEFAULT now() | Claim time |
| `chips_granted` | integer | NOT NULL, > 0 | Base 5,000 × multiplier |
| `claim_sequence` | integer | NOT NULL, >= 1 | For prize pack tracking |

**Indexes**:
- `idx_free_chip_claims_player` on `(player_id, claimed_at DESC)`

**Business Rules**:
- Base: 5,000 chips every 4 hours
- Multiplied by: `reputation_multiplier` (1.0–2.0×)
- Every 6th claim: Prize pack (+10,000 chips base + 24h charm + extra)
- Claims roll over (no cap)

---

## Game Table Entities

### `tables`
**Purpose**: Active game instances  
**Row Count**: Unbounded (1 per game)  
**Authority**: Game server

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | uuid | PK, DEFAULT gen_random_uuid() | Table instance |
| `level` | integer | NOT NULL, BETWEEN 1–5 | Buy-in tier |
| `status` | text | NOT NULL, IN ('waiting', 'active', 'resolved') | State machine |
| `creator_id` | uuid | FK → players(id) | Who created |
| `created_at` | timestamptz | NOT NULL, DEFAULT now() | Creation |
| `started_at` | timestamptz | NULLABLE | Game start |
| `resolved_at` | timestamptz | NULLABLE | Game end |
| `current_turn_player_id` | uuid | FK → players(id) NULLABLE | Active player |

**Indexes**:
- `idx_tables_status_level` on `(status, level)`
- `idx_tables_creator` on `creator_id`

**Constraints**:
- State machine: waiting → active → resolved
- Min 4, max 5 players to start (enforced by trigger)

**Buy-In Costs**:
| Level | Cost |
|-------|------|
| 1 | 1,000 |
| 2 | 10,000 |
| 3 | 50,000 |
| 4 | 200,000 |
| 5 | 1,000,000 |

**Design**: Table creation requires min 4 players (per your confirmation). Auto-starts when created.

---

### `table_players`
**Purpose**: Player roster + life chips per table  
**Row Count**: 4–5 rows per active table  
**Authority**: Game server

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `table_id` | uuid | PK, FK → tables(id) | Composite PK |
| `player_id` | uuid | PK, FK → players(id) | Composite PK |
| `seat_position` | integer | NOT NULL, BETWEEN 0–4 | Turn order |
| `life_chips` | integer | NOT NULL, DEFAULT 3, >= 0 | 3 → 0 → eliminated |
| `is_on_face` | boolean | NOT NULL, DEFAULT false | At 0 chips flag |
| `is_eliminated` | boolean | NOT NULL, DEFAULT false | Out of game |
| `joined_at` | timestamptz | NOT NULL, DEFAULT now() | Join time |

**Indexes**:
- `idx_table_players_seat` on `(table_id, seat_position)`
- `idx_table_players_player` on `player_id`

**Constraints**: UNIQUE(table_id, seat_position)

**Design**:
- Life chips = 3 initially
- At 0 chips → "On Face" (still plays; next penalty eliminates)
- All players must be eliminated or game resolved to free table

---

### `table_hands`
**Purpose**: Cards dealt to each player (server-side only)  
**Row Count**: 4–5 per active table  
**Authority**: Game server (RNG)

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `table_id` | uuid | PK, FK → tables(id) | Composite PK |
| `player_id` | uuid | PK, FK → players(id) | Composite PK |
| `cards` | jsonb | NOT NULL | Array of 3 cards |
| `hand_value` | integer | NOT NULL, DEFAULT 0 | Best same-suit total |
| `hand_type` | text | NULLABLE, IN ('natural_31', 'trips', 'standard') | Classification |
| `revealed_at` | timestamptz | NULLABLE | When shown |

**Constraints**: `jsonb_array_length(cards) = 3` (always 3 cards)

**Card Format** (JSONB):
```json
[
  {"rank": "A", "suit": "♠"},
  {"rank": "10", "suit": "♠"},
  {"rank": "7", "suit": "♦"}
]
```

**Hand Types**:
- `natural_31`: Ace + two 10-value cards (same suit) — must reveal immediately
- `trips`: Three of a kind
- `standard`: Best same-suit total

**Design**: Client **never sees** other players' cards until reveal. Cards are server-only until explicitly revealed.

---

### `table_deck_state`
**Purpose**: Server-side deck state for audit + replay  
**Row Count**: 1 per active table  
**Authority**: Game server (RNG only)

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `table_id` | uuid | PK, FK → tables(id) | One deck per table |
| `deck_seed` | text | NOT NULL | Server RNG seed (immutable) |
| `shuffled_deck` | jsonb | NOT NULL | Full 52-card deck order |
| `cards_dealt` | integer | NOT NULL, DEFAULT 0, >= 0 | Cards removed |
| `widow_card` | jsonb | NULLABLE | Current widow card |

**Constraints**:
- `jsonb_array_length(shuffled_deck) = 52`
- Deck seed is write-once (never changed after shuffle)

**Design**: This table is **server-only, never exposed to client**. Used only for:
- Audit trail (replay verification)
- Dispute resolution
- Fairness proof (deterministic RNG from seed)

---

### `table_actions`
**Purpose**: Audit log of all player actions  
**Row Count**: Unbounded (per action in game)  
**Authority**: Game server

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | uuid | PK, DEFAULT gen_random_uuid() | Action ID |
| `table_id` | uuid | FK → tables(id) | Table instance |
| `player_id` | uuid | FK → players(id) | Actor |
| `action_type` | text | NOT NULL, IN ('draw', 'swap', 'pass', 'knock', 'otg', 'declare_trips', 'reveal') | Action |
| `action_data` | jsonb | NULLABLE | JSONB payload |
| `created_at` | timestamptz | NOT NULL, DEFAULT now() | Action time |

**Indexes**:
- `idx_table_actions_table` on `(table_id, created_at)`
- `idx_table_actions_player` on `(player_id, created_at DESC)`

**Design**: Append-only audit log. Used for:
- Game replay
- Debugging server logic
- Detecting cheating attempts (impossible actions)
- Providing "game recap" to players

---

## Helper Functions (SQL)

### `get_reputation_multiplier(rep_level INTEGER) → NUMERIC`
Calculates: `1.0 + min(rep_level / 100.0, 1.0)` (capped 2.0×)

### `get_xp_for_level(current_level INTEGER) → INTEGER`
Calculates: `round(20 + 5 * power(current_level, 1.2))`

### `get_table_buyin(table_level INTEGER) → BIGINT`
Returns buy-in cost for level (1K, 10K, 50K, 200K, 1M)

---

## Views

### `active_charms`
Returns player's active, non-expired charms.

### `player_profiles`
Returns full player profile with currencies and computed multiplier.

### `active_waiting_tables`
Returns tables in `waiting` status with current player count.

---

## Summary Statistics

| Table | Rows | Purpose |
|-------|------|---------|
| `players` | Unbounded | Core identity |
| `player_currencies` | 1 per player | Chips/shiny/reputation |
| `player_charms` | Multi per player | Cosmetic only |
| `player_quests` | Multi per player | Daily/weekly tasks |
| `free_chip_claims` | Multi per player (4h) | Heartbeat log |
| `tables` | Unbounded | Game instances |
| `table_players` | 4–5 per table | Player roster |
| `table_hands` | 4–5 per table | Card hands (server-only) |
| `table_deck_state` | 1 per table | RNG audit (server-only) |
| `table_actions` | Multi per game | Action log |

**Total Tables**: 10  
**Total Columns**: 68  
**Server-Only Tables**: 2 (`table_deck_state`, audit-only `table_actions`)

---

## Authority & Security

| Entity | Write | Read | Notes |
|--------|-------|------|-------|
| `players` | Registration | Public | display_name, avatar only |
| `player_currencies` | Economy | Self | Player sees own balance |
| `player_charms` | Economy | Self | Visual cosmetics |
| `player_quests` | Quest system | Self | Own quests only |
| `free_chip_claims` | Claim handler | Self | Own claims only |
| `tables` | Game server | Public | Status, level |
| `table_players` | Game server | Public | Life chips, seat |
| `table_hands` | Game server (RNG) | Self | Own hand only until reveal |
| `table_deck_state` | Game server (RNG) | Server | Never exposed to client |
| `table_actions` | Game server | Server | Audit only |

**Critical**: Client NEVER writes to game state. All mutations via API only.

---

## Next Steps

1. Deploy `db/schema.sql` to PostgreSQL
2. Test schema constraints & triggers
3. Populate seed data for testing
4. Integrate API routes with action execution logic
5. Implement real RNG (Fisher-Yates shuffle from seed)
6. Add penalty resolution & hand comparison
