-- Squabble_31 Database Schema
-- Version: 1.0.0
-- Authority: CANONICAL
-- Last Updated: 2026-01-29

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- CORE PLAYER ENTITIES
-- ============================================================================

-- Player identity and profile
CREATE TABLE players (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    display_name TEXT NOT NULL CHECK (char_length(display_name) >= 3),
    avatar_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_players_display_name ON players(display_name);
CREATE INDEX idx_players_last_seen ON players(last_seen_at DESC);

-- Player currencies: chips, shiny, reputation
CREATE TABLE player_currencies (
    player_id UUID PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    chips BIGINT NOT NULL DEFAULT 0 CHECK (chips >= 0),
    shiny INTEGER NOT NULL DEFAULT 0 CHECK (shiny >= 0),
    reputation_level INTEGER NOT NULL DEFAULT 1 CHECK (reputation_level >= 1),
    reputation_xp INTEGER NOT NULL DEFAULT 0 CHECK (reputation_xp >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Trigger to auto-create currencies row on player creation
CREATE OR REPLACE FUNCTION create_player_currencies()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO player_currencies (player_id)
    VALUES (NEW.id);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_create_player_currencies
    AFTER INSERT ON players
    FOR EACH ROW
    EXECUTE FUNCTION create_player_currencies();

-- Player charms (cosmetic, visual-only)
CREATE TABLE player_charms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    charm_type TEXT NOT NULL,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    archived_at TIMESTAMPTZ,
    CHECK (expires_at > granted_at)
);

CREATE INDEX idx_player_charms_active ON player_charms(player_id, archived_at)
    WHERE archived_at IS NULL;
CREATE INDEX idx_player_charms_expiry ON player_charms(expires_at)
    WHERE archived_at IS NULL;

-- Player quests (daily/weekly objectives)
CREATE TABLE player_quests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    quest_type TEXT NOT NULL CHECK (quest_type IN ('daily', 'weekly')),
    objective TEXT NOT NULL,
    progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0),
    target INTEGER NOT NULL CHECK (target > 0),
    xp_reward INTEGER NOT NULL CHECK (xp_reward > 0),
    shiny_reward INTEGER NOT NULL DEFAULT 0 CHECK (shiny_reward >= 0),
    completed_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_player_quests_active ON player_quests(player_id, quest_type, expires_at)
    WHERE completed_at IS NULL;

-- Free chip claims (heartbeat system)
CREATE TABLE free_chip_claims (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    claimed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    chips_granted INTEGER NOT NULL CHECK (chips_granted > 0),
    claim_sequence INTEGER NOT NULL CHECK (claim_sequence >= 1)
);

CREATE INDEX idx_free_chip_claims_player ON free_chip_claims(player_id, claimed_at DESC);

-- ============================================================================
-- GAME TABLE ENTITIES
-- ============================================================================

-- Table instances (game rooms)
CREATE TABLE tables (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 5),
    status TEXT NOT NULL CHECK (status IN ('waiting', 'active', 'resolved')),
    creator_id UUID NOT NULL REFERENCES players(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    started_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    current_turn_player_id UUID REFERENCES players(id) ON DELETE SET NULL,
    CHECK (
        (status = 'waiting' AND started_at IS NULL AND resolved_at IS NULL) OR
        (status = 'active' AND started_at IS NOT NULL AND resolved_at IS NULL) OR
        (status = 'resolved' AND started_at IS NOT NULL AND resolved_at IS NOT NULL)
    )
);

CREATE INDEX idx_tables_status_level ON tables(status, level);
CREATE INDEX idx_tables_creator ON tables(creator_id);

-- Players at a table (junction + life chips)
CREATE TABLE table_players (
    table_id UUID NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
    player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    seat_position INTEGER NOT NULL CHECK (seat_position BETWEEN 0 AND 4),
    life_chips INTEGER NOT NULL DEFAULT 3 CHECK (life_chips >= 0),
    is_on_face BOOLEAN NOT NULL DEFAULT false,
    is_eliminated BOOLEAN NOT NULL DEFAULT false,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (table_id, player_id),
    UNIQUE (table_id, seat_position)
);

CREATE INDEX idx_table_players_seat ON table_players(table_id, seat_position);
CREATE INDEX idx_table_players_player ON table_players(player_id);

-- Trigger to validate minimum 4 players before starting table
CREATE OR REPLACE FUNCTION validate_table_start()
RETURNS TRIGGER AS $$
DECLARE
    player_count INTEGER;
BEGIN
    IF NEW.status = 'active' THEN
        SELECT COUNT(*) INTO player_count
        FROM table_players
        WHERE table_id = NEW.id;
        
        IF player_count < 4 OR player_count > 5 THEN
            RAISE EXCEPTION 'Table must have 4-5 players to start (has %)', player_count;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_validate_table_start
    BEFORE UPDATE ON tables
    FOR EACH ROW
    WHEN (NEW.status = 'active' AND OLD.status = 'waiting')
    EXECUTE FUNCTION validate_table_start();

-- Table hands (cards per player)
CREATE TABLE table_hands (
    table_id UUID NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
    player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    cards JSONB NOT NULL,
    hand_value INTEGER NOT NULL DEFAULT 0 CHECK (hand_value >= 0),
    hand_type TEXT CHECK (hand_type IN ('natural_31', 'trips', 'standard')),
    revealed_at TIMESTAMPTZ,
    PRIMARY KEY (table_id, player_id),
    CHECK (jsonb_array_length(cards) = 3)
);

CREATE INDEX idx_table_hands_table ON table_hands(table_id);

-- Table deck state (server RNG only)
CREATE TABLE table_deck_state (
    table_id UUID PRIMARY KEY REFERENCES tables(id) ON DELETE CASCADE,
    deck_seed TEXT NOT NULL,
    shuffled_deck JSONB NOT NULL,
    cards_dealt INTEGER NOT NULL DEFAULT 0 CHECK (cards_dealt >= 0),
    widow_card JSONB,
    CHECK (jsonb_array_length(shuffled_deck) = 52)
);

-- Table actions (audit log)
CREATE TABLE table_actions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    table_id UUID NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
    player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    action_type TEXT NOT NULL CHECK (
        action_type IN ('draw', 'swap', 'pass', 'knock', 'otg', 'declare_trips', 'reveal')
    ),
    action_data JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_table_actions_table ON table_actions(table_id, created_at);
CREATE INDEX idx_table_actions_player ON table_actions(player_id, created_at DESC);

-- ============================================================================
-- HELPER FUNCTIONS
-- ============================================================================

-- Calculate reputation multiplier
CREATE OR REPLACE FUNCTION get_reputation_multiplier(rep_level INTEGER)
RETURNS NUMERIC AS $$
BEGIN
    RETURN 1.0 + LEAST(rep_level / 100.0, 1.0);
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Calculate XP required for next level
CREATE OR REPLACE FUNCTION get_xp_for_level(current_level INTEGER)
RETURNS INTEGER AS $$
BEGIN
    RETURN ROUND(20 + 5 * POWER(current_level, 1.2))::INTEGER;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Get buy-in cost for table level
CREATE OR REPLACE FUNCTION get_table_buyin(table_level INTEGER)
RETURNS BIGINT AS $$
BEGIN
    RETURN CASE table_level
        WHEN 1 THEN 1000
        WHEN 2 THEN 10000
        WHEN 3 THEN 50000
        WHEN 4 THEN 200000
        WHEN 5 THEN 1000000
        ELSE 0
    END;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- ============================================================================
-- VIEWS FOR COMMON QUERIES
-- ============================================================================

-- Active charms per player
CREATE VIEW active_charms AS
SELECT 
    player_id,
    charm_type,
    granted_at,
    expires_at,
    (expires_at > now()) AS is_active
FROM player_charms
WHERE archived_at IS NULL;

-- Player full profile
CREATE VIEW player_profiles AS
SELECT 
    p.id,
    p.display_name,
    p.avatar_url,
    p.created_at,
    pc.chips,
    pc.shiny,
    pc.reputation_level,
    pc.reputation_xp,
    get_reputation_multiplier(pc.reputation_level) AS reputation_multiplier,
    get_xp_for_level(pc.reputation_level) AS xp_for_next_level
FROM players p
JOIN player_currencies pc ON p.id = pc.player_id;

-- Active tables (waiting for players)
CREATE VIEW active_waiting_tables AS
SELECT 
    t.id,
    t.level,
    t.creator_id,
    t.created_at,
    get_table_buyin(t.level) AS buyin_cost,
    COUNT(tp.player_id) AS current_players
FROM tables t
LEFT JOIN table_players tp ON t.id = tp.table_id
WHERE t.status = 'waiting'
GROUP BY t.id, t.level, t.creator_id, t.created_at;

-- ============================================================================
-- SEED DATA (OPTIONAL)
-- ============================================================================

-- Example player for testing (optional, remove in production)
-- INSERT INTO players (display_name, avatar_url) VALUES
--     ('TestPlayer', 'https://example.com/avatar.png');

-- ============================================================================
-- PERMISSIONS (TODO: Apply based on deployment environment)
-- ============================================================================

-- Server-only read access to sensitive tables
-- REVOKE ALL ON table_deck_state FROM public;
-- REVOKE ALL ON table_actions FROM public;
