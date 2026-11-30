import { accessParty, errorResponse, HttpError } from "@/lib/party";
import { kv } from "@/lib/store";
import { searchYouTube } from "@/lib/youtube";
import type { SearchResult } from "@/lib/types";

const CACHE_SEC = 60 * 60 * 6;

/** GET /api/search?code=ABCD&q=... — only party members can search, to protect API quota. */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
    const code = url.searchParams.get("code") ?? "";
    await accessParty(code, req);

    const apiKey = process.env.YOUTUBE_API_KEY;
    if (!apiKey) throw new HttpError(501, "Search isn't set up. Paste a YouTube link instead.");
    if (q.length < 2) return Response.json({ results: [] });

    const cacheKey = `search:v3:${q.toLowerCase().replace(/\s+/g, " ")}`;
    const cached = await kv.get<SearchResult[]>(cacheKey);
    if (cached) return Response.json({ results: cached });

    const results = await searchYouTube(q, apiKey);
    await kv.set(cacheKey, results, CACHE_SEC);
    return Response.json({ results });
  } catch (e) {
    return errorResponse(e);
  }
}
