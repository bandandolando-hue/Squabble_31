import { isAuthError, requireAuth } from "@/lib/auth";
import { getPlayerProfile } from "@/lib/game-db";
import type { MeStatusResponse } from "@/lib/api-types";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

/**
 * GET /api/me/status
 * Get full player profile with currencies and reputation
 */
export async function GET(req: NextRequest): Promise<Response> {
  try {
    const { playerId } = await requireAuth(req);
    const profile = await getPlayerProfile(playerId);

    if (!profile) {
      return Response.json(
        { ok: false, error: { code: "not_found", message: "Player not found" } },
        { status: 404 }
      );
    }

    return Response.json({
      ok: true,
      data: {
        profile: {
          id: profile.id,
          display_name: profile.display_name,
          avatar_url: profile.avatar_url,
          reputation_level: profile.reputation_level,
          reputation_xp: profile.reputation_xp,
          reputation_multiplier: profile.reputation_multiplier,
        },
        currencies: {
          chips: profile.chips,
          shiny: profile.shiny,
        },
      },
    } as MeStatusResponse);
  } catch (error) {
    if (isAuthError(error)) {
      return Response.json(
        { ok: false, error: { code: "unauthorized", message: "Unauthorized" } },
        { status: 401 }
      );
    }

    console.error("GET /api/me/status error:", error);
    return Response.json(
      { ok: false, error: { code: "server_error", message: "Unexpected error" } },
      { status: 500 }
    );
  }
}
