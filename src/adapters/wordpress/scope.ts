import { basePathOf } from "#lib/url.ts";

export type SkipReason = "out-of-scope" | "query" | "wp-internal" | "feed" | "file" | "archive";

const WP_INTERNAL_RE =
  /^(?:wp-admin|wp-json|wp-content|wp-includes|wp-login\.php|wp-cron\.php|wp-signup\.php|wp-activate\.php|xmlrpc\.php)(?:\/|$)/;
const FEED_RE = /(?:^|\/)feed(?:\/|$)|(?:^|\/)(?:embed|trackback)$/;
const FILE_RE = /\.(?!html?$)[a-z0-9]{2,5}$/i;
const ARCHIVE_RE = /^(?:category|tag|author|search)(?:\/|$)|^\d{4}(?:\/\d{2}){0,2}$/;

export function withTrailingSlash(path: string): string {
  return path.endsWith("/") ? path : `${path}/`;
}

export function assertSiteRoot(sourceUrl: string, hint?: string): void {
  if (hint === undefined || withTrailingSlash(hint) === basePathOf(sourceUrl)) return;
  const root = `${new URL(sourceUrl).origin}${withTrailingSlash(hint)}`;
  throw new Error(
    `${sourceUrl} is not the WordPress site root; its root is ${root}. Re-run init-project with --url ${root}`,
  );
}

export function assertPrettyPermalinks(sourceUrl: string, plainPermalinks?: boolean): void {
  if (plainPermalinks !== true) return;
  throw new Error(
    `${sourceUrl} uses plain permalinks (?p=, ?page_id=); plain permalinks are not supported, because every page URL is a query string`,
  );
}

export function skipReason(url: string, origin: string, basePath: string): SkipReason | undefined {
  const parsed = new URL(url);
  if (parsed.origin !== origin || !withTrailingSlash(parsed.pathname).startsWith(basePath)) return "out-of-scope";
  if (parsed.search !== "") return "query";
  const relative = parsed.pathname.slice(basePath.length).replace(/\/+$/, "");
  if (WP_INTERNAL_RE.test(relative)) return "wp-internal";
  if (FEED_RE.test(relative)) return "feed";
  if (FILE_RE.test(relative)) return "file";
  if (ARCHIVE_RE.test(relative)) return "archive";
  return undefined;
}
