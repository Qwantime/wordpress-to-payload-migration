import type { ProbeView } from "#detect/probe-view.ts";
import { type PlatformHints } from "#ir/detect.ts";

export function decodeHtmlAttribute(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

const GENERATOR_VERSION_RE = /<meta\b(?=[^>]*name=["']generator["'])[^>]*content=["']WordPress\s+([^"']+?)\s*["']/i;
const API_LINK_TAG_RE = /<link\b(?=[^>]*rel=["']https:\/\/api\.w\.org\/["'])[^>]*>/i;
const HREF_RE = /\shref=["']([^"']*)["']/i;
const API_LINK_HEADER_RE = /<([^>]+)>\s*;\s*rel="https:\/\/api\.w\.org\/"/i;
const BODY_CLASS_RE = /<body\b[^>]*\sclass=["']([^"']*)["']/i;
const BODY_THEME_RE = /\bwp-theme-([a-z0-9_-]+)/i;
const THEME_PATH_RE = /\/wp-content\/themes\/([a-z0-9_-]+)\//gi;
const REST_ROOT_SUFFIX_RE = /wp-json\/?$/;

function extractAttr(re: RegExp, source: string): string | undefined {
  return re.exec(source)?.[1];
}

function basePathOf(href: string): string | undefined {
  try {
    const pathname = new URL(decodeHtmlAttribute(href), "https://placeholder.invalid/").pathname;
    const stripped = pathname.replace(REST_ROOT_SUFFIX_RE, "");
    return stripped.endsWith("/") ? stripped : `${stripped}/`;
  } catch {
    return undefined;
  }
}

function extractBasePath(view: ProbeView): string | undefined {
  const tag = API_LINK_TAG_RE.exec(view.head)?.[0];
  const href = (tag && extractAttr(HREF_RE, tag)) ?? extractAttr(API_LINK_HEADER_RE, view.headers["link"] ?? "");
  return href === undefined ? undefined : basePathOf(href);
}

function mostFrequentThemePath(html: string): string | undefined {
  const counts = new Map<string, number>();
  for (const match of html.matchAll(THEME_PATH_RE)) {
    const slug = match[1] ?? "";
    counts.set(slug, (counts.get(slug) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function extractTheme(view: ProbeView): string | undefined {
  const bodyClass = extractAttr(BODY_CLASS_RE, view.fullHtml) ?? "";
  return extractAttr(BODY_THEME_RE, bodyClass) ?? mostFrequentThemePath(view.fullHtml);
}

export function extractPlatformHints(view: ProbeView): PlatformHints {
  const wordpressVersion = extractAttr(GENERATOR_VERSION_RE, view.fullHtml);
  const wordpressBasePath = extractBasePath(view);
  const wordpressTheme = extractTheme(view);

  return {
    ...(wordpressVersion !== undefined && { wordpressVersion }),
    ...(wordpressBasePath !== undefined && { wordpressBasePath }),
    ...(wordpressTheme !== undefined && { wordpressTheme }),
  };
}
