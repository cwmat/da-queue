import type { SearchResult } from "./types";

const ID_RE = /^[\w-]{11}$/;

/** Pull the video id out of a YouTube / YouTube Music link (or a bare id). */
export function parseVideoId(input: string): string | null {
  const s = input.trim();
  if (ID_RE.test(s)) return s;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
    if (host === "youtu.be") {
      const id = u.pathname.slice(1).split("/")[0];
      return ID_RE.test(id) ? id : null;
    }
    if (host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtube-nocookie.com") {
      const v = u.searchParams.get("v");
      if (v && ID_RE.test(v)) return v;
      const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/);
      if (m) return m[1];
    }
  } catch {
    /* not a URL */
  }
  return null;
}

export const looksLikeLink = (s: string) => /youtu\.?be|youtube\.com|^https?:\/\//i.test(s.trim());

export function cleanChannel(name: string): string {
  return name.replace(/\s+-\s+Topic$/i, "").replace(/VEVO$/, "");
}

export const thumbUrl = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

export function formatDuration(sec?: number): string {
  if (!sec && sec !== 0) return "";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

/* ---------- server-side helpers (official endpoints only) ---------- */

/**
 * Title + channel via YouTube's public oEmbed endpoint (no API key, no quota).
 * oEmbed refuses videos whose owners disabled embedding, which is exactly the
 * set we can't play anyway.
 */
export async function lookupVideo(videoId: string): Promise<{ title: string; channel: string }> {
  const target = `https://www.youtube.com/watch?v=${videoId}`;
  const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(target)}`, {
    next: { revalidate: 86400 },
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error("The owner doesn't allow this video to play outside YouTube. Try another version.");
  }
  if (!res.ok) throw new Error("Couldn't find that video");
  const j = (await res.json()) as { title?: string; author_name?: string };
  return { title: j.title ?? "Unknown title", channel: cleanChannel(j.author_name ?? "") };
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function isoDuration(iso: string): number | undefined {
  const m = iso.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return undefined;
  const [, d, h, mi, s] = m.map((x) => Number(x || 0));
  return d * 86400 + h * 3600 + mi * 60 + s;
}

/** YouTube Data API v3 search, limited to embeddable music videos. ~101 quota units per call. */
export async function searchYouTube(q: string, key: string): Promise<SearchResult[]> {
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    videoEmbeddable: "true",
    videoSyndicated: "true",
    videoCategoryId: "10",
    maxResults: "15",
    q,
    key,
  });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, { cache: "no-store" });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { errors?: { reason?: string }[] } } | null;
    const reason = body?.error?.errors?.[0]?.reason;
    throw new Error(
      reason === "quotaExceeded"
        ? "Search is tapped out for today. Paste a YouTube link instead!"
        : "Search failed. Paste a YouTube link instead.",
    );
  }
  type Item = { id: { videoId: string }; snippet: { title: string; channelTitle: string } };
  const j = (await res.json()) as { items?: Item[] };
  const results: SearchResult[] = (j.items ?? []).map((it) => ({
    videoId: it.id.videoId,
    title: decodeEntities(it.snippet.title),
    channel: cleanChannel(decodeEntities(it.snippet.channelTitle)),
  }));
  if (results.length) {
    const ids = results.map((r) => r.videoId).join(",");
    const dres = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${ids}&key=${encodeURIComponent(key)}`,
      { cache: "no-store" },
    ).catch(() => null);
    if (dres?.ok) {
      const dj = (await dres.json()) as { items?: { id: string; contentDetails: { duration: string } }[] };
      const map = new Map((dj.items ?? []).map((i) => [i.id, isoDuration(i.contentDetails.duration)]));
      for (const r of results) r.duration = map.get(r.videoId);
    }
  }
  return results;
}
