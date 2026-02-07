import { isAuthError, requireAuth } from "@/lib/auth";
import {
  getPlayerCurrencies,
  getLastFreeChipClaim,
  getClaimSequence,
  recordFreeChipClaim,
  addChips,
  getPlayerProfile,
} from "@/lib/game-db";
import type { ClaimFreeChipsResponse } from "@/lib/api-types";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

const BASE_FREE_CHIPS = 5_000;
const CLAIM_INTERVAL_HOURS = 4;
const PRIZE_PACK_THRESHOLD = 6;
const PRIZE_PACK_CHIPS = 10_000;

/**
 * POST /api/me/claim-free-chips
 * Claim 5,000 base chips every 4 hours (with reputation multiplier)
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    const { playerId } = await requireAuth(req);

    // Get player profile for reputation multiplier
    const profile = await getPlayerProfile(playerId);
    if (!profile) {
      return Response.json(
        { ok: false, error: { code: "not_found", message: "Player not found" } },
        { status: 404 }
      );
    }

    // Check if can claim (4h interval)
    const lastClaim = await getLastFreeChipClaim(playerId);
    const now = new Date();

    if (lastClaim) {
      const lastClaimTime = new Date(lastClaim.claimed_at);
      const hoursSinceLastClaim =
        (now.getTime() - lastClaimTime.getTime()) / (1000 * 60 * 60);

      if (hoursSinceLastClaim < CLAIM_INTERVAL_HOURS) {
        const nextClaimTime = new Date(
          lastClaimTime.getTime() + CLAIM_INTERVAL_HOURS * 60 * 60 * 1000
        );
        return Response.json(
          {
            ok: false,
            error: {
              code: "too_soon",
              message: `Can claim again at ${nextClaimTime.toISOString()}`,
            },
          },
          { status: 429 }
        );
      }
    }

    // Get next claim sequence
    const currentSequence = await getClaimSequence(playerId);
    const nextSequence = currentSequence + 1;

    // Calculate chips with reputation multiplier
    const reputationMultiplier =
      1.0 + Math.min(profile.reputation_level / 100, 1.0);
    const baseChips = Math.floor(BASE_FREE_CHIPS * reputationMultiplier);

    // Check if prize pack should be awarded
    const isPrizePack = nextSequence % PRIZE_PACK_THRESHOLD === 0;
    const totalChipsGranted = isPrizePack ? baseChips + PRIZE_PACK_CHIPS : baseChips;

    // Record claim
    await recordFreeChipClaim(playerId, totalChipsGranted, nextSequence);

    // Add chips to player
    await addChips(playerId, totalChipsGranted);

    // Calculate next claim time
    const nextClaimAt = new Date(now.getTime() + CLAIM_INTERVAL_HOURS * 60 * 60 * 1000);

    return Response.json({
      ok: true,
      data: {
        chips_granted: totalChipsGranted,
        claim_sequence: nextSequence,
        next_claim_at: nextClaimAt.toISOString(),
        prize_pack_awarded: isPrizePack,
      },
    } as ClaimFreeChipsResponse);
  } catch (error) {
    if (isAuthError(error)) {
      return Response.json(
        { ok: false, error: { code: "unauthorized", message: "Unauthorized" } },
        { status: 401 }
      );
    }

    console.error("POST /api/me/claim-free-chips error:", error);
    return Response.json(
      { ok: false, error: { code: "server_error", message: "Unexpected error" } },
      { status: 500 }
    );
  }
}
