export type Track = {
  id: string; // unique per queue entry
  videoId: string;
  title: string;
  channel: string;
  duration?: number; // seconds, when known
  addedBy: string;
  guestId: string;
  addedAt: number;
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
  /** Network keys (IPv4 address or IPv6 /64) the host has been seen on. */
  allowedNets: string[];
};

export type PublicParty = Omit<Party, "hostToken" | "allowedNets"> & {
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
  | { action: "remove"; trackId: string }
  | { action: "clear" }
  | { action: "setLock"; lock: boolean };

export type GuestAction = { action: "remove"; trackId: string; guestId: string };
