import "server-only";

/** Best-effort public IP of the caller (Vercel always sets x-forwarded-for). */
export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return (req.headers.get("x-real-ip") ?? "").trim();
}

function expandV6(ip: string): string[] | null {
  const clean = ip.split("%")[0];
  const parts = clean.split("::");
  if (parts.length > 2) return null;
  const head = parts[0] ? parts[0].split(":") : [];
  const tail = parts.length === 2 && parts[1] ? parts[1].split(":") : [];
  const fill = parts.length === 2 ? 8 - head.length - tail.length : 0;
  const all = [...head, ...Array(Math.max(fill, 0)).fill("0"), ...tail];
  return all.length === 8 ? all.map((h) => parseInt(h || "0", 16).toString(16)) : null;
}

function normalize(ip: string): string {
  return ip.toLowerCase().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/, "");
}

/**
 * A key that identifies "the same home network": the exact IPv4 address (one NAT
 * address per household) or the IPv6 /64 prefix (one prefix per household).
 */
export function netKey(rawIp: string): string {
  const ip = normalize(rawIp);
  if (!ip.includes(":")) return ip;
  const groups = expandV6(ip);
  return groups ? `${groups.slice(0, 4).join(":")}::/64` : ip;
}

/** Loopback / LAN addresses: only seen when running the app on your own machine. */
export function isPrivate(rawIp: string): boolean {
  const ip = normalize(rawIp);
  if (!ip) return true;
  if (ip.includes(":")) {
    return ip === "::1" || /^f[cd]/.test(ip) || /^fe[89ab]/.test(ip);
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127) // CGNAT / Tailscale
  );
}
