# Squabble_31 Database Schema

**Authority Level**: CANONICAL  
**Last Updated**: 2026-01-29  
**Owner**: System Architecture

---

## Design Principles

1. **Single Source of Truth**: All game state lives in database, never client-side
2. **Server-Side Authority**: RNG, state transitions, validations are server-only
3. **Explicit Constraints**: No implicit rules; every constraint is enforced at DB level
4. **Minimal Duplication**: DRY principle across schema
5. **Audit Trail**: Critical state changes are logged

---

## Entity Relationship Overview

```
players (core identity)
  ├─→ player_currencies (chips, shiny, reputation)
  ├─→ player_charms (cosmetic items)
  ├─→ player_quests (daily/weekly objectives)
  ├─→ free_chip_claims (heartbeat tracking)
  └─→ table_players (junction)

tables (game instances)
  ├─→ table_players (junction with life_chips)
  ├─→ table_hands (cards per player)
  ├─→ table_deck_state (server RNG tracking)
  └─→ table_actions (audit log)
```

---

## Core Entities

### `players`
**Authority**: User registration system  
**Purpose**: Core player identity and profile

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | uuid | PK, DEFAULT gen_random_uuid() | Immutable player ID |
| `display_name` | text | NOT NULL, CHECK(length >= 3) | Publicly visible name |
| `avatar_url` | text | NULLABLE | Cosmetic only |
| `created_at` | timestamptz | NOT NULL, DEFAULT now() | Account creation |
| `last_seen_at` | timestamptz | NOT NULL, DEFAULT now() | Session tracking |

**Indexes**: `display_name` (for search)

---

### `player_currencies`
**Authority**: Game economy system  
**Purpose**: Track chips, shiny, reputation per player

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `player_id` | uuid | PK, FK → players(id) | One row per player |
| `chips` | bigint | NOT NULL, DEFAULT 0, CHECK(>= 0) | Core play currency |
| `shiny` | integer | NOT NULL, DEFAULT 0, CHECK(>= 0) | Slow meta currency |
| `reputation_level` | integer | NOT NULL, DEFAULT 1, CHECK(>= 1) | Player level |
| `reputation_xp` | integer | NOT NULL, DEFAULT 0, CHECK(>= 0) | XP for next level |
| `updated_at` | timestamptz | NOT NULL, DEFAULT now() | Last currency change |

**Computed**: Reputation multiplier = `1.0 + min(reputation_level / 100.0, 1.0)`  
**Constraints**: Chips can only be spent if balance >= cost

---

### `player_charms`
**Authority**: Cosmetic system (visual-only)  
**Purpose**: Track active & archived charms per player

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | uuid | PK, DEFAULT gen_random_uuid() | Unique charm instance |
| `player_id` | uuid | FK → players(id) NOT NULL | Owner |
| `charm_type` | text | NOT NULL | E.g. "24h_basic", "12h_special" |
| `granted_at` | timestamptz | NOT NULL, DEFAULT now() | Charm awarded time |
| `expires_at` | timestamptz | NOT NULL | Hard expiration |
| `archived_at` | timestamptz | NULLABLE | When moved to archive |

**Indexes**: `(player_id, archived_at)` for active charm queries  
**Constraints**: Charms with `archived_at IS NULL AND expires_at < now()` are expired (hard)

---

### `player_quests`
**Authority**: Quest system  
**Purpose**: Daily/weekly objectives and progress

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | uuid | PK, DEFAULT gen_random_uuid() | Quest instance |
| `player_id` | uuid | FK → players(id) NOT NULL | Owner |
| `quest_type` | text | NOT NULL, CHECK IN ('daily', 'weekly') | Refresh period |
| `objective` | text | NOT NULL | E.g. "survive_knock", "go_otg" |
| `progress` | integer | NOT NULL, DEFAULT 0, CHECK(>= 0) | Current progress |
| `target` | integer | NOT NULL, CHECK(> 0) | Goal to complete |
| `xp_reward` | integer | NOT NULL, CHECK(> 0) | XP on completion |
| `shiny_reward` | integer | NOT NULL, DEFAULT 0, CHECK(>= 0) | Shiny on completion |
| `completed_at` | timestamptz | NULLABLE | When finished |
| `expires_at` | timestamptz | NOT NULL | Quest refresh time |

**Indexes**: `(player_id, quest_type, expires_at)` for active quest queries

---

### `free_chip_claims`
**Authority**: Heartbeat system  
**Purpose**: Track 4-hour free chip claims

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | uuid | PK, DEFAULT gen_random_uuid() | Claim instance |
| `player_id` | uuid | FK → players(id) NOT NULL | Claimer |
| `claimed_at` | timestamptz | NOT NULL, DEFAULT now() | Claim timestamp |
| `chips_granted` | integer | NOT NULL, CHECK(> 0) | Base 5,000 × multiplier |
| `claim_sequence` | integer | NOT NULL, CHECK(>= 1) | For prize pack (every 6) |

**Indexes**: `(player_id, claimed_at DESC)` for recent claims  
**Business Rule**: Every 6th claim triggers prize pack

---

## Game Tables (Instances)

