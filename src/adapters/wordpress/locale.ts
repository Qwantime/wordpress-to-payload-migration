import { withTrailingSlash } from "#adapters/wordpress/scope.ts";
import { loadHtml } from "#lib/html.ts";

const DEFAULT_HREFLANG = "x-default";

export function primaryLanguage(localeId: string): string {
  return (localeId.split("-")[0] ?? "").toLowerCase();
}

export function isOtherLocale(localeId: string | undefined, rootLocale: string | undefined): boolean {
  if (localeId === undefined || rootLocale === undefined) return false;
  return primaryLanguage(localeId) !== primaryLanguage(rootLocale);
}

export function otherLocalePrefixes(
  html: string,
  opts: { origin: string; basePath: string; rootLocale: string | undefined },
): string[] {
  const $ = loadHtml(html);
  const prefixes = new Set<string>();

  $('link[rel="alternate"][hreflang][href]').each((_, element) => {
    const hreflang = $(element).attr("hreflang") ?? "";
    const href = $(element).attr("href") ?? "";
    if (hreflang.toLowerCase() === DEFAULT_HREFLANG || !isOtherLocale(hreflang, opts.rootLocale)) return;
    if (!URL.canParse(href, opts.origin)) return;

    const target = new URL(href, opts.origin);
    const prefix = withTrailingSlash(target.pathname);
    if (target.origin !== opts.origin || prefix === opts.basePath || !prefix.startsWith(opts.basePath)) return;
    prefixes.add(prefix);
  });

  return Array.from(prefixes).sort();
}
