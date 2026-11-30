# DA QUEUE

A dead-simple shared music queue for house parties. Your laptop, hooked up to the TV, plays the music. Friends on your Wi-Fi scan a QR code and add YouTube / YouTube Music songs from their phones. No app, no login.

- **TV / host** (`/host`): the official YouTube player, the "Up next" list, and a QR code for joining.
- **Phones** (`/p/ABCD`): search or paste a link to add songs, see what's playing and what's next, and remove your own songs.
- **Phone remote**: the host can scan a private QR code and get skip, pause, reorder, remove, and clear from their own phone.
- **Wi-Fi only**: by default only devices on the host's home network can join.
- **🙈 Obscure mode**: hides what's up next and who queued each song, so people can guess. Guests still see their own picks. The host's phone remote can peek.
- **Skip to**: the host taps a song in Up next → **⏭ Skip to** (after a confirmation) to jump straight to it.

## How it works

```
 phones ──add song──▶  Vercel API  ◀──poll every 2s──  laptop/TV (/host)
                          │                              └─ YouTube IFrame player
                     Upstash Redis
                (party state, 2-day TTL)
```

- Each party has a 4-letter code. The host's browser keeps a secret host token in `localStorage`, so a reload goes back to the same party.
- **Wi-Fi only lock:** at home, every device leaves through the same public IP (or, on IPv6, the same /64 prefix). The server remembers the network the host is on and turns away guests from anywhere else. On Vercel this is reliable because Vercel sets `X-Forwarded-For` itself and clients can't fake it.
- Song titles come from YouTube's oEmbed endpoint (free, no key needed). Search uses the YouTube Data API v3 if you give it a key.

## Staying within YouTube's terms

- Playback only goes through the **official YouTube IFrame Player**. The player stays visible and nothing covers it while a video plays. There's no audio extraction, no downloading, and no ad blocking.
- **YouTube Premium:** sign in to YouTube with your Premium account **in the same browser** that runs `/host`. YouTube then plays embeds ad-free. The app doesn't touch ads; YouTube handles it. The player loads from `youtube.com` (not `youtube-nocookie.com`) so your sign-in carries over.
- Videos whose owners turned off embedding can't play outside YouTube. They're rejected when someone adds them, or skipped automatically.
- Search uses the official Data API with `videoEmbeddable=true`. Results are re-ranked so official music videos come first and auto-generated "Topic" still-image tracks, lyric videos and covers go lower. Results are cached for 6 hours (well within the API policy limits), and the app links to the YouTube Terms and Google Privacy Policy.

## Deploy to Vercel

1. Push this repo to GitHub and **Import** it at [vercel.com/new](https://vercel.com/new). Keep the defaults (Next.js).
2. **Add storage:** in the project, go to **Storage → Create / Connect → Upstash for Redis** (free tier is plenty) and connect it to the project. This sets `KV_REST_API_URL` and `KV_REST_API_TOKEN` for you.
3. *(Optional, recommended)* **Song search:** in [Google Cloud Console](https://console.cloud.google.com/), create a project, enable **YouTube Data API v3**, and create an **API key** (restrict it to that API). Add it as the env var `YOUTUBE_API_KEY`.
   - The free quota is 10,000 units/day. A search costs about 101 units, so that's roughly **95 unique searches a day**. Repeated searches come from the cache. Pasting links never uses quota.
   - Without a key, guests paste links instead: in the YouTube Music app, tap **Share → Copy link**, then hit **Paste** in Da Queue.
4. *(Optional)* Set `HOST_PIN` to require a PIN to start a party. This stops strangers who find your URL from creating parties and using up your search quota. Each IP gets 5 tries, then it's locked out for 15 minutes.
5. Redeploy so the env vars take effect.

## Party night

1. On the laptop connected to the TV, open your Vercel URL and click **Host on this screen**.
2. Make sure that browser is signed in to YouTube (Premium).
3. Click **▶ Start the party** (one click so the browser allows sound), then **⛶ Fullscreen**.
4. Friends scan the QR code on screen, or go to the site and type the code.
5. To control things from the couch, click **📱 Phone remote** and scan that QR with *your* phone.

### If someone can't join ("Wrong network")

They're coming from a different IP than the TV. The usual causes: they're on cellular instead of Wi-Fi, they're on a VPN, or they're on an iPhone with **iCloud Private Relay** / "Limit IP Address Tracking" turned on. Fix that on their phone, or switch off **Wi-Fi only** on the host screen.

## Run it fully local (no Vercel)

```bash
npm install
npm run dev        # or: npm run build && npm start
```

Open `http://localhost:3000/host` on the laptop. Phones use `http://<laptop-LAN-IP>:3000` (the join QR code uses whatever address the host page was opened on, so open the host page by LAN IP too). Without Redis env vars, the app keeps state in memory, which works fine for a single local server. Note that clipboard **Paste** only works over HTTPS, so phones have to long-press and paste manually.

## Queue rules

- Songs play in the order they're added. The host taps a song for options: skip to it (this drops the current song and everything ahead of it), play it next, move it up or down, or remove it. The host can also clear the queue.
- Guests can remove their own songs. Each guest can have up to 15 songs waiting, and the queue holds up to 300.
- Skips are safe to double-tap: the server only skips the song you were looking at.
- Parties expire 2 days after the last change, or the host can click **New party**.

## Development

```bash
npm run typecheck
npm test           # Vitest: lib helpers + the API routes end to end (in-memory store)
npm run build
```

GitHub Actions runs all three on every push to `main` and on every pull request.

## Stack

Next.js (App Router) · TypeScript · Upstash Redis · plain CSS · `qrcode`. No accounts, no tracking.
