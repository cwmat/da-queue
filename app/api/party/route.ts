import { createParty, errorResponse, HttpError, toPublic } from "@/lib/party";
import { clientIp } from "@/lib/net";
import { kv } from "@/lib/store";

const MAX_TRIES = 5;
const LOCK_SEC = 15 * 60;

const locked = () =>
  new HttpError(429, "Too many wrong PINs. Try again in 15 minutes.", { needPin: true, locked: true });

/**
 * Start a party. When HOST_PIN is set, each IP gets 5 PIN tries per 15-minute
 * window (the window starts at the first try; a correct PIN resets it).
 */
export async function POST(req: Request) {
  try {
    const pin = process.env.HOST_PIN;
    if (pin) {
      const body = (await req.json().catch(() => ({}))) as { pin?: unknown };
      // The host page first asks without a PIN to find out whether one is needed; that's not a guess.
      if (typeof body.pin !== "string" || !body.pin) throw new HttpError(401, "", { needPin: true });

      // Count the attempt *before* checking it, atomically, so firing many guesses
      // in parallel can't slip extra tries past the limit.
      const failKey = `pinfail:${clientIp(req) || "unknown"}`;
      const n = await kv.incr(failKey, LOCK_SEC);
      if (n > MAX_TRIES) throw locked();
      if (body.pin !== pin) {
        await new Promise((r) => setTimeout(r, 400)); // slow scripted guessing down a bit more
        const left = MAX_TRIES - n;
        throw left > 0
          ? new HttpError(401, `Wrong host PIN. ${left} ${left === 1 ? "try" : "tries"} left.`, { needPin: true })
          : locked();
      }
      await kv.del(failKey);
    }
    const party = await createParty(req);
    return Response.json({ code: party.code, hostToken: party.hostToken, party: toPublic(party, true, req) });
  } catch (e) {
    return errorResponse(e);
  }
}
