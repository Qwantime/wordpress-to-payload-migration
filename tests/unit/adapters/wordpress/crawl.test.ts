import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildPagesData } from "#adapters/shared/pages.ts";
import { crawlWordPress } from "#adapters/wordpress/crawl.ts";
import type { FetchClient, FetchResponse } from "#lib/fetch/create-fetch-client/index.ts";
import type { Logger } from "#lib/logger.ts";
import { openSnapshotStore } from "#lib/snapshot-store/index.ts";

const ORIGIN = "https://example.com";
const BASE = "/savara-lite/";
const HOME = `${ORIGIN}/savara-lite`;
const at = (path: string) => `${ORIGIN}${BASE}${path}`;
const CORE_INDEX = at("wp-sitemap.xml");
const PLUGIN_INDEX = at("sitemap_index.xml");
const SITEMAP_INDEXES = [CORE_INDEX, PLUGIN_INDEX];

function fetchResponse(url: string, overrides: Partial<FetchResponse> = {}): FetchResponse {
  return {
    status: 200,
    finalUrl: url,
    redirectChain: [],
    headers: { "content-type": "text/html" },
    body: Buffer.from(""),
    ...overrides,
  };
}

const ok = (url: string, body: string, overrides: Partial<FetchResponse> = {}) =>
  fetchResponse(url, { body: Buffer.from(body), ...overrides });

const NO_SITEMAPS: Record<string, FetchResponse> = {
  [CORE_INDEX]: fetchResponse(CORE_INDEX, { status: 404 }),
  [PLUGIN_INDEX]: fetchResponse(PLUGIN_INDEX, { status: 404 }),
};

const page = (bodyClass: string, links: string[] = [], lang = "en-US", head = "") =>
  `<!doctype html><html lang="${lang}"><head>${head}</head><body class="${bodyClass}">`
  + links.map((href) => `<a href="${href}">x</a>`).join("")
  + "</body></html>";

const HOME_CLASS = "home blog wp-embed-responsive wp-theme-savara-lite";
const post = (id: number) => page(`wp-singular single single-post postid-${id} wp-embed-responsive`);

