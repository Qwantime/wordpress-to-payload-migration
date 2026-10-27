import type { ClassifiedPage } from "#adapters/shared/pages.ts";
import { classifyWordPressPage, type WordPressPageClass } from "#adapters/wordpress/classify.ts";
import { isOtherLocale, otherLocalePrefixes } from "#adapters/wordpress/locale.ts";
import { skipReason, withTrailingSlash } from "#adapters/wordpress/scope.ts";
import { discoverSitemapSeeds, HTTP_ERROR_STATUS_THRESHOLD } from "#adapters/wordpress/sitemap.ts";
import { extractAnchorHrefs } from "#lib/html.ts";
import type { Logger } from "#lib/logger.ts";
import type { SnapshotStore } from "#lib/snapshot-store/types.ts";
import { normalizeUrl, routeFromUrl } from "#lib/url.ts";

type ClassifiedFields = Omit<ClassifiedPage, "source">;

type CrawlSource = "sitemap" | "crawl";

export interface CrawlResult {
  pages: ClassifiedPage[];
  warnings: string[];
}

interface QueueItem {
  url: string;
  source: CrawlSource;
}

const STATIC_SITEMAP_TYPE = "page";

function lastSegment(route: string): string | undefined {
  return route
    .split("/")
    .filter((segment) => segment !== "")
    .at(-1);
}

function resolveFields(opts: {
  url: string;
  route: string;
  classified: WordPressPageClass;
  sitemapType: string | undefined;
  warn: (message: string) => void;
}): ClassifiedFields {
  const { url, route, classified, sitemapType, warn } = opts;
  const informativeSitemapType = sitemapType === STATIC_SITEMAP_TYPE ? undefined : sitemapType;

  let collectionKey: string | undefined;
  if (classified.kind === "item" && classified.postType !== undefined) {
    collectionKey = classified.postType;
    if (informativeSitemapType !== undefined && informativeSitemapType !== collectionKey) {
      warn(`sitemap type ${informativeSitemapType} disagrees with body class type ${collectionKey}: ${url}`);
    }
  } else if (!classified.typeMarker && informativeSitemapType !== undefined) {
    collectionKey = informativeSitemapType;
    warn(`classified from sitemap: ${url} as ${collectionKey}`);
  }

  const slug = collectionKey === undefined ? undefined : lastSegment(route);

  return {
    route,
    kind: collectionKey === undefined ? "static" : "item",
    ...(collectionKey !== undefined && { collectionKey }),
    ...(slug !== undefined && { slug }),
    ...(classified.localeId !== undefined && { localeId: classified.localeId }),
  };
}

