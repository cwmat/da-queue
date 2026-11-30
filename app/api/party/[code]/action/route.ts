import { accessParty, errorResponse, finishCurrent, HttpError, mutateParty, toPublic } from "@/lib/party";
import type { GuestAction, HostAction, Party } from "@/lib/types";

function find(p: Party, trackId: unknown): number {
  const i = p.queue.findIndex((t) => t.id === trackId);
  if (i < 0) throw new HttpError(404, "That song isn't in the queue anymore");
  return i;
}

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const { host } = await accessParty(code, req);
    const body = (await req.json().catch(() => ({}))) as HostAction | GuestAction;

    const { party } = await mutateParty(code, (p) => {
      if (!host) {
        // Guests can only pull their own songs.
        if (body.action !== "remove") throw new HttpError(403, "Only the host can do that");
        const i = find(p, body.trackId);
        if (p.queue[i].guestId !== (body as GuestAction).guestId) {
          throw new HttpError(403, "You can only remove songs you added");
        }
        p.queue.splice(i, 1);
        return;
      }

      switch (body.action) {
        case "advance":
          // Idempotent: only advance if the caller is talking about the current song,
          // so a double-tap on skip or two host tabs can't skip twice.
          if ((p.nowPlaying?.id ?? null) === body.from) finishCurrent(p);
          break;
        case "setPaused":
          p.paused = Boolean(body.paused);
          break;
        case "remove":
          p.queue.splice(find(p, body.trackId), 1);
          break;
        case "playNext": {
          const [t] = p.queue.splice(find(p, body.trackId), 1);
          p.queue.unshift(t);
          break;
        }
        case "skipTo": {
          // Jump straight to a queued song: the current song and every song
          // ahead of the target are dropped.
          const i = find(p, body.trackId);
          p.queue.splice(0, i);
          finishCurrent(p);
          break;
        }
        case "setObscure":
          p.obscure = Boolean(body.obscure);
          break;
        case "move": {
          const [t] = p.queue.splice(find(p, body.trackId), 1);
          const to = Math.max(0, Math.min(p.queue.length, Math.floor(Number(body.to) || 0)));
          p.queue.splice(to, 0, t);
          break;
        }
        case "clear":
          p.queue = [];
          break;
        case "setLock":
          p.lock = Boolean(body.lock);
          break;
        default:
          throw new HttpError(400, "Unknown action");
      }
    });

    return Response.json(toPublic(party, host, req));
  } catch (e) {
    return errorResponse(e);
  }
}
