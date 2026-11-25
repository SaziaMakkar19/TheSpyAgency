/**
 * GET /api/render/listing?mls=R3022031 — lightweight listing metadata:
 * { mlsNo, status, photos, agentName, brokerage, demo }.
 *
 * The AI Lab canvas uses this to verify a dossier's MLS number against the
 * live Bridge feed before rendering the "✓ MLS #… · Verified Active · date"
 * badge and the "Listed by:" credit chip (DESIGN §3.1 — badge renders ONLY
 * for a verified listing; mirrors the locked-layer badge logic). Deliberately
 * separate from /api/render/copy so a liveness check never pays for AI copy
 * generation.
 */
import { type NextRequest } from "next/server";
import {
  lookupListing,
  getSampleListing,
  isDemoMode,
  ListingNotFoundError,
} from "@/lib/bridge/client";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const mlsNo = (req.nextUrl.searchParams.get("mls") || "").trim();
  if (!mlsNo) return Response.json({ error: "mls is required" }, { status: 400 });

  try {
    const brief =
      mlsNo.toLowerCase() === "sample" ? getSampleListing() : await lookupListing(mlsNo);
    return Response.json({
      mlsNo: brief.mlsNo,
      status: brief.status,
      photos: brief.photos,
      agentName: brief.agentName,
      brokerage: brief.brokerage,
      demo: mlsNo.toLowerCase() === "sample" || isDemoMode(),
    });
  } catch (err) {
    if (err instanceof ListingNotFoundError) {
      return Response.json({ error: "Listing not found" }, { status: 404 });
    }
    console.error("Listing metadata lookup failed:", err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Lookup failed" },
      { status: 500 },
    );
  }
}
