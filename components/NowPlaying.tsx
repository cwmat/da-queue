"use client";

import type { Track } from "@/lib/types";
import { formatDuration, thumbUrl } from "@/lib/youtube";
import { Eq } from "./Backdrop";

type Props = {
  track: Track | null;
  paused: boolean;
  host?: boolean;
  /** Obscure mode: don't reveal who queued this song. */
  hideBy?: boolean;
  onTogglePause?: () => void;
  onSkip?: () => void;
};

export function NowPlaying({ track, paused, host, hideBy, onTogglePause, onSkip }: Props) {
  if (!track) {
    return (
      <section className="card now now-idle">
        <div className="label">Now playing</div>
        <p className="now-empty">Silence. Be the hero, add a song.</p>
      </section>
    );
  }
  return (
    <section className="card now">
      <img className="now-art" src={thumbUrl(track.videoId)} alt="" />
      <div className="now-meta">
        <div className="label">
          <Eq paused={paused} /> {paused ? "Paused" : "Now playing"}
        </div>
        <div className="now-title">{track.title}</div>
        <div className="now-sub">
          {track.channel}
          {track.duration ? ` · ${formatDuration(track.duration)}` : ""}
        </div>
        <div className="now-by">queued by {hideBy || !track.addedBy ? "???" : track.addedBy}</div>
        {host ? (
          <div className="now-controls">
            <button className="btn btn-ghost" onClick={onTogglePause}>
              {paused ? "▶ Play" : "❚❚ Pause"}
            </button>
            <button className="btn btn-ghost" onClick={onSkip}>
              ⏭ Skip
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
