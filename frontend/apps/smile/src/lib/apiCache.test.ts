import { afterEach, describe, expect, it, vi } from "vitest";
import { api, invalidateApiCache } from "./api";

describe("api request deduplication, cache & cancellation", () => {
  afterEach(() => {
    invalidateApiCache();
    vi.unstubAllGlobals();
  });

  it("deduplicates concurrent requests and serves cached results without extra network hits", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ greeting: "hi", intro: "smile", disabledFeatures: [], features: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    // Parallel calls share one in-flight request
    const [a, b] = await Promise.all([api.site(), api.site()]);
    expect(a.greeting).toBe("hi");
    expect(b.intro).toBe("smile");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Subsequent call resolves from TTL cache cleanly
    const c = await api.site();
    expect(c.greeting).toBe("hi");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Invalidation forces fresh fetch cleanly
    invalidateApiCache("site");
    await api.site();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("respects AbortSignal cancellation cleanly on obsolete requests", async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_res, rej) => {
        init?.signal?.addEventListener("abort", () => {
          rej(new DOMException("Aborted", "AbortError"));
        });
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const ctrl = new AbortController();
    const pending = api.libraryList("quizzes", { q: "rain", signal: ctrl.signal });
    ctrl.abort();
    await expect(pending).rejects.toThrow("Request cancelled.");
  });
});
