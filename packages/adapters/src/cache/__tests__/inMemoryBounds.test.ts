import { describe, expect, it, vi } from "vitest"
import {
  assertAbacSecurityDigest,
  bindAbacSecurityDigest,
} from "kittle-core/domain"
import { InMemoryCacheAdapter } from "../inMemoryCacheAdapter"

function internalsOf(cache: InMemoryCacheAdapter): {
  values: Map<string, unknown>
  revisions: Map<string, number>
  tags: Map<string, Map<string, number>>
  generations: Map<string, string>
  rateLimitBuckets: Map<string, { count: number; resetAt: number }>
} {
  return cache as unknown as {
    values: Map<string, unknown>
    revisions: Map<string, number>
    tags: Map<string, Map<string, number>>
    generations: Map<string, string>
    rateLimitBuckets: Map<string, { count: number; resetAt: number }>
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

describe("in-memory adapter memory bounds", () => {
  it("preserves deeply frozen verified ABAC bundles without cloning", async () => {
    const bundle = await bindAbacSecurityDigest({
      mode: "tenant",
      moduleKey: "test.bundle",
      policies: [],
      context: {},
      defaultEffect: "deny",
      fieldCatalog: {},
    })
    const digest = vi.spyOn(crypto.subtle, "digest")
    const cache = new InMemoryCacheAdapter()
    try {
      await cache.set("bundle", bundle)
      const digestCallsAfterSet = digest.mock.calls.length
      const cached = await cache.get<typeof bundle>("bundle")

      expect(cached).toBe(bundle)
      await assertAbacSecurityDigest(cached!)
      expect(digest).toHaveBeenCalledTimes(digestCallsAfterSet)
    } finally {
      digest.mockRestore()
    }
  })

  it("evicts least-recently-used values and their tag memberships", async () => {
    const cache = new InMemoryCacheAdapter({ maxEntries: 2 })
    await cache.set("first", 1)
    await cache.addToTag("items", "first")
    await cache.set("second", 2)
    await cache.addToTag("items", "second")

    expect(await cache.get("first")).toBe(1)
    await cache.set("third", 3)

    expect(await cache.get("first")).toBe(1)
    expect(await cache.get("second")).toBeUndefined()
    expect(await cache.getTagKeys("items")).toEqual(["first"])
    expect(internalsOf(cache).values.size).toBe(2)
    expect(internalsOf(cache).revisions.size).toBe(2)
  })

  it("rejects an invalid maximum entry count", () => {
    expect(() => new InMemoryCacheAdapter({ maxEntries: 0 })).toThrow(
      "maxEntries must be a positive safe integer"
    )
  })

  it("fails closed instead of evicting active atomic rate-limit buckets", async () => {
    const cache = new InMemoryCacheAdapter({ maxRateLimitBuckets: 1 })
    await cache.incrementRateLimitAtomically("client-1", 60_000)

    await expect(
      cache.incrementRateLimitAtomically("client-2", 60_000)
    ).rejects.toThrow("atomic rate-limit bucket limit (1) reached")
    await expect(
      cache.incrementRateLimitAtomically("client-1", 60_000)
    ).resolves.toMatchObject({ count: 2 })
  })

  it("bounds tag memberships and frees capacity when values are removed", async () => {
    const cache = new InMemoryCacheAdapter({ maxTagMemberships: 1 })
    await cache.set("first", 1)
    await cache.set("second", 2)
    await cache.addToTag("items", "first")
    await cache.addToTag("items", "first")

    await expect(cache.addToTag("items", "second")).rejects.toThrow(
      "tag membership limit (1) reached"
    )
    await cache.delete("first")
    await expect(cache.addToTag("items", "second")).resolves.toBeUndefined()
    expect(await cache.getTagKeys("items")).toEqual(["second"])
  })

  it("reclaims expired atomic buckets before enforcing the capacity limit", async () => {
    const cache = new InMemoryCacheAdapter({ maxRateLimitBuckets: 1 })
    await cache.incrementRateLimitAtomically("expired", 10)
    await sleep(40)

    await expect(
      cache.incrementRateLimitAtomically("fresh", 60_000)
    ).resolves.toMatchObject({ count: 1 })
  })

  it("fails closed when the tag-generation capacity is reached", async () => {
    const cache = new InMemoryCacheAdapter({ maxTagGenerations: 1 })
    await expect(cache.advanceTagGeneration("first")).resolves.toBe("1")
    await expect(cache.advanceTagGeneration("first")).resolves.toBe("2")

    await expect(cache.advanceTagGeneration("second")).rejects.toThrow(
      "tag generation limit (1) reached"
    )
  })

  it("retains nothing for deleted keys", async () => {
    const cache = new InMemoryCacheAdapter()
    for (let i = 0; i < 300; i += 1) {
      await cache.set(`key-${i}`, { i })
      await cache.addToTag("all", `key-${i}`)
    }
    for (let i = 0; i < 300; i += 1) {
      await cache.delete(`key-${i}`)
    }
    const internals = internalsOf(cache)
    expect(internals.values.size).toBe(0)
    expect(internals.revisions.size).toBe(0)
    // Deleted values remove their tag memberships immediately.
    for (let i = 0; i < 140; i += 1) {
      await cache.set(`scratch-${i}`, i)
      await cache.delete(`scratch-${i}`)
    }
    expect(internals.tags.size).toBe(0)
    expect(internals.values.size).toBe(0)
    expect(internals.revisions.size).toBe(0)
  })

  it("sweeps expired values and their revisions", async () => {
    const cache = new InMemoryCacheAdapter()
    for (let i = 0; i < 150; i += 1) {
      await cache.set(`old-${i}`, i, 10)
    }
    await sleep(40)
    for (let i = 0; i < 130; i += 1) {
      await cache.set(`new-${i}`, i, 10_000)
    }
    const internals = internalsOf(cache)
    // The first batch must be gone; only the fresh second batch may remain.
    expect(internals.values.size).toBeLessThan(150)
    expect(internals.revisions.size).toBeLessThan(150)
    expect(await cache.get("old-0")).toBeUndefined()
  })

  it("scrubs tag memberships of deleted keys", async () => {
    const cache = new InMemoryCacheAdapter()
    for (let i = 0; i < 50; i += 1) {
      await cache.set(`tagged-${i}`, i)
      await cache.addToTag("group", `tagged-${i}`)
    }
    for (let i = 0; i < 50; i += 1) {
      await cache.delete(`tagged-${i}`)
    }
    // Deleted values remove their tag memberships immediately.
    for (let i = 0; i < 140; i += 1) {
      await cache.set(`scratch-${i}`, i)
      await cache.delete(`scratch-${i}`)
    }
    const internals = internalsOf(cache)
    expect(internals.tags.size).toBe(0)
    expect(internals.values.size).toBe(0)
    expect(internals.revisions.size).toBe(0)
  })

  it("evicts expired rate-limit buckets", async () => {
    const cache = new InMemoryCacheAdapter()
    for (let i = 0; i < 150; i += 1) {
      await cache.incrementRateLimitAtomically(`ip-${i}`, 10)
    }
    await sleep(40)
    for (let i = 0; i < 130; i += 1) {
      await cache.incrementRateLimitAtomically(`fresh-${i}`, 10_000)
    }
    // All 150 stale buckets must be gone; at most the fresh batch remains.
    expect(internalsOf(cache).rateLimitBuckets.size).toBeLessThan(150)
  })

  it("drops revisions for keys removed by deleteTag", async () => {
    const cache = new InMemoryCacheAdapter()
    for (let i = 0; i < 10; i += 1) {
      await cache.set(`t-${i}`, i)
      await cache.addToTag("doomed", `t-${i}`)
    }
    await cache.deleteTag("doomed")
    const internals = internalsOf(cache)
    expect(internals.values.size).toBe(0)
    expect(internals.revisions.size).toBe(0)
    expect(internals.tags.size).toBe(0)
  })
})
