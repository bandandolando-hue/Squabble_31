# Squabble_31 API Contracts (Draft)

**Authority Level**: DRAFT  
**Last Updated**: 2026-01-30  
**Scope**: Table lifecycle, actions, economy, profile

---

## API Principles

- **Server authority**: Client submits intent, server validates and executes.
- **No client RNG**: Deck/order never exposed.
- **Consistent envelopes**: All responses use `ok` + `data` or `error`.
- **Auth required**: All endpoints require JWT (`requireAuth`).

---

## Response Envelopes

### Success
```json
{
  "ok": true,
  "data": { }
}
```

### Error
```json
{
  "ok": false,
  "error": {
    "code": "not_found",
    "message": "Table not found"
  }
}
```

---

## Endpoints

### 1) GET /api/health
**Purpose**: Service heartbeat

**Response**:
```json
{
  "ok": true,
  "data": {
    "ts": "2026-01-30T00:00:00.000Z"
  }
}
```

---

### 2) GET /api/me
**Purpose**: Current player profile (basic)

**Response**:
```json
{
  "ok": true,
  "data": {
    "id": "uuid",
    "display_name": "Player",
    "avatar_url": "https://..."
  }
}
```

---

### 3) GET /api/me/status
**Purpose**: Player profile + currencies + reputation

**Response**:
```json
{
  "ok": true,
  "data": {
    "profile": {
      "id": "uuid",
      "display_name": "Player",
      "avatar_url": "https://...",
      "reputation_level": 12,
      "reputation_xp": 540,
      "reputation_multiplier": 1.12
    },
    "currencies": {
      "chips": 25000,
      "shiny": 4
    }
  }
}
```

---

### 4) POST /api/me/claim-free-chips
**Purpose**: Claim 4h heartbeat chips

**Request**: (empty body)

**Response**:
```json
{
  "ok": true,
  "data": {
    "chips_granted": 5000,
    "claim_sequence": 4,
    "next_claim_at": "2026-01-30T04:00:00.000Z",
    "prize_pack_awarded": false
  }
}
```

**Errors**:
- `too_soon` — claimed before interval elapsed

---

### 5) POST /api/tables
**Purpose**: Create a table (requires min 4 players to start)

**Request**:
```json
{
  "level": 3,
  "player_ids": ["uuid-1", "uuid-2", "uuid-3", "uuid-4"]
}
```

**Response**:
```json
{
  "ok": true,
  "data": {
    "table_id": "uuid",
    "status": "waiting",
    "level": 3,
    "buyin": 50000
  }
}
```

**Errors**:
- `insufficient_players` — fewer than 4
- `invalid_level` — not 1..5
- `insufficient_chips` — buy-in not met

---

### 6) GET /api/tables/:id
**Purpose**: Table state + player summaries

**Response**:
```json
{
  "ok": true,
  "data": {
    "table": {
      "id": "uuid",
      "level": 3,
      "status": "active",
      "current_turn_player_id": "uuid-2"
    },
    "players": [
      {
        "player_id": "uuid-1",
        "seat_position": 0,
        "life_chips": 3,
        "is_on_face": false,
        "is_eliminated": false
      }
    ],
    "your_hand": [
      {"rank": "A", "suit": "♠"},
      {"rank": "10", "suit": "♠"},
      {"rank": "7", "suit": "♦"}
    ],
    "widow_card": null
  }
}
```

**Notes**:
- `your_hand` only for the requesting player
- Other players' cards never returned

---

### 7) POST /api/tables/:id/actions
**Purpose**: Submit a turn action

**Request**:
```json
{
  "action": "swap",
  "payload": {
    "discard_card": {"rank": "5", "suit": "♦"}
  }
}
```

**Actions**:
- `draw` (draw blind → discard to widow)
- `swap` (take widow → discard one)
- `pass`
- `knock` (commit)
- `otg` (Out the Gate)
- `declare_trips` (show trips)

**Response**:
```json
{
  "ok": true,
  "data": {
    "next_turn_player_id": "uuid-3",
    "your_hand": [
      {"rank": "A", "suit": "♠"},
      {"rank": "10", "suit": "♠"},
      {"rank": "7", "suit": "♦"}
    ],
    "table_status": "active"
  }
}
```

**Errors**:
- `invalid_action` — action not legal at this time
- `not_your_turn`
- `table_resolved`

---

## Error Codes (Shared)

- `unauthorized`
- `not_found`
- `invalid_request`
- `invalid_action`
- `not_your_turn`
- `insufficient_chips`
- `insufficient_players`
- `too_soon`
- `table_resolved`
- `server_error`

---

## Notes

- Table start requires **4–5 players** (canonical).
- Reputation gates are server-enforced.
- Charms are **cosmetic only**.
- Deck state is never exposed to clients.
