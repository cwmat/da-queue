# CLAUDE.md

Da Queue: a shared YouTube music queue for house parties. A laptop on the TV runs `/host` (official YouTube IFrame player), and guests on the same home Wi-Fi add songs from their phones at `/p/<CODE>`. Deployed on Vercel. See README.md for user-facing setup.

## Commands

- `npm run dev`: dev server on 0.0.0.0:3000 (phones can reach it by LAN IP)
- `npm run typecheck`: `tsc --noEmit`
- `npm test`: Vitest unit tests in `test/`. `test/api.test.ts` calls the real route handlers against the in-memory store with `fetch` (oEmbed) stubbed. Add a test there for any new API behaviour.
- `npm run build`: production build
- CI (`.github/workflows/ci.yml`) runs typecheck → test → build on every push to main and on every PR. Run all three before pushing.

## Architecture

- **Next.js 16 App Router, TypeScript, plain CSS** (`app/globals.css`, no Tailwind). Route handler `params` are Promises (`await params`).
- **State:** one JSON `Party` blob per party in Redis at `party:<CODE>` (`lib/types.ts`), with a 2-day TTL. All writes go through `mutateParty()` in `lib/party.ts`, which takes a short Redis lock (`withLock` in `lib/store.ts`). Never read-modify-write a party outside it.
- **Storage:** `lib/store.ts` uses Upstash (`KV_REST_API_*` or `UPSTASH_REDIS_REST_*` env vars) and falls back to an in-memory Map when those aren't set. The fallback only works on a single local process, not on Vercel.
- **Realtime:** clients poll `GET /api/party/<code>` (`useParty` in `lib/client.ts`): every 2s on the host, 3s on guests. Mutation responses return fresh state, which goes through `apply()`. There are no websockets, on purpose, since Vercel is serverless.
- **Auth:** no accounts.
  - Host = `x-host-token` header (stored in `localStorage` as `dq:host`; the phone remote gets it through the `?k=` QR link and stores it as `dq:remote:<CODE>`).
  - Guests = random `x-guest-id` (`dq:me`), sent automatically by `api()`.
- **Wi-Fi lock:** `accessParty()` compares the caller's public IP (IPv4 exact, IPv6 /64, via `lib/net.ts`) against the networks the host has been seen on. Private/LAN IPs are always allowed, so local dev works.
- **Obscure mode:** `toPublic()` redacts other people's queued songs (`mystery: true`) and `nowPlaying.addedBy` for non-host requests *on the server*. Host clients get full data and hide it in the UI (`QueueList obscure`, a "Peek" toggle on the remote).
- **Playback:** `components/HostPlayer.tsx` drives the IFrame API. Advancing is idempotent: `{action:"advance", from:<trackId>}` only advances if `from` is still the current song. Keep that pattern for any new skip-like action.

## API routes

`POST /api/party` (create; needs `HOST_PIN` if that's set, with 5 tries per IP per 15 min, counted atomically *before* the check) · `GET|DELETE /api/party/[code]` · `POST /api/party/[code]/queue` (add by link or video id; the title is looked up through oEmbed on the server, never trusted from the client) · `POST /api/party/[code]/action` (host actions in `HostAction`; guests can only `remove` their own songs) · `GET /api/search` (YouTube Data API, cached 6h under `search:v3:`; bump the version when the ranking changes)

## Rules that matter

- **YouTube ToS:** play only through the official IFrame player. The player stays visible (≥200px, nothing covering it while a video plays). No audio-only tricks, downloads, scraping, or ad blocking. Metadata comes only from oEmbed and the Data API, and the YouTube Terms / Google Privacy Policy links stay in the footer (`YouTubeNotice`).
- **Search:** don't add `videoSyndicated=true`; it drops most VEVO/label official videos. Ranking toward official videos is done by `videoScore()` in `lib/youtube.ts`. Search costs about 101 quota units out of a 10k/day free quota, so don't add extra search calls.
- **Secrets:** `.env` / `.env.local` are gitignored. `.env.example` is committed and must keep empty values.
- **Style:** dark neon look (`--acid`, `--cyan`, `--magenta`, `--ember` on `--void`), IBM Plex Mono, pulsing backdrop in `components/Backdrop.tsx`. Mobile-first for guest pages; `/host` is TV-first but must still collapse down to phone width.
