import type { Logger } from "#lib/logger.ts";
import { parseSitemap, type ParsedSitemap } from "#lib/sitemap.ts";
import type { SnapshotStore } from "#lib/snapshot-store/types.ts";

export type SitemapKind = { kind: "content"; postType: string } | { kind: "skip" } | { kind: "unknown" };

export interface SitemapSeed {
  url: string;
  postType?: string;
}

const INDEX_NAMES = ["wp-sitemap.xml", "sitemap_index.xml"] as const;
const CORE_POSTS_RE = /\/wp-sitemap-posts-([a-z0-9_-]+?)-\d+\.xml$/i;
const CORE_SKIP_RE = /\/wp-sitemap-(?:taxonomies|users)-/i;
const PLUGIN_RE = /\/([a-z0-9_-]+?)-sitemap\d*\.xml$/i;
const NON_CONTENT_TYPES = new Set(["category", "post_tag", "post_format", "author"]);
export const HTTP_ERROR_STATUS_THRESHOLD = 400;

export function classifySitemapUrl(url: string): SitemapKind {
  if (CORE_SKIP_RE.test(url)) return { kind: "skip" };
  const corePostType = CORE_POSTS_RE.exec(url)?.[1];
  if (corePostType !== undefined) return { kind: "content", postType: corePostType };
  const pluginType = PLUGIN_RE.exec(url)?.[1];
  if (pluginType === undefined) return { kind: "unknown" };
  return NON_CONTENT_TYPES.has(pluginType) ? { kind: "skip" } : { kind: "content", postType: pluginType };
}

async function fetchSitemap(url: string, store: SnapshotStore): Promise<ParsedSitemap | undefined> {
  const entry = await store.fetchInto(url, "data");
  if (entry.http.status >= HTTP_ERROR_STATUS_THRESHOLD) return undefined;
  const body = await store.readBody(entry);
  return parseSitemap(body.toString("utf8"));
}

async function childSeeds(childUrl: string, store: SnapshotStore, logger: Logger): Promise<SitemapSeed[]> {
  const childKind = classifySitemapUrl(childUrl);
  if (childKind.kind === "skip") return [];

  try {
    const child = await fetchSitemap(childUrl, store);
    if (child === undefined) {
      logger.warn("wordpress-sitemap: child sitemap returned an error status, skipping", { childUrl });
      return [];
    }
    if (child.kind !== "urlset") return [];
    return child.entries.map(({ loc }) =>
      childKind.kind === "content" ? { url: loc, postType: childKind.postType } : { url: loc },
    );
  } catch (error) {
    logger.warn("wordpress-sitemap: failed to fetch child sitemap, skipping", {
      childUrl,
      error: error instanceof Error ? error.message : String(error),
    });
    return [];
  }
}

async function indexSeeds(indexUrl: string, store: SnapshotStore, logger: Logger): Promise<SitemapSeed[]> {
  let index: ParsedSitemap | undefined;
  try {
    index = await fetchSitemap(indexUrl, store);
  } catch (error) {
    logger.debug("wordpress-sitemap: index not reachable", {
      indexUrl,
      error: error instanceof Error ? error.message : String(error),
    });
    return [];
  }

  if (index?.kind === "urlset") return index.entries.map(({ loc }) => ({ url: loc }));
  if (index?.kind !== "sitemapindex") return [];

  const perChild = await Promise.all(index.entries.map(({ loc }) => childSeeds(loc, store, logger)));
  return perChild.flat();
}

export async function discoverSitemapSeeds(opts: {
  origin: string;
  basePath: string;
  store: SnapshotStore;
  logger: Logger;
}): Promise<SitemapSeed[]> {
  const { origin, basePath, store, logger } = opts;

  for (const name of INDEX_NAMES) {
    const seeds = await indexSeeds(`${origin}${basePath}${name}`, store, logger);
    if (seeds.length > 0) return seeds;
  }

  return [];
}
