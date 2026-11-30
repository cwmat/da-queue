import {
  accessParty,
  cleanName,
  ensurePlaying,
  errorResponse,
  HttpError,
  mutateParty,
  PER_GUEST_MAX,
  QUEUE_MAX,
  toPublic,
} from "@/lib/party";
import { lookupVideo, parseVideoId } from "@/lib/youtube";
import type { Track } from "@/lib/types";

type Body = { input?: string; name?: string; guestId?: string; duration?: number };

/** Add a song. Accepts a YouTube / YouTube Music link or a video id. */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const { host } = await accessParty(code, req);
    const body = (await req.json().catch(() => ({}))) as Body;

    const videoId = parseVideoId(String(body.input ?? ""));
    if (!videoId) throw new HttpError(400, "That doesn't look like a YouTube link");
    const guestId = typeof body.guestId === "string" ? body.guestId.slice(0, 64) : "anon";

    // Title/channel come from YouTube itself, never from the client.
    const meta = await lookupVideo(videoId);
    const duration =
      typeof body.duration === "number" && body.duration > 0 && body.duration < 86400 ? body.duration : undefined;

    const { party, result } = await mutateParty(code, (p) => {
      if (p.queue.length >= QUEUE_MAX) throw new HttpError(429, "The queue is full!");
      const mine = p.queue.filter((t) => t.guestId === guestId).length;
      if (!host && mine >= PER_GUEST_MAX) {
        throw new HttpError(429, `You've got ${mine} songs waiting. Let a few play first!`);
      }
      const track: Track = {
        id: crypto.randomUUID(),
        videoId,
        title: meta.title,
        channel: meta.channel,
        duration,
        addedBy: cleanName(body.name),
        guestId,
        addedAt: Date.now(),
      };
      p.queue.push(track);
      ensurePlaying(p);
      const position = p.nowPlaying?.id === track.id ? 0 : p.queue.findIndex((t) => t.id === track.id) + 1;
      return { track, position };
    });

    return Response.json({ ...result, party: toPublic(party, host, req) });
  } catch (e) {
    return errorResponse(e);
  }
}
