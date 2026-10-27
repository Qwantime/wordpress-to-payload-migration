import { buildProbeView, type ProbeView } from "#detect/probe-view.ts";
import { wordpressSignals } from "#detect/signals/wordpress.ts";
import type { Signal } from "#detect/types.ts";
import type { ProbeData } from "#probe/read-probe-data.ts";

type Http = ProbeData["homeHttp"];

function http(overrides: Partial<Http> = {}): Http {
  return {
    status: 200,
    finalUrl: "https://example.com/",
    redirectChain: [],
    headers: {},
    ...overrides,
  };
}

function view(overrides: Partial<ProbeData> = {}): ProbeView {
  return buildProbeView({
    sourceUrl: "https://example.com/",
    homeHtml: "<html><head></head><body></body></html>",
    homeHttp: http(),
    ...overrides,
  });
}

function find(signals: Signal[], id: string): Signal {
  const signal = signals.find((s) => s.id === id);
  if (!signal) throw new Error(`unknown signal id: ${id}`);
  return signal;
}

function page(head: string, body = "<body></body>"): ProbeView {
  return view({ homeHtml: `<html><head>${head}</head>${body}</html>` });
}

const GENERATOR = '<meta name="generator" content="WordPress 7.1" />';
const API_LINK = '<link rel="https://api.w.org/" href="https://example.com/blog/wp-json/" />';
const BODY = '<body class="home blog wp-embed-responsive wp-theme-savara-lite">';

const matches = (id: string, v: ProbeView) => find(wordpressSignals, id).match(v) !== null;

