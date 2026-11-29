"use client";

import { useEffect, useRef, useState } from "react";
import type { PublicParty } from "@/lib/types";

/* Minimal typings for the official YouTube IFrame Player API. */
type YTPlayer = {
  loadVideoById(id: string): void;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  getPlayerState(): number;
  destroy(): void;
};
type YTNamespace = { Player: new (el: HTMLElement, opts: object) => YTPlayer };
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;
const BUFFERING = 3;

let ytPromise: Promise<YTNamespace> | null = null;
function loadYouTubeApi(): Promise<YTNamespace> {
  if (ytPromise) return ytPromise;
  ytPromise = new Promise((resolve) => {
    if (window.YT?.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT!);
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    document.head.appendChild(s);
  });
  return ytPromise;
}

type Props = {
  party: PublicParty;
  started: boolean;
  onStart: () => void;
  /** Send a host action to the server. */
  act: (body: object) => void;
  onNotice: (msg: string) => void;
  idle: React.ReactNode;
};

/**
 * The official embedded YouTube player, kept fully visible (no overlays while a
 * video plays, no hidden/audio-only tricks). If this browser is signed in to a
 * YouTube Premium account, YouTube serves it ad-free.
 */
export function HostPlayer({ party, started, onStart, act, onNotice, idle }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const [ready, setReady] = useState(false);
  const loadedRef = useRef<string | null>(null);
  const lastPausedRef = useRef<boolean | null>(null);
  const partyRef = useRef(party);
  partyRef.current = party;

  // Latest-callback refs so the player's event handlers never go stale.
  const handlers = useRef({
    state: (_s: number) => {},
    error: (_c: number) => {},
  });
  handlers.current.state = (s: number) => {
    const p = partyRef.current;
    if (!loadedRef.current) return;
    if (s === ENDED) act({ action: "advance", from: loadedRef.current });
    else if (s === PLAYING && p.paused) {
      lastPausedRef.current = false;
      act({ action: "setPaused", paused: false });
    } else if (s === PAUSED && !p.paused) {
      lastPausedRef.current = true;
      act({ action: "setPaused", paused: true });
    }
  };
  handlers.current.error = (code: number) => {
    const from = loadedRef.current;
    if (!from) return;
    onNotice(
      code === 101 || code === 150
        ? "Skipped a song whose owner blocks playback outside YouTube."
        : "Skipped a song that wouldn't play.",
    );
    setTimeout(() => act({ action: "advance", from }), 1200);
  };

  useEffect(() => {
    let cancelled = false;
    let player: YTPlayer | null = null;
    loadYouTubeApi().then((YT) => {
      if (cancelled || !mountRef.current) return;
      const el = document.createElement("div");
      mountRef.current.appendChild(el);
      player = new YT.Player(el, {
        width: "100%",
        height: "100%",
        host: "https://www.youtube.com",
        playerVars: { autoplay: 1, playsinline: 1, rel: 0, origin: window.location.origin },
        events: {
          onReady: () => {
            if (cancelled) return;
            playerRef.current = player;
            setReady(true);
          },
          onStateChange: (e: { data: number }) => handlers.current.state(e.data),
          onError: (e: { data: number }) => handlers.current.error(e.data),
        },
      });
    });
    return () => {
      cancelled = true;
      playerRef.current = null;
      try {
        player?.destroy();
      } catch {
        /* already gone */
      }
      if (mountRef.current) mountRef.current.innerHTML = "";
    };
  }, []);

  const np = party.nowPlaying;

  // Keep the player in sync with the shared party state.
  useEffect(() => {
    const pl = playerRef.current;
    if (!ready || !started || !pl) return;
    const id = np?.id ?? null;
    if (id !== loadedRef.current) {
      loadedRef.current = id;
      lastPausedRef.current = party.paused;
      if (np) pl.loadVideoById(np.videoId);
      else pl.stopVideo();
      return;
    }
    if (!np || lastPausedRef.current === party.paused) return;
    lastPausedRef.current = party.paused;
    const st = pl.getPlayerState();
    if (party.paused && (st === PLAYING || st === BUFFERING)) pl.pauseVideo();
    else if (!party.paused && st !== PLAYING) pl.playVideo();
  }, [ready, started, np, party.paused]);

  // Load the first video inside the click handler so autoplay-with-sound is allowed.
  function start() {
    const pl = playerRef.current;
    if (pl && np) {
      loadedRef.current = np.id;
      lastPausedRef.current = party.paused;
      pl.loadVideoById(np.videoId);
    }
    onStart();
  }

  return (
    <div className="player">
      <div ref={mountRef} className="player-frame" />
      {!started ? (
        <div className="player-overlay">
          <button className="btn btn-start" onClick={start} disabled={!ready}>
            {ready ? "▶ Start the party" : "Loading player…"}
          </button>
          <p className="hint">
            One click so the browser allows sound. Sign in to YouTube Premium in this browser for ad-free playback.
          </p>
        </div>
      ) : !np ? (
        <div className="player-overlay player-idle">{idle}</div>
      ) : null}
    </div>
  );
}
