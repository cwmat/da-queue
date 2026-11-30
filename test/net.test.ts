import { describe, expect, it } from "vitest";
import { clientIp, isPrivate, netKey } from "@/lib/net";

describe("netKey", () => {
  it("keeps IPv4 addresses exact", () => {
    expect(netKey("203.0.113.7")).toBe("203.0.113.7");
  });

  it("unwraps IPv4-mapped IPv6", () => {
    expect(netKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it("groups IPv6 addresses by /64 so a whole household matches", () => {
    const a = netKey("2601:db8:abcd:12:1::5");
    expect(a).toBe("2601:db8:abcd:12::/64");
    expect(netKey("2601:0db8:abcd:0012:ffff:1:2:3")).toBe(a);
    expect(netKey("2601:db8:abcd:99::1")).not.toBe(a);
  });

  it("handles compressed forms and zone ids", () => {
    expect(netKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(netKey("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
  });
});

describe("isPrivate", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.20", "169.254.1.1", "100.64.0.1", "::1", "fd12::1", "fe80::1", ""])(
    "treats %j as local",
    (ip) => expect(isPrivate(ip)).toBe(true),
  );

  it.each(["8.8.8.8", "172.32.0.1", "203.0.113.7", "2601:db8::1", "::ffff:8.8.8.8"])("treats %j as public", (ip) =>
    expect(isPrivate(ip)).toBe(false),
  );
});

describe("clientIp", () => {
  it("uses the first x-forwarded-for entry", () => {
    const req = new Request("http://x", { headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.1" } });
    expect(clientIp(req)).toBe("203.0.113.7");
  });

  it("falls back to x-real-ip, then empty", () => {
    expect(clientIp(new Request("http://x", { headers: { "x-real-ip": "198.51.100.2" } }))).toBe("198.51.100.2");
    expect(clientIp(new Request("http://x"))).toBe("");
  });
});
