import { describe, expect, it } from "vitest";
import { cleanChannel, formatDuration, looksLikeLink, parseVideoId, videoScore } from "@/lib/youtube";

describe("parseVideoId", () => {
  it.each([
    ["dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=abc123", "dQw4w9WgXcQ"],
    ["https://m.youtube.com/watch?v=dQw4w9WgXcQ&list=RD", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?si=xyz", "dQw4w9WgXcQ"],
    ["youtu.be/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["  https://youtu.be/dQw4w9WgXcQ  ", "dQw4w9WgXcQ"],
  ])("extracts the id from %s", (input, id) => {
    expect(parseVideoId(input)).toBe(id);
  });

  it.each([
    "",
    "never gonna give you up",
    "https://vimeo.com/123456",
    "https://www.youtube.com/watch?v=short",
    "https://evil.com/watch?v=dQw4w9WgXcQ",
    "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com/playlist?list=PL123",
  ])("rejects %j", (input) => {
    expect(parseVideoId(input)).toBeNull();
  });
});

describe("looksLikeLink", () => {
  it("spots links and ignores plain search text", () => {
    expect(looksLikeLink("https://youtu.be/x")).toBe(true);
    expect(looksLikeLink("music.youtube.com/watch")).toBe(true);
    expect(looksLikeLink("pink pony club")).toBe(false);
  });
});

describe("cleanChannel", () => {
  it("strips auto-generated suffixes", () => {
    expect(cleanChannel("Chappell Roan - Topic")).toBe("Chappell Roan");
    expect(cleanChannel("ChappellRoanVEVO")).toBe("ChappellRoan");
    expect(cleanChannel("Queen Official")).toBe("Queen Official");
  });
});

describe("formatDuration", () => {
  it("formats m:ss and h:mm:ss", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(undefined)).toBe("");
  });
});

describe("videoScore", () => {
  const official = videoScore("Chappell Roan - Pink Pony Club (Official Music Video)", "ChappellRoanVEVO", "");
  const topic = videoScore("Pink Pony Club", "Chappell Roan - Topic", "Provided to YouTube by Island Records");
  const lyrics = videoScore("Chappell Roan - Pink Pony Club (Lyrics)", "7clouds", "");
  const cover = videoScore("Pink Pony Club (acoustic cover)", "Some Singer", "");
  const plain = videoScore("Chappell Roan - Pink Pony Club", "Some Channel", "");

  it("ranks the official video above everything else", () => {
    expect(official).toBeGreaterThan(plain);
    expect(official).toBeGreaterThan(lyrics);
    expect(official).toBeGreaterThan(topic);
  });

  it("ranks still-image art tracks, lyric videos and covers below a plain upload", () => {
    expect(topic).toBeLessThan(plain);
    expect(lyrics).toBeLessThan(plain);
    expect(cover).toBeLessThan(plain);
  });

  it("detects art tracks by their auto-generated description alone", () => {
    expect(videoScore("Song", "Artist", "Provided to YouTube by Label")).toBeLessThan(videoScore("Song", "Artist", ""));
  });
});
