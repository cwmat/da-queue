"use client";

import type { Track } from "@/lib/types";
import { formatDuration, thumbUrl } from "@/lib/youtube";

export type QueueAction =
  | { action: "remove"; trackId: string }
  | { action: "playNext"; trackId: string }
  | { action: "move"; trackId: string; to: number };

type Props = {
  tracks: Track[];
  host: boolean;
  guestId?: string;
  onAction: (a: QueueAction) => void;
  empty?: React.ReactNode;
};

export function QueueList({ tracks, host, guestId, onAction, empty }: Props) {
  if (!tracks.length) return <div className="empty">{empty ?? "Nothing queued yet."}</div>;
  return (
    <ol className="queue">
      {tracks.map((t, i) => {
        const mine = guestId && t.guestId === guestId;
        return (
          <li key={t.id} className={`qitem${mine ? " qitem-mine" : ""}`}>
            <span className="qnum">{String(i + 1).padStart(2, "0")}</span>
            <img className="qthumb" src={thumbUrl(t.videoId)} alt="" loading="lazy" />
            <div className="qmeta">
              <div className="qtitle" title={t.title}>
                {t.title}
              </div>
              <div className="qsub">
                {t.channel}
                {t.duration ? ` · ${formatDuration(t.duration)}` : ""}
              </div>
              <div className="qby">+ {mine ? "you" : t.addedBy}</div>
            </div>
            <div className="qactions">
              {host ? (
                <>
                  {i > 0 && (
                    <button
                      className="icon-btn"
                      title="Play next"
                      aria-label={`Play ${t.title} next`}
                      onClick={() => onAction({ action: "playNext", trackId: t.id })}
                    >
                      ⤒
                    </button>
                  )}
                  {i > 0 && (
                    <button
                      className="icon-btn"
                      title="Move up"
                      aria-label={`Move ${t.title} up`}
                      onClick={() => onAction({ action: "move", trackId: t.id, to: i - 1 })}
                    >
                      ↑
                    </button>
                  )}
                  {i < tracks.length - 1 && (
                    <button
                      className="icon-btn"
                      title="Move down"
                      aria-label={`Move ${t.title} down`}
                      onClick={() => onAction({ action: "move", trackId: t.id, to: i + 1 })}
                    >
                      ↓
                    </button>
                  )}
                </>
              ) : null}
              {host || mine ? (
                <button
                  className="icon-btn icon-danger"
                  title="Remove"
                  aria-label={`Remove ${t.title}`}
                  onClick={() => onAction({ action: "remove", trackId: t.id })}
                >
                  ✕
                </button>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function queueLength(tracks: Track[]): string {
  const total = tracks.reduce((s, t) => s + (t.duration ?? 0), 0);
  const unknown = tracks.some((t) => !t.duration);
  if (!total) return "";
  return `${unknown ? "~" : ""}${formatDuration(total)}`;
}
