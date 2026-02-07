import { isAuthError, requireAuth } from "@/lib/auth";
import { createUserClient, supabaseAdmin } from "@/lib/supabase-client";
import { joinTable31, startTable31 } from "@/lib/supabase-functions";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

/**
 * POST /api/tables
 * Create a new table, join all players, and start
 * 
 * Flow:
 * 1. Create table record (admin)
 * 2. Each player joins (calls join_table_31, which deducts buy-in)
 * 3. Creator starts table (calls start_table_31, validates 4-5 players)
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    const { playerId, token } = await requireAuth(req);

    const body = await req.json();
    const { level, player_ids } = body as {
      level: number;
      player_ids: string[];
    };

    // Validate input
    if (!level || level < 1 || level > 5) {
      return Response.json(
        {
          ok: false,
          error: { code: "invalid_request", message: "Invalid table level (1-5)" },
        },
        { status: 400 }
      );
    }

    if (!player_ids || player_ids.length < 4 || player_ids.length > 5) {
      return Response.json(
        {
          ok: false,
          error: {
            code: "insufficient_players",
            message: "Need 4-5 players to create table",
          },
        },
        { status: 400 }
      );
    }

    // Ensure creator is in player list
    if (!player_ids.includes(playerId)) {
      return Response.json(
        {
          ok: false,
          error: { code: "invalid_request", message: "Creator must be in player list" },
        },
        { status: 400 }
      );
    }

    // Step 1: Create table (admin operation)
    const { data: table, error: createError } = await supabaseAdmin
      .from("tables")
      .insert({
        level,
        status: "waiting",
        creator_id: playerId,
      })
      .select()
      .single();

    if (createError || !table) {
      console.error("Failed to create table:", createError);
      return Response.json(
        { ok: false, error: { code: "server_error", message: "Failed to create table" } },
        { status: 500 }
      );
    }

    const tableId = table.id;

    // Step 2: Join all players (each calls join_table_31, which deducts buy-in)
    const userClient = createUserClient(token);

    for (const pid of player_ids) {
      try {
        await joinTable31(userClient, pid, tableId);
      } catch (error) {
        const errorMessage = (error as Error).message;

        // Rollback: delete table and return error
        await supabaseAdmin.from("tables").delete().eq("id", tableId);

        return Response.json(
          {
            ok: false,
            error: {
              code: "join_failed",
              message: `Player ${pid} failed to join: ${errorMessage}`,
            },
          },
          { status: 400 }
        );
      }
    }

    // Step 3: Start table (validates 4-5 players, sets status to 'active')
    try {
      const startedTable = await startTable31(userClient, tableId, playerId);

      return Response.json(
        {
          ok: true,
          table_id: startedTable.id,
          status: startedTable.status,
          level: startedTable.level,
          current_turn_player_id: startedTable.current_turn_player_id,
          started_at: startedTable.started_at,
        },
        { status: 201 }
      );
    } catch (error) {
      const errorMessage = (error as Error).message;

      // Rollback: delete table
      await supabaseAdmin.from("tables").delete().eq("id", tableId);

      return Response.json(
        {
          ok: false,
          error: { code: "start_failed", message: errorMessage },
        },
        { status: 400 }
      );
    }
  } catch (error) {
    if (isAuthError(error)) {
      return Response.json(
        { ok: false, error: { code: "unauthorized", message: "Unauthorized" } },
        { status: 401 }
      );
    }

    console.error("POST /api/tables error:", error);
    return Response.json(
      { ok: false, error: { code: "server_error", message: (error as Error).message } },
      { status: 500 }
    );
  }
}

