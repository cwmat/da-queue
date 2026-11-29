"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError, type Me } from "@/lib/client";
import type { PublicParty, SearchResult } from "@/lib/types";
import { formatDuration, looksLikeLink, parseVideoId, thumbUrl } from "@/lib/youtube";

type Props = {
  code: string;
  me: Me;
  hostToken: string | null;
  searchEnabled: boolean;
  onAdded: (party: PublicParty, position: number, title: string) => void;
  onError: (msg: string) => void;
};

export function AddSongs({ code, me, hostToken, searchEnabled, onAdded, onError }: Props) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [searchError, setSearchError] = useState("");
  const lastQuery = useRef("");

  const linkId = parseVideoId(q);
  const isLink = Boolean(linkId) || looksLikeLink(q);

  async function runSearch(query: string) {
    const trimmed = query.trim();
    if (!searchEnabled || trimmed.length < 2 || trimmed === lastQuery.current) return;
    lastQuery.current = trimmed;
    setSearching(true);
    setSearchError("");
    try {
      const r = await api<{ results: SearchResult[] }>(
        `/api/search?code=${code}&q=${encodeURIComponent(trimmed)}`,
        { hostToken },
      );
      if (lastQuery.current === trimmed) setResults(r.results);
    } catch (e) {
      setSearchError(e instanceof ApiError ? e.message : "Search failed");
      setResults([]);
    } finally {
      setSearching(false);
    }
  }

  // Search as you type (debounced) — skip when the input is a link.
  useEffect(() => {
    if (!searchEnabled || isLink) return;
    const t = setTimeout(() => runSearch(q), 550);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, searchEnabled, isLink]);

  async function add(input: string, key: string, duration?: number) {
    setAdding(key);
    try {
      const r = await api<{ party: PublicParty; position: number; track: { title: string } }>(
        `/api/party/${code}/queue`,
        { body: { input, name: me.name, guestId: me.guestId, duration }, hostToken },
      );
      setAdded((s) => new Set(s).add(key));
      onAdded(r.party, r.position, r.track.title);
      if (key === "link") setQ("");
    } catch (e) {
      onError(e instanceof ApiError ? e.message : "Couldn't add that song");
    } finally {
      setAdding(null);
    }
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setQ(text.trim());
    } catch {
      onError("Couldn't read your clipboard. Long-press the box and paste instead.");
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (linkId) add(q, "link");
    else if (isLink) onError("That link doesn't point to a YouTube video");
    else runSearch(q);
  }

  return (
    <section className="add">
      <form className="search" onSubmit={onSubmit}>
        <input
          className="input"
          type="search"
          inputMode="search"
          enterKeyHint={linkId ? "go" : "search"}
          placeholder={searchEnabled ? "Search or paste a link" : "Paste a YouTube link"}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />
        {q ? (
          <button type="button" className="icon-btn search-clear" aria-label="Clear" onClick={() => setQ("")}>
            ✕
          </button>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm" onClick={paste}>
            Paste
          </button>
        )}
      </form>

      {linkId ? (
        <div className="result result-link">
          <img className="qthumb" src={thumbUrl(linkId)} alt="" />
          <div className="qmeta">
            <div className="qtitle">Add this link</div>
            <div className="qsub">youtube.com/watch?v={linkId}</div>
          </div>
          <button className="btn btn-acid btn-sm" disabled={adding === "link"} onClick={() => add(q, "link")}>
            {adding === "link" ? "…" : "+ Add"}
          </button>
        </div>
      ) : null}

      {!searchEnabled && !q ? (
        <p className="hint">
          In the YouTube Music or YouTube app, tap <b>Share → Copy link</b>, then come back and hit <b>Paste</b>.
        </p>
      ) : null}

      {searchError ? <p className="hint hint-warn">{searchError}</p> : null}
      {searching && !results.length ? <p className="hint">Searching…</p> : null}

      {!isLink && results.length ? (
        <>
          <ul className="results">
            {results.map((r) => {
              const done = added.has(r.videoId);
              return (
                <li key={r.videoId} className="result">
                  <img className="qthumb" src={thumbUrl(r.videoId)} alt="" loading="lazy" />
                  <div className="qmeta">
                    <div className="qtitle" title={r.title}>
                      {r.title}
                    </div>
                    <div className="qsub">
                      {r.channel}
                      {r.duration ? ` · ${formatDuration(r.duration)}` : ""}
                    </div>
                  </div>
                  <button
                    className={`btn btn-sm ${done ? "btn-done" : "btn-acid"}`}
                    disabled={adding === r.videoId}
                    onClick={() => add(r.videoId, r.videoId, r.duration)}
                  >
                    {adding === r.videoId ? "…" : done ? "✓ Again" : "+ Add"}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="hint hint-tiny">Results from YouTube</p>
        </>
      ) : null}
    </section>
  );
}
