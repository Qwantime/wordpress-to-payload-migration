import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { wordpressInventoryCrawler } from "#adapters/wordpress/inventory.ts";
import type { FetchClient, FetchResponse } from "#lib/fetch/create-fetch-client/index.ts";
import type { Logger } from "#lib/logger.ts";
import { openSnapshotStore } from "#lib/snapshot-store/index.ts";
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

  it("rejects a site on plain permalinks before fetching anything", async () => {
    await expect(
      wordpressInventoryCrawler({
        origin: "https://e.com",
        sourceUrl: "https://e.com/",
        sitemapUrls: [],
        platformHints: { wordpressBasePath: "/", wordpressPlainPermalinks: true },
        store: storeThatMustNotFetch(),
        maxPages: 10,
        logger: silentLogger(),
      }),
    ).rejects.toThrow("plain permalinks are not supported");
  });
});

function htmlResponse(url: string, body: string, status = 200): FetchResponse {
  return {
    status,
    finalUrl: url,
    redirectChain: [],
    headers: { "content-type": "text/html" },
    body: Buffer.from(body),
  };
}

const wordpressPage = (bodyClass: string, links: string[] = []) =>
  `<!doctype html><html lang="en-US"><head></head><body class="${bodyClass}">`
  + links.map((href) => `<a href="${href}">x</a>`).join("")
  + "</body></html>";

async function crawlSite(responses: Record<string, FetchResponse>) {
  const projectPath = await mkdtemp(join(tmpdir(), "wordpress-inventory-test-"));
  const warned: string[] = [];
  try {
    const client: FetchClient = {
      fetch: (url) => Promise.resolve(responses[url] ?? htmlResponse(url, "", 404)),
      setCrawlDelayMs: () => undefined,
    };
    const result = await wordpressInventoryCrawler({
      origin: "https://e.com",
      sourceUrl: "https://e.com/",
      sitemapUrls: [],
      platformHints: { wordpressBasePath: "/" },
      store: await openSnapshotStore(projectPath, client),
      maxPages: 10,
      logger: { ...silentLogger(), warn: (message) => warned.push(message) },
    });
    return { result, warned };
  } finally {
    await rm(projectPath, { recursive: true, force: true });
  }
}

describe("wordpressInventoryCrawler collection prefixes", () => {
  const post = (id: number) => wordpressPage(`wp-singular single single-post postid-${id}`);

  it("warns once per collection whose items share no URL prefix", async () => {
    const { result, warned } = await crawlSite({
      "https://e.com/": htmlResponse(
        "https://e.com/",
        wordpressPage("home blog", ["/2025/11/03/first/", "/2026/02/06/second/"]),
      ),
      "https://e.com/2025/11/03/first": htmlResponse("https://e.com/2025/11/03/first", post(1)),
      "https://e.com/2026/02/06/second": htmlResponse("https://e.com/2026/02/06/second", post(2)),
    });

    const expected = "collection post has no shared URL prefix; its pages are kept as static pages";
    expect(result.warnings).toEqual([expected]);
    expect(warned).toEqual([expected]);
  });

  it("adds no warning when every collection shares a prefix", async () => {
    const { result } = await crawlSite({
      "https://e.com/": htmlResponse(
        "https://e.com/",
        wordpressPage("home blog", ["/2026/02/06/a/", "/2026/02/06/b/"]),
      ),
      "https://e.com/2026/02/06/a": htmlResponse("https://e.com/2026/02/06/a", post(1)),
      "https://e.com/2026/02/06/b": htmlResponse("https://e.com/2026/02/06/b", post(2)),
    });

    expect(result.warnings).toEqual([]);
  });
});
