# Game Logic Integration Complete

**Authority Level**: CANONICAL (core mechanics)  
**Last Updated**: 2026-01-30

---

## Authority Model (Non-Negotiable)

- **DB is the dealer/judge**: RNG, validations, and state transitions occur in the database.
- **API routes call RPC functions**: API handlers are thin transport + auth; the database executes game mutations atomically.
- **Client renders snapshots**: UI displays server-returned state; it does not predict or simulate authority logic.

---

## Canonical Game Logic

### 1. Server-Side RNG
- **Cryptographic seed generation**: 32-byte secure seed
- **Deterministic shuffle**: Fisher-Yates from seeded PRNG
- **Card dealing**: Sequential deal from shuffled deck
- **Widow management**: Track current widow, replacement on swap
- **Deck conservation**: Verify sum = 52 always

**Key**: Deck seed is write-once, stored for replay verification. Client never sees deck order.

---

### 2. Penalty Resolution

#### Natural 31 (No Knock)
- All lose 1 chip
- **EXCEPT** if any player holds Trips → Trips lose 2, others lose 0

#### Knock Resolved
- All others get final turn
- Reveal in action order
- Lowest hand loses 1 chip
- **If knocker ties for lowest → knocker loses**

#### Natural 31 After Knock (Final Turns)
- Knocker loses 1
- Trips holders (who withheld) lose 2

#### Out the Gate (OTG)
- If OTG beats all → all others lose 1
- If any hand beats OTG → OTG loses 1

#### Game End Detection
- Game over when only 1 player remains active
- Winner = last player standing

---

### 3. Game Mechanics

#### Hand Comparison
- Compare hands deterministically (win/loss/tie)
- Rank players by hand strength (descending)
- Identify lowest hand for penalty resolution

#### Reveal Sequence (Always Deterministic)
1. Initiator reveals first
2. Others reveal in action order (seat position 0 → 4)

#### Turn Management
- `getNextPlayer()` — next active player (skip eliminated)
- `getFirstPlayer()` — first in seat order
- `getNextPlayer()` circularly wraps around

#### Action Legality
- **OTG**: Only first player to act
- **Knock**: Not on first action
- **Declare Trips**: Only if holding trips
- **Draw/Swap/Pass**: Always legal on your turn

#### Round State
- Track actions this round
- Detect when all players have acted
- Detect if player already acted

---

### 4. Execution Surface

- Mutations are executed via database RPC functions inside transactions.
- Every player action is validated server-side and logged.

---

## Penalty Flow Example

**Scenario**: Knock resolved, player P2 has lowest hand

```
1. Record knock action (API → DB RPC)
2. Get all non-eliminated players
3. Give each final turn (they can swap, draw, pass, but not knock)
4. Collect all final hand states
5. Calculate reveal order (knocker first, then seat order)
6. Compare hands → P2 has lowest
7. Apply penalty: P2 loses 1 chip
8. Update P2 life_chips in DB
9. Check if P2 eliminated (if on_face && loses another chip)
10. Set next turn player
```

---

## Game State Invariants (Enforced)

1. **Deck Conservation**: `players_cards(3) + widow(0-1) + remaining = 52`
2. **Turn Order**: Always sequential by seat (0 → 1 → 2 → 3 → 4 → 0)
3. **Hand Size**: Always exactly 3 cards per player
4. **Action Order**: Deterministic by seat position
5. **Reveal Order**: Initiator first, then seat order

---

## Next Steps: Action Execution

To fully integrate into API routes, implement database RPC functions for:

1. **Deal initial hands on table start**
   - Generate seed
   - Shuffle deck
   - Deal 3 cards to each player
   - Store deck state

2. **Execute draw action**
   - Validate it's player's turn
   - Draw from deck
   - Discard to widow (if first draw)
   - Update hand
   - Set next turn

3. **Execute swap action**
   - Validate card in hand
   - Take widow
   - Update hand
   - Set next turn

4. **Execute knock action**
   - Validate legality (not first turn)
   - Record knock
   - Mark knocker
   - Give all others final turn

5. **Execute knock resolution (after all final turns)**
   - Get all hands
   - Apply penalty logic
   - Update life chips
   - Check eliminations
   - Determine game over

6. **Execute OTG action**
   - Validate legality (first player to act)
   - Compare OTG hand vs all others
   - Apply appropriate penalty
   - End round

---

## Testing Checklist

- [ ] Deck shuffle produces different order each game
- [ ] Same seed produces identical shuffle (determinism)
- [ ] Penalty math: Natural 31 with Trips = correct
- [ ] Penalty math: Knock lowest = correct
- [ ] Penalty math: OTG win/loss = correct
- [ ] Turn order wraps correctly
- [ ] Reveal order deterministic (initiator first)
- [ ] Life chips: 3 → 2 → 1 → 0 (On Face) → eliminated
- [ ] Game ends when only 1 player remains

---
