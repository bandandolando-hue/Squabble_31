import { isAuthError, requireAuth } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase-client";
import {
  getTableSnapshot31,
  submitAction31,
  type ActionType,
} from "@/lib/supabase-functions";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

/**
 * GET /api/tables/:id
 * Get table state (visible cards for viewer, RLS-aware)
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { playerId, token } = await requireAuth(req);
    const { id: tableId } = await params;

    // Create user-scoped Supabase client (respects RLS)
    const supabase = createUserClient(token);

    // Call SQL function: get_table_snapshot_31
    const snapshot = await getTableSnapshot31(supabase, tableId, playerId);

    return Response.json(snapshot);
  } catch (error) {
    if (isAuthError(error)) {
      return Response.json(
        { ok: false, error: { code: "unauthorized", message: "Unauthorized" } },
        { status: 401 }
      );
    }

    console.error("GET /api/tables/:id error:", error);
    return Response.json(
      { ok: false, error: { code: "server_error", message: (error as Error).message } },
      { status: 500 }
    );
  }
}


/**
 * POST /api/tables/:id
 * Submit a turn action (draw, swap, pass, knock, otg, declare_trips)
 * 
 * All validation and logic handled by SQL function: submit_action_31
 * Returns either:
 * - Action acknowledgment (if hand continues)
 * - Full resolve result (if natural_31 or knock completion triggers auto-resolve)
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { playerId, token } = await requireAuth(req);
    const { id: tableId } = await params;

    const body = await req.json();
    const { action, action_data } = body as {
      action: ActionType;
      action_data?: { replace_index?: number; give_index?: number };
    };

    // Validate action type
    const validActions: ActionType[] = ["pass", "draw", "swap", "knock", "otg", "declare_trips"];
    if (!validActions.includes(action)) {
      return Response.json(
        {
          ok: false,
          error: { code: "invalid_action", message: `Invalid action: ${action}` },
        },
        { status: 400 }
      );
    }

    // Create user-scoped Supabase client
    const supabase = createUserClient(token);

    // Call SQL function: submit_action_31
    // This handles ALL game logic:
    // - Turn validation
    // - Card operations (draw/swap)
    // - Natural 31 auto-resolve
    // - Knock completion auto-resolve
    // - Penalty application
    // - Next hand dealing
    const result = await submitAction31(
      supabase,
      tableId,
      playerId,
      action,
      action_data || {}
    );

    return Response.json(result);
  } catch (error) {
    if (isAuthError(error)) {
      return Response.json(
        { ok: false, error: { code: "unauthorized", message: "Unauthorized" } },
        { status: 401 }
      );
    }

    const errorMessage = (error as Error).message;

    // Map SQL exceptions to HTTP status codes
    if (errorMessage.includes("not_your_turn")) {
      return Response.json(
        { ok: false, error: { code: "not_your_turn", message: errorMessage } },
        { status: 403 }
      );
    }

    if (errorMessage.includes("table_not_found")) {
      return Response.json(
        { ok: false, error: { code: "not_found", message: errorMessage } },
        { status: 404 }
      );
    }

    if (errorMessage.includes("player_not_active_at_table")) {
      return Response.json(
        { ok: false, error: { code: "unauthorized", message: errorMessage } },
        { status: 403 }
      );
    }

    if (errorMessage.includes("invalid_phase") || errorMessage.includes("replace_index")) {
      return Response.json(
        { ok: false, error: { code: "invalid_action", message: errorMessage } },
        { status: 400 }
      );
    }

    console.error("POST /api/tables/:id error:", error);
    return Response.json(
      { ok: false, error: { code: "server_error", message: errorMessage } },
      { status: 500 }
    );
  }
}