describe("signal registry invariants", () => {
  it("has ids unique across the registry", () => {
    const ids = wordpressSignals.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("starts every id with wp-", () => {
    expect(wordpressSignals.every((s) => s.id.startsWith("wp-"))).toBe(true);
  });

  it("tags every signal with platform wordpress", () => {
    expect(wordpressSignals.every((s) => s.platform === "wordpress")).toBe(true);
  });

  it("gives the registry at least one instant host signal", () => {
    expect(wordpressSignals.filter((s) => s.instant).length).toBeGreaterThanOrEqual(1);
  });

  it("gives the registry at least five tier1Html signals", () => {
    expect(wordpressSignals.filter((s) => s.tier1Html).length).toBeGreaterThanOrEqual(5);
  });

  it("marks every instant signal as tier1Html", () => {
    expect(wordpressSignals.filter((s) => s.instant).every((s) => s.tier1Html)).toBe(true);
  });
});

describe("wordpress matchers", () => {
  it("wp-meta-generator matches the core generator meta in either attribute order", () => {
    const signal = find(wordpressSignals, "wp-meta-generator");
    expect(signal.match(view({ homeHtml: `<html><head>${GENERATOR}</head><body></body></html>` }))).not.toBeNull();
    expect(
      signal.match(
        view({ homeHtml: '<html><head><meta content="WordPress 6.5" name="generator"></head><body></body></html>' }),
      ),
    ).not.toBeNull();
    expect(
      signal.match(view({ homeHtml: "<html><head><meta name='generator' content='WordPress'></head></html>" })),
    ).not.toBeNull();
    expect(
      signal.match(view({ homeHtml: '<html><head><meta name="generator" content="Webflow"></head></html>' })),
    ).toBeNull();
  });

  it("wp-link-api-w-org matches the discovery link in the head only", () => {
    expect(matches("wp-link-api-w-org", page(API_LINK))).toBe(true);
    expect(matches("wp-link-api-w-org", page("", `<body>${API_LINK}</body>`))).toBe(false);
    expect(matches("wp-link-api-w-org", page(""))).toBe(false);
  });

  it("wp-header-link-api-w-org reads the REST discovery Link header without calling it", () => {
    const signal = find(wordpressSignals, "wp-header-link-api-w-org");
    const headers = { link: '<https://example.com/wp-json/>; rel="https://api.w.org/"' };
    expect(signal.match(view({ homeHttp: http({ headers }) }))).not.toBeNull();
    expect(signal.match(view())).toBeNull();
  });

  it("wp-asset-wp-content needs at least five wp-content references", () => {
    const signal = find(wordpressSignals, "wp-asset-wp-content");
    const refs = (n: number) =>
      Array.from({ length: n }, (_, i) => `<img src="/wp-content/uploads/2026/03/a${i}.webp">`).join("");
    expect(signal.match(view({ homeHtml: `<html><body>${refs(5)}</body></html>` }))).not.toBeNull();
    expect(signal.match(view({ homeHtml: `<html><body>${refs(4)}</body></html>` }))).toBeNull();
  });

  it("wp-asset-wp-includes matches js, css and blocks under wp-includes", () => {
    expect(
      matches("wp-asset-wp-includes", page('<script src="/wp-includes/js/wp-emoji-release.min.js"></script>')),
    ).toBe(true);
    expect(
      matches("wp-asset-wp-includes", page('<link href="/wp-includes/css/dist/block-library/style.min.css">')),
    ).toBe(true);
    expect(matches("wp-asset-wp-includes", page('<script src="/includes/js/app.js"></script>'))).toBe(false);
  });

  it("wp-body-class-theme reads wp-theme-<slug> off the body tag only", () => {
    const signal = find(wordpressSignals, "wp-body-class-theme");
    expect(signal.match(view({ homeHtml: `<html>${BODY}</body></html>` }))).not.toBeNull();
    expect(signal.match(view({ homeHtml: '<html><body><p class="wp-theme-x"></p></body></html>' }))).toBeNull();
  });

  it("wp-body-class-embed-responsive reads the body class", () => {
    expect(matches("wp-body-class-embed-responsive", page("", BODY))).toBe(true);
    expect(matches("wp-body-class-embed-responsive", page("", '<body class="home"></body>'))).toBe(false);
  });

  it("wp-body-class-object-id matches postid-<n> and page-id-<n>", () => {
    expect(matches("wp-body-class-object-id", page("", '<body class="single postid-146"></body>'))).toBe(true);
    expect(matches("wp-body-class-object-id", page("", '<body class="page page-id-2"></body>'))).toBe(true);
    expect(matches("wp-body-class-object-id", page("", '<body class="postid-abc"></body>'))).toBe(false);
  });

  it("wp-link-rsd-xmlrpc matches the EditURI link to xmlrpc.php?rsd", () => {
    const link =
      '<link rel="EditURI" type="application/rsd+xml" title="RSD" href="https://example.com/xmlrpc.php?rsd" />';
    expect(matches("wp-link-rsd-xmlrpc", page(link))).toBe(true);
    expect(matches("wp-link-rsd-xmlrpc", page('<link rel="EditURI" href="/other.xml">'))).toBe(false);
  });

  it("wp-inline-emoji matches the emoji settings or loader script", () => {
    expect(matches("wp-inline-emoji", page("<script>window._wpemojiSettings = {};</script>"))).toBe(true);
    expect(matches("wp-inline-emoji", page('<script src="/wp-includes/js/wp-emoji-release.min.js"></script>'))).toBe(
      true,
    );
    expect(matches("wp-inline-emoji", page("<script>window.emoji = {};</script>"))).toBe(false);
  });

  it("wp-style-global-styles matches the inline global styles element", () => {
    expect(matches("wp-style-global-styles", page('<style id="global-styles-inline-css">a{}</style>'))).toBe(true);
    expect(matches("wp-style-global-styles", page("<style>a{}</style>"))).toBe(false);
  });

  it("wp-class-wp-site-blocks matches a class attribute containing wp-site-blocks", () => {
    expect(matches("wp-class-wp-site-blocks", page("", '<body><div class="wp-site-blocks"></div></body>'))).toBe(true);
    expect(matches("wp-class-wp-site-blocks", page("", '<body><div class="site-blocks"></div></body>'))).toBe(false);
  });

  it("wp-class-wp-block needs three distinct wp-block-<name> classes", () => {
    const blocks = (names: string[]) =>
      `<body>${names.map((n) => `<div class="wp-block-${n}"></div>`).join("")}</body>`;
    expect(matches("wp-class-wp-block", page("", blocks(["paragraph", "image", "group"])))).toBe(true);
    expect(matches("wp-class-wp-block", page("", blocks(["paragraph", "paragraph", "paragraph", "image"])))).toBe(
      false,
    );
  });

  it("wp-link-oembed matches the oEmbed alternate link", () => {
    const link =
      '<link rel="alternate" type="application/json+oembed" href="https://example.com/wp-json/oembed/1.0/embed?url=x" />';
    expect(matches("wp-link-oembed", page(link))).toBe(true);
    expect(matches("wp-link-oembed", page('<link rel="alternate" href="/feed/">'))).toBe(false);
  });

  it("wp-404-error404 needs a real 404 whose body carries the error404 class", () => {
    const signal = find(wordpressSignals, "wp-404-error404");
    const html = '<html><body class="error404 wp-embed-responsive"></body></html>';
    expect(signal.match(view({ notFound: { html, status: 404 } }))).not.toBeNull();
    expect(signal.match(view({ notFound: { html, status: 200 } }))).toBeNull();
    expect(signal.match(view())).toBeNull();
  });

  it("wp-robots-wp-admin matches the wp-admin Disallow rule", () => {
    expect(
      find(wordpressSignals, "wp-robots-wp-admin").match(view({ robotsTxt: "User-agent: *\nDisallow: /wp-admin/\n" })),
    ).not.toBeNull();
    expect(find(wordpressSignals, "wp-robots-wp-admin").match(view({ robotsTxt: "Disallow: /admin/" }))).toBeNull();
    expect(find(wordpressSignals, "wp-robots-wp-admin").match(view())).toBeNull();
  });

  it("wp-sitemap-wordpress matches the core sitemap and the Yoast index", () => {
    const signal = find(wordpressSignals, "wp-sitemap-wordpress");
    expect(signal.match(view({ sitemapXml: "<urlset><!-- wp-sitemap --></urlset>" }))).not.toBeNull();
    expect(signal.match(view({ sitemapXml: "<!-- generated by Yoast SEO --><sitemapindex/>" }))).not.toBeNull();
    expect(
      signal.match(view({ sitemapXml: "<sitemapindex><loc>https://e.com/post-sitemap.xml</loc></sitemapindex>" })),
    ).not.toBeNull();
    expect(signal.match(view({ sitemapXml: "<urlset><url><loc>https://e.com/</loc></url></urlset>" }))).toBeNull();
  });

  it("wp-url-wordpress-com is an instant signal on a *.wordpress.com host", () => {
    const signal = find(wordpressSignals, "wp-url-wordpress-com");
    expect(signal.instant).toBe(true);
    expect(signal.match(view({ sourceUrl: "https://demo.wordpress.com/" }))).not.toBeNull();
    expect(signal.match(view({ homeHttp: http({ finalUrl: "https://demo.wordpress.com/" }) }))).not.toBeNull();
    expect(signal.match(view({ sourceUrl: "https://wordpress.com.example.org/" }))).toBeNull();
  });

  it("ignores Cloudflare headers and the ?ver= query string", () => {
    const v = view({
      homeHtml: '<html><head><link href="/style.css?ver=6.5"></head><body></body></html>',
      homeHttp: http({ headers: { server: "cloudflare", "cf-ray": "abc" } }),
    });
    expect(wordpressSignals.filter((s) => s.match(v) !== null)).toEqual([]);
  });
});
