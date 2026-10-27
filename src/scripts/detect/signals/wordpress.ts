import type { ProbeView } from "#detect/probe-view.ts";
import type { Signal, SignalHit } from "#detect/types.ts";
import { countMatches, hit, hostname, inRegion } from "#detect/utils/signal-match.ts";

const WP_CONTENT_MIN_HITS = 5;
const WP_BLOCK_MIN_DISTINCT = 3;
const HTTP_NOT_FOUND = 404;

const BODY_CLASS_RE = /<body\b[^>]*\sclass=["']([^"']*)["']/i;
const CLASS_ATTR_RE = /\sclass=["']([^"']*)["']/gi;
const WP_BLOCK_TOKEN_RE = /^wp-block-[a-z0-9_-]+$/i;

function bodyClassMatch(source: string, re: RegExp): SignalHit | null {
  const found = re.exec(BODY_CLASS_RE.exec(source)?.[1] ?? "");
  return found ? hit(`body class ${found[0]}`) : null;
}

function distinctBlockClasses(html: string): string[] {
  const tokens = [...html.matchAll(CLASS_ATTR_RE)].flatMap((m) => (m[1] ?? "").split(/\s+/));
  return [...new Set(tokens.filter((token) => WP_BLOCK_TOKEN_RE.test(token)))];
}

function matchBodyClass(re: RegExp): Signal["match"] {
  return (view: ProbeView) => bodyClassMatch(view.fullHtml, re);
}

