import { isAuthError, requireAuth } from "@/lib/auth";
import { getPlayerProfile } from "@/lib/game-db";
import type { MeResponse } from "@/lib/api-types";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

/**
 * GET /api/me
 * Get basic player profile (display name, avatar)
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
        id: profile.id,
        display_name: profile.display_name,
        avatar_url: profile.avatar_url,
      },
    } as MeResponse);
  } catch (error) {
    if (isAuthError(error)) {
      return Response.json(
        { ok: false, error: { code: "unauthorized", message: "Unauthorized" } },
        { status: 401 }
      );
    }

    console.error("GET /api/me error:", error);
    return Response.json(
      { ok: false, error: { code: "server_error", message: "Unexpected error" } },
      { status: 500 }
    );
  }
}
