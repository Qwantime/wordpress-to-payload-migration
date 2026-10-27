import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { classifySitemapUrl, discoverSitemapSeeds } from "#adapters/wordpress/sitemap.ts";
import type { FetchClient, FetchResponse } from "#lib/fetch/create-fetch-client/index.ts";
import type { Logger } from "#lib/logger.ts";
import { openSnapshotStore } from "#lib/snapshot-store/index.ts";
import type { SnapshotStore } from "#lib/snapshot-store/types.ts";

const ORIGIN = "https://example.com";
const BASE = "/savara-lite/";
const at = (name: string) => `${ORIGIN}${BASE}${name}`;

function fetchResponse(url: string, overrides: Partial<FetchResponse> = {}): FetchResponse {
  return {
    status: 200,
    finalUrl: url,
    redirectChain: [],
    headers: { "content-type": "application/xml" },
    body: Buffer.from(""),
    ...overrides,
  };
}

const xml = (url: string, body: string) => fetchResponse(url, { body: Buffer.from(body) });
const notFound = (url: string) => fetchResponse(url, { status: 404 });

function createFakeFetchClient(responses: Record<string, FetchResponse>): FetchClient & { calls: string[] } {
  const calls: string[] = [];

  return {
    calls,
    fetch(url: string): Promise<FetchResponse> {
      calls.push(url);
      const response = responses[url];
      if (!response) {
        throw new Error(`fake client: no response configured for ${url}`);
      }
      return Promise.resolve(response);
    },
    setCrawlDelayMs(): void {},
  };
}

function recordingLogger(): Logger & { warnings: string[] } {
  const warnings: string[] = [];

  return {
    warnings,
    debug: () => undefined,
    info: () => undefined,
    warn: (msg: string) => {
      warnings.push(msg);
    },
    error: () => undefined,
  };
}

