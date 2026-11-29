"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Backdrop, YouTubeNotice } from "@/components/Backdrop";
import { getHostSession } from "@/lib/client";

const PHRASES = [
  "everybody's the DJ",
  "one TV, all the phones",
  "no app, no login, no ads*",
  "pass the aux, without the aux",
];

function Typer() {
  const [i, setI] = useState(0);
  const [n, setN] = useState(0);
  const [del, setDel] = useState(false);
  useEffect(() => {
    const word = PHRASES[i];
    const t = setTimeout(
      () => {
        if (!del && n < word.length) setN(n + 1);
        else if (!del) setDel(true);
        else if (n > 0) setN(n - 1);
        else {
          setDel(false);
          setI((i + 1) % PHRASES.length);
        }
      },
      !del && n === word.length ? 1800 : del ? 28 : 55,
    );
    return () => clearTimeout(t);
  }, [i, n, del]);
  return (
    <p className="typer">
      <span>&gt; {PHRASES[i].slice(0, n)}</span>
      <span className="caret">█</span>
    </p>
  );
}

export default function Home() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [hosting, setHosting] = useState<string | null>(null);

  useEffect(() => setHosting(getHostSession()?.code ?? null), []);

  const clean = code.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);

  return (
    <main className="home">
      <Backdrop />
      <section className="hero">
        <h1 className="title">DA QUEUE</h1>
        <p className="pronounce">/ dah kyoo /</p>
        <p className="tagline">Add songs from your phone. They play on the big screen.</p>
        <Typer />

        <form
          className="join"
          onSubmit={(e) => {
            e.preventDefault();
            if (clean.length === 4) router.push(`/p/${clean}`);
          }}
        >
          <label htmlFor="code" className="label">
            Party code
          </label>
          <div className="join-row">
            <input
              id="code"
              className="input input-code"
              value={clean}
              onChange={(e) => setCode(e.target.value)}
              placeholder="ABCD"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={4}
            />
            <button className="btn btn-acid" disabled={clean.length !== 4}>
              Join →
            </button>
          </div>
          <p className="hint">The code is on the TV. Or just scan the QR code there.</p>
        </form>

        <a className="host-link" href="/host">
          {hosting ? `↺ Back to hosting ${hosting}` : "Host on this screen →"}
        </a>
      </section>
      <footer className="foot">
        <p>*ad-free when the host is signed in to YouTube Premium.</p>
        <YouTubeNotice />
      </footer>
    </main>
  );
}
