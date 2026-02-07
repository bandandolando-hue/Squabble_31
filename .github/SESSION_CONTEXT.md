# Session Context: Squabble Repository State & Goals

**Game Mode**: Squabble_31 (short-burst, table-based card game)  
**Session Authority**: [TBD]  
**Focus**: Building canonical foundation for Squabble_31 implementation

---

## Game Mode: Squabble_31 Overview

**Core Identity**: Real deck RNG, human timing, bluff & implication, legible punishment

**Table Structure**:
- Max 5 players per table
- 3 lives (chips); at 0 → "On Face" (still plays; next penalty eliminates)

**Hand Hierarchy**:
1. Natural 31: Ace + two 10-value cards (same suit) — must reveal immediately
2. Trips: Three of a kind — may hold or declare
3. Best same-suit total

**Turn Actions**:
- Take Widow (swap 1 card)
- Draw Blind (draw → discard to widow)
- Pass
- Knock (bluff allowed; commit at start of turn)
- Out the Gate / Declare Trips / Show Cards (only when legal)

**Key Mechanic**: Knock can be bluffed (free) but commitment requires confirmation. Penalty always legible.

**Economy Tiers**:
- Level 1: 1,000 Chips | Level 2: 10,000 | Level 3: 50,000 | Level 4: 200,000 | Level 5: 1,000,000
- **Currencies**: Chips (play rewards) | Shiny (slow meta) | Good Luck Charms (superstition, expire)
- **Free chips**: 5,000 every 4h (app open); rolls over; every 6 claims → prize pack
- **Reputation**: Level-based multiplier (1.0 → 2.0×) affects chips/rewards, NOT outcomes

**Design Guardrails**:
- Real deck RNG only (no manipulation)
- Cleverness rewarded more than punishment
- No charm effects on gameplay
- Bluff visible; commitment explicit

---

## Current Repository State

### ✅ Implemented
- **Next.js 14 + TypeScript** base structure (App Router)
- **Authentication layer** (`lib/auth.ts`)
  - JWT verification via JWKS or HS256
  - Token extraction from cookies or Bearer headers
  - Custom `AuthError` handling
- **Database abstraction** (`lib/server-db.ts`)
  - Postgres connection pool (max 10, idle 20s)
  - Singleton pattern for `getSql()`
  - Template literal SQL support
- **Security guardrails** (pre-commit scripts)
  - `guard-no-public-db-keys.sh` - prevents service key exposure
  - `guard-no-supabase-imports-in-client.sh` - prevents server-db in client code
- **API routes** (minimal foundation)
  - `/api/health/route.ts` - health check
  - `/api/me/route.ts` - authenticated player fetch with error handling
- **Environment configuration**
  - `.env.local.example` template provided
  - Clear separation of public vs server-only secrets
- **Documentation**
  - `.github/copilot-instructions.md` - AI agent guidance
  - `SECURITY_CONTRACT.md` - access control rules

### ❌ Missing / Incomplete
- **Database schema**
  - No migrations or schema definitions
  - `players` table assumed but not documented
  - No schema versioning strategy
- **Data layer contracts**
  - No TypeScript types for database entities
  - No defined query interfaces
  - No validation schemas
- **API specification**
  - No OpenAPI/schema documentation
  - Error response format undefined
  - Pagination, filtering patterns undocumented
- **Deployment & CI/CD**
  - No build validation
  - No test framework
  - No deployment targets documented
- **Monitoring & Observability**
  - No logging strategy
  - No error tracking
  - No performance metrics
- **Client implementation**
  - UI minimal (one index page)
  - No API client layer
  - No state management

---

## Suggested Session Goals

Following LowNeon protocol: **Exploratory → Draft → Canonical**

### **Phase 1: Schema & Contracts (CANONICAL FOUNDATION)**
**Authority Level**: Canonical (requires approval)  
**Scope**: Database integrity layer

**Goals**:
1. Document `players` table schema + constraints
2. Create TypeScript types for all entities (`Player`, `PlayerProfile`, etc.)
3. Define validation schemas (Zod, io-ts, or similar)
4. Create `/db/schema.sql` with DDL + migration strategy
5. Document any assumptions about access tiers (BASIC/CRIMSON/OBSIDIAN mentioned in LowNeon primer)

**Why Now**: Schema is the "single source of truth" (LowNeon doctrine). Everything else depends on it.

---

