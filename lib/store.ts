import "server-only";
import { Redis } from "@upstash/redis";

/**
 * Tiny key/value layer. Uses Upstash Redis when configured (required on Vercel,
 * where every request may hit a different serverless instance), otherwise an
 * in-process Map that is fine for `npm run dev` / `npm start` on one machine.
 */
interface KV {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, ttlSec: number): Promise<void>;
  setNx(key: string, value: string, ttlMs: number): Promise<boolean>;
  del(key: string): Promise<void>;
  /** Increment a counter; its expiry starts on the first increment. Returns the new value. */
  incr(key: string, ttlSec: number): Promise<number>;
}

const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

function redisKV(redis: Redis): KV {
  return {
    get: (key) => redis.get(key),
    async set(key, value, ttlSec) {
      await redis.set(key, value, { ex: ttlSec });
    },
    async setNx(key, value, ttlMs) {
      return (await redis.set(key, value, { nx: true, px: ttlMs })) === "OK";
    },
    async del(key) {
      await redis.del(key);
    },
    async incr(key, ttlSec) {
      const n = await redis.incr(key);
      if (n === 1) await redis.expire(key, ttlSec);
      return n;
    },
  };
}

type Entry = { v: string; exp: number };
const g = globalThis as unknown as { __daQueueMem?: Map<string, Entry> };

function memoryKV(): KV {
  const map = (g.__daQueueMem ??= new Map());
  const live = (key: string) => {
    const e = map.get(key);
    if (!e) return null;
    if (e.exp < Date.now()) {
      map.delete(key);
      return null;
    }
    return e;
  };
  return {
    async get<T>(key: string) {
      const e = live(key);
      return e ? (JSON.parse(e.v) as T) : null;
    },
    async set(key, value, ttlSec) {
      map.set(key, { v: JSON.stringify(value), exp: Date.now() + ttlSec * 1000 });
    },
    async setNx(key, value, ttlMs) {
      if (live(key)) return false;
      map.set(key, { v: JSON.stringify(value), exp: Date.now() + ttlMs });
      return true;
    },
    async del(key) {
      map.delete(key);
    },
    async incr(key, ttlSec) {
      const e = live(key);
      const n = Number(e ? JSON.parse(e.v) : 0) + 1;
      map.set(key, { v: JSON.stringify(n), exp: e ? e.exp : Date.now() + ttlSec * 1000 });
      return n;
    },
  };
}

export const usingRedis = Boolean(url && token);
export const kv: KV = usingRedis ? redisKV(new Redis({ url: url!, token: token! })) : memoryKV();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Run fn while holding a short-lived lock so concurrent queue edits don't clobber each other. */
export async function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const key = `lock:${name}`;
  for (let i = 0; i < 50; i++) {
    if (await kv.setNx(key, "1", 5000)) {
      try {
        return await fn();
      } finally {
        await kv.del(key);
      }
    }
    await sleep(40 + Math.random() * 60);
  }
  throw new Error("The queue is busy, try again");
}
