import { describe, it, expect, beforeEach } from "vitest";
import {
  CAPPED_KINDS,
  GUEST_MAX,
  guestLimited,
  memoryLimited,
  overDailyCap,
  resetMemoryLimiter,
  startOfUtcDay,
} from "./limits.js";
import { FREE_DAILY_GENERATIONS } from "./plan.js";

const reqFrom = (ip) => ({ headers: { get: (h) => (h === "x-forwarded-for" ? ip : null) } });

describe("daily cap", () => {
  it("counts both full generations and more-quiz top-ups", () => {
    expect(CAPPED_KINDS).toEqual(expect.arrayContaining(["generate", "more-quiz"]));
  });

  it("blocks at the free limit, not before", () => {
    expect(overDailyCap(FREE_DAILY_GENERATIONS - 1)).toBe(false);
    expect(overDailyCap(FREE_DAILY_GENERATIONS)).toBe(true);
  });

  it("fails open on a missing count instead of locking users out", () => {
    expect(overDailyCap(null)).toBe(false);
  });

  it("starts the day at UTC midnight", () => {
    expect(startOfUtcDay(new Date("2026-12-28T23:59:00-05:00"))).toBe("2026-12-29T00:00:00.000Z");
  });
});

describe("memory guest limiter", () => {
  beforeEach(() => resetMemoryLimiter());

  it(`allows ${GUEST_MAX} requests per hour, then blocks`, () => {
    for (let i = 0; i < GUEST_MAX; i++) expect(memoryLimited("ip")).toBe(false);
    expect(memoryLimited("ip")).toBe(true);
  });

  it("forgets requests once the hour has passed", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < GUEST_MAX; i++) memoryLimited("ip", t0);
    expect(memoryLimited("ip", t0 + 60 * 60 * 1000 + 1)).toBe(false);
  });

  it("tracks each IP separately", () => {
    for (let i = 0; i < GUEST_MAX; i++) memoryLimited("a");
    expect(memoryLimited("b")).toBe(false);
  });
});

describe("shared (Upstash) guest limiter", () => {
  beforeEach(() => resetMemoryLimiter());
  const env = { UPSTASH_REDIS_REST_URL: "https://redis.example", UPSTASH_REDIS_REST_TOKEN: "t" };

  it("uses the shared counter when configured", async () => {
    const fake = async () => ({ ok: true, json: async () => [{ result: GUEST_MAX + 1 }, { result: 0 }] });
    expect(await guestLimited(reqFrom("1.2.3.4"), env, fake)).toBe(true);
  });

  it("falls back to memory if Upstash is down", async () => {
    const down = async () => ({ ok: false, status: 503 });
    expect(await guestLimited(reqFrom("1.2.3.4"), env, down)).toBe(false);
  });
});
