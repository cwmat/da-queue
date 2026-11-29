/** The pulsing neon background shared by every screen. */
export function Backdrop({ image, calm = false }: { image?: string | null; calm?: boolean }) {
  return (
    <div className={`bg${calm ? " bg-calm" : ""}`} aria-hidden>
      {image ? <div className="bg-art" style={{ backgroundImage: `url(${image})` }} /> : null}
      <div className="bg-pulse" />
      <div className="bg-pulse bg-pulse-b" />
      <div className="bg-grid" />
      <div className="bg-scrim" />
    </div>
  );
}

export function Logo({ small = false }: { small?: boolean }) {
  return (
    <a href="/" className={`logo${small ? " logo-sm" : ""}`} aria-label="Da Queue home">
      DA&nbsp;QUEUE
    </a>
  );
}

export function Eq({ paused = false }: { paused?: boolean }) {
  return (
    <span className={`eq${paused ? " eq-paused" : ""}`} aria-hidden>
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

export function YouTubeNotice() {
  return (
    <p className="yt-notice">
      Plays through the official YouTube player. Uses YouTube API Services ·{" "}
      <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">
        YouTube Terms
      </a>{" "}
      ·{" "}
      <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">
        Google Privacy Policy
      </a>
    </p>
  );
}
