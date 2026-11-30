/**
 * Exercises the real route handlers end to end against the in-memory store,
 * with YouTube's oEmbed endpoint stubbed out.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createParty } from "@/app/api/party/route";
import { DELETE as deleteParty, GET as getParty } from "@/app/api/party/[code]/route";
import { POST as addSong } from "@/app/api/party/[code]/queue/route";
import { POST as doAction } from "@/app/api/party/[code]/action/route";
import type { PublicParty } from "@/lib/types";

const HOME_IP = "203.0.113.10";

type Opts = { body?: unknown; host?: string; guest?: string; ip?: string };

function req(method: string, { body, host, guest, ip = HOME_IP }: Opts = {}) {
  const headers: Record<string, string> = { "x-forwarded-for": ip };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (host) headers["x-host-token"] = host;
  if (guest) headers["x-guest-id"] = guest;
  return new Request("http://test/api", { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

const ctx = (code: string) => ({ params: Promise.resolve({ code }) });

async function newParty(ip = HOME_IP) {
  const res = await createParty(req("POST", { body: {}, ip }));
  expect(res.status).toBe(200);
  return (await res.json()) as { code: string; hostToken: string };
}

async function add(code: string, videoId: string, guest: string, name = guest, ip = HOME_IP) {
  return addSong(req("POST", { body: { input: `https://youtu.be/${videoId}`, guestId: guest, name }, guest, ip }), ctx(code));
}

async function act(code: string, body: object, host?: string, guest?: string) {
  return doAction(req("POST", { body, host, guest }), ctx(code));
}

const json = async (res: Response) => (await res.json()) as PublicParty & { error?: string };

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const id = new URL(new URL(url).searchParams.get("url")!).searchParams.get("v")!;
      if (id.startsWith("blocked")) return new Response("Unauthorized", { status: 401 });
      return Response.json({ title: `Title ${id}`, author_name: "Artist - Topic" });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("adding songs", () => {
  it("auto-plays the first song and queues the rest, with titles from YouTube", async () => {
    const { code, hostToken } = await newParty();
    const r1 = await add(code, "aaaaaaaaaaa", "g1", "Ann");
    expect(r1.status).toBe(200);
    expect((await r1.json()).position).toBe(0);
    const r2 = await add(code, "bbbbbbbbbbb", "g2", "Bea");
    expect((await r2.json()).position).toBe(1);

    const p = await json(await getParty(req("GET", { host: hostToken }), ctx(code)));
    expect(p.nowPlaying).toMatchObject({ videoId: "aaaaaaaaaaa", title: "Title aaaaaaaaaaa", channel: "Artist", addedBy: "Ann" });
    expect(p.queue.map((t) => t.videoId)).toEqual(["bbbbbbbbbbb"]);
  });

  it("rejects things that aren't YouTube links", async () => {
    const { code } = await newParty();
    const res = await addSong(req("POST", { body: { input: "https://vimeo.com/1", guestId: "g1" } }), ctx(code));
    expect(res.status).toBe(400);
  });

  it("rejects videos that can't be embedded", async () => {
    const { code } = await newParty();
    const res = await add(code, "blocked1234", "g1");
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/outside YouTube/);
  });

  it("caps how many songs one guest can have waiting", async () => {
    const { code } = await newParty();
    for (let i = 0; i < 16; i++) expect((await add(code, `song${String(i).padStart(7, "0")}`, "g1")).status).toBe(200);
    expect((await add(code, "onetoomany1", "g1")).status).toBe(429);
    expect((await add(code, "otherguest1", "g2")).status).toBe(200);
  });
});

describe("host actions", () => {
  async function setup() {
    const party = await newParty();
    for (const [i, id] of ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc", "ddddddddddd"].entries()) {
      await add(party.code, id, `g${i}`);
    }
    return party;
  }

  it("advance is idempotent: a stale skip doesn't skip twice", async () => {
    const { code, hostToken } = await setup();
    const p0 = await json(await getParty(req("GET", { host: hostToken }), ctx(code)));
    const from = p0.nowPlaying!.id;
    const p1 = await json(await act(code, { action: "advance", from }, hostToken));
    expect(p1.nowPlaying?.videoId).toBe("bbbbbbbbbbb");
    const p2 = await json(await act(code, { action: "advance", from }, hostToken));
    expect(p2.nowPlaying?.videoId).toBe("bbbbbbbbbbb");
  });

  it("skipTo jumps to a queued song and drops the ones ahead of it", async () => {
    const { code, hostToken } = await setup();
    const p0 = await json(await getParty(req("GET", { host: hostToken }), ctx(code)));
    const target = p0.queue[2]; // ddddddddddd
    const p1 = await json(await act(code, { action: "skipTo", trackId: target.id }, hostToken));
    expect(p1.nowPlaying?.id).toBe(target.id);
    expect(p1.queue).toEqual([]);
    expect(p1.history.map((t) => t.videoId)).toEqual(["aaaaaaaaaaa"]);
  });

  it("playNext, move, remove and clear reorder the queue", async () => {
    const { code, hostToken } = await setup();
    let p = await json(await getParty(req("GET", { host: hostToken }), ctx(code)));
    const [b, c, d] = p.queue;
    p = await json(await act(code, { action: "playNext", trackId: d.id }, hostToken));
    expect(p.queue.map((t) => t.id)).toEqual([d.id, b.id, c.id]);
    p = await json(await act(code, { action: "move", trackId: d.id, to: 2 }, hostToken));
    expect(p.queue.map((t) => t.id)).toEqual([b.id, c.id, d.id]);
    p = await json(await act(code, { action: "remove", trackId: c.id }, hostToken));
    expect(p.queue.map((t) => t.id)).toEqual([b.id, d.id]);
    p = await json(await act(code, { action: "clear" }, hostToken));
    expect(p.queue).toEqual([]);
  });

  it("toggles pause, lock and obscure mode", async () => {
    const { code, hostToken } = await setup();
    let p = await json(await act(code, { action: "setPaused", paused: true }, hostToken));
    expect(p.paused).toBe(true);
    p = await json(await act(code, { action: "setLock", lock: false }, hostToken));
    expect(p.lock).toBe(false);
    p = await json(await act(code, { action: "setObscure", obscure: true }, hostToken));
    expect(p.obscure).toBe(true);
  });

  it("only lets guests remove their own songs", async () => {
    const { code, hostToken } = await setup();
    const p = await json(await getParty(req("GET", { host: hostToken }), ctx(code)));
    const bea = p.queue[0]; // added by g1
    expect((await act(code, { action: "skipTo", trackId: bea.id }, undefined, "g1")).status).toBe(403);
    expect((await act(code, { action: "clear" }, undefined, "g1")).status).toBe(403);
    expect((await act(code, { action: "remove", trackId: bea.id, guestId: "g2" }, undefined, "g2")).status).toBe(403);
    expect((await act(code, { action: "remove", trackId: bea.id, guestId: "g1" }, undefined, "g1")).status).toBe(200);
  });

  it("a wrong host token is treated as a guest", async () => {
    const { code } = await setup();
    expect((await act(code, { action: "clear" }, "not-the-token")).status).toBe(403);
  });

  it("only the host can end the party", async () => {
    const { code, hostToken } = await setup();
    expect((await deleteParty(req("DELETE"), ctx(code))).status).toBe(403);
    expect((await deleteParty(req("DELETE", { host: hostToken }), ctx(code))).status).toBe(200);
    expect((await getParty(req("GET"), ctx(code))).status).toBe(404);
  });
});

describe("obscure mode over the API", () => {
  it("guests only see their own picks", async () => {
    const { code, hostToken } = await newParty();
    await add(code, "aaaaaaaaaaa", "g1", "Ann");
    await add(code, "bbbbbbbbbbb", "g1", "Ann");
    await add(code, "ccccccccccc", "g2", "Bea");
    await act(code, { action: "setObscure", obscure: true }, hostToken);

    const ann = await json(await getParty(req("GET", { guest: "g1" }), ctx(code)));
    expect(ann.queue.map((t) => t.mystery ?? false)).toEqual([false, true]);
    expect(ann.nowPlaying?.addedBy).toBe("Ann");

    const bea = await json(await getParty(req("GET", { guest: "g2" }), ctx(code)));
    expect(bea.queue.map((t) => t.mystery ?? false)).toEqual([true, false]);
    expect(bea.nowPlaying?.addedBy).toBe("");
  });
});

describe("Wi-Fi only lock", () => {
  it("lets in devices on the host's network and turns others away", async () => {
    const { code, hostToken } = await newParty("198.51.100.1");
    expect((await getParty(req("GET", { ip: "198.51.100.1" }), ctx(code))).status).toBe(200);
    expect((await getParty(req("GET", { ip: "192.168.1.50" }), ctx(code))).status).toBe(200); // LAN / local dev
    const away = await getParty(req("GET", { ip: "8.8.8.8" }), ctx(code));
    expect(away.status).toBe(403);
    expect((await away.json()).locked).toBe(true);
    expect((await add(code, "aaaaaaaaaaa", "g9", "x", "8.8.8.8")).status).toBe(403);

    await act(code, { action: "setLock", lock: false }, hostToken);
    expect((await getParty(req("GET", { ip: "8.8.8.8" }), ctx(code))).status).toBe(200);
  });

  it("remembers new networks the host shows up on", async () => {
    const { code, hostToken } = await newParty("198.51.100.2");
    expect((await getParty(req("GET", { ip: "2601:db8:1:2::9" }), ctx(code))).status).toBe(403);
    await getParty(req("GET", { ip: "2601:db8:1:2::1", host: hostToken }), ctx(code));
    expect((await getParty(req("GET", { ip: "2601:db8:1:2:aaaa::9" }), ctx(code))).status).toBe(200);
  });
});

describe("host PIN lockout", () => {
  const tryPin = (pin: unknown, ip: string) => createParty(req("POST", { body: { pin }, ip }));

  it("requires the PIN when HOST_PIN is set", async () => {
    vi.stubEnv("HOST_PIN", "4321");
    const res = await tryPin(undefined, "192.0.2.1");
    expect(res.status).toBe(401);
    expect((await res.json()).needPin).toBe(true);
    expect((await tryPin("4321", "192.0.2.1")).status).toBe(200);
  });

  it("asking without a PIN doesn't use up a try", async () => {
    vi.stubEnv("HOST_PIN", "4321");
    for (let i = 0; i < 10; i++) await tryPin(undefined, "192.0.2.2");
    expect((await tryPin("4321", "192.0.2.2")).status).toBe(200);
  });

  it("locks an IP out after 5 wrong PINs, even for the right PIN", async () => {
    vi.stubEnv("HOST_PIN", "4321");
    const ip = "192.0.2.3";
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await tryPin("0000", ip)).status);
    expect(statuses).toEqual([401, 401, 401, 401, 429]);
    expect((await tryPin("4321", ip)).status).toBe(429);
    expect((await tryPin("4321", "192.0.2.4")).status).toBe(200); // other IPs unaffected
  });

  it("can't be dodged by guessing in parallel", async () => {
    vi.stubEnv("HOST_PIN", "4321");
    const ip = "192.0.2.5";
    const guesses = Array.from({ length: 20 }, (_, i) => String(1000 + i));
    guesses[15] = "4321"; // the right answer, buried past the limit
    const results = await Promise.all(guesses.map((g) => tryPin(g, ip)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(0);
  });

  it("a correct PIN resets the counter", async () => {
    vi.stubEnv("HOST_PIN", "4321");
    const ip = "192.0.2.6";
    for (let i = 0; i < 4; i++) await tryPin("0000", ip);
    expect((await tryPin("4321", ip)).status).toBe(200);
    for (let i = 0; i < 4; i++) expect((await tryPin("0000", ip)).status).toBe(401);
  });
});
