import { describe, expect, it } from "vitest";
import { cleanName, ensurePlaying, finishCurrent, normalizeCode, toPublic } from "@/lib/party";
import type { Party, Track } from "@/lib/types";

const track = (id: string, guestId = "g1", addedBy = "Ann"): Track => ({
  id,
  videoId: `vid${id}`.padEnd(11, "x"),
  title: `Song ${id}`,
  channel: "Artist",
  duration: 200,
  addedBy,
  guestId,
  addedAt: 1,
});

const party = (over: Partial<Party> = {}): Party => ({
  code: "ABCD",
  hostToken: "secret-token",
  createdAt: 0,
  updatedAt: 0,
  version: 1,
  nowPlaying: null,
  queue: [],
  history: [],
  paused: false,
  lock: true,
  obscure: false,
  allowedNets: ["203.0.113.7"],
  ...over,
});

describe("ensurePlaying / finishCurrent", () => {
  it("starts the first queued song when nothing is playing", () => {
    const p = party({ queue: [track("1"), track("2")], paused: true });
    ensurePlaying(p);
    expect(p.nowPlaying?.id).toBe("1");
    expect(p.queue.map((t) => t.id)).toEqual(["2"]);
    expect(p.paused).toBe(false);
  });

  it("leaves a playing song alone", () => {
    const p = party({ nowPlaying: track("0"), queue: [track("1")] });
    ensurePlaying(p);
    expect(p.nowPlaying?.id).toBe("0");
  });

  it("moves the current song to history and plays the next", () => {
    const p = party({ nowPlaying: track("0"), queue: [track("1")] });
    finishCurrent(p);
    expect(p.history.map((t) => t.id)).toEqual(["0"]);
    expect(p.nowPlaying?.id).toBe("1");
    finishCurrent(p);
    expect(p.nowPlaying).toBeNull();
    expect(p.history.map((t) => t.id)).toEqual(["1", "0"]);
  });
});

describe("toPublic", () => {
  it("never leaks the host token or allowed networks", () => {
    const out = toPublic(party(), false) as unknown as Record<string, unknown>;
    expect(out.hostToken).toBeUndefined();
    expect(out.allowedNets).toBeUndefined();
  });

  it("shows everything when obscure mode is off", () => {
    const p = party({ nowPlaying: track("0", "g2", "Bea"), queue: [track("1", "g2", "Bea")] });
    const out = toPublic(p, false, new Request("http://x", { headers: { "x-guest-id": "g1" } }));
    expect(out.queue[0].title).toBe("Song 1");
    expect(out.nowPlaying?.addedBy).toBe("Bea");
  });

  describe("obscure mode", () => {
    const p = party({
      obscure: true,
      nowPlaying: track("0", "g2", "Bea"),
      queue: [track("1", "g1", "Ann"), track("2", "g2", "Bea")],
      history: [track("h", "g2", "Bea")],
    });
    const asGuest = (id?: string) =>
      toPublic(p, false, new Request("http://x", { headers: id ? { "x-guest-id": id } : {} }));

    it("redacts other people's songs but keeps your own", () => {
      const out = asGuest("g1");
      expect(out.queue[0]).toMatchObject({ title: "Song 1", addedBy: "Ann" });
      expect(out.queue[0].mystery).toBeUndefined();
      expect(out.queue[1]).toMatchObject({ title: "", videoId: "", addedBy: "", guestId: "", mystery: true });
      expect(out.queue[1].duration).toBe(200);
      expect(out.history).toEqual([]);
    });

    it("hides who queued the current song unless it's yours", () => {
      expect(asGuest("g1").nowPlaying).toMatchObject({ title: "Song 0", addedBy: "" });
      expect(asGuest("g2").nowPlaying?.addedBy).toBe("Bea");
    });

    it("redacts everything for a guest with no id", () => {
      expect(asGuest().queue.every((t) => t.mystery)).toBe(true);
    });

    it("gives the host full data", () => {
      const out = toPublic(p, true);
      expect(out.queue.map((t) => t.title)).toEqual(["Song 1", "Song 2"]);
      expect(out.nowPlaying?.addedBy).toBe("Bea");
    });

    it("does not modify the stored party", () => {
      asGuest("g1");
      expect(p.queue[1].title).toBe("Song 2");
      expect(p.nowPlaying?.addedBy).toBe("Bea");
    });
  });
});

describe("normalizeCode / cleanName", () => {
  it("normalizes party codes", () => {
    expect(normalizeCode("ab-cd!")).toBe("ABCD");
    expect(normalizeCode("abcdef")).toBe("ABCD");
  });

  it("cleans display names", () => {
    expect(cleanName("  Sam   the  Man ")).toBe("Sam the Man");
    expect(cleanName("")).toBe("Guest");
    expect(cleanName(42)).toBe("Guest");
    expect(cleanName("x".repeat(50))).toHaveLength(24);
  });
});
