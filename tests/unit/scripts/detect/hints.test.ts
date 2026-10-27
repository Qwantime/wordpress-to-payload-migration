import { decodeHtmlAttribute, extractPlatformHints } from "#detect/hints.ts";
import { buildProbeView } from "#detect/probe-view.ts";
import type { ProbeData } from "#probe/read-probe-data.ts";

function probeData(homeHtml: string, headers: Record<string, string> = {}): ProbeData {
  return {
    sourceUrl: "https://example.com/",
    homeHtml,
    homeHttp: { status: 200, finalUrl: "https://example.com/", redirectChain: [], headers },
  };
}

const view = (homeHtml: string, headers: Record<string, string> = {}) => buildProbeView(probeData(homeHtml, headers));

describe("decodeHtmlAttribute", () => {
  it("decodes &quot; &#34; &amp; &lt; &gt; &#39;", () => {
    expect(decodeHtmlAttribute("&quot;a&quot; &#34;b&#34; &amp; &lt;c&gt; &#39;d&#39;")).toBe('"a" "b" & <c> \'d\'');
  });

  it("decodes &amp; last, avoiding double-decoding", () => {
    expect(decodeHtmlAttribute("&amp;quot;")).toBe("&quot;");
  });
});

describe("extractPlatformHints", () => {
  it("reads the generator version, the base path from the REST discovery link, and the theme", () => {
    const hints = extractPlatformHints(
      view(
        '<html><head><meta name="generator" content="WordPress 7.1" />'
          + '<link rel="https://api.w.org/" href="https://example.com/savara-lite/wp-json/" /></head>'
          + '<body class="home blog wp-embed-responsive wp-theme-savara-lite"></body></html>',
      ),
    );

    expect(hints).toEqual({
      wordpressVersion: "7.1",
      wordpressBasePath: "/savara-lite/",
      wordpressTheme: "savara-lite",
    });
  });

  it("reads a root install's base path as /", () => {
    const hints = extractPlatformHints(
      view(
        '<html><head><link rel="https://api.w.org/" href="https://example.com/wp-json/" /></head><body></body></html>',
      ),
    );
    expect(hints.wordpressBasePath).toBe("/");
  });

  it("reads the base path from a plain-permalink ?rest_route= discovery link", () => {
    const hints = extractPlatformHints(
      view(
        '<html><head><link rel="https://api.w.org/" href="https://example.com/blog/?rest_route=/" /></head><body></body></html>',
      ),
    );
    expect(hints).toEqual({ wordpressBasePath: "/blog/", wordpressPlainPermalinks: true });
  });

  it("reads a root install's base path as / and flags plain permalinks from an index.php?rest_route= link", () => {
    const hints = extractPlatformHints(
      view(
        '<html><head><link rel="https://api.w.org/" href="https://example.com/index.php?rest_route=/" /></head><body></body></html>',
      ),
    );
    expect(hints).toEqual({ wordpressBasePath: "/", wordpressPlainPermalinks: true });
  });

  it("drops a trailing index.php from a PATHINFO discovery link without flagging plain permalinks", () => {
    const hints = extractPlatformHints(
      view(
        '<html><head><link rel="https://api.w.org/" href="https://example.com/blog/index.php/wp-json/" /></head><body></body></html>',
      ),
    );
    expect(hints).toEqual({ wordpressBasePath: "/blog/" });
  });

  it("decodes an html-escaped discovery link before reading it", () => {
    const hints = extractPlatformHints(
      view(
        '<html><head><link rel="https://api.w.org/" href="https://example.com/blog/?rest_route=/&amp;x=1" /></head><body></body></html>',
      ),
    );
    expect(hints.wordpressBasePath).toBe("/blog/");
  });

  it("falls back to the Link header when the head carries no discovery link", () => {
    const hints = extractPlatformHints(
      view("<html><head></head><body></body></html>", {
        link: '<https://example.com/news/wp-json/>; rel="https://api.w.org/"',
      }),
    );
    expect(hints.wordpressBasePath).toBe("/news/");
  });

  it("yields no version for a bare generator meta", () => {
    const hints = extractPlatformHints(
      view('<html><head><meta name="generator" content="WordPress" /></head><body></body></html>'),
    );
    expect(hints).toEqual({});
  });

  it("falls back to the most frequent /wp-content/themes/<slug>/ when the body has no wp-theme class", () => {
    const hints = extractPlatformHints(
      view(
        '<html><body><link href="/wp-content/themes/astra/style.css"><script src="/wp-content/themes/astra/a.js"></script><img src="/wp-content/themes/other/x.png"></body></html>',
      ),
    );
    expect(hints.wordpressTheme).toBe("astra");
  });

  it("returns an empty object for a page with no WordPress markers", () => {
    expect(extractPlatformHints(view("<html><head></head><body></body></html>"))).toEqual({});
  });
});
