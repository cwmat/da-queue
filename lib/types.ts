export type Track = {
  id: string; // unique per queue entry
  videoId: string;
  title: string;
  channel: string;
  duration?: number; // seconds, when known
  addedBy: string;
  guestId: string;
  addedAt: number;
  /** Set on songs redacted for guests while obscure mode is on. */
  mystery?: boolean;
};

export type Party = {
  code: string;
  hostToken: string;
  createdAt: number;
  updatedAt: number;
  version: number;
  nowPlaying: Track | null;
  queue: Track[];
  history: Track[];
  paused: boolean;
  /** When true, only devices on the host's network (same public IP) can join. */
  lock: boolean;
  /** Guessing-game mode: hide what's up next and who queued what. */
  obscure?: boolean;
  /** Network keys (IPv4 address or IPv6 /64) the host has been seen on. */
  allowedNets: string[];
};

export type PublicParty = Omit<Party, "hostToken" | "allowedNets" | "obscure"> & {
  obscure: boolean;
  isHost: boolean;
  searchEnabled: boolean;
};

export type SearchResult = {
  videoId: string;
  title: string;
  channel: string;
  duration?: number;
};

export type HostAction =
  | { action: "advance"; from: string | null }
  | { action: "setPaused"; paused: boolean }
  | { action: "move"; trackId: string; to: number }
  | { action: "playNext"; trackId: string }
  | { action: "skipTo"; trackId: string }
  | { action: "setObscure"; obscure: boolean }
  | { action: "remove"; trackId: string }
  | { action: "clear" }
  | { action: "setLock"; lock: boolean };

export type GuestAction = { action: "remove"; trackId: string; guestId: string };
