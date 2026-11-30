"use client";

import { useCallback, useEffect, useState } from "react";
import { AddSongs } from "@/components/AddSongs";
import { Backdrop, Logo, YouTubeNotice } from "@/components/Backdrop";
import { NowPlaying } from "@/components/NowPlaying";
import { QueueList, queueLength, type QueueAction } from "@/components/QueueList";
import { useToast } from "@/components/Toast";
import { api, ApiError, getMe, getRemoteToken, saveMe, setRemoteToken, useParty, type Me } from "@/lib/client";
import type { PublicParty } from "@/lib/types";
import { thumbUrl } from "@/lib/youtube";

type Tab = "add" | "queue";

export function GuestView({ code }: { code: string }) {
  const [me, setMe] = useState<Me | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [remote, setRemote] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("add");
  const [peek, setPeek] = useState(false);
  const toast = useToast();

  // Identity lives in localStorage; a "?k=" link (from the host's remote QR) grants host controls.
  useEffect(() => {
    const m = getMe();
    setMe(m);
    setNameDraft(m.name);
    const url = new URL(window.location.href);
    const k = url.searchParams.get("k");
    if (k) {
      setRemoteToken(code, k);
      url.searchParams.delete("k");
      window.history.replaceState(null, "", url.pathname);
    }
    setRemote(k ?? getRemoteToken(code));
  }, [code]);

  const { party, error, apply } = useParty(me?.name ? code : null, remote, 3000);
  const isHost = Boolean(party?.isHost);

  const act = useCallback(
    (body: object) => {
      api<PublicParty>(`/api/party/${code}/action`, { body, hostToken: remote })
        .then(apply)
        .catch((e) => toast.show(e instanceof ApiError ? e.message : "That didn't work", "warn"));
    },
    [code, remote, apply, toast.show],
  );

  if (!me) return <Shell />;

  if (!me.name) {
    return (
      <Shell>
        <form
          className="card narrow gate"
          onSubmit={(e) => {
            e.preventDefault();
            const m = { ...me, name: nameDraft.replace(/\s+/g, " ").trim().slice(0, 24) || "Guest" };
            saveMe(m);
            setMe(m);
          }}
        >
          <div className="label">Joining party</div>
          <div className="big-code">{code}</div>
          <label className="label" htmlFor="name">
            What should we call you?
          </label>
          <input
            id="name"
            className="input"
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            placeholder="Your name"
            maxLength={24}
            autoFocus
            autoComplete="nickname"
          />
          <button className="btn btn-acid">Let&apos;s go →</button>
        </form>
      </Shell>
    );
  }

  if (error && (error.status === 404 || error.status === 403)) {
    return (
      <Shell>
        <div className="card narrow">
          <div className="label">{error.status === 404 ? "No party here" : "Wrong network"}</div>
          <p>
            {error.status === 404
              ? `There's no party with code ${code}. Double-check the code on the TV.`
              : error.message}
          </p>
          {error.status === 403 ? (
            <p className="hint">
              Connect to the Wi-Fi and turn off VPNs. On iPhone, also turn off <b>iCloud Private Relay</b> (or
              &quot;Limit IP Address Tracking&quot; for this Wi-Fi). Still stuck? Ask the host to switch off
              &quot;Wi-Fi only&quot;.
            </p>
          ) : null}
          <a className="btn btn-acid" href="/">
            ← Try another code
          </a>
        </div>
      </Shell>
    );
  }

  if (!party) {
    return (
      <Shell>
        <p className="loading">Finding party {code}…</p>
      </Shell>
    );
  }

  const np = party.nowPlaying;
  const mineQueued = party.queue.filter((t) => t.guestId === me.guestId).length;

  return (
    <main className="guest">
      <Backdrop image={np ? thumbUrl(np.videoId) : null} calm={!np || party.paused} />

      <header className="guest-bar">
        <Logo small />
        <span className="chip">{code}</span>
        <button
          className="chip chip-btn"
          title="Change name"
          onClick={() => {
            const n = prompt("Your name", me.name);
            if (n !== null) {
              const m = { ...me, name: n.replace(/\s+/g, " ").trim().slice(0, 24) || "Guest" };
              saveMe(m);
              setMe(m);
            }
          }}
        >
          {isHost ? "★ " : ""}
          {me.name}
        </button>
      </header>

      <div className="guest-body">
        <NowPlaying
          track={np}
          paused={party.paused}
          host={isHost}
          hideBy={party.obscure && !peek}
          onTogglePause={() => act({ action: "setPaused", paused: !party.paused })}
          onSkip={() => np && act({ action: "advance", from: np.id })}
        />

        <nav className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "add"} className="tab" onClick={() => setTab("add")}>
            + Add songs
          </button>
          <button role="tab" aria-selected={tab === "queue"} className="tab" onClick={() => setTab("queue")}>
            Up next <span className="tab-count">{party.queue.length}</span>
          </button>
        </nav>

        <div hidden={tab !== "add"}>
          <AddSongs
            code={code}
            me={me}
            hostToken={remote}
            searchEnabled={party.searchEnabled}
            onAdded={(p, position, title) => {
              apply(p);
              toast.show(position === 0 ? `▶ Playing now: ${title}` : `Queued at #${position}: ${title}`);
            }}
            onError={(m) => toast.show(m, "warn")}
          />
        </div>

        <div hidden={tab !== "queue"}>
          <div className="side-head">
            <span className="label">
              {party.queue.length} up next
              {queueLength(party.queue) ? ` · ${queueLength(party.queue)}` : ""}
              {mineQueued ? ` · ${mineQueued} yours` : ""}
              {party.obscure ? " · 🙈" : ""}
            </span>
            {isHost && party.queue.length > 1 ? (
              <button
                className="btn btn-ghost btn-xs"
                onClick={() => confirm("Clear the whole queue?") && act({ action: "clear" })}
              >
                Clear
              </button>
            ) : null}
          </div>
          {party.obscure ? (
            <p className="hint obscure-note">
              🙈 Obscure mode is on. Everyone else&apos;s picks are a mystery. Guess away!
            </p>
          ) : null}
          <QueueList
            tracks={party.queue}
            host={isHost}
            guestId={me.guestId}
            obscure={isHost && party.obscure && !peek}
            onAction={(a: QueueAction) => act({ ...a, guestId: me.guestId })}
            empty={
              <>
                Nothing up next.{" "}
                <button className="link" onClick={() => setTab("add")}>
                  Add something!
                </button>
              </>
            }
          />
        </div>

        {isHost ? (
          <section className="card host-panel">
            <div className="label">★ Host remote</div>
            <label className="toggle">
              <input
                type="checkbox"
                checked={party.lock}
                onChange={(e) => act({ action: "setLock", lock: e.target.checked })}
              />
              <span className="toggle-ui" />
              <span>Only phones on the home Wi-Fi can join</span>
            </label>
            <label className="toggle">
              <input
                type="checkbox"
                checked={party.obscure}
                onChange={(e) => {
                  setPeek(false);
                  act({ action: "setObscure", obscure: e.target.checked });
                }}
              />
              <span className="toggle-ui" />
              <span>🙈 Obscure mode: hide what&apos;s up next and who queued it</span>
            </label>
            {party.obscure ? (
              <button className="btn btn-ghost btn-sm" onClick={() => setPeek((v) => !v)}>
                {peek ? "🙈 Stop peeking" : "👀 Peek (just on this phone)"}
              </button>
            ) : null}
          </section>
        ) : null}

        <YouTubeNotice />
      </div>

      {toast.node}
    </main>
  );
}

function Shell({ children }: { children?: React.ReactNode }) {
  return (
    <main className="center-screen">
      <Backdrop calm />
      <div className="shell-logo">
        <Logo />
      </div>
      {children}
    </main>
  );
}