### `tables`
**Authority**: Game server  
**Purpose**: Active game table instances

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | uuid | PK, DEFAULT gen_random_uuid() | Table instance ID |
| `level` | integer | NOT NULL, CHECK(1 <= level <= 5) | Buy-in tier |
| `status` | text | NOT NULL, CHECK IN ('waiting', 'active', 'resolved') | State machine |
| `creator_id` | uuid | FK → players(id) NOT NULL | Who initiated |
| `created_at` | timestamptz | NOT NULL, DEFAULT now() | Table creation time |
| `started_at` | timestamptz | NULLABLE | When game started |
| `resolved_at` | timestamptz | NULLABLE | When game ended |
| `current_turn_player_id` | uuid | FK → players(id) NULLABLE | Active player |

**Indexes**: `(status, level)` for matchmaking  
**Constraints**: Cannot start until `COUNT(table_players) >= 4` AND `<= 5`

**Buy-in by level**:
- Level 1: 1,000 chips
- Level 2: 10,000 chips
- Level 3: 50,000 chips
- Level 4: 200,000 chips
- Level 5: 1,000,000 chips

---

### `table_players`
**Authority**: Game server  
**Purpose**: Players at a table + their life chips

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `table_id` | uuid | PK, FK → tables(id) | Composite PK |
| `player_id` | uuid | PK, FK → players(id) | Composite PK |
| `seat_position` | integer | NOT NULL, CHECK(0 <= seat_position < 5) | Turn order |
| `life_chips` | integer | NOT NULL, DEFAULT 3, CHECK(>= 0) | 3 → 0 = "On Face" |
| `is_on_face` | boolean | NOT NULL, DEFAULT false | At 0 chips flag |
| `is_eliminated` | boolean | NOT NULL, DEFAULT false | Out of game |
| `joined_at` | timestamptz | NOT NULL, DEFAULT now() | Join timestamp |

**Indexes**: `(table_id, seat_position)` for turn order  
**Constraints**: UNIQUE(table_id, seat_position)

---

### `table_hands`
**Authority**: Game server (RNG)  
**Purpose**: Cards dealt to each player

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `table_id` | uuid | PK, FK → tables(id) | Composite PK |
| `player_id` | uuid | PK, FK → players(id) | Composite PK |
| `cards` | jsonb | NOT NULL | Array of card objects |
| `hand_value` | integer | NOT NULL, DEFAULT 0 | Best same-suit total |
| `hand_type` | text | NULLABLE, CHECK IN ('natural_31', 'trips', 'standard') | Classification |
| `revealed_at` | timestamptz | NULLABLE | When hand shown |

**Card format**: `[{"rank": "A", "suit": "♠"}, ...]`  
**Constraints**: `jsonb_array_length(cards) = 3` always

---

### `table_deck_state`
**Authority**: Game server (RNG only)  
**Purpose**: Track server-side deck state for audit

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `table_id` | uuid | PK, FK → tables(id) | One deck per table |
| `deck_seed` | text | NOT NULL | Server RNG seed |
| `shuffled_deck` | jsonb | NOT NULL | Full 52-card deck order |
| `cards_dealt` | integer | NOT NULL, DEFAULT 0, CHECK(>= 0) | Cards removed from deck |
| `widow_card` | jsonb | NULLABLE | Current widow card |

**Constraints**: Server-only access; never exposed to client  
**Audit**: Deck shuffle is deterministic from seed for replay verification

---

### `table_actions`
**Authority**: Game server (audit log)  
**Purpose**: Track all player actions for replay & dispute resolution

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | uuid | PK, DEFAULT gen_random_uuid() | Action ID |
| `table_id` | uuid | FK → tables(id) NOT NULL | Table instance |
| `player_id` | uuid | FK → players(id) NOT NULL | Actor |
| `action_type` | text | NOT NULL, CHECK IN ('draw', 'swap', 'pass', 'knock', 'otg', 'declare_trips') | Action |
| `action_data` | jsonb | NULLABLE | E.g. cards swapped |
| `created_at` | timestamptz | NOT NULL, DEFAULT now() | Action timestamp |

**Indexes**: `(table_id, created_at)` for replay order

---

## State Machines

### Table Status Flow
```
waiting (min 4 players) → active (gameplay) → resolved (final)
```

### Player Life Flow
```
3 chips → 2 chips → 1 chip → 0 chips (On Face) → -1 (eliminated)
```

---

## Authority Boundaries

| Entity | Write Authority | Read Authority |
|--------|----------------|----------------|
| `players` | Registration system | Public (display_name, avatar) |
| `player_currencies` | Economy system | Player (own balance only) |
| `player_charms` | Economy system | Player (own charms only) |
| `player_quests` | Quest system | Player (own quests only) |
| `free_chip_claims` | Claim handler | Player (own claims only) |
| `tables` | Game server | Public (status, level) |
| `table_players` | Game server | Public (life_chips, position) |
| `table_hands` | Game server (RNG) | Server-only (until reveal) |
| `table_deck_state` | Game server (RNG) | Server-only (audit only) |
| `table_actions` | Game server | Server-only (audit only) |

**Critical Rule**: Client NEVER writes to game state. All mutations via API only.

---

## Migration Strategy

**Version**: `v1.0.0`  
**Approach**: All-at-once schema creation (no incremental migrations for MVP)

Future changes:
- Use `db/migrations/` directory
- Sequential numbered migrations
- No destructive changes without backup strategy

---

## Next Steps

1. Implement `db/schema.sql` with all DDL statements
2. Create `lib/game-types.ts` with TypeScript type definitions
3. Write seed data generator for testing
4. Document RNG contract in `docs/RNG_CONTRACT.md`
