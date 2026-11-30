import "server-only";
import { kv, withLock } from "./store";
import { clientIp, isPrivate, netKey } from "./net";
import type { Party, PublicParty, Track } from "./types";

const TTL_SEC = 60 * 60 * 24 * 2; // parties evaporate 2 days after the last change
const HISTORY_MAX = 25;
export const QUEUE_MAX = 300;
export const PER_GUEST_MAX = 15;

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ"; // no I/L/O to avoid mix-ups when typing
const key = (code: string) => `party:${code}`;

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
}

export async function getParty(code: string): Promise<Party | null> {
  return kv.get<Party>(key(normalizeCode(code)));
}

async function save(p: Party) {
  p.updatedAt = Date.now();
  p.version += 1;
  await kv.set(key(p.code), p, TTL_SEC);
}

/** Keep something playing whenever there's anything in the queue. */
export function ensurePlaying(p: Party) {
  if (!p.nowPlaying && p.queue.length) {
    p.nowPlaying = p.queue.shift()!;
    p.paused = false;
  }
}

export function finishCurrent(p: Party) {
  if (p.nowPlaying) p.history = [p.nowPlaying, ...p.history].slice(0, HISTORY_MAX);
  p.nowPlaying = null;
  ensurePlaying(p);
}

export async function createParty(req: Request): Promise<Party> {
  const ip = clientIp(req);
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
    if (await kv.get(key(code))) continue;
    const now = Date.now();
    const party: Party = {
      code,
      hostToken: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
      version: 0,
      nowPlaying: null,
      queue: [],
      history: [],
      paused: false,
      lock: true,
      obscure: false,
      allowedNets: ip && !isPrivate(ip) ? [netKey(ip)] : [],
    };
    await save(party);
    return party;
  }
  throw new HttpError(503, "Couldn't create a party, try again");
}

/** Atomically load → modify → save a party. */
export async function mutateParty<T>(code: string, fn: (p: Party) => T | Promise<T>): Promise<{ party: Party; result: T }> {
  const c = normalizeCode(code);
  return withLock(c, async () => {
    const p = await kv.get<Party>(key(c));
    if (!p) throw new HttpError(404, "That party has ended or doesn't exist");
    const result = await fn(p);
    await save(p);
    return { party: p, result };
  });
}

export function isHost(p: Party, req: Request): boolean {
  const t = req.headers.get("x-host-token");
  return Boolean(t && t === p.hostToken);
}

/**
 * Loads the party and enforces the "home Wi-Fi only" lock. When the host's own
 * devices show up from a new network address, it's remembered as allowed.
 */
export async function accessParty(code: string, req: Request): Promise<{ party: Party; host: boolean }> {
  let party = await getParty(code);
  if (!party) throw new HttpError(404, "That party has ended or doesn't exist");
  const host = isHost(party, req);
  const ip = clientIp(req);
  const net = ip && !isPrivate(ip) ? netKey(ip) : null;

  if (host) {
    if (net && !party.allowedNets.includes(net)) {
      party = (
        await mutateParty(party.code, (p) => {
          p.allowedNets = [net, ...p.allowedNets.filter((n) => n !== net)].slice(0, 6);
        })
      ).party;
    }
    return { party, host };
  }

  if (party.lock && net && party.allowedNets.length && !party.allowedNets.includes(net)) {
    throw new HttpError(403, "You need to be on the host's Wi-Fi to join this party.", { locked: true });
  }
  return { party, host };
}

/** A queued song with everything that would spoil the guessing game removed. */
function mystery(t: Track): Track {
  return { id: t.id, videoId: "", title: "", channel: "", duration: t.duration, addedBy: "", guestId: "", addedAt: 0, mystery: true };
}

/**
 * What a client is allowed to see. In obscure mode, guests only get the details
 * of their own songs. Everything else is redacted here on the server, so peeking
 * at the network tab doesn't spoil it. Host devices get everything and decide
 * locally how much to show.
 */
export function toPublic(p: Party, host: boolean, req?: Request): PublicParty {
  const { hostToken: _t, allowedNets: _n, ...rest } = p;
  const out: PublicParty = {
    ...rest,
    obscure: Boolean(p.obscure),
    isHost: host,
    searchEnabled: Boolean(process.env.YOUTUBE_API_KEY),
  };
  if (p.obscure && !host) {
    const me = req?.headers.get("x-guest-id") || null;
    out.queue = p.queue.map((t) => (me && t.guestId === me ? t : mystery(t)));
    out.history = [];
    if (p.nowPlaying && p.nowPlaying.guestId !== me) {
      out.nowPlaying = { ...p.nowPlaying, addedBy: "", guestId: "" };
    }
  }
  return out;
}

export function errorResponse(e: unknown): Response {
  if (e instanceof HttpError) return Response.json({ error: e.message, ...e.extra }, { status: e.status });
  console.error(e);
  const msg = e instanceof Error ? e.message : "Something went wrong";
  return Response.json({ error: msg }, { status: 500 });
}

export function cleanName(name: unknown): string {
  const s = typeof name === "string" ? name.replace(/\s+/g, " ").trim().slice(0, 24) : "";
  return s || "Guest";
}
