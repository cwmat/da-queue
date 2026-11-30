"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Backdrop, Eq, Logo, YouTubeNotice } from "@/components/Backdrop";
import { HostPlayer } from "@/components/HostPlayer";
import { Qr } from "@/components/Qr";
import { QueueList, queueLength, type QueueAction } from "@/components/QueueList";
import { useToast } from "@/components/Toast";
import { api, ApiError, getHostSession, setHostSession, useParty, type HostSession } from "@/lib/client";
import type { PublicParty } from "@/lib/types";
import { formatDuration, thumbUrl } from "@/lib/youtube";

type Phase = "boot" | "pin" | "ready" | "error";

export default function HostPage() {
  const [session, setSession] = useState<HostSession | null>(null);
  const [phase, setPhase] = useState<Phase>("boot");
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [started, setStarted] = useState(false);
  const [showRemote, setShowRemote] = useState(false);
  const [origin, setOrigin] = useState("");
  const booted = useRef(false);
  const toast = useToast();

  const { party, error, apply } = useParty(session?.code ?? null, session?.token ?? null, 2000);

  const create = useCallback(async (pinValue?: string) => {
    setPhase("boot");
    try {
      const r = await api<{ code: string; hostToken: string }>("/api/party", { body: { pin: pinValue } });
      const s = { code: r.code, token: r.hostToken };
      setHostSession(s);
      setSession(s);
      setPhase("ready");
    } catch (e) {
      if (e instanceof ApiError && e.data.needPin) {
        setPhase("pin");
        setPinError(pinValue ? "Wrong PIN" : "");
      } else setPhase("error");
    }
  }, []);

  // Resume the saved party on reload, or start a fresh one.
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    setOrigin(window.location.origin);
    const s = getHostSession();
    if (!s) return void create();
    api<PublicParty>(`/api/party/${s.code}`, { hostToken: s.token })
      .then((p) => {
        if (!p.isHost) return create();
        setSession(s);
        setPhase("ready");
      })
      .catch(() => create());
  }, [create]);

  const code = session?.code ?? "";
  const token = session?.token ?? null;

  const act = useCallback(
    (body: object) => {
      if (!code) return;
      api<PublicParty>(`/api/party/${code}/action`, { body, hostToken: token })
        .then(apply)
        .catch((e) => toast.show(e instanceof ApiError ? e.message : "That didn't work", "warn"));
    },
    [code, token, apply, toast.show],
  );

  async function newParty() {
    if (!confirm("End this party and start a new one? Everyone will need the new code.")) return;
    if (code) await api(`/api/party/${code}`, { method: "DELETE", hostToken: token }).catch(() => {});
    setHostSession(null);
    setStarted(false);
    setSession(null);
    create(pin || undefined);
  }

  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }

  if (phase === "pin") {
    return (
      <main className="center-screen">
        <Backdrop />
        <form
          className="card narrow"
          onSubmit={(e) => {
            e.preventDefault();
            create(pin);
          }}
        >
          <Logo />
          <label className="label" htmlFor="pin">
            Host PIN
          </label>
          <input
            id="pin"
            className="input"
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            autoFocus
          />
          {pinError ? <p className="hint hint-warn">{pinError}</p> : null}
          <button className="btn btn-acid">Start hosting</button>
        </form>
      </main>
    );
  }

  if (phase === "error" || (error && error.status === 404)) {
    return (
      <main className="center-screen">
        <Backdrop calm />
        <div className="card narrow">
          <Logo />
          <p>{phase === "error" ? "Couldn't start a party. Is the server set up?" : "This party expired."}</p>
          <button
            className="btn btn-acid"
            onClick={() => {
              setHostSession(null);
              setSession(null);
              create(pin || undefined);
            }}
          >
            Start a new party
          </button>
        </div>
      </main>
    );
  }

  if (!party || !session) {
    return (
      <main className="center-screen">
        <Backdrop calm />
        <p className="loading">Spinning up the party…</p>
      </main>
    );
  }

  const joinUrl = `${origin}/p/${code}`;
  const remoteUrl = `${origin}/p/${code}?k=${token}`;
  const prettyHost = origin.replace(/^https?:\/\//, "");
  const np = party.nowPlaying;

  const idle = (
    <div className="idle">
      <Qr value={joinUrl} className="qr-xl" />
      <div>
        <div className="label">Queue&apos;s empty</div>
        <p className="idle-big">Scan to add the first song</p>
        <p className="idle-url">
          {prettyHost}/p/<b>{code}</b>
        </p>
      </div>
    </div>
  );

  return (
    <main className="host">
      <Backdrop image={np ? thumbUrl(np.videoId) : null} calm={!np || party.paused} />

      <header className="host-bar">
        <Logo small />
        <div className="host-tools">
          <label className="toggle" title="Only phones on this Wi-Fi can join">
            <input type="checkbox" checked={party.lock} onChange={(e) => act({ action: "setLock", lock: e.target.checked })} />
            <span className="toggle-ui" />
            <span>Wi-Fi only</span>
          </label>
          <label className="toggle" title="Hide what's up next and who queued each song, so people can guess">
            <input
              type="checkbox"
              checked={party.obscure}
              onChange={(e) => act({ action: "setObscure", obscure: e.target.checked })}
            />
            <span className="toggle-ui" />
            <span>🙈 Obscure</span>
          </label>
          <button className="btn btn-ghost btn-sm" onClick={() => setShowRemote(true)}>
            📱 Phone remote
          </button>
          <button className="btn btn-ghost btn-sm" onClick={fullscreen}>
            ⛶ Fullscreen
          </button>
          <button className="btn btn-ghost btn-sm" onClick={newParty}>
            New party
          </button>
        </div>
      </header>

      <div className="host-grid">
        <section className="stage">
          <HostPlayer
            party={party}
            started={started}
            onStart={() => setStarted(true)}
            act={act}
            onNotice={(m) => toast.show(m, "warn")}
            idle={idle}
          />
          {np ? (
            <div className="stage-info">
              <div className="stage-meta">
                <div className="label">
                  <Eq paused={party.paused} /> {party.paused ? "Paused" : "Now playing"}
                </div>
                <div className="stage-title">{np.title}</div>
                <div className="now-sub">
                  {np.channel}
                  {np.duration ? ` · ${formatDuration(np.duration)}` : ""} · queued by{" "}
                  <b>{party.obscure ? "???" : np.addedBy}</b>
                </div>
              </div>
              <div className="now-controls">
                <button className="btn btn-ghost" onClick={() => act({ action: "setPaused", paused: !party.paused })}>
                  {party.paused ? "▶ Play" : "❚❚ Pause"}
                </button>
                <button className="btn btn-ghost" onClick={() => act({ action: "advance", from: np.id })}>
                  ⏭ Skip
                </button>
              </div>
            </div>
          ) : null}
        </section>

        <aside className="side">
          <div className="card join-card">
            <Qr value={joinUrl} />
            <div>
              <div className="label">Scan to add songs</div>
              <div className="big-code">{code}</div>
              <div className="hint">{prettyHost}</div>
            </div>
          </div>

          <div className="card side-queue">
            <div className="side-head">
              <span className="label">
                Up next · {party.queue.length}
                {queueLength(party.queue) ? ` · ${queueLength(party.queue)}` : ""}
                {party.obscure ? " · 🙈" : ""}
              </span>
              {party.queue.length > 1 ? (
                <button
                  className="btn btn-ghost btn-xs"
                  onClick={() => confirm("Clear the whole queue?") && act({ action: "clear" })}
                >
                  Clear
                </button>
              ) : null}
            </div>
            <QueueList
              tracks={party.queue}
              host
              obscure={party.obscure}
              onAction={(a: QueueAction) => act(a)}
              empty="Nothing up next. Scan the code!"
            />
          </div>
          <YouTubeNotice />
        </aside>
      </div>

      {showRemote ? (
        <div className="modal" onClick={() => setShowRemote(false)}>
          <div className="card narrow" onClick={(e) => e.stopPropagation()}>
            <div className="label">Phone remote</div>
            <Qr value={remoteUrl} className="qr-lg" />
            <p className="hint">
              Scan this with <b>your</b> phone to get host controls (skip, pause, reorder, remove, obscure mode). Don&apos;t share
              this one, guests should use the code on screen.
            </p>
            <button className="btn btn-acid" onClick={() => setShowRemote(false)}>
              Done
            </button>
          </div>
        </div>
      ) : null}

      {toast.node}
    </main>
  );
}