function urlset(locs: string[]): string {
  const urls = locs.map((loc) => `<url><loc>${loc}</loc></url>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;
}

function sitemapindex(locs: string[]): string {
  const sitemaps = locs.map((loc) => `<sitemap><loc>${loc}</loc></sitemap>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemaps}</sitemapindex>`;
}

async function withStore(
  responses: Record<string, FetchResponse>,
  run: (store: SnapshotStore, client: FetchClient & { calls: string[] }) => Promise<void>,
): Promise<void> {
  const projectPath = await mkdtemp(join(tmpdir(), "wordpress-sitemap-test-"));
  try {
    const client = createFakeFetchClient(responses);
    const store = await openSnapshotStore(projectPath, client);
    await run(store, client);
  } finally {
    await rm(projectPath, { recursive: true, force: true });
  }
}

describe("classifySitemapUrl", () => {
  it.each([
    ["https://e.com/wp-sitemap-posts-post-1.xml", { kind: "content", postType: "post" }],
    ["https://e.com/wp-sitemap-posts-page-1.xml", { kind: "content", postType: "page" }],
    ["https://e.com/wp-sitemap-posts-product-2.xml", { kind: "content", postType: "product" }],
    ["https://e.com/wp-sitemap-taxonomies-category-1.xml", { kind: "skip" }],
    ["https://e.com/wp-sitemap-users-1.xml", { kind: "skip" }],
    ["https://e.com/savara-lite/post-sitemap.xml", { kind: "content", postType: "post" }],
    ["https://e.com/savara-lite/post-sitemap2.xml", { kind: "content", postType: "post" }],
    ["https://e.com/savara-lite/gutenverse-form-sitemap.xml", { kind: "content", postType: "gutenverse-form" }],
    ["https://e.com/savara-lite/category-sitemap.xml", { kind: "skip" }],
    ["https://e.com/savara-lite/post_tag-sitemap.xml", { kind: "skip" }],
    ["https://e.com/savara-lite/author-sitemap.xml", { kind: "skip" }],
    ["https://e.com/sitemap-misc.xml", { kind: "unknown" }],
  ])("%s", (url, expected) => {
    expect(classifySitemapUrl(url)).toEqual(expected);
  });
});

describe("discoverSitemapSeeds", () => {
  it("reads the plugin index when the core index 404s, typing seeds and never fetching skipped children", async () => {
    const responses = {
      [at("wp-sitemap.xml")]: notFound(at("wp-sitemap.xml")),
      [at("sitemap_index.xml")]: xml(
        at("sitemap_index.xml"),
        sitemapindex([
          at("post-sitemap.xml"),
          at("page-sitemap.xml"),
          at("gutenverse-form-sitemap.xml"),
          at("category-sitemap.xml"),
          at("post_tag-sitemap.xml"),
          at("author-sitemap.xml"),
        ]),
      ),
      [at("post-sitemap.xml")]: xml(at("post-sitemap.xml"), urlset([at("2026/02/06/a/")])),
      [at("page-sitemap.xml")]: xml(at("page-sitemap.xml"), urlset([at("sample-page/")])),
      [at("gutenverse-form-sitemap.xml")]: xml(
        at("gutenverse-form-sitemap.xml"),
        urlset([at("gutenverse-form/form-booking/")]),
      ),
    };

    await withStore(responses, async (store, client) => {
      const seeds = await discoverSitemapSeeds({ origin: ORIGIN, basePath: BASE, store, logger: recordingLogger() });

      expect(seeds).toEqual([
        { url: at("2026/02/06/a/"), postType: "post" },
        { url: at("sample-page/"), postType: "page" },
        { url: at("gutenverse-form/form-booking/"), postType: "gutenverse-form" },
      ]);
      expect(client.calls).not.toContain(at("category-sitemap.xml"));
      expect(client.calls).not.toContain(at("post_tag-sitemap.xml"));
      expect(client.calls).not.toContain(at("author-sitemap.xml"));
    });
  });

  it("uses the core index and never tries the plugin index name", async () => {
    const responses = {
      [at("wp-sitemap.xml")]: xml(at("wp-sitemap.xml"), sitemapindex([at("wp-sitemap-posts-post-1.xml")])),
      [at("wp-sitemap-posts-post-1.xml")]: xml(at("wp-sitemap-posts-post-1.xml"), urlset([at("hello-world/")])),
    };

    await withStore(responses, async (store, client) => {
      const seeds = await discoverSitemapSeeds({ origin: ORIGIN, basePath: BASE, store, logger: recordingLogger() });

      expect(seeds).toEqual([{ url: at("hello-world/"), postType: "post" }]);
      expect(client.calls).not.toContain(at("sitemap_index.xml"));
    });
  });

  it("returns no seeds and no warning when both indexes 404", async () => {
    const responses = {
      [at("wp-sitemap.xml")]: notFound(at("wp-sitemap.xml")),
      [at("sitemap_index.xml")]: notFound(at("sitemap_index.xml")),
    };

    await withStore(responses, async (store) => {
      const logger = recordingLogger();
      const seeds = await discoverSitemapSeeds({ origin: ORIGIN, basePath: BASE, store, logger });

      expect(seeds).toEqual([]);
      expect(logger.warnings).toEqual([]);
    });
  });

  it("warns about a child that fails to fetch and keeps the other children", async () => {
    const responses = {
      [at("wp-sitemap.xml")]: notFound(at("wp-sitemap.xml")),
      [at("sitemap_index.xml")]: xml(
        at("sitemap_index.xml"),
        sitemapindex([at("post-sitemap.xml"), at("page-sitemap.xml")]),
      ),
      [at("page-sitemap.xml")]: xml(at("page-sitemap.xml"), urlset([at("sample-page/")])),
    };

    await withStore(responses, async (store) => {
      const logger = recordingLogger();
      const seeds = await discoverSitemapSeeds({ origin: ORIGIN, basePath: BASE, store, logger });

      expect(seeds).toEqual([{ url: at("sample-page/"), postType: "page" }]);
      expect(logger.warnings).toHaveLength(1);
    });
  });
});
