GET /v1/tables/{tableId}/snapshot

{
  "ok": true,
  "table": {
    "id": "uuid",
    "level": 1,
    "status": "waiting|active|resolved",
    "creator_id": "uuid",
    "created_at": "timestamptz",
    "started_at": "timestamptz|null",
    "resolved_at": "timestamptz|null",
    "current_turn_player_id": "uuid|null"
  },
  "game_state": {
    "hand_number": 1,
    "phase": "playing|revealing|resolved",
    "knock_active": false,
    "knock_initiator_id": "uuid|null",
    "knock_started_at": "timestamptz|null",
    "action_starter_player_id": "uuid|null"
  },
  "widow_card": { "rank": "A", "suit": "S" } ,
  "players": [
    {
      "player_id": "uuid",
      "display_name": "text",
      "avatar_url": "text|null",
      "seat_position": 0,
      "life_chips": 3,
      "is_on_face": false,
      "is_eliminated": false
    }
  ],
  "hands": [
    {
      "player_id": "uuid",
      "cards": [
        { "rank": "A", "suit": "S" },
        { "rank": "10", "suit": "S" },
        { "rank": "K", "suit": "S" }
      ],
      "hand_value": null,
      "hand_type": null,
      "revealed_at": null
    },
    {
      "player_id": "uuid",
      "cards": [ { "hidden": true }, { "hidden": true }, { "hidden": true } ],
      "hand_value": null,
      "hand_type": null,
      "revealed_at": null
    }
  ],
  "recent_actions": [
    {
      "id": "uuid",
      "player_id": "uuid",
      "action_type": "draw|swap|pass|knock|otg|declare_trips|resolve|join",
      "action_data": {},
      "created_at": "timestamptz"
    }
  ]
}

POST /v1/tables/{tableId}/action
{
  "action_type": "draw|swap|pass|knock|otg|declare_trips",
  "action_data": {}
}

Action data shapes (MVP)
draw: { "replace_index": 0 }
swap: { "give_index": 2 }
pass: {}
knock: {}
otg: {}
declare_trips: {}

Response 200 (always returns event + snapshot)
{
  "ok": true,
  "event": {
    "kind": "action|resolve",
    "table_id": "uuid",
    "actor": "uuid",
    "action": "draw|swap|pass|knock|otg|declare_trips|resolve",
    "server_ts": "timestamptz",
    "details": {}
  },
  "snapshot": { "...same shape as GET snapshot..." }
}
event.kind semantics

kind: "action" = normal move; hand continues

kind: "resolve" = move triggered hand resolution (natural31 immediate or knock loop completion) and the snapshot already reflects the next hand or end state
Example event payloads

Normal action
{
  "kind": "action",
  "table_id": "uuid",
  "actor": "uuid",
  "action": "draw",
  "server_ts": "2026-01-31T09:13:10Z",
  "details": { "next_turn_player_id": "uuid" }
}
Auto-resolve
{
  "kind": "resolve",
  "table_id": "uuid",
  "actor": "uuid",
  "action": "resolve",
  "server_ts": "2026-01-31T09:13:10Z",
  "details": {
    "reason": "natural31|knock",
    "winner": null,
    "natural_players": ["uuid"],
    "trips_players": []
  }
}
Error responses

401 unauthorized

403 not your turn / not seated

409 invalid phase / table not active / cooldown not met

422 invalid action_data

Example: { "ok": false, "error": "not_your_turn", "message": "It is not your turn." }

Table lifecycle endpoints
3) Create a table
POST /v1/tables

Request
{ "level": 1 }
Response 201
{
  "ok": true,
  "table_id": "uuid",
  "snapshot": { "...snapshot..." }
}
Server behavior

validates level 1–5

creates row in tables with status=waiting, creator_id=viewer

ensures table_game_state row exists

(optional) auto-join creator via DB function join_table_31(viewer, table_id)

4) Join table
POST /v1/tables/{tableId}/join

Response 200
{
  "ok": true,
  "event": {
    "kind": "join",
    "table_id": "uuid",
    "actor": "uuid",
    "server_ts": "timestamptz",
    "details": { "seat_position": 2, "buy_in": 1000 }
  },
  "snapshot": { "...snapshot..." }
}
Rules

uses DB join_table_31() (spends buy-in atomically)

rejects if table not waiting, full, already joined, insufficient chips
5) Start table
POST /v1/tables/{tableId}/start

Response 200
{
  "ok": true,
  "event": {
    "kind": "start",
    "table_id": "uuid",
    "actor": "uuid",
    "server_ts": "timestamptz"
  },
  "snapshot": { "...snapshot..." }
}
Rules

creator-only (or relax later)

requires 4–5 players (DB trigger already enforces)

server deals first hand + widow (calls deal_next_hand_31)

sets tables.status=active and current_turn_player_id=seat0

Economy endpoints (for the meta loop)
6) Get wallet
GET /v1/me/wallet

Response
{
  "ok": true,
  "player_id": "uuid",
  "chips": 12000,
  "shiny": 3,
  "reputation_level": 8,
  "reputation_xp": 40,
  "multiplier": 1.08,
  "next_free_claim_at": "timestamptz"
}
7) Claim free chips (4-hour heartbeat)
POST /v1/me/free-claim

Response
{
  "ok": true,
  "event": {
    "kind": "claim_free",
    "server_ts": "timestamptz",
    "details": { "chips_granted": 5400, "claim_sequence": 6, "prize_pack": true }
  },
  "wallet": { "...updated wallet..." }
}
Implementation notes (how to wire in Next.js)
For POST /tables/:id/action

Your handler should:

auth → viewer_id

call DB: select submit_action_31(tableId, viewer_id, action_type, action_data)

call DB: select get_table_snapshot_31(tableId, viewer_id)

return { ok:true, event: normalize(result), snapshot }

That’s it. No branching.