# RNG & Authority Contract

**Authority Level**: CANONICAL  
**Last Updated**: 2026-01-29  
**Owner**: Game Server

---

## Core Principle

**All randomness is server-side only. The client never generates, shuffles, or validates random outcomes.**

This is non-negotiable. Any client-side RNG is a security breach.

---

## RNG Authority

### Deck Shuffling
- **Who**: Game server only
- **When**: Table transitions from `waiting` → `active`
- **Where**: `table_deck_state` table
- **How**: Cryptographically secure RNG seed → deterministic shuffle

**Implementation**:
```typescript
// Server-only
import crypto from "crypto";

function generateDeckSeed(): string {
  return crypto.randomBytes(32).toString("hex");
}

function shuffleDeck(seed: string): Card[] {
  const rng = seedrandom(seed); // Deterministic PRNG from seed
  const deck = createStandardDeck(); // 52 cards
  return fisherYatesShuffle(deck, rng);
}
```

**Client receives**: NOTHING. Deck state is server-only.

---

### Card Dealing
- **Who**: Game server only
- **When**: Player draws from deck or takes widow
- **Where**: Server updates `table_hands.cards` and `table_deck_state.cards_dealt`
- **How**: Pop next card from `shuffled_deck` array (deterministic order)

**Client receives**: Only the cards dealt to that specific player (via API).

**Never exposed**:
- Other players' cards (until reveal)
- Remaining deck order
- Widow card (until someone takes it)

---

### Action Validation
- **Who**: Game server only
- **What**: Validates if action is legal given current state
- **Examples**:
  - Can player knock? (not on first turn)
  - Can player go OTG? (only first player to act)
  - Can player declare trips? (must actually hold trips)

**Client role**: UI shows action buttons as enabled/disabled based on server-provided state. Client NEVER decides legality.

---

## State Authority

### Who Owns What

| Entity | Write Authority | Validation |
|--------|----------------|------------|
| `tables.status` | Game server | State machine enforced by DB trigger |
| `table_players.life_chips` | Game server | Penalty resolution only |
| `table_hands.cards` | Game server (RNG) | Server deals, client displays |
| `table_deck_state` | Game server (RNG) | Never exposed to client |
| `table_actions` | Game server | Audit log, write-only |
| `player_currencies.chips` | Economy system | Deducted on buy-in, awarded on win |

**Critical**: Client submits *intent* (via API), server validates + executes + returns new state.

---

## API Flow Example: Player Takes Widow

**Client** → **Server**: `POST /api/tables/:id/actions`
```json
{
  "action": "swap",
  "card_to_discard": {"rank": "5", "suit": "♦"}
}
```

**Server validates**:
1. Is it this player's turn?
2. Does player actually hold that card?
3. Is widow available?

**Server executes** (if valid):
1. Remove card from player's hand
2. Add widow card to player's hand
3. Set discarded card as new widow
4. Increment turn to next player
5. Write audit log to `table_actions`

**Server responds**:
```json
{
  "success": true,
  "your_hand": [
    {"rank": "A", "suit": "♠"},
    {"rank": "10", "suit": "♠"},
    {"rank": "7", "suit": "♦"}
  ],
  "next_turn_player_id": "uuid-of-next-player"
}
```

**Client never sees**:
- Other players' cards
- Deck state
- Server-side validation logic

---

## Replay & Audit

### Why Track `table_deck_state.deck_seed`?

If a player disputes an outcome, we can:
1. Retrieve the `deck_seed` from database
2. Replay the shuffle deterministically
3. Verify all cards dealt match recorded actions
4. Prove fairness cryptographically

### Why Track `table_actions`?

Full audit trail enables:
- Replay game state at any point
- Debug server logic errors
- Detect cheating attempts (impossible actions)
- Provide "game recap" to players

---

## Anti-Cheat Measures

### Client Tampering Prevention
1. **Never trust client input**: All actions validated server-side
2. **No client RNG**: Client cannot "guess" deck order
3. **Rate limiting**: Max N actions per second per player
4. **State checksums**: Server verifies state integrity on each action

### Server-Side Guards
1. **Deck seed is write-once**: Cannot be modified after shuffle
2. **Actions are append-only**: No deletion or editing
3. **State transitions are atomic**: DB transactions prevent race conditions
4. **Card dealing is deterministic**: Same seed always produces same shuffle

---

## Edge Cases & Invariants

### Invariant 1: Deck Conservation
At any point in the game:
```
cards_in_hands + cards_in_deck + cards_in_widow = 52
```

If this fails, something is corrupted → abort game, refund buy-ins.

### Invariant 2: Turn Order
Players act in `seat_position` order (0 → 1 → 2 → 3 → 4 → wrap).

If `current_turn_player_id` points to wrong seat → bug, not cheat.

### Invariant 3: Hand Size
Every player always has exactly 3 cards (until reveal/elimination).

If `jsonb_array_length(cards) != 3` → data corruption.

---

## Migration Path (If RNG Needs to Change)

If we ever need to swap RNG algorithm:
1. Add `rng_version` column to `table_deck_state`
2. Support both algorithms during migration period
3. Mark new games with new version
4. Old games replay with old algorithm
5. Deprecate old algorithm after all games resolved

**Never**: Change RNG mid-game. That invalidates the seed.

---

## Security Checklist

- [ ] Deck shuffle uses cryptographically secure seed
- [ ] Seed is generated server-side only
- [ ] Seed is stored in database (for replay)
- [ ] Client never receives deck state
- [ ] Client never receives other players' cards (until reveal)
- [ ] All actions are validated server-side
- [ ] All actions are logged to `table_actions`
- [ ] State transitions are atomic (DB transactions)
- [ ] Client UI reflects server state, never predicts it

---

## References

- **Fisher-Yates Shuffle**: https://en.wikipedia.org/wiki/Fisher%E2%80%93Yates_shuffle
- **Seedrandom.js**: https://github.com/davidbau/seedrandom
- **Crypto.randomBytes**: https://nodejs.org/api/crypto.html#cryptorandombytessize-callback

---

## Next Steps

1. Implement shuffle algorithm inside the database (RPC + transaction)
2. Validate actions inside the database (RPC + constraints)
3. Write tests for deck conservation invariant
4. Add rate limiting to action endpoints