export async function crawlWordPress(opts: {
  origin: string;
  basePath: string;
  sourceUrl: string;
  sitemapUrls: string[];
  store: SnapshotStore;
  maxPages: number;
  logger: Logger;
}): Promise<CrawlResult> {
  const { origin, basePath, store, maxPages, logger } = opts;

  const warnings: string[] = [];
  const warn = (message: string): void => {
    warnings.push(message);
    logger.warn(message);
  };

  const inScope = (url: string): boolean => skipReason(url, origin, basePath) === undefined;

  const sourcesByUrl = new Map<string, Set<CrawlSource>>();
  const visited = new Set<string>();
  const queued = new Set<string>();
  const queue: QueueItem[] = [];

  const enqueue = (rawUrl: string, source: CrawlSource): void => {
    const normalized = normalizeUrl(rawUrl);

    const sources = sourcesByUrl.get(normalized);
    if (sources) {
      sources.add(source);
    } else {
      sourcesByUrl.set(normalized, new Set([source]));
    }

    if (visited.has(normalized) || queued.has(normalized)) return;
    queued.add(normalized);
    queue.push({ url: normalized, source });
  };

  const nextItem = (): QueueItem | undefined => queue.shift();

  enqueue(opts.sourceUrl, "crawl");

  for (const url of opts.sitemapUrls) {
    if (inScope(url)) enqueue(url, "sitemap");
  }

  const sitemapTypeByUrl = new Map<string, string>();
  for (const seed of await discoverSitemapSeeds({ origin, basePath, store, logger })) {
    if (!inScope(seed.url)) continue;
    enqueue(seed.url, "sitemap");
    const normalized = normalizeUrl(seed.url);
    if (seed.postType !== undefined && !sitemapTypeByUrl.has(normalized)) {
      sitemapTypeByUrl.set(normalized, seed.postType);
    }
  }

  const classifiedByUrl = new Map<string, ClassifiedFields>();
  const routesByObjectId = new Map<string, Set<string>>();
  let droppedLocalePrefixes: string[] = [];
  let rootLocale: string | undefined;
  let rootLocaleKnown = false;
  let fetchedCount = 0;

  for (;;) {
    const item = nextItem();
    if (!item) break;

    if (fetchedCount >= maxPages) {
      warn(`maxPages reached (${maxPages})`);
      break;
    }

    queued.delete(item.url);
    visited.add(item.url);

    const itemPath = withTrailingSlash(new URL(item.url).pathname);
    if (droppedLocalePrefixes.some((prefix) => itemPath.startsWith(prefix))) {
      warn(`dropped other-locale url: ${item.url}`);
      continue;
    }

    fetchedCount += 1;

    let entry;
    try {
      entry = await store.fetchInto(item.url, "page");
    } catch (error) {
      warn(`fetch error: ${item.url}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }

    if (entry.http.status >= HTTP_ERROR_STATUS_THRESHOLD) {
      warn(`fetch failed: ${item.url} (status ${entry.http.status})`);
      continue;
    }

    const finalUrl = entry.http.finalUrl;
    if (skipReason(finalUrl, origin, basePath) === "out-of-scope") {
      warn(`redirected out of scope: ${item.url} -> ${finalUrl}`);
      continue;
    }

    const body = await store.readBody(entry);
    const html = body.toString("utf8");
    const classified = classifyWordPressPage(html);

    if (!classified.isWordPress) {
      warn(`non-wordpress page: ${item.url}`);
      continue;
    }

    if (!rootLocaleKnown) {
      rootLocaleKnown = true;
      rootLocale = classified.localeId;
      droppedLocalePrefixes = otherLocalePrefixes(html, { origin, basePath, rootLocale });
      for (const prefix of droppedLocalePrefixes) {
        warn(`dropped locale prefix ${prefix}`);
      }
    } else if (isOtherLocale(classified.localeId, rootLocale)) {
      warn(`dropped other-locale page: ${item.url} (${classified.localeId ?? ""})`);
      continue;
    }

    for (const href of extractAnchorHrefs(html)) {
      if (!URL.canParse(href, finalUrl)) continue;
      const normalized = normalizeUrl(new URL(href, finalUrl).toString());
      if (inScope(normalized)) enqueue(normalized, "crawl");
    }

    if (classified.kind === "excluded") continue;

    const route = routeFromUrl(finalUrl, basePath);
    classifiedByUrl.set(
      item.url,
      resolveFields({ url: item.url, route, classified, sitemapType: sitemapTypeByUrl.get(item.url), warn }),
    );

    if (classified.objectId !== undefined) {
      const routes = routesByObjectId.get(classified.objectId);
      if (routes) {
        routes.add(route);
      } else {
        routesByObjectId.set(classified.objectId, new Set([route]));
      }
    }
  }

  for (const [objectId, routes] of routesByObjectId) {
    if (routes.size > 1) {
      warn(`object id ${objectId} appears on multiple routes: ${Array.from(routes).sort().join(", ")}`);
    }
  }

  const pages: ClassifiedPage[] = [];
  for (const [url, fields] of classifiedByUrl) {
    const sources = sourcesByUrl.get(url);
    if (!sources) {
      throw new Error(`unreachable: no sources recorded for classified url "${url}"`);
    }

    for (const source of sources) {
      pages.push({ ...fields, source });
    }
  }

  return { pages, warnings };
}