function urlset(locs: string[]): string {
  const urls = locs.map((loc) => `<url><loc>${loc}</loc></url>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;
}

function sitemapindex(locs: string[]): string {
  const sitemaps = locs.map((loc) => `<sitemap><loc>${loc}</loc></sitemap>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemaps}</sitemapindex>`;
}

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

function silentLogger(): Logger {
  return {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  };
}

async function runCrawl(
  responses: Record<string, FetchResponse>,
  overrides: { sitemapUrls?: string[]; maxPages?: number } = {},
) {
  const projectPath = await mkdtemp(join(tmpdir(), "wordpress-crawl-test-"));
  try {
    const client = createFakeFetchClient(responses);
    const store = await openSnapshotStore(projectPath, client);
    const result = await crawlWordPress({
      origin: ORIGIN,
      basePath: BASE,
      sourceUrl: `${HOME}/`,
      sitemapUrls: overrides.sitemapUrls ?? [],
      store,
      maxPages: overrides.maxPages ?? 100,
      logger: silentLogger(),
    });

    return { result, calls: client.calls, pageCalls: client.calls.filter((url) => !url.endsWith(".xml")) };
  } finally {
    await rm(projectPath, { recursive: true, force: true });
  }
}

describe("crawlWordPress", () => {
  it("records the blog front page and its posts, follows /page/2/ without recording it, and never fetches feeds, archives, shortlinks or uploads", async () => {
    const { result, calls } = await runCrawl({
      ...NO_SITEMAPS,
      [HOME]: ok(
        HOME,
        page(HOME_CLASS, [
          "/savara-lite/2026/02/06/one/",
          "/savara-lite/2026/02/06/two/",
          "/savara-lite/page/2/",
          "/savara-lite/feed/",
          "/savara-lite/category/x/",
          "/savara-lite/?p=1",
          "/savara-lite/wp-content/uploads/sites/173/2026/08/dock.webp",
          "/?utm_source=x",
        ]),
      ),
      [at("page/2")]: ok(
        at("page/2"),
        page("home blog paged wp-embed-responsive paged-2", ["/savara-lite/2026/02/06/three/"]),
      ),
      [at("2026/02/06/one")]: ok(at("2026/02/06/one"), post(1)),
      [at("2026/02/06/two")]: ok(at("2026/02/06/two"), post(2)),
      [at("2026/02/06/three")]: ok(at("2026/02/06/three"), post(3)),
    });

    expect(result.warnings).toEqual([]);
    expect(result.pages).toEqual([
      { route: "/", kind: "static", localeId: "en-US", source: "crawl" },
      {
        route: "/2026/02/06/one",
        kind: "item",
        collectionKey: "post",
        slug: "one",
        localeId: "en-US",
        source: "crawl",
      },
      {
        route: "/2026/02/06/two",
        kind: "item",
        collectionKey: "post",
        slug: "two",
        localeId: "en-US",
        source: "crawl",
      },
      {
        route: "/2026/02/06/three",
        kind: "item",
        collectionKey: "post",
        slug: "three",
        localeId: "en-US",
        source: "crawl",
      },
    ]);
    expect([...calls].sort()).toEqual(
      [
        ...SITEMAP_INDEXES,
        HOME,
        at("page/2"),
        at("2026/02/06/one"),
        at("2026/02/06/two"),
        at("2026/02/06/three"),
      ].sort(),
    );
  });

  it("never fetches links outside the base path", async () => {
    const { result, calls } = await runCrawl({
      ...NO_SITEMAPS,
      [HOME]: ok(HOME, page(HOME_CLASS, ["/", "/other-site/x"])),
    });

    expect(result.warnings).toEqual([]);
    expect(calls).not.toContain(`${ORIGIN}/`);
    expect(calls).not.toContain(`${ORIGIN}/other-site/x`);
  });

  it("seeds from the subsite sitemap and types an untyped page from its sitemap", async () => {
    const { result } = await runCrawl({
      [CORE_INDEX]: fetchResponse(CORE_INDEX, { status: 404 }),
      [PLUGIN_INDEX]: ok(
        PLUGIN_INDEX,
        sitemapindex([at("page-sitemap.xml"), at("gutenverse-form-sitemap.xml"), at("post-sitemap.xml")]),
      ),
      [at("page-sitemap.xml")]: ok(at("page-sitemap.xml"), urlset([at("sample-page/")])),
      [at("gutenverse-form-sitemap.xml")]: ok(
        at("gutenverse-form-sitemap.xml"),
        urlset([at("gutenverse-form/form-booking/")]),
      ),
      [at("post-sitemap.xml")]: ok(at("post-sitemap.xml"), urlset([at("untyped-post/")])),
      [HOME]: ok(HOME, page(HOME_CLASS)),
      [at("sample-page")]: ok(at("sample-page"), page("wp-singular page-template-default page page-id-2")),
      [at("gutenverse-form/form-booking")]: ok(
        at("gutenverse-form/form-booking"),
        page("wp-singular single single-gutenverse-form postid-157"),
      ),
      [at("untyped-post")]: ok(at("untyped-post"), page("wp-embed-responsive")),
    });

    expect(result.pages).toContainEqual({
      route: "/sample-page",
      kind: "static",
      localeId: "en-US",
      source: "sitemap",
    });
    expect(result.pages).toContainEqual({
      route: "/gutenverse-form/form-booking",
      kind: "item",
      collectionKey: "gutenverse-form",
      slug: "form-booking",
      localeId: "en-US",
      source: "sitemap",
    });
    expect(result.pages).toContainEqual({
      route: "/untyped-post",
      kind: "item",
      collectionKey: "post",
      slug: "untyped-post",
      localeId: "en-US",
      source: "sitemap",
    });
    expect(result.warnings).toEqual([`classified from sitemap: ${at("untyped-post")} as post`]);
  });

  it("lets the body class win over a sitemap that lists the front page as a post", async () => {
    const { result } = await runCrawl({
      [CORE_INDEX]: fetchResponse(CORE_INDEX, { status: 404 }),
      [PLUGIN_INDEX]: ok(PLUGIN_INDEX, sitemapindex([at("post-sitemap.xml")])),
      [at("post-sitemap.xml")]: ok(at("post-sitemap.xml"), urlset([`${HOME}/`])),
      [HOME]: ok(HOME, page(HOME_CLASS)),
    });

    expect(result.warnings).toEqual([]);
    expect(result.pages.map((record) => [record.route, record.kind, record.source])).toEqual([
      ["/", "static", "crawl"],
      ["/", "static", "sitemap"],
    ]);
  });

  it("keeps the body class type and warns when the sitemap names another type", async () => {
    const { result } = await runCrawl({
      [CORE_INDEX]: fetchResponse(CORE_INDEX, { status: 404 }),
      [PLUGIN_INDEX]: ok(PLUGIN_INDEX, sitemapindex([at("product-sitemap.xml")])),
      [at("product-sitemap.xml")]: ok(at("product-sitemap.xml"), urlset([at("2026/02/06/a/")])),
      [HOME]: ok(HOME, page(HOME_CLASS)),
      [at("2026/02/06/a")]: ok(at("2026/02/06/a"), post(1)),
    });

    expect(result.pages).toContainEqual(expect.objectContaining({ route: "/2026/02/06/a", collectionKey: "post" }));
    expect(result.warnings).toEqual([
      `sitemap type product disagrees with body class type post: ${at("2026/02/06/a")}`,
    ]);
  });

  it("fetches only the probe sitemap URLs that are in scope", async () => {
    const { calls } = await runCrawl(
      {
        ...NO_SITEMAPS,
        [HOME]: ok(HOME, page(HOME_CLASS)),
        [at("sample-page")]: ok(at("sample-page"), page("page page-id-2")),
      },
      { sitemapUrls: ["https://example.com/x", at("sample-page")] },
    );

    expect(calls).toContain(at("sample-page"));
    expect(calls).not.toContain("https://example.com/x");
  });

  it("warns about a page with no WordPress body class, records nothing for it and does not follow its links", async () => {
    const { result, calls } = await runCrawl({
      ...NO_SITEMAPS,
      [HOME]: ok(HOME, page(HOME_CLASS, ["/savara-lite/landing/"])),
      [at("landing")]: ok(at("landing"), page("landing", ["/savara-lite/hidden/"])),
    });

    expect(result.warnings).toEqual([`non-wordpress page: ${at("landing")}`]);
    expect(result.pages.map((record) => record.route)).toEqual(["/"]);
    expect(calls).not.toContain(at("hidden"));
  });

  it("keeps the root locale: drops hreflang prefixes in another language and pages whose lang differs", async () => {
    const { result, calls } = await runCrawl({
      ...NO_SITEMAPS,
      [HOME]: ok(
        HOME,
        page(
          HOME_CLASS,
          ["/savara-lite/fr/about/", "/savara-lite/about/"],
          "en-US",
          `<link rel="alternate" hreflang="fr" href="${ORIGIN}/savara-lite/fr/" />`,
        ),
      ),
      [at("about")]: ok(at("about"), page("page page-id-5", ["/savara-lite/deeper/"], "fr-FR")),
    });

    expect(calls).toContain(at("about"));
    expect(calls).not.toContain(at("fr/about"));
    expect(calls).not.toContain(at("deeper"));
    expect(result.warnings).toContain("dropped locale prefix /savara-lite/fr/");
    expect(result.warnings).toContain(`dropped other-locale url: ${at("fr/about")}`);
    expect(result.warnings).toContain(`dropped other-locale page: ${at("about")} (fr-FR)`);
    expect(result.pages.map((record) => record.route)).toEqual(["/"]);
  });

  it("warns and records nothing for a page that redirects out of the base path", async () => {
    const { result } = await runCrawl({
      ...NO_SITEMAPS,
      [HOME]: ok(HOME, page(HOME_CLASS, ["/savara-lite/moved/"])),
      [at("moved")]: ok(at("moved"), page("page page-id-9"), { finalUrl: `${ORIGIN}/elsewhere/moved` }),
    });

    expect(result.warnings).toEqual([`redirected out of scope: ${at("moved")} -> ${ORIGIN}/elsewhere/moved`]);
    expect(result.pages.map((record) => record.route)).toEqual(["/"]);
  });

  it("stops after exactly maxPages page fetches, not counting sitemap fetches", async () => {
    const { result, pageCalls } = await runCrawl(
      {
        ...NO_SITEMAPS,
        [HOME]: ok(HOME, page(HOME_CLASS, ["/savara-lite/a/", "/savara-lite/b/", "/savara-lite/c/"])),
        [at("a")]: ok(at("a"), post(1)),
        [at("b")]: ok(at("b"), post(2)),
        [at("c")]: ok(at("c"), post(3)),
      },
      { maxPages: 2 },
    );

    expect(pageCalls).toEqual([HOME, at("a")]);
    expect(result.warnings).toEqual(["maxPages reached (2)"]);
  });

  it("warns when one object id appears on two routes", async () => {
    const { result } = await runCrawl({
      ...NO_SITEMAPS,
      [HOME]: ok(HOME, page(HOME_CLASS, ["/savara-lite/x/", "/savara-lite/y/"])),
      [at("x")]: ok(at("x"), post(7)),
      [at("y")]: ok(at("y"), post(7)),
    });

    expect(result.warnings).toEqual(["object id 7 appears on multiple routes: /x, /y"]);
  });

  it("emits one record per source for a URL reached from a link and from a sitemap", async () => {
    const { result } = await runCrawl(
      {
        ...NO_SITEMAPS,
        [HOME]: ok(HOME, page(HOME_CLASS, ["/savara-lite/sample-page/"])),
        [at("sample-page")]: ok(at("sample-page"), page("page page-id-2")),
      },
      { sitemapUrls: [at("sample-page/")] },
    );

    expect(
      result.pages
        .filter((record) => record.route === "/sample-page")
        .map((record) => record.source)
        .sort(),
    ).toEqual(["crawl", "sitemap"]);
  });

  it("warns on a thrown fetch and on an error status, and keeps crawling", async () => {
    const { result } = await runCrawl({
      ...NO_SITEMAPS,
      [HOME]: ok(HOME, page(HOME_CLASS, ["/savara-lite/broken/", "/savara-lite/gone/", "/savara-lite/fine/"])),
      [at("gone")]: ok(at("gone"), page("error404"), { status: 500 }),
      [at("fine")]: ok(at("fine"), page("page page-id-3")),
    });

    expect(result.warnings).toEqual([
      `fetch error: ${at("broken")}: fake client: no response configured for ${at("broken")}`,
      `fetch failed: ${at("gone")} (status 500)`,
    ]);
    expect(result.pages.map((record) => record.route)).toEqual(["/", "/fine"]);
  });

  it("records routes relative to the base path", async () => {
    const { result } = await runCrawl({
      ...NO_SITEMAPS,
      [HOME]: ok(HOME, page(HOME_CLASS, ["/savara-lite/2026/02/06/a/", "/savara-lite/sample-page/"])),
      [at("2026/02/06/a")]: ok(at("2026/02/06/a"), post(1), { finalUrl: at("2026/02/06/a/") }),
      [at("sample-page")]: ok(at("sample-page"), page("page page-id-2"), { finalUrl: at("sample-page/") }),
    });

    expect(result.pages.map(({ route, slug }) => ({ route, slug }))).toEqual([
      { route: "/", slug: undefined },
      { route: "/2026/02/06/a", slug: "a" },
      { route: "/sample-page", slug: undefined },
    ]);
  });

  it("keeps posts spread over several dates as static pages, since they share no URL prefix", async () => {
    const { result } = await runCrawl({
      ...NO_SITEMAPS,
      [HOME]: ok(HOME, page(HOME_CLASS, ["/savara-lite/2025/11/03/older/", "/savara-lite/2026/02/06/newer/"])),
      [at("2025/11/03/older")]: ok(at("2025/11/03/older"), post(1)),
      [at("2026/02/06/newer")]: ok(at("2026/02/06/newer"), post(2)),
    });

    const data = buildPagesData(result.pages);

    expect(data.collections).toEqual([]);
    expect(data.pages).toEqual([
      { route: "/", kind: "static", localeId: "en-US", sources: ["crawl"] },
      { route: "/2025/11/03/older", kind: "static", localeId: "en-US", sources: ["crawl"] },
      { route: "/2026/02/06/newer", kind: "static", localeId: "en-US", sources: ["crawl"] },
    ]);
  });

  it("groups posts that share one date into a post collection under that date", async () => {
    const { result } = await runCrawl({
      ...NO_SITEMAPS,
      [HOME]: ok(HOME, page(HOME_CLASS, ["/savara-lite/2026/02/06/a/", "/savara-lite/2026/02/06/b/"])),
      [at("2026/02/06/a")]: ok(at("2026/02/06/a"), post(1)),
      [at("2026/02/06/b")]: ok(at("2026/02/06/b"), post(2)),
    });

    expect(buildPagesData(result.pages).collections).toEqual([
      { key: "post", routePattern: "/2026/02/06/:slug", itemCount: 2 },
    ]);
  });

  it("crawls a root install: routes from /, root-level posts recorded as items and kept static by the prefix rule", async () => {
    const root = (path: string) => `${ORIGIN}/${path}`;
    const projectPath = await mkdtemp(join(tmpdir(), "wordpress-crawl-test-"));
    try {
      const client = createFakeFetchClient({
        [root("wp-sitemap.xml")]: fetchResponse(root("wp-sitemap.xml"), { status: 404 }),
        [root("sitemap_index.xml")]: fetchResponse(root("sitemap_index.xml"), { status: 404 }),
        [root("")]: ok(root(""), page(HOME_CLASS, ["/hello-world/", "/about/", "/feed/", "/savara-lite/x/"])),
        [root("hello-world")]: ok(root("hello-world"), post(1)),
        [root("about")]: ok(root("about"), page("page page-id-2")),
        [root("savara-lite/x")]: ok(root("savara-lite/x"), page("page page-id-3")),
      });
      const result = await crawlWordPress({
        origin: ORIGIN,
        basePath: "/",
        sourceUrl: root(""),
        sitemapUrls: [],
        store: await openSnapshotStore(projectPath, client),
        maxPages: 100,
        logger: silentLogger(),
      });

      expect(client.calls).not.toContain(root("feed"));
      expect(result.pages.map(({ route, kind }) => ({ route, kind }))).toEqual([
        { route: "/", kind: "static" },
        { route: "/hello-world", kind: "item" },
        { route: "/about", kind: "static" },
        { route: "/savara-lite/x", kind: "static" },
      ]);
      expect(buildPagesData(result.pages).collections).toEqual([]);
    } finally {
      await rm(projectPath, { recursive: true, force: true });
    }
  });
});
