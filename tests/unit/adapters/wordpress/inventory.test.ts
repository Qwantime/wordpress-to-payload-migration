import { wordpressInventoryCrawler } from "#adapters/wordpress/inventory.ts";
import type { Logger } from "#lib/logger.ts";
import type { SnapshotStore } from "#lib/snapshot-store/types.ts";

function silentLogger(): Logger {
  return {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  };
}

function storeThatMustNotFetch(): SnapshotStore {
  const fail = (): never => {
    throw new Error("the store must not be touched");
  };

  return {
    has: fail,
    get: fail,
    entries: fail,
    fetchInto: fail,
    readBody: fail,
    attachDerived: fail,
    clearExceptProbe: fail,
  };
}

describe("wordpressInventoryCrawler", () => {
  it("rejects a source URL below the site root before fetching anything, naming the root", async () => {
    await expect(
      wordpressInventoryCrawler({
        origin: "https://e.com",
        sourceUrl: "https://e.com/blog/about",
        sitemapUrls: [],
        platformHints: { wordpressBasePath: "/blog/" },
        store: storeThatMustNotFetch(),
        maxPages: 10,
        logger: silentLogger(),
      }),
    ).rejects.toThrow("https://e.com/blog/");
  });
});