### **Phase 2: API Contracts (DRAFT → CANONICAL)**
**Authority Level**: Draft (pending review)  
**Scope**: API gateway layer

**Goals**:
1. Define standard response format (success/error envelopes)
2. Document HTTP status code meanings
3. Add 2-3 more API endpoints (scaffold, don't implement)
4. Create `lib/api-types.ts` with shared request/response types
5. Add JSDoc examples to each route

**Why Now**: Establishes contract between frontend and backend before UI scales.

---

### **Phase 3: Archivist Integration (DRAFT)**
**Authority Level**: Draft (documentation layer)  
**Scope**: Continuity & decision capture

**Goals**:
1. Create `docs/DECISIONS.md` - log major technical decisions + rationale
2. Document auth flow with sequence diagram
3. Add `docs/API.md` - endpoint reference
4. Link all docs from `.github/` index

**Why Now**: Prevents tribal knowledge, enables onboarding, satisfies LowNeon Archivist protocol.

---

## LowNeon Alignment Checklist

**DEVELOPMENT AGENT** (this session focus):
- [ ] Contracts are explicit (schema + types)
- [ ] Authority boundaries clear (who owns what table/endpoint)
- [ ] No assumed defaults (all decisions documented)

**ARCHIVIST AGENT**:
- [ ] Decisions timestamped and reasoned
- [ ] Schema versioning strategy defined
- [ ] API changes logged

**SECURITY AGENT**:
- [ ] Database access tiers defined
- [ ] Permission enforcement at SQL level (not UI)
- [ ] Auth test cases documented

---

## Recommended Session Path

**IF Starting Fresh**: Phase 1 (Schema) → Phase 2 (API) → Phase 3 (Docs)

**IF Time-Boxed**: Pick ONE phase, complete it fully, document blockers.

**IF Exploratory**: Spike Phase 1, document assumptions, defer canonicalization.

---

## Refined Session Goals (Squabble_31 Focused)

Given Squabble_31 scope, priority sequence:

### **Phase 1: Game Data Schema (CANONICAL)**
**Scope**: Tables + constraints for Squabble_31 gameplay

**Required Entities**:
- `players` (id, display_name, avatar_url, reputation_level)
- `tables` (id, level, status, created_at, player_ids[])
- `table_hands` (table_id, player_id, cards[], hand_value, status)
- `life_chips` (player_id, balance, on_face)
- `currencies` (player_id, chips, shiny, charm_count, reputation_xp)
- `charms` (id, player_id, type, expires_at, archive_at)
- `quests` (player_id, daily/weekly, objectives, xp_earned)
- `claims` (player_id, free_chip_claim_timestamps)

**Decisions to Canon**:
- Who owns table state? (Single authority or distributed?)
- RNG source? (server-side only, no client randomness)
- Charm expiration: hard-delete or soft-archive?
- Reputation XP granularity? (per-game, per-quest, per-day?)

### **Phase 2: API Contracts (DRAFT)**
**Scope**: Endpoints for table lifecycle + gameplay

**Endpoints Needed**:
- `POST /api/tables` — create table at level
- `GET /api/tables/:id` — table state + hands
- `POST /api/tables/:id/actions` — knock/OTG/pass/draw
- `GET /api/me/status` — player profile + currencies
- `POST /api/me/claim-free-chips` — claim heartbeat
- `GET /api/quests` — daily + weekly quests

### **Phase 3: Archivist + Design Docs (DRAFT)**
**Scope**: Game logic documentation + authority contracts

**Documents**:
- `docs/GAME_RULES.md` — authoritative penalty matrix (copy from mode spec)
- `docs/RNG_CONTRACT.md` — deck RNG, shuffling, card draw order
- `docs/ECONOMY.md` — chip math, conversion rates, multiplier calcs
- `docs/TABLE_LIFECYCLE.md` — state machine (create → playing → resolved → archived)

---

## Questions to Confirm Before Proceeding

1. **RNG Authority**: Server-side deck shuffle only? (LowNeon: no client randomness)
2. **Reputation coupling**: Does reputation level affect which tables a player can join?
3. **Table ownership**: Can player create table alone, or min 2 players? Join mid-game?
4. **Charm mechanics**: Are charms purely cosmetic, or do they unlock special avatars/voicelines?
5. **Free chips heartbeat**: Can overflow claims stack indefinitely, or cap at N?

**Authority Level for This Session**: [EXPLORATORY → DRAFT → CANONICAL, per phase]  
**Owner**: You (canonical decisions need explicit approval)
