"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicParty } from "./types";

/* ---------- local identity ---------- */

export type HostSession = { code: string; token: string };
export type Me = { guestId: string; name: string };

const read = <T,>(k: string): T | null => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};
const write = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));

export const getHostSession = () => read<HostSession>("dq:host");
export const setHostSession = (s: HostSession | null) =>
  s ? write("dq:host", s) : localStorage.removeItem("dq:host");

/** Host token saved on a phone that scanned the "remote" QR code. */
export const getRemoteToken = (code: string) => read<string>(`dq:remote:${code}`);
export const setRemoteToken = (code: string, token: string) => write(`dq:remote:${code}`, token);

export function getMe(): Me {
  const me = read<Me>("dq:me");
  if (me?.guestId) return me;
  const fresh = { guestId: crypto.randomUUID(), name: "" };
  write("dq:me", fresh);
  return fresh;
}
export const saveMe = (me: Me) => write("dq:me", me);

/* ---------- API ---------- */

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown; hostToken?: string | null } = {}) {
  // The guest id lets the server show you your own songs while obscure mode is on.
  const guestId = read<Me>("dq:me")?.guestId;
  const res = await fetch(path, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    headers: {
      ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(opts.hostToken ? { "x-host-token": opts.hostToken } : {}),
      ...(guestId ? { "x-guest-id": guestId } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(res.status, String(data.error ?? "Something went wrong"), data);
  return data as T;
}

/* ---------- live party state (simple polling, works great on serverless) ---------- */

export function useParty(code: string | null, hostToken: string | null, intervalMs = 2500) {
  const [party, setParty] = useState<PublicParty | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const tokenRef = useRef(hostToken);
  tokenRef.current = hostToken;
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    if (!code) return;
    const mine = ++seq.current;
    try {
      const p = await api<PublicParty>(`/api/party/${code}`, { hostToken: tokenRef.current });
      if (mine === seq.current) {
        setParty((old) => (old && old.version === p.version && old.isHost === p.isHost ? old : p));
        setError(null);
      }
    } catch (e) {
      if (mine === seq.current && e instanceof ApiError) setError(e);
    }
  }, [code]);

  /** Apply a fresh state returned by a mutation right away. */
  const apply = useCallback((p: PublicParty) => {
    seq.current++;
    setParty(p);
    setError(null);
  }, []);

  useEffect(() => {
    if (!code) return;
    let timer: ReturnType<typeof setTimeout>;
    let alive = true;
    const tick = async () => {
      if (document.visibilityState === "visible" || hostToken) await refresh();
      if (alive) timer = setTimeout(tick, intervalMs);
    };
    tick();
    const onVis = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [code, hostToken, intervalMs, refresh]);

  return { party, error, refresh, apply };
}
