"use client";

import { useState } from "react";
import type { Track } from "@/lib/types";
import { formatDuration, thumbUrl } from "@/lib/youtube";

export type QueueAction =
  | { action: "remove"; trackId: string }
  | { action: "playNext"; trackId: string }
  | { action: "skipTo"; trackId: string }
  | { action: "move"; trackId: string; to: number };

type Props = {
  tracks: Track[];
  host: boolean;
  guestId?: string;
  /** Host view in obscure mode: render every song as a mystery. */
  obscure?: boolean;
  onAction: (a: QueueAction) => void;
  empty?: React.ReactNode;
};

export function QueueList({ tracks, host, guestId, obscure = false, onAction, empty }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!tracks.length) return <div className="empty">{empty ?? "Nothing queued yet."}</div>;

  return (
    <ol className="queue">
      {tracks.map((t, i) => {
        const mine = Boolean(guestId && t.guestId === guestId);
        const hidden = Boolean(t.mystery) || (obscure && !mine);
        const open = host && openId === t.id;
        const name = hidden ? `mystery song #${i + 1}` : `"${t.title}"`;
        const run = (a: QueueAction) => {
          setOpenId(null);
          onAction(a);
        };

        const body = (
          <>
            <span className="qnum">{String(i + 1).padStart(2, "0")}</span>
            {hidden ? (
              <span className="qthumb qthumb-mystery" aria-hidden>
                ?
              </span>
            ) : (
              <img className="qthumb" src={thumbUrl(t.videoId)} alt="" loading="lazy" />
            )}
            <span className="qmeta">
              <span className="qtitle" title={hidden ? undefined : t.title}>
                {hidden ? "Mystery track" : t.title}
              </span>
              <span className="qsub">
                {hidden ? "no peeking" : t.channel}
                {t.duration ? ` · ${formatDuration(t.duration)}` : ""}
              </span>
              <span className="qby">+ {mine ? "you" : hidden ? "???" : t.addedBy}</span>
            </span>
          </>
        );

        return (
          <li key={t.id} className={`qitem${mine ? " qitem-mine" : ""}${open ? " qitem-open" : ""}`}>
            {host ? (
              <button
                className="qrow"
                aria-expanded={open}
                aria-label={`${hidden ? `Mystery song ${i + 1}` : t.title}: show options`}
                onClick={() => setOpenId(open ? null : t.id)}
              >
                {body}
                <span className="qmore" aria-hidden>
                  {open ? "▴" : "⋯"}
                </span>
              </button>
            ) : (
              <div className="qrow">
                {body}
                {mine ? (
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
            )}

            {open ? (
              <div className="qmenu">
                <button
                  className="btn btn-acid btn-xs"
                  onClick={() => {
                    const ahead =
                      i === 0
                        ? "The current song will be skipped."
                        : `The current song and the ${i} song${i === 1 ? "" : "s"} ahead of it will be skipped.`;
                    if (confirm(`Skip to ${name}?\n\n${ahead}`)) run({ action: "skipTo", trackId: t.id });
                  }}
                >
                  ⏭ Skip to
                </button>
                {i > 0 ? (
                  <button className="btn btn-ghost btn-xs" onClick={() => run({ action: "playNext", trackId: t.id })}>
                    ⤒ Play next
                  </button>
                ) : null}
                {i > 0 ? (
                  <button
                    className="btn btn-ghost btn-xs"
                    aria-label="Move up"
                    onClick={() => run({ action: "move", trackId: t.id, to: i - 1 })}
                  >
                    ↑
                  </button>
                ) : null}
                {i < tracks.length - 1 ? (
                  <button
                    className="btn btn-ghost btn-xs"
                    aria-label="Move down"
                    onClick={() => run({ action: "move", trackId: t.id, to: i + 1 })}
                  >
                    ↓
                  </button>
                ) : null}
                <button
                  className="btn btn-ghost btn-xs btn-danger"
                  onClick={() => run({ action: "remove", trackId: t.id })}
                >
                  ✕ Remove
                </button>
              </div>
            ) : null}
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