export const wordpressSignals: Signal[] = [
  {
    id: "wp-meta-generator",
    platform: "wordpress",
    description: 'meta name="generator" content="WordPress <version>", either attribute order',
    tier: "strong",
    tier1Html: true,
    family: "wp-publish-marks",
    match: inRegion(
      "fullHtml",
      /<meta\b[^>]*(?:name=["']generator["'][^>]*content=["']WordPress(?:\s[^"']*)?["']|content=["']WordPress(?:\s[^"']*)?["'][^>]*name=["']generator["'])[^>]*>/i,
    ),
  },
  {
    id: "wp-link-api-w-org",
    platform: "wordpress",
    description: 'head <link rel="https://api.w.org/"> REST discovery link',
    tier: "strong",
    tier1Html: true,
    family: "wp-publish-marks",
    match: inRegion("head", /<link\b[^>]*rel=["']https:\/\/api\.w\.org\/["'][^>]*>/i),
  },
  {
    id: "wp-header-link-api-w-org",
    platform: "wordpress",
    description: 'Link response header carrying rel="https://api.w.org/"',
    tier: "strong",
    match: (view) => {
      const value = view.headers["link"];
      return value?.includes('rel="https://api.w.org/"') ? hit(`link: ${value}`) : null;
    },
  },
  {
    id: "wp-asset-wp-content",
    platform: "wordpress",
    description: "at least five /wp-content/(themes|plugins|uploads)/ references",
    tier: "strong",
    tier1Html: true,
    family: "wp-assets",
    match: (view) => {
      const count = countMatches(/\/wp-content\/(?:themes|plugins|uploads)\//gi, view.fullHtml);
      return count >= WP_CONTENT_MIN_HITS ? hit(`/wp-content/ ×${count}`) : null;
    },
  },
  {
    id: "wp-asset-wp-includes",
    platform: "wordpress",
    description: "/wp-includes/(js|css|blocks)/ core asset path",
    tier: "strong",
    tier1Html: true,
    family: "wp-assets",
    match: inRegion("fullHtml", /\/wp-includes\/(?:js|css|blocks)\//i),
  },
  {
    id: "wp-body-class-theme",
    platform: "wordpress",
    description: "wp-theme-<slug> class on the body tag",
    tier: "strong",
    tier1Html: true,
    family: "wp-body-classes",
    match: matchBodyClass(/\bwp-theme-[a-z0-9_-]+/i),
  },
  {
    id: "wp-body-class-embed-responsive",
    platform: "wordpress",
    description: "wp-embed-responsive class on the body tag",
    tier: "medium",
    family: "wp-body-classes",
    match: matchBodyClass(/\bwp-embed-responsive\b/i),
  },
  {
    id: "wp-body-class-object-id",
    platform: "wordpress",
    description: "postid-<n> or page-id-<n> class on the body tag",
    tier: "medium",
    family: "wp-body-classes",
    match: matchBodyClass(/\b(?:postid|page-id)-\d+\b/i),
  },
  {
    id: "wp-link-rsd-xmlrpc",
    platform: "wordpress",
    description: 'head <link rel="EditURI"> pointing at xmlrpc.php?rsd',
    tier: "medium",
    match: inRegion("head", /<link\b(?=[^>]*rel=["']EditURI["'])[^>]*xmlrpc\.php\?rsd[^>]*>/i),
  },
  {
    id: "wp-inline-emoji",
    platform: "wordpress",
    description: "wpemojiSettings inline script or wp-emoji-release.min.js loader",
    tier: "medium",
    match: inRegion("fullHtml", /wpemojiSettings|wp-emoji-release\.min\.js/),
  },
  {
    id: "wp-style-global-styles",
    platform: "wordpress",
    description: 'inline style element id="global-styles-inline-css"',
    tier: "medium",
    family: "wp-blocks",
    match: inRegion("fullHtml", /id=["']global-styles-inline-css["']/),
  },
  {
    id: "wp-class-wp-site-blocks",
    platform: "wordpress",
    description: "wp-site-blocks block-theme wrapper class",
    tier: "medium",
    family: "wp-blocks",
    match: inRegion("fullHtml", /\sclass=["'][^"']*\bwp-site-blocks\b/i),
  },
  {
    id: "wp-class-wp-block",
    platform: "wordpress",
    description: "at least three distinct wp-block-<name> class tokens",
    tier: "medium",
    family: "wp-blocks",
    match: (view) => {
      const distinct = distinctBlockClasses(view.fullHtml);
      return distinct.length >= WP_BLOCK_MIN_DISTINCT ?
          hit(`${distinct.length} distinct wp-block-* classes: ${distinct.slice(0, 6).join(", ")}`)
        : null;
    },
  },
  {
    id: "wp-link-oembed",
    platform: "wordpress",
    description: 'head <link rel="alternate"> to wp-json/oembed/1.0/embed',
    tier: "medium",
    match: inRegion("head", /<link\b(?=[^>]*rel=["']alternate["'])[^>]*wp-json\/oembed\/1\.0\/embed[^>]*>/i),
  },
  {
    id: "wp-404-error404",
    platform: "wordpress",
    description: "real 404 whose body tag carries the error404 class",
    tier: "medium",
    match: (view) =>
      view.notFound?.status === HTTP_NOT_FOUND ? bodyClassMatch(view.notFound.html, /\berror404\b/i) : null,
  },
  {
    id: "wp-robots-wp-admin",
    platform: "wordpress",
    description: "robots.txt Disallow: /wp-admin/",
    tier: "weak",
    match: (view) =>
      view.robotsTxt && /Disallow:\s*\/wp-admin\//i.test(view.robotsTxt) ? hit("Disallow: /wp-admin/") : null,
  },
  {
    id: "wp-sitemap-wordpress",
    platform: "wordpress",
    description: "core wp-sitemap marker, or the Yoast SEO sitemap index (Yoast SEO / -sitemap.xml</loc>)",
    tier: "weak",
    match: (view) => {
      const found = view.sitemapXml ? /wp-sitemap|Yoast SEO|-sitemap\.xml<\/loc>/.exec(view.sitemapXml) : null;
      return found ? hit(`sitemap marker ${found[0]}`) : null;
    },
  },
  {
    id: "wp-url-wordpress-com",
    platform: "wordpress",
    description: "host ending in .wordpress.com",
    tier: "strong",
    instant: true,
    tier1Html: true,
    match: (view) => {
      for (const url of [view.finalUrl, view.sourceUrl]) {
        const host = hostname(url);
        if (host && host.endsWith(".wordpress.com")) return hit(`host ${host}`);
      }
      return null;
    },
  },
];
